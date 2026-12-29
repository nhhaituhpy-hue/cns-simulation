import {attached} from "./cables";
import type { Alarm, State, Snapshot, Unit } from "./engine-types";

// Rev. 21 tables 85 and 94; the narrower operating band raises an alert only.
// Neither the exercise dials nor the diagnostic readings are configuration values.
type Limit = [key: string, title: string, min: number, max: number, low: number, high: number, page: number];
const txLimits: Limit[] = [
  ["temperature", "PA temperature", -55, 85, 0, 55, 192],
  ["txCurrent", "PA current", 0, 12, 0, 9, 192],
  ["volts", "TX supply 28 V", 20, 30, 24, 29, 192],
  ["tx12V", "TX 12 V", 11, 12.8, 10, 14, 192],
  ["tx5V", "TX 5 V", 4.3, 5.6, 4.6, 5.4, 192],
  ["txMinus5V", "TX −5 V", -6.2, -4, -5.65, -4.55, 192],
  ["tx3V3", "TX 3.3 V", 2.9, 3.6, 3, 3.5, 192],
  ["txLoLevel", "TX LO level", -19, 12, -20, 11, 192],
];
const rxLimits: Limit[] = [
  ["rxTemperature", "RX temperature", -30, 85, -20, 80, 218],
  ["rxCurrent", "RX DC current", 0.1, 0.45, 0.1, 0.4, 218],
  ["rx12V", "RX 12 V", 9.5, 14.5, 10, 14, 218],
  ["rx5V", "RX 5 V", 4.3, 5.6, 4.6, 5.4, 218],
  ["rx3V3", "RX 3.3 V", 2.8, 3.6, 2.9, 3.5, 219],
  ["lnaCurrent", "LNA current", 20, 90, 30, 88, 218],
  ["ifCurrent", "IF current", 20, 90, 30, 88, 218],
  ["rxLoLevel", "RX LO level", 15, Infinity, 15, Infinity, 218],
];
type AlarmInput = Pick<
  Snapshot,
  | "tx"
  | "rx"
  | "psu"
  | "txSource"
  | "rxSource"
  | "volts"
  | "swr"
  | "psuBite"
  | "lan1"
  | "lan2"
  | "sip"
  | "timeout"
  | "rcms"
  | "mdt"
  | "txCurrent"
  | "rxCurrent"
  | "linked"
