import { TrafficGrant } from './engine-traffic';
import { activeAlarms } from './engine-alarms';
import { Antenna, Carrier, WeatherCell, lossAtMargin, rounded, uplinkCorrection } from './engine-rf';
import type { Flags, Snapshot, State } from './engine-types';

export const redundant = ['cdm', 'buc', 'cel'];
export function supply(s: State): Flags {
  const { connections: c, faults: f } = s;
  const ac = c.ac && !f.ac,
    dc = c.dc && !f.dc,
    ups = c.ups && !f.ups;
  const power = ac || dc || ups;
  return {
    ac,
    dc,
    ups,
    power,
    switch: power,
    nms: power,
    mp: power && c.mpPower,
    cdm: power && c.cdmPower,
    cel: power && c.celPower,
    buc: power && c.buc,
  };
}

// Ordered physical stops keep a payload failure upstream from a healthy carrier.
export class PacketFlow {
  readonly path: string[];
  constructor(...nodes: string[]) {
    this.path = nodes;
  }
  stop(blocked: Flags) {
    return this.path.find((id) => blocked[id]) ?? '';
  }
}

export class Mp4100 {
  readonly card: boolean;
  readonly port: boolean;
  readonly e1Sync: boolean;
  readonly connected: boolean;
  constructor(s: State, power: Flags) {
    const { values: v, connections: c, faults: f } = s;
    this.card = power.mp && !f.mpCard;
    this.e1Sync = this.card && c.e1 && !f.e1Sync;
    this.port =
      this.card && (v.interface === 'Serial' ? c.serial : v.interface === 'IP' ? c.lan1 : this.e1Sync);
    this.connected = Boolean(v.crossConnect && v.clock !== 'External' && v.timeslot === 1);
  }
}

// MUT? (PDF 124) reports a hardware inhibit ahead of the software request.
// Map only the existing TST protection inputs; AMP and lost IF are not mutes.
export function lpodMuteState(s: State): 0 | 1 | 2 {
  if (s.faults.bucHot || s.faults.bucCurrent || Number(s.values.temperature) > 90) return 2;
  return s.values.mute ? 1 : 0;
}

export class Buc {
  readonly temperature: number;
  readonly current: number;
  readonly enabled: boolean;
  readonly output: number;
  readonly lowOutput: boolean;
  constructor(s: State, power: Flags, drive: number | null) {
    const { values: v, faults: f } = s;
    // LPOD §5, PDF 103: mute >90; FET supply shutdown >95.
    this.temperature = power.buc ? (f.bucHot ? 98 : Number(v.temperature)) : 0;
    // AMP disables the RF stage, not M&C or the LNB. An older state without
    // AMP retains the on-air TST preset (MN-LPOD PDF 102, 111).
    const biased = power.buc && v.amp !== false && this.temperature <= 95;
    this.enabled = biased && lpodMuteState(s) === 0;
    const gain = Number(v.gain) - Number(v.attenuation);
    const derating = Math.max(0, this.temperature - 55) * 0.04;
    this.output = this.enabled && drive !== null ? Math.min(44, drive + gain - derating) : 0;
    this.lowOutput = this.enabled && drive !== null && this.output < 34;
    this.current = !biased ? 0 : f.bucCurrent ? 9 : 1 + Math.max(0, this.output) * 0.075;
  }
}

export class Lnb {
  readonly offset: number;
  readonly powered: boolean;
  constructor(s: State, bias: boolean) {
    this.offset = Number(s.values.drift) + (s.faults.lnbDrift ? 120 : 0);
    this.powered = Boolean(bias && s.connections.lnb && s.values.lnbPower && !s.faults.ifShort);
  }
}

export class CdmModem {
  readonly paired: boolean;
  readonly up: boolean;
  readonly down: boolean;
  constructor(s: State, power: Flags, mp: Mp4100, offset: number) {
    const v = s.values;
    this.paired =
      v.modulation === 'QPSK' &&
      v.fec === '1/2' &&
      v.symbolRate === 2048 &&
      v.dataRate === 2048 &&
      v.rollOff === 35;
    this.down = power.cdm && this.paired && Math.abs((Number(v.rxFreq) - 1400) * 1000 + offset) <= 10;
    this.up = Boolean(
      power.cdm &&
      this.paired &&
      v.carrier &&
      Math.abs(Number(v.txFreq) - 1200) <= 0.01 &&
      (v.cdmClock !== 'External' || mp.port),
    );
  }
}

