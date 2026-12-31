import type { PanelProps } from "./panel";
import { applicable } from "./rackMenu";
import { attached } from "./cables";
import { supply } from "./engine-view";
export type UnitId = "rx" | "tx" | "psu";
export type Flow = "normal" | "off" | "live" | "alarm" | "standby";
export type Block = {
  id: string;
  title: string;
  value: string;
  page: number;
  unit?: UnitId;
  status: Flow;
  alerts: PanelProps["view"]["alarms"];
  details: string;
};
export type Lane = { name: string; blocks: Block[]; edges: (Flow | null)[] };
function txInputReady(state: PanelProps["state"], view: PanelProps["view"]) {
  // Once keyed, the engine resolves Auto and checks the actual PTT origin.
  if (view.keyed) return view.txAudio;
  const { connections: c, values: a } = state;
  const line =
    c.rem &&
    c.rem2 &&
    !a.txService &&
    a.keySource !== "Mic" &&
    a.keySource !== "Repeater";
  const voip = view.txNet && view.rtp && !a.txService;
  const ipTrx = c.link && view.sq && view.signal && !a.forceMute;
  switch (a.audioSource) {
    case "Mic":
      return c.mic;
    case "Line":
      return line;
    case "VoIP":
      return voip;
    case "IpTRx":
      return ipTrx;
    case "Modgen":
      return view.tx;
    case "Auto":
      return (
        (c.mic && String(a.keySource).includes("Mic")) ||
        line ||
        voip ||
        (a.keySource === "Repeater" && !a.txService && ipTrx)
      );
    default:
      return false;
  }
}