>;
export function diagnostics(s: State, b: AlarmInput) {
  const { values: v, connections: c, faults: f } = s;
  const alarms: Alarm[] = [];
  function add(
    id: string,
    unit: Alarm["unit"],
    module: string,
    title: string,
    page: number,
    cause: string,
    action: string,
    severity: Alarm["severity"] = "alarm",
  ) {
    alarms.push({ id, unit, module, title, page, cause, action, severity, ack: s.ack.includes(id) });
  }
  function limits(unit: Alarm["unit"], entries: Limit[]) {
    for (const [key, title, min, max, lo, hi, page] of entries) {
      const val =
        key === "volts"
          ? b.volts
          : key === "txCurrent" || key === "psuCurrent"
            ? b.txCurrent
            : key === "rxCurrent"
              ? b.rxCurrent
              : Number(v[key]);
      const critical = val < min || val > max;
      if (!critical && val >= lo && val <= hi) continue;
      const rf = key === "lnaCurrent" || key === "ifCurrent" || key === "rxLoLevel";
      const moduleName =
        unit === "psu"
          ? "PSU"
          : unit === "tx"
            ? key === "txLoLevel"
              ? "Modulator"
              : "PA"
            : rf
              ? "RF Frontend"
              : "Power";
      const heat = title.includes("temperature");
      add(
        key,
        unit,
        moduleName,
        title,
        page,
        heat
          ? "Ambient temperature or fan"
          : rf
            ? "RF frontend or oscillator"
            : key.includes("LoLevel")
              ? "Synthesizer or VCO"
              : "Supply, regulator or load",
        heat
          ? "Check ventilation and ambient temperature"
          : `Check ${moduleName} readings and isolate the affected unit`,
        critical ? "alarm" : "alert",
      );
    }
  }
  if (b.tx) {
    if (f.pa)
      add(
        "pa",
        "tx",
        "PA",
        "PA output power error",
        223,
        "Power amplifier failure",
        "Check output deviation (±3 dB); isolate TX / PA",
      );
    if (f.phase)
      add("phase", "tx", "PA", "RF phase tune error", 223, "PA or modulator mismatch", "Isolate TX");
    if (b.swr > 3)
      add(
        "highSwr",
        "tx",
        "PA",
        "High SWR",
        223,
        "Antenna or feeder mismatch",
        "Check antenna, connectors and cable",
        v.alarmOnSwr ? "alarm" : "alert",
      );
    if (f.modulator || f.txLo)
      add(
        f.modulator ? "modulator" : "txLo",
        "tx",
        "Modulator",
        "TX LO unlocked",
        224,
        "VCO or reference fault",
        "Isolate transmitter for service",
      );
    if (f.stuck)
      add("stuck", "tx", "Keying", "PTT stuck", 65, "Key input held", "Release the key input", "alert");
    if (b.timeout)
      add(
        "timeout",
        "tx",
        "Keying",
        "TX timeout",
        181,
        "PTT duration exceeded",
        "Release affected source before re-keying",
        "alert",
      );
    if (v.txAcAlarm && b.psuBite && v.psuModel === "PSU-7006" && b.txSource === "DC")
      add("txAc", "tx", "Power", "TX AC fail", 185, "PSU on battery", "Restore AC");
    limits("tx", txLimits);
  }
  if (b.rx) {
    if (f.rxPower)
      add(
        "rxPower",
        "rx",
        "Power",
        "RX power module",
        225,
        "Supply regulator failure",
        "Check regulated rails and current",
      );
    if (f.rxRf || f.rxLo)
      add(
        f.rxRf ? "rxRf" : "rxLo",
        "rx",
        "RF Frontend",
        "RX LO unlocked",
        226,
        "Synthesizer or VCO",
        "Check RF frontend and receiver",
      );
    if (v.rxAcAlarm && b.rxSource === "DC")
      add("rxAc", "rx", "Power", "RX AC fail", 211, "Receiver on battery", "Restore receiver AC");
    if (!c.rxAnt)
      add(
        "rxAnt",
        "rx",
        "RF Frontend",
        "RX antenna disconnected",
        42,
        "No RF path",
        "Check antenna feed",
        "alert",
      );
    else if (Number(v.rssi) < -5 || Number(v.sn) < 5)
      add(
        "weak",
        "rx",
        "Squelch",
        "Weak signal or low S/N",
        206,
        "RF or S/N below SQ setting range",
        "Compare RSSI and S/N with both thresholds",
        "alert",
      );
    limits("rx", rxLimits);
  }
  for (const u of ["tx", "rx"] as const) {
    const page = u === "tx" ? 224 : 226;
    const ext = u === "tx" ? "externalTx" : "externalRx";
    if (b[u] && v[u + "SipAlarm"] && (b.sip === "failed" || b.sip === "disconnected"))
      add(
        u + "SipAlarm",
        u,
        "VoIP",
        "No SIP session",
        71,
        "No active VCS connection",
        "Check LAN and SIP configuration",
      );
    if (b[u] && v[u + "Forced"])
      add(u + "Forced", u, "Control", "Forced alarm", page, "Test mode", "Revert forced alarm");
    if (b[u] && c.alarm && f[ext])
      add(
        ext,
        u,
        "Control",
        "External alarm",
        page,
        "IN_ALARM active",
        "Check co-located equipment and alarm cable",
      );
    if (!b[u])
      add(
        u + "PowerLoss",
        u,
        "Power",
        u.toUpperCase() + " offline",
        70,
        "Power switch or supply",
        "Check source, cable and power switch",
      );
  }
  // §4.6.1: relay a native unit fault exactly once; never echo external alarms.
  if (b.linked) {
    for (const unit of ["tx", "rx"] as const) {
      const target = unit === "tx" ? "rx" : "tx";
      const id = target === "tx" ? "externalTx" : "externalRx";
      if (
        b[target] &&
        !alarms.some((a) => a.id === id) &&
        alarms.some((a) => a.unit === unit && a.severity === "alarm" && !a.id.startsWith("external"))
      )
        add(
          id,
          target,
          "Control",
          "External alarm",
          55,
          unit.toUpperCase() + " alarm via TRX",
          "Inspect paired radio before resetting",
        );
    }
  }
  if (!b.psu)
    add(
      "psu",
      "psu",
      "PSU",
      "No PSU output",
      47,
      f.psu ? "PSU failure" : "No valid input",
      "Check AC and DC supplies and PSU",
    );
  if (!c.ac || Number(v.acVoltage) < 85 || Number(v.acVoltage) > 264)
    add(
      "ac",
      "psu",
      "PSU",
      "AC unavailable",
      26,
      "AC missing or outside range",
      "Inspect AC source",
      "alert",
    );
  if (!c.dc || Number(v.dcVoltage) < 19 || Number(v.dcVoltage) > 30)
    add(
      "dc",
      "psu",
      "PSU",
      "DC unavailable or outside limits",
      193,
      "Battery or input voltage",
      "Check DC backup",
      "alert",
    );
  if (b.psu)
    limits("psu", [
      ["psuTemperature", "PSU temperature", -55, 85, -20, 55, 193],
      ["psuCurrent", "PSU current", 0, 15, 0, 9, 193],
    ]);
  if (b.tx && !b.psuBite)
    add(
      "psuBus",
      "system",
      "RS485",
      "PSU status unavailable",
      193,
      "REM or RS485 mismatch",
      "Check REM1, address 101 and 9600 bit/s",
      "alert",
    );
  if (!c.link)
    add(
      "link",
      "system",
      "TRX",
      "Transceiver cable absent",
      58,
      "No local busy signal",
      "Check TX–RX cable or TRxIP",
      "alert",
    );
  if (b.tx || b.rx) {
    for (const key of ["lan1", "lan2"] as const)
      if (!b[key] && (key === "lan1" || v.dualLan))
        add(
          key,
          "system",
          "LAN",
          key.toUpperCase() + " unavailable",
          108,
          "Cable or IP profile",
          "Check physical link and subnet",
          "alert",
        );
    if (!b.rcms)
      add(
        "rcms",
        "system",
        "Management",
        "RCMS offline",
        191,
        f.rcms ? "Management path fault" : v.secure ? "Secure mode blocks SNMPv1" : "No SNMP path",
        "Check management policy and network",
        "alert",
      );
    if (!b.mdt)
      add(
        "mdt",
        "system",
        "Management",
        "MDT offline",
        191,
        v.secure ? "Secure mode blocks TCP" : "No TCP path",
        "Check TCP policy and LAN",
        "alert",
      );
    if (b.sip === "failed" || b.sip === "disconnected")
      add(
        "sip",
        "system",
        "VoIP",
        "SIP " + b.sip,
        96,
        v.secure === 3 && !v.sipAuth ? "SIP authentication required" : "No session",
        "Check SIP, LAN and secure mode",
        "alert",
      );
  }
  return alarms;
}
export function standby(s: State, alarms: Alarm[], u: Unit) {
  const v = s.values;
  return Boolean(
    v[u + "Standby"] ||
    (s.connections.select &&
      attached(s,"aux",u) &&
      (s.faults[u === "tx" ? "standbyTx" : "standbyRx"] || v[u + "Polarity"] === "High")) ||
    (v[u + "Main"] && alarms.some((a) => a.unit === u && a.severity === "alarm")),
  );
}