export class CelRouter {
  readonly down: boolean;
  readonly registered: boolean;
  readonly routed: boolean;
  readonly lan1: boolean;
  readonly lan2: boolean;
  constructor(s: State, power: Flags, offset: number) {
    const { values: v, faults: f, connections: c } = s;
    this.down = power.cel && !f.tdm && Math.abs((Number(v.outroute) - 1500) * 1000 + offset) <= 10;
    this.registered =
      v.site === 'TST' && v.profile === (v.meshHub ? 'Mesh' : 'Star') && !!v.tdmaSync && !f.tdma;
    this.routed =
      !!v.routing &&
      v.ip === '192.0.2.10' &&
      v.vlan === 100 &&
      Number(v.mir) > 0 &&
      Number(v.cir) <= Number(v.mir);
    this.lan1 = c.lan1 && power.cel;
    this.lan2 = c.lan2 && power.cel;
  }
}

export function pathsFor(s: State) {
  const tdma = s.chain === 'tdma';
  const base = tdma ? ['lan', 'switch', 'cel'] : ['service', 'e1', 'card', 'mp', 'cdm'];
  const space = ['feed', 'antenna', 'carrier', 'satellite', tdma && s.values.meshHub ? 'remote' : 'hub'];
  return {
    tx: new PacketFlow(...base, 'ifTx', 'buc', ...space),
    rx: new PacketFlow(...[...base, 'ifRx', 'lnb', ...space].reverse()),
  };
}

// TST 1:1, common cables/power, revertive automatic selection. The requested
// leg is distinct from the effective leg (read by every instrument).
export class ProtectionSwitch {
  readonly backup: Flags = {};
  readonly healthy: Flags = {};
  constructor(s: State) {
    for (const id of redundant) {
      const main = !s.faults[id + 'Main'],
        spare = !s.faults[id + 'Standby'];
      const preferSpare = s.selectedBackup[id];
      const auto = s.connections.select && !s.faults.failover;
      const usingSpare = preferSpare ? spare || !auto || !main : !main && auto && spare;
      this.backup[id] = usingSpare;
      this.healthy[id] = usingSpare ? spare : main;
    }
  }
}

// Management faults cannot feed back into RF gating. LAN2 carries CEL OAM;
// LAN1 carries payload. The NMS console itself is local to the station.
export class Nms {
  readonly reachable: Flags;
  constructor(s: State, power: Flags) {
    const network = power.switch && s.connections.management;
    const cel = network && power.cel && s.connections.lan2;
    const cdm = network && power.cdm;
    this.reachable = {
      cel,
      cdm,
      buc: network && power.buc,
      mp: network && power.mp,
      nms: power.nms,
      lnb: s.chain === 'tdma' ? cel : cdm,
      web: network && !s.faults.web,
      telnet: network && !s.faults.telnet,
      snmp: network && !s.faults.snmp,
    };
  }
}

