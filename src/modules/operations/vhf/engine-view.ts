import {attached} from "./cables";
import type { Snapshot, State, KeyInput, Unit, Value } from "./engine-types";
import { diagnostics, standby } from "./engine-alarms";

export function supply(s: State) {
  const { connections: c, values: v } = s;
  const dc = Number(v.dcVoltage),
    ac = Number(v.acVoltage);
  const validAc = ac >= 85 && ac <= 264,
    validDc = dc >= 19 && dc <= 31.2;
  const psu = !s.faults.psu && ((c.ac && validAc) || (c.dc && validDc));
  const volts = !psu ? 0 : (c.ac && validAc) || v.psuModel === "PSU-7007" ? 28 : dc;
  const txSource: Snapshot["txSource"] = psu && c.txDc ? (c.ac && validAc ? "AC" : "DC") : "OFF";
  const rxSource: Snapshot["rxSource"] = c.rxAc && validAc ? "AC" : c.rxDc && validDc ? "DC" : "OFF";
  const txBoot = s.on.tx && txSource !== "OFF" && s.boot.tx > s.now;
  const rxBoot = s.on.rx && rxSource !== "OFF" && s.boot.rx > s.now;
  const tx = s.on.tx && txSource !== "OFF" && !txBoot,
    rx = s.on.rx && rxSource !== "OFF" && !rxBoot;
  return {
    psu,
    volts,
    txSource,
    rxSource,
    txBoot,
    rxBoot,
    tx,
    rx,
    psuBite: tx && c.rem && v.addressOut1 === 101 && v.txBaud === 9600,
  };
}
const address = (a: Value) =>
  String(a)
    .split(".")
    .reduce((n, b) => (n << 8) | Number(b), 0);
function route(s: State, u: Unit, index: 1 | 2) {
  const { values: v } = s;
  const key = "lan" + index;
  if (!attached(s,key,u) || !v[key + "Enabled"] || (index === 2 && !v.dualLan)) return false;
  const ip = address(v[(u === "tx" ? "ip" : "rxIp") + index]);
  const mask = address(v[u + "Mask" + index]);
  const other = index === 1 ? 2 : 1;
  const otherIp = address(v[(u === "tx" ? "ip" : "rxIp") + other]);
  const common = mask & address(v[u + "Mask" + other]);
  if (v.dualLan && v.lan1Enabled && v.lan2Enabled && (ip & common) === (otherIp & common)) return false;
  const peer = address(index === 1 ? "192.0.2.1" : "198.51.100.1");
  return (
    ip !== peer &&
    (ip & mask) === (peer & mask) &&
    !!(ip & ~mask) &&
    (ip & ~mask) !== ~mask &&
    v["ip" + index] !== v["rxIp" + index]
  );
}
export function network(s: State, p = supply(s)) {
  const v = s.values,
    c = s.connections,
    f = s.faults;
  const tx1 = p.tx && route(s, "tx", 1),
    tx2 = p.tx && route(s, "tx", 2),
    rx1 = p.rx && route(s, "rx", 1),
    rx2 = p.rx && route(s, "rx", 2);
  const lan1 = tx1 || rx1,
    lan2 = tx2 || rx2;
  const txNet = tx1 || tx2,
    rxNet = rx1 || rx2;
  // TST rack management uses the TX as primary endpoint, RX if TX is off.
  const u = p.tx ? "tx" : "rx";
  const secure = p.tx ? v.secure : v.rxSecure;
  const online = p.tx ? txNet : rxNet;
  const snmp = online && secure === 0 && v[u + "Snmp"] === 161;
  const tcp = online && (secure === 0 || secure === 2) && v[u + "Tcp"] === 3008;
  const rcms = snmp && !f.rcms,
    mdt = tcp;
  const trxIP =
    (tx1 && rx1 && v.txTrxIP === v.rxIp1 && v.rxTrxIP === v.ip1) ||
    (tx2 && rx2 && v.txTrxIP === v.rxIp2 && v.rxTrxIP === v.ip2);
  const linked = c.link || trxIP;
  const failed =
    f.sip ||
    ((secure === 3 || (p.rx && v.rxSecure === 3)) && !v.sipAuth) ||
    Number(v.delayMs) >= 2000 ||
    (f.keepalive && s.keepaliveAt !== null && s.now >= s.keepaliveAt);
  const sip: Snapshot["sip"] =
    !online || !v.sipEnabled || v[u + "Protocol"] !== "ED137"
      ? "disconnected"
      : failed
        ? "failed"
        : s.sipAt !== null && s.now < s.sipAt
          ? "connecting"
          : "connected";
  const sessions = sip === "connected" ? Math.min(Number(v.maxSessions), Number(v.sessionDemand)) : 0;
  const rtp =
    sessions > 0 && Number(v.jitterMs) <= Math.min(Number(v.jitterBuffer) || 80, 4 * Number(v.txFrame));
  return {
    lan1,
    lan2,
    txNet,
    rxNet,
    rcms,
    mdt,
    snmp,
    tcp,
    linked,
    trxIP,
    sip,
    sessions,
    maxSessions: Number(v.maxSessions),
    rtp,
    recorder: rtp && !!v.recorder,
  };
}
export const streams: KeyInput[] = ["rrc", "rrc2", "rrc3", "rrc4"];
export const sources: KeyInput[] = ["front", "rear", ...streams, "system"];
export function winner(s: State) {
  const order = Object.keys(s.held);
  const active = sources.filter((k) => s.held[k] !== undefined && !s.expired[k]);
  const rank = (k: KeyInput) =>
    streams.includes(k)
      ? s.values.priority === "Coupling"
        ? 1
        : ["Priority", "Emergency"].includes(String(s.values.priority))
          ? -1
          : 0
      : 0;
  return active.sort(
    (a, b) =>
      rank(b) - rank(a) || Number(s.held[a]) - Number(s.held[b]) || order.indexOf(a) - order.indexOf(b),
  )[0];
}
const contact = (mode: Value, busy: boolean) =>
  mode === "Closed" || (mode === "Closed when busy" && busy) || (mode === "Open when busy" && !busy);