export function paths({
  state,
  view: v,
  lang,
}: Omit<PanelProps, "send">): Lane[] {
  const a = state.values,
    c = state.connections;
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const on = (x: boolean) => (x ? "ON" : "OFF");
  const active = (ok: boolean, live = false, standby = false): Flow =>
    !ok ? "off" : standby ? "standby" : live ? "live" : "normal";
  const block = (
    id: string,
    title: string,
    value: string,
    page: number,
    unit: UnitId | undefined,
    status: Flow,
    details: string,
    alarms: string[] = [],
    all = false,
  ): Block => {
    const alerts = v.alarms.filter(
      (x) =>
        all ||
        alarms.includes(x.id) ||
        alarms.includes(`${x.unit}:${x.module}`),
    );
    return {
      id,
      title,
      value,
      page,
      unit,
      status: alerts.some((x) => x.severity === "alarm") ? "alarm" : status,
      details,
      alerts,
    };
  };
  const al = (unit: "rx" | "tx") =>
    v[unit] &&
    applicable({ unit, view: v }).some((x) => x.severity === "alarm");
  const txAl = al("tx"),
    rxAl = al("rx");
  const rxOk = v.rx && !v.rxStandby,
    txOk = v.tx && !v.txStandby;
  const ant = c.rxAnt && (!a.sharedAntenna || (c.txAnt && !v.keyed));
  const audioIn = txInputReady(state, v) && v.tx;
  const txRf = active(v.tx, v.keyed, v.txStandby),
    rxRf = active(v.rx, v.signal, v.rxStandby);
  const level = (n: number) => `${n.toFixed(1)} W`;
  const outputs = `${t("Loa", "Speaker")} ${on(v.speaker)} · ${t("Tai nghe", "Headset")} ${on(v.headset)} · Line ${on(v.line)} · VoIP ${on(v.voip)}`;
  // Source available at PSU output, before the removable TX cable.
  const power = supply({
    ...state,
    connections: { ...c, txDc: true },
  }).txSource;
  const acdc = `AC ${c.ac ? a.acVoltage + " V" : "OFF"} · DC ${c.dc ? a.dcVoltage + " V" : "OFF"}`;
  const lan = v.lan1 || v.lan2;
  const gpio = !!(
    c.alarm &&
    c.select &&
    (attached(state, "aux", "tx") || attached(state, "aux", "rx"))
  );
  const status = `TX ${on(txAl)} · RX ${on(rxAl)}`;
  const alarms = v.alarms.filter((x) => x.severity === "alarm");
  const service = v.sip === "connected";
  const management = `SNMP ${on(v.snmp)} · TCP ${on(v.tcp)}`;
  const network = `LAN1 ${on(v.lan1)} · LAN2 ${on(v.lan2)} · ${management}`;
  return [
    {
      name: t("Thu", "Receive"),
      blocks: [
        block(
          "rxAnt",
          a.sharedAntenna
            ? t("Anten chung", "Shared antenna")
            : t("Anten thu", "RX antenna"),
          ant ? "50 Ω" : "OFF",
          42,
          "rx",
          active(ant, v.signal),
          a.sharedAntenna ? "TA RECEIVER (BNC) → RA ANTENNA" : "RA ANTENNA · N",
        ),
        block(
          "rxRf",
          "RX RF / DSP",
          v.signal ? `${v.measuredRssi} dBµV` : "—",
          226,
          "rx",
          rxRf,
          `S/N ${v.signal ? a.sn + " dB" : "—"} · LNA ${a.lnaCurrent} mA · IF ${a.ifCurrent} mA`,
          ["rx:RF Frontend", "rxPower"],
        ),
        block(
          "sq",
          "Squelch",
          v.sq ? "OPEN" : "CLOSED",
          206,
          "rx",
          active(v.rx, v.sq, v.rxStandby),
          `${a.sqMode} · RSSI ${a.rssiThreshold} dBµV · S/N ${a.snThreshold} dB`,
        ),
        block(
          "audio",
          "AF / Line / VoIP",
          v.audio ? "AUDIO" : "MUTE",
          205,
          "rx",
          active(v.rx, v.audio, v.rxStandby),
          outputs,
        ),
        block(
          "listen",
          t("Loa / Tai nghe", "Speaker / Headset"),
          `${on(v.speaker)} / ${on(v.headset)}`,
          39,
          "rx",
          active(rxOk, v.speaker || v.headset),
          `${outputs} · ${a.speakerVolume}% / ${a.rxVolume}%`,
        ),
      ],
      edges: [
        active(ant && v.rx, v.signal, v.rxStandby),
        active(v.signal, true),
        active(v.sq && v.audio, true),
        active(v.speaker || v.headset, true),
      ],
    },
    {
      name: t("Phát", "Transmit"),
      blocks: [
        block(
          "mic",
          "Mic / Line / VoIP",
          String(v.keyed ? v.audioInput : a.audioSource),
          177,
          "tx",
          active(audioIn, v.txAudio),
          `Mic ${on(c.mic)} · REM2 ${on(c.rem && c.rem2)} · RTP ${on(v.rtp)}`,
        ),
        block(
          "modulator",
          "TX MOD",
          v.keyed ? `${v.modulation}%` : "AM",
          224,
          "tx",
          active(v.tx, v.txAudio, v.txStandby),
          `${a.keySource} · PTT ${on(v.keyed)} · ${a.rfDelay} ms`,
          ["tx:Modulator", "timeout", "stuck"],
        ),
        block(
          "pa",
          "PA",
          level(v.watts),
          223,
          "tx",
          txRf,
          `${a.txPower} dBm · ${v.txCurrent} A · ${a.temperature} °C`,
          ["tx:PA"],
        ),
        block(
          "txAnt",
          t("Anten phát", "TX antenna"),
          v.measuredSwr === null ? "SWR —" : `SWR ${v.measuredSwr.toFixed(1)}:1`,
          32,
          "tx",
          active(c.txAnt, v.keyed),
          `${a.sharedAntenna ? "TRx" : "TX"} · 50 Ω · ${level(v.watts)}`,
          ["highSwr"],
        ),
      ],
      edges: [
        active(audioIn && txOk, v.txAudio),
        txRf,
        active(txOk && c.txAnt, v.keyed),
      ],
    },
    {
      name: t("Nguồn", "Power"),
      blocks: [
        block(
          "power",
          "AC / DC",
          power,
          49,
          "psu",
          active(power !== "OFF", v.psu),
          acdc,
          ["ac", "dc"],
        ),
        block(
          "psu",
          String(a.psuModel),
          `${power} · ${v.volts.toFixed(1)} V`,
          47,
          "psu",
          active(v.psu, v.psu),
          `${acdc} · ${a.psuTemperature} °C`,
          ["psu:PSU"],
        ),
        block(
          "tx",
          "TA-7650",
          v.txBoot ? "BOOT" : on(v.tx),
          33,
          "tx",
          active(v.tx, v.tx),
          `DC OUTPUT → TX DC · ${v.txSource} · ${v.txCurrent} A`,
          ["txPowerLoss", "txAc"],
        ),
        block(
          "rxPower",
          "RA AC / DC",
          v.rxSource,
          42,
          "rx",
          active(v.rxSource !== "OFF", v.rx),
          `AC ${on(c.rxAc)} · DC ${on(c.rxDc)}`,
        ),
        block(
          "rx",
          "RA-7203",
          v.rxBoot ? "BOOT" : on(v.rx),
          17,
          "rx",
          active(v.rx, v.rx),
          `${t("Nguồn riêng", "Independent supply")} · ${v.rxSource} · ${v.rxCurrent} A`,
          ["rxPowerLoss", "rxAc", "rxPower"],
        ),
      ],
      edges: [
        active(v.psu, true),
        active(v.txSource !== "OFF", v.tx),
        null,
        active(v.rxSource !== "OFF", v.rx),
      ],
    },
    {
      name: t("Giám sát", "Management"),
      blocks: [
        block(
          "bus",
          "PSU REM1",
          on(v.psuBite),
          193,
          "psu",
          active(v.psuBite, true),
          `TX REM ↔ PSU REM1 · AddressOut1 ${a.addressOut1} · ${a.txBaud} bit/s`,
          ["psuBus"],
        ),
        block(
          "bite",
          "BITE",
          `${alarms.length} AL`,
          221,
          undefined,
          active(v.tx || v.rx),
          `TX / RX · Main → Bite system → Alarms`,
          [],
          true,
        ),
        block(
          "alarm",
          "LED AL",
          status,
          30,
          undefined,
          txAl || rxAl ? "alarm" : active(v.tx || v.rx),
          `BITE · ${status}`,
        ),
        block(
          "lan",
          "LAN 1 / LAN 2",
          `${on(v.lan1)} / ${on(v.lan2)}`,
          108,
          undefined,
          active(lan, true),
          network,
          ["lan1", "lan2"],
        ),
        block(
          "rcms",
          "RCMS / MDT",
          `${on(v.rcms)} / ${on(v.mdt)}`,
          151,
          undefined,
          active(v.rcms || v.mdt, true),
          management,
          ["rcms", "mdt"],
        ),
      ],
      edges: [
        active(v.psuBite, true),
        txAl || rxAl ? "alarm" : active(v.tx || v.rx),
        null,
        active(v.rcms || v.mdt, true),
      ],
    },
    {
      name: t("Ứng dụng", "Applications"),
      blocks: [
        block(
          "snmp",
          "SNMPv1",
          on(v.snmp),
          121,
          undefined,
          active(v.snmp, true),
          network,
        ),
        block(
          "rcmsEvent",
          "RCMS · Event",
          on(v.rcms),
          151,
          undefined,
          active(v.rcms, true),
          `BITE → RCMS · ${management}`,
          ["rcms"],
        ),
        block(
          "tcp",
          "TCP",
          on(v.tcp),
          125,
          undefined,
          active(v.tcp, true),
          network,
        ),
        block(
          "mdt",
          "MDT · Control",
          on(v.mdt),
          152,
          undefined,
          active(v.mdt, true),
          management,
          ["mdt"],
        ),
      ],
      edges: [active(v.rcms, true), null, active(v.mdt, true)],
    },
    {
      name: t("Thoại IP", "IP voice"),
      blocks: [
        block(
          "ip",
          "IP / LAN",
          `${on(v.txNet)} / ${on(v.rxNet)}`,
          108,
          undefined,
          active(lan, true),
          network,
          ["lan1", "lan2"],
        ),
        block(
          "sip",
          "SIP / RTP",
          v.sip.toUpperCase(),
          94,
          undefined,
          active(service, v.rtp),
          `${v.sessions}/${v.maxSessions} · RTP ${on(v.rtp)} · ${a.delayMs} ms`,
          ["sip", "txSipAlarm", "rxSipAlarm"],
        ),
        block(
          "rrc",
          "RRC / VCS",
          `RTP ${on(v.rtp)}`,
          145,
          undefined,
          active(v.rtp, v.voip || v.keyed),
          `ED-137C · VoIP ${on(v.voip)} · SCT ${on(v.sct)}`,
        ),
        block(
          "stream",
          "RTP",
          on(v.rtp),
          92,
          undefined,
          active(v.rtp, true),
          `SIP ${v.sip} · ${a.jitterMs} ms`,
        ),
        block(
          "rec",
          t("Ghi âm", "Recorder"),
          on(v.recorder),
          145,
          undefined,
          active(v.recorder, true),
          `ED-137C · REC ${on(v.recorder)}`,
        ),
      ],
      edges: [
        active(lan, service),
        active(v.rtp, true),
        null,
        active(v.recorder, true),
      ],
    },
    {
      name: t("Âm tần", "AF outputs"),
      blocks: [
        block(
          "afLine",
          "RX AF",
          on(rxOk && v.sq),
          204,
          "rx",
          active(rxOk && v.sq, true),
          outputs,
        ),
        block(
          "lineOut",
          "Line · REM2",
          on(v.line),
          79,
          "rx",
          active(
            rxOk &&
              c.rem2 &&
              c.rem &&
              c.link &&
              !!a.lineOut &&
              Number(a.lineVolume) > 0,
            v.line,
          ),
          `RX REM → TX RX · TX REM → PSU REM1 / PSU REM2 · ${a.lineVolume}%`,
        ),
        block(
          "afIp",
          "RX VoIP",
          on(v.voip),
          204,
          "rx",
          active(
            rxOk &&
              v.rxNet &&
              v.rtp &&
              !!a.voipOut &&
              Number(a.voipVolume) > 0 &&
              a.rxProtocol === "ED137",
            v.voip,
          ),
          outputs,
        ),
        block(
          "speakerIp",
          t("Bàn thoại", "Operator"),
          on(v.voip),
          146,
          undefined,
          active(v.rtp, v.voip),
          `RTP ${on(v.rtp)} · ${a.voipVolume}%`,
        ),
      ],
      edges: [active(v.line, true), null, active(v.voip, true)],
    },
    {
      name: t("Điều khiển", "Control"),
      blocks: [
        block(
          "link",
          "TX RX ↔ RX REM",
          on(c.link),
          76,
          undefined,
          active(c.link, true),
          `CAT 5e · TRxIP ${on(v.trxIP)}`,
          ["link"],
        ),
        block(
          "mute",
          "RX MUTE",
          on(v.muted),
          76,
          "rx",
          active(v.rx, v.muted),
          `TX ${on(v.keyed)} · TRxIP ${on(v.trxIP)}`,
        ),
        block(
          "gpio",
          "Alarm / Select",
          `${on(c.alarm)} / ${on(c.select)}`,
          71,
          undefined,
          active(gpio, v.relay),
          `ACU3 · TST · TX AUX1 ${on(v.txAux1)} · RX AUX1 ${on(v.rxAux1)} · TX AUX6 ${on(v.txAux6)}`,
          ["externalTx", "externalRx"],
        ),
        block(
          "backup",
          "Main / Standby",
          v.backup
            ? "BACKUP"
            : v.txStandby || v.rxStandby
              ? "STBY"
              : a.txMain || a.rxMain
                ? "MAIN"
                : "NORM",
          85,
          undefined,
          active(!!a.backupEnabled, v.backup),
          `TX ${v.txStandby ? "STBY" : on(v.tx)} · RX ${v.rxStandby ? "STBY" : on(v.rx)} · ${t("Dự phòng", "Backup")} ${on(!!a.backupEnabled)}`,
        ),
      ],
      edges: [
        active(c.link && rxOk && v.tx, v.muted),
        null,
        active(gpio && !!a.backupEnabled, v.backup),
      ],
    },
  ];
}