export function snapshot(s: State): Snapshot {
  const { values: v, connections: c, faults: f } = s;
  const tdma = s.chain === 'tdma';
  const power = supply(s);
  for (const [id, deadline] of Object.entries(s.bootUntil)) if (s.now < deadline) power[id] = false;
  const protection = new ProtectionSwitch(s);
  for (const id of redundant) power[id] = power[id] && protection.healthy[id];
  const mp = new Mp4100(s, power);
  const receiver = tdma ? power.cel : power.cdm;
  const lnb = new Lnb(s, receiver);
  const modem = new CdmModem(s, power, mp, lnb.offset);
  const cel = new CelRouter(s, power, lnb.offset);
  const ifFault = f.ifSwap || f.ifShort || f.ifLoss;
  const rx1 = c.ifRx && !ifFault && !(tdma && f.rx1);
  const rx2 = c.rx2 && !ifFault && !f.rx2;
  const second = tdma && v.rxInput === 'RX2';
  const input = second ? rx2 : rx1;
  power.lnb = lnb.powered && (second ? c.rx2 : c.ifRx) && !f.ifSwap;
  const { tx: txFlow, rx: rxFlow } = pathsFor(s);
  const payload: Flags = tdma
    ? { cel: !cel.routed, lan: !c.lan1 }
    : { mp: !power.mp || !mp.connected, card: power.mp && !mp.card, e1: mp.card && !mp.port };
  const antenna = new Antenna(s);
  const weather = new WeatherCell(s, antenna);
  const mesh = tdma && !!v.meshHub;
  const signal = power.lnb && input && !f.hub && (!mesh || !f.remote) && c.antenna;
  const tuned = tdma ? cel.down : modem.down;
  const level = tdma ? -20 : Number(v.txPower);
  const controlled = tdma ? v.tlc && v.modulator && cel.registered : v.aupc && modem.up;
  const ifTx = c.ifTx && !ifFault;
  const nominal = controlled && signal && tuned && antenna.aligned && ifTx ? new Buc(s, power, level) : null;
  // SCPC needs both ends locked at nominal power before it can use feedback.
  // Never let a proposed correction establish its own return path.
  const feedback = tdma
    ? nominal && power.buc && lpodMuteState(s) === 0
    : nominal?.enabled &&
      !nominal.lowOutput &&
      new Carrier(s, antenna, weather, nominal.output, 0, signal).margin >= 0;
  const correction = feedback ? uplinkCorrection(s, weather.rain, level) : 0;
  // The peer's TDM downlink keeps its fade correction when our RF stage is off.
  const peerBoost = tdma && weather.fade - correction > (v.acm ? 9 : 6) ? 0 : correction;
  const boost = v.amp === false ? 0 : peerBoost;
  const received = new Carrier(s, antenna, weather, 40, peerBoost, signal);
  const common = { antenna: !antenna.aligned, hub: f.hub, remote: f.remote || f.hub };
  const rxBlock = {
    ...common,
    lnb: receiver && input && (!lnb.powered || (!tuned && Math.abs(lnb.offset) > 10)),
    ifRx: !input,
    [tdma ? 'cel' : 'cdm']: !tuned,
    carrier: signal && antenna.aligned && received.downMargin < 0,
  };
  const rx = !rxFlow.stop(rxBlock);
  const sync = rx && (tdma ? cel.registered : mp.port);
  const txReady = tdma ? sync && !!v.modulator : modem.up && (v.cdmClock !== 'Loop' || rx);
  const buc = new Buc(s, power, txReady && ifTx ? level + boost : null);
  const link = new Carrier(s, antenna, weather, buc.output, peerBoost, signal);
  const txBlock = {
    ...common,
    [tdma ? 'cel' : 'cdm']: !txReady,
    ifTx: !ifTx,
    buc: !buc.enabled || buc.lowOutput,
    carrier: link.upMargin < 0 && antenna.aligned && buc.output >= 34,
  };
  const tx = !txFlow.stop(txBlock);
  const stopTx = txFlow.stop({ ...payload, ...txBlock, cel: tdma && (!txReady || !cel.routed) });
  const stopRx = rxFlow.stop({ ...payload, ...rxBlock, cel: tdma && (!tuned || !cel.routed) });
  const service = !stopTx && !stopRx;
  const traffic = new TrafficGrant(s, link, service, cel.lan1);
  const view: Snapshot = {
    power,
    management: new Nms(s, power).reachable,
    backup: protection.backup,
    alarms: [],
    tx,
    rx,
    lock: rx,
    sync,
    service,
    ebNo: link.ebNo,
    esNo: link.esNo,
    cn: link.cn,
    margin: link.margin,
    rxLevel: link.rxLevel,
    txPower: rounded(buc.output),
    temperature: buc.temperature,
    current: rounded(buc.current),
    ...traffic,
    directionLoss: {
      tx: tx ? lossAtMargin(link.upMargin) : 100,
      rx: rx ? lossAtMargin(link.downMargin) : 100,
    },
    stopTx,
    stopRx,
    rainLoss: weather.rain,
    pointingLoss: rounded(antenna.pointingLoss),
    boost,
    modcod: tdma ? (link.robust ? 'QPSK 1/4' : 'QPSK 1/2') : `${v.modulation} ${v.fec}`,
    e1Sync: mp.e1Sync,
    rx1: receiver && rx1,
    rx2: tdma && receiver && rx2,
    lan1: cel.lan1,
    lan2: cel.lan2,
    paths: { tx: txFlow.path, rx: rxFlow.path },
  };
  view.alarms = activeAlarms(s, view, buc.lowOutput);
  return view;
}