export function snapshot(s: State): Snapshot {
  const { values: v, connections: c, faults: f } = s;
  const power = supply(s),
    net = network(s, power);
  const { tx, rx, volts } = power;
  const swr = !c.txAnt ? 99 : f.highSwr ? Math.max(4, Number(v.swr)) : Number(v.swr);
  const timeout = Object.values(s.expired).some(Boolean);
  const txCurrent = tx ? Number(v.txCurrent) : 0,
    rxCurrent = rx ? Number(v.rxCurrent) : 0;
  const alarms = diagnostics(s, { ...power, ...net, timeout, swr, txCurrent, rxCurrent });
  const txStandby = tx && standby(s, alarms, "tx"),
    rxStandby = rx && standby(s, alarms, "rx");
  const bad = (u: Unit) => alarms.some((a) => a.severity === "alarm" && a.unit === u);
  const relay = c.alarm && (bad("tx") || bad("rx"));
  const backup = s.backupAt !== null && s.backupAt <= s.now;
  const low =
    tx &&
    Boolean(
      v.txLow ||
      swr > 3 ||
      volts < 21.6 ||
      Number(v.temperature) > 85 ||
      (attached(s,"aux","tx") && v.txAux6 === "TXLOW" && f.lowInput),
    );
  const k = winner(s);
  const remote = streams.includes(k);
  const keyOut = !!k && tx && !txStandby && !f.modulator && !f.txLo && !f.phase && !f.pa;
  const keyed = keyOut && s.now >= Number(s.held[k]) + Number(v.rfDelay);
  // Table 6 specifies the endpoints only. TST linearly interpolates the loss in dB.
  const loss = volts >= 21.6 && volts < 26 ? (2 * (26 - volts)) / 4.4 : 0;
  const dbm = Math.min(Number(v.txPower) - loss, low ? Number(v.lowPower) : 47);
  const watts = keyed && !f.pa ? Math.min(50, Math.round(100 * 10 ** ((dbm - 30) / 10)) / 100) : 0;
  const receiving = rx && !rxStandby && !f.rxRf && !f.rxLo && !f.rxPower;
  const measuredRssi = Math.min(110, Math.max(-10, Number(v.rssi) + Number(v.rssiCalibration)));
  const signal = receiving && c.rxAnt && (!v.sharedAntenna || (c.txAnt && !keyed)) && Number(v.rssi) > -10;
  const hysteresis = s.open ? Number(v.sqHysteresis) : 0;
  const rf = Number(v.rssi) >= Number(v.rssiThreshold) - hysteresis,
    sn = Number(v.sn) >= Number(v.snThreshold) - hysteresis;
  const gate = v.sqMode === "RSSI" ? rf : v.sqMode === "S/N" ? sn : v.sqMode === "AND" ? rf && sn : rf || sn;
  const sq = receiving && (!v.squelch || (signal && gate));
  const muted =
    !!v.forceMute ||
    (!!v.muteOnTx && (s.muteUntil > s.now || (keyed && (net.linked || (remote && net.rtp)))));
  const audioGain = v.forceMute
    ? 0
    : muted
      ? v.muteLevel === "No audio"
        ? 0
        : 10 ** (Number(v.muteLevel) / 20)
      : v.afAgc
        ? 1
        : Math.min(1, Math.max(0.2, Number(v.sn) / 18));
  const audible = sq && audioGain > 0;
  const headset = audible && c.headset && !!v.headphoneOut && Number(v.rxVolume) > 0;
  const speaker = audible && !!v.speakerOut && Number(v.speakerVolume) > 0;
  const twoWire = c.rem && c.rem2;
  const line = audible && c.link && twoWire && !!v.lineOut && Number(v.lineVolume) > 0;
  const voip =
    audible && net.rxNet && net.rtp && v.rxProtocol === "ED137" && !!v.voipOut && Number(v.voipVolume) > 0;
  const audio = headset || speaker || line || voip;
  const origin = k === "front" ? "Mic" : remote ? "VoIP" : k === "rear" ? "Line" : "IpTRx";
  const audioInput = !keyed ? "None" : v.audioSource === "Auto" ? origin : String(v.audioSource);
  const txAudio =
    watts > 0 &&
    (audioInput === "Modgen" ||
      (audioInput === "Mic" && c.mic) ||
      (audioInput === "VoIP" && remote && net.rtp) ||
      (audioInput === "Line" && twoWire && k === "rear") ||
      (audioInput === "IpTRx" && c.link && sq && signal && !v.forceMute));
  const monitorLine = attached(s,"aux","tx") && !!v.monitorLine && (txAudio || (c.link && line));
  const modulation = txAudio ? Number(v.modulation) : 0;
  const sidetone =
    txAudio &&
    Number(v.sidetoneLevel) > 0 &&
    Boolean(
      remote
        ? v.monitorVoip && net.rtp && Number(v.voipVolume) > 0
        : v.monitorHead && c.headset && Number(v.txVolume) > 0,
    );
  const rxBusy = rx && c.link && contact(v.rxBusy, sq);
  function gpio(u: Unit, mode: Value) {
    return (
      attached(s,"aux",u) &&
      power[u] &&
      Boolean(
        mode === "GPO"
          ? v[u + "External"]
          : mode === "AlarmOut"
            ? !bad(u)
            : mode === "KeyOut"
              ? keyOut
              : mode === "Squelch Out"
                ? contact(v.sqOut, sq)
                : u === "tx"
                  ? !txStandby
                  : !rxStandby,
      )
    );
  }
  return {
    ...power,
    ...net,
    monitorLine,
    alarms,
    txStandby,
    rxStandby,
    relay,
    backup,
    timeout,
    keyed,
    watts,
    swr,
    // Rev. 21 p.192: VSWR requires forward and reflected measurements.
    measuredSwr: watts > 0 ? swr : null,
    low,
    signal,
    sq,
    muted,
    audio,
    audioGain,
    modulation,
    headset,
    speaker,
    line,
    voip,
    audioInput,
    txAudio,
    sidetone,
    txCurrent,
    rxCurrent,
    rxBusy,
    measuredRssi,
    sct:
      !!v.simultaneousCalls &&
      !v.disableSct &&
      signal &&
      sq &&
      net.rtp &&
      net.rxNet &&
      v.rxProtocol === "ED137",
    txAux1: gpio("tx", v.txAux1),
    txAux6: v.txAux6 !== "TXLOW" && gpio("tx", v.txAux6),
    rxAux1: gpio("rx", v.rxAux1),
  };
}
