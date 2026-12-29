import type { Param, Unit, Value } from "./engine-types";
import { frequency } from "./engine-frequency";

export const levels = ["Restricted", "Operator", "Technician", "SysOp"];
export const connectors = [
  "ac",
  "dc",
  "rxAc",
  "rxDc",
  "txDc",
  "txAnt",
  "rxAnt",
  "lan1",
  "lan2",
  "link",
  "rem",
  "rem2",
  "aux",
  "alarm",
  "select",
  "mic",
  "headset",
];
export const faultIds = [
  "pa",
  "modulator",
  "rxPower",
  "rxRf",
  "psu",
  "sip",
  "rcms",
  "stuck",
  "highSwr",
  "externalTx",
  "externalRx",
  "phase",
  "keepalive",
  "rxLo",
  "txLo",
  "lowInput",
  "standbyTx",
  "standbyRx",
];
export const units: Unit[] = ["tx", "rx"];
export const params: Param[] = [];
const manual = "manual-backed",
  model = "training-model",
  stored = "stored-only";
type Fidelity = Param["fidelity"];
function group(unit: Param["unit"], group: string, level: number, base: Fidelity = manual) {
  function add(
    key: string,
    label: string,
    page: number,
    value: Value,
    extra: Partial<Param>,
    fidelity = base,
  ) {
    params.push({ unit, group, level, key, label, page, default: value, fidelity, ...extra });
  }
  return {
    flag: (key: string, label: string, page: number, value = false, f?: Fidelity) =>
      add(key, label, page, value, {}, f),
    num: (
      key: string,
      label: string,
      page: number,
      value: number,
      min: number,
      max: number,
      step = 1,
      suffix = "",
      f?: Fidelity,
    ) => add(key, label, page, value, { min, max, step, suffix }, f),
    select: (key: string, label: string, page: number, value: Value, options: Value[], f?: Fidelity) =>
      add(key, label, page, value, { options }, f),
    ip: (key: string, label: string, page: number, value: string, f: Fidelity = stored) =>
      add(key, label, page, value, {}, f),
  };
}
// Rev. 21 §§11.2 and 11.3: same menu families, independent level and NVRAM per unit.
const rates = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
const agc = ["Off", "X-fast", "Fast", "Normal", "Slow", "X-slow"];
for (const u of units) {
  const tx = u === "tx",
    local = tx ? 167 : 196,
    control = tx ? 175 : 203,
    iface = tx ? 185 : 211;
  group(u, "Access", 0).select(u + "Level", "Access control", tx ? 193 : 220, "SysOp", levels);
  group(u, "Local", 1).num(u + "Frequency", "Frequency", local, 118000, 118000, 136990, 5, "kHz");
  const panel = group(u, "Local", 0, model);
  panel.num(u + "Volume", "Headset", local, 50, 0, 100, 1, "%");
  panel.num(u + "Brightness", "Intensity", local, 80, 0, 100, 1, "%");
  const radio = group(u, "Radio control", 2);
  radio.flag(u + "Main", "Operation mode: Main", control);
  radio.select(u + "Modulation", "Modulation", control, "AM", ["AM"]);
  radio.flag(u + "Forced", "Alarm", control);
  radio.flag(u + "Standby", "Standby", control);
  radio.flag(u + "External", "External control", control);
  radio.flag(u + "Single", "Single channel mode", control + 1);
  radio.flag(u + "Service", "Service mode", control + 1);
  const config = group(u, tx ? "TX config" : "RX config", 3, stored);
  config.num(u + "Ref", "Calibrate / Ref oscillator", tx ? 183 : 208, 0, -512, 511);
  config.select(
    u + "Aux1",
    "IO / Aux #1",
    tx ? 183 : 209,
    "AlarmOut",
    ["AlarmOut", tx ? "KeyOut" : "Squelch Out", "Status", "GPO"],
    model,
  );
  config.select(
    u + "Preset",
    "Preset",
    tx ? 184 : 210,
    "No change",
    ["No change", "Save user settings", "Restore user settings", "Restore factory settings"],
    model,
  );
  const net = group(u, "Interface config", 3, stored);
  net.select(u + "Language", "Language", iface, "English", ["English"]);
  net.flag(u + "PullUp", "Alarm pin pull-up", iface, true, model);
  net.select(u + "Polarity", "Select polarity", iface, "Low", ["Low", "High"], model);
  net.flag(u + "AcAlarm", "Alarm on AC fail", iface, false, manual);
  net.select(u + "Baud", "RS485 / Bitrate", iface + 1, tx ? 9600 : 1200, rates, tx ? model : stored);
  net.num(u + "Address", "RS485 / Address", iface + 1, 1, 1, 255);
  net.select(u + "SerialBaud", "RS232 / Bitrate", iface + 1, 115200, rates);
  net.select(u + "SerialProtocol", "RS232 / Protocol", iface + 1, "Standard", ["Standard"]);
  net.ip(tx ? "ip1" : "rxIp1", "LAN / Address", iface + 1, tx ? "192.0.2.10" : "192.0.2.11", model);
  net.ip(tx ? "ip2" : "rxIp2", "LAN / Address 2", iface + 1, tx ? "198.51.100.10" : "198.51.100.11", model);
  net.ip(u + "Mask1", "LAN / Netmask", iface + 2, "255.255.0.0", model);
  net.ip(u + "Mask2", "LAN / Netmask 2", iface + 2, "255.255.0.0", model);
  net.ip(u + "Gateway", "LAN / Default gateway", iface + 2, "0.0.0.0");
  net.num(u + "Snmp", "LAN / SNMP port", iface + 2, 161, 1, 65535, 1, "", model);
  net.ip(u + "Trap", "LAN / SNMP trap IP", iface + 2, "239.0.0.1");
  net.num(u + "Tcp", "LAN / TCP port", iface + 3, 3008, 1, 65535, 1, "", model);
  net.flag(u + "Dhcp1", "LAN / DHCP 1", iface + 3);
  net.flag(u + "Dhcp2", "LAN / DHCP 2", iface + 3);
  net.ip(u + "TrxIP", "LAN / TRxIP", iface + 3, "0.0.0.0", model);
  net.ip(u + "RtpOut", "RTP / Out IP", iface + 4, "0.0.0.0");
  net.num(u + "RtpPort", "RTP / Out port", iface + 4, 3004, 1, 65535);
  net.num(u + "Frame", "RTP / Frame size", iface + 4, 20, 10, 100, 1, "ms", tx ? model : stored);
  net.select(u + "Codec", "RTP / Codec", iface + 4, "G711Alaw", ["G711Alaw", "G711uLaw", "PCM"]);
  net.num(u + "Sync", "RTP / Sync source", iface + 4, 0, 0, 65535);
  net.select(u + "Protocol", "VoIP protocol", iface + 4, "ED137", ["ED137", "RTP", "RTP ext"], model);
  net.num(u + "Rack", "Location / Number", iface + 5, 0, 0, 100);
  net.num(u + "Row", "Location / Row", iface + 5, 0, 0, 20);
  net.num(u + "Column", "Location / Column", iface + 5, 0, 0, 6);
  net.select(tx ? "secure" : "rxSecure", "Secure mode", tx ? 191 : 216, 0, [0, 1, 2, 3], manual);
}
const radio = group("tx", "Radio control", 2);
radio.num("lowPower", "Low power level", 175, 41, 30, 41, 1, "dBm");
radio.flag("txLow", "Force low power", 29, false, model);
const tx = group("tx", "TX config", 3);
tx.num("txPower", "AM / Output power", 177, 47, 30, 47, 0.1, "dBm");
tx.num("modulation", "AM / Modulation", 177, 85, 10, 95, 1, "%");
tx.select("audioSource", "Audio / Input source", 177, "Auto", [
  "Auto",
  "Mic",
  "Line",
  "Modgen",
  "VoIP",
  "IpTRx",
]);
tx.num("micSensitivity", "Audio / Mic sensitivity", 178, -21, -40, 0, 1, "dB", stored);
tx.num("lineSensitivity", "Audio / Line sensitivity", 178, -22, -40, 10, 1, "dBm", stored);
tx.flag("lineTermination", "Audio / 600 Ω", 178, true, stored);
tx.select(
  "lineMute",
  "Audio / Line mute (dBm)",
  178,
  "Off",
  ["Off", ...Array.from({ length: 31 }, (_, i) => i - 40)],
  stored,
);
tx.flag("monitorHead", "Monitor / Headphone", 178, true);
tx.flag("monitorLine", "Monitor / Line", 178, true);
tx.flag("monitorVoip", "Monitor / VoIP", 178, true, model);
tx.num("monitorLevel", "Audio / Monitor level", 178, 0, -80, 10, 1, "dBm", stored);
tx.select("vogad", "Audio / VOGAD", 179, "Normal", agc, stored);
tx.num("modgenHz", "Audio / Modgen frequency", 179, 1000, 100, 5000, 1, "Hz");
tx.num("lineHead", "Audio / Line to head", 179, 10, -10, 20, 1, "dB", stored);
tx.flag("micBias", "Audio / Mic bias", 179, false, stored);
tx.select(
  "keySource",
  "Keying / Source",
  179,
  "Mic + Txkey",
  ["Mic", "Line", "Txkey", "Txgnd", "Repeater", "Mic + Txkey"],
  model,
);
tx.num("txTimeout", "Keying / TX timeout", 181, 0, 0, 900, 5, "s");
tx.num("rfDelay", "Keying / RF delay", 181, 0, 0, 200, 1, "ms");
tx.num("delayedKey", "Repeater / Delayed key", 161, 0, 0, 30000, 1000, "ms", manual);
tx.select("loopBias", "Keying / Loop bias", 182, "Floating", ["Floating", "Ground", "+12V"], stored);
tx.select("priority", "Keying / Priority", 182, "Normal", [
  "Off",
  "Coupling",
  "Normal",
  "Priority",
  "Emergency",
]);
tx.select("txAux6", "IO / Aux #6", 184, "TXLOW", ["TXLOW", "AlarmOut", "KeyOut", "Status", "GPO"], model);
tx.num("sidetoneLevel", "Monitor / Sidetone", 178, 35, 0, 100, 1, "%", model);
const net = group("tx", "Interface config", 3, model);
net.flag("alarmOnSwr", "Alarm on SWR", 71, true);
for (const u of units) group(u, "Interface config", 3, model).flag(u + "SipAlarm", "Alarm on SIP", 71);
net.num("addressOut1", "RS485 / AddressOut1", 186, 101, 0, 254, 1, "", manual);
net.ip("rtpIn", "RTP / In IP", 189, "0.0.0.0");
net.num("rtpInPort", "RTP / In port", 189, 3003, 1, 65535, 1, "", stored);
net.num("jitterBuffer", "Jitter buffer (0 adaptive)", 190, 0, 0, 1000, 1, "ms");
net.flag("dualLan", "Dual MAC", 108, true);
net.flag("lan1Enabled", "LAN 1 enabled", 108, true);
net.flag("lan2Enabled", "LAN 2 enabled", 108, true);
net.flag("sipEnabled", "SIP enabled", 96, true);
net.num("maxSessions", "Max SIP connections", 96, 4, 1, 4, 1, "", manual);
net.flag("recorder", "Recorder stream", 92);
const local = group("rx", "Local", 0);
local.flag("squelch", "Squelch", 195, true);
local.num("speakerVolume", "Speaker", 195, 50, 0, 100, 1, "%", model);
group("rx", "Radio control", 2).flag("forceMute", "Force mute", 203);
const rx = group("rx", "RX config", 3);
rx.select("sqMode", "Squelch / Setup", 206, "OR", ["RSSI", "S/N", "OR", "AND"]);
rx.num("snThreshold", "S/N SQ level", 206, 12, 5, 20, 1, "dB");
rx.num("rssiThreshold", "RSSI SQ level", 207, 20, -5, 42, 1, "dBµV");
rx.flag("speakerOut", "Audio / Speaker", 204, true);
rx.flag("headphoneOut", "Audio / Headphone", 204, true);
rx.flag("lineOut", "Audio / Line out", 204, true);
rx.flag("voipOut", "Audio / VoIP", 204, true);
rx.num("lineLevel", "Audio / Line level", 204, -10, -40, 10, 0.5, "dBm", stored);
rx.num("lineVolume", "Audio / Line volume", 204, 50, 0, 100, 1, "%", model);
rx.num("voipVolume", "Audio / VoIP volume", 204, 50, 0, 100, 1, "%", model);
rx.select("rfAgc", "Audio / RF AGC", 204, "Normal", agc, stored);
rx.flag("afAgc", "Audio / AF AGC", 205);
rx.flag("muteOnTx", "Mute on transmit", 205, true, model);
rx.select("muteMode", "Mute mode", 205, "Normal", ["TRX", "Normal"], stored);
rx.select("muteLevel", "Audio mute level (dB)", 206, "No audio", [
  "No audio",
  0,
  -5,
  -10,
  -15,
  -20,
  -25,
  -30,
]);
rx.num("muteDelay", "Audio mute delay", 206, 100, 0, 250, 1, "ms");
for (const k of ["sqOut", "rxBusy"])
  rx.select(k, k === "sqOut" ? "SqOut output" : "RxBusy output", 208, "Closed when busy", [
    "Closed",
    "Open",
    "Closed when busy",
    "Open when busy",
  ]);
rx.num("rssiCalibration", "Calibrate / RSSI reading", 209, 0, -10, 10, 1, "dB", model);
const rxNet = group("rx", "Interface config", 3, stored);
rxNet.select("rxBus", "RS485 / Protocol", 212, "Legacy", ["Legacy", "Standard"]);
rxNet.num("trapInterval", "SNMP trap interval", 214, 5, 0, 60, 1, "s");
// TST inputs: ranges are exercise envelopes, not equipment limits.
const env = group("system", "Environment", 3, model);
env.select("psuModel", "PSU", 47, "PSU-7006", ["PSU-7006", "PSU-7007"]);
env.flag("txOn", "TX power switch", 28, true);
env.flag("rxOn", "RX power switch", 39, true);
rx.flag("disableSct", "Squelch / Disable SCT", 157, false, model);
env.flag("simultaneousCalls", "Simultaneous calls", 154);
env.flag("sharedAntenna", "Shared antenna", 75);
env.flag("backupEnabled", "Standby pair", 175);
env.num("sessionDemand", "Requested SIP sessions", 96, 1, 1, 8);
env.flag("sipAuth", "Authenticated VCS", 191);
env.num("delayMs", "Network delay", 92, 0, 0, 5000, 1, "ms");
env.num("jitterMs", "Network jitter", 90, 0, 0, 1000, 1, "ms");
env.num("rssi", "RSSI", 217, 25, -10, 110, 1, "dBµV");
env.num("sn", "S/N", 206, 18, 0, 50, 1, "dB");
env.num("sqHysteresis", "SQ hysteresis", 23, 3, 0, 4, 1, "dB");
env.num("swr", "SWR", 30, 1.2, 1, 100, 0.1, ":1");
env.num("dcVoltage", "DC in", 26, 28, 0, 48, 0.1, "V");
env.num("acVoltage", "AC in", 26, 230, 0, 300, 1, "V");
for (const [key, label, page] of [
  ["temperature", "PA", 192],
  ["rxTemperature", "Receiver", 218],
  ["psuTemperature", "PSU", 193],
] as const)
  env.num(key, label + " temperature", page, 25, -60, 120, 1, "°C");
env.num("txCurrent", "TX current", 192, 0.3, 0, 20, 0.1, "A");
env.num("rxCurrent", "RX current", 218, 0.2, 0, 2, 0.01, "A");
env.num("lnaCurrent", "LNA current", 218, 55, 0, 150, 1, "mA");
env.num("ifCurrent", "IF current", 218, 55, 0, 150, 1, "mA");
env.num("rxLoLevel", "RX LO level", 218, 18, -30, 30, 1, "dBm");
env.num("txLoLevel", "TX LO level", 192, 0, -30, 30, 1, "dBm");
for (const u of units)
  for (const [key, value] of [
    ["12V", 12],
    ["5V", 5],
    ["3V3", 3.3],
  ] as const)
    env.num(
      u + key,
      `${u.toUpperCase()} ${value}V`,
      u === "tx" ? 192 : key === "3V3" ? 219 : 218,
      value,
      0,
      20,
      0.01,
      "V",
    );
env.num("txMinus5V", "TX −5V", 192, -5, -10, 0, 0.01, "V");

export function validValue(p: Param, v: unknown): v is Value {
  if (p.options) return p.options.some((o) => o === v);
  if (typeof p.default === "boolean") return typeof v === "boolean";
  if (typeof p.default === "string") {
    if (typeof v !== "string" || v.length > 15) return false;
    const octets = v.split(".");
    if (octets.length !== 4 || !octets.every((n) => /^(0|[1-9]\d{0,2})$/.test(n) && Number(n) <= 255))
      return false;
    if (p.key.includes("Mask"))
      return /^1+0+$/.test(octets.map((n) => Number(n).toString(2).padStart(8, "0")).join(""));
    return true;
  }
  if (
    typeof v !== "number" ||
    !Number.isFinite(v) ||
    p.min === undefined ||
    p.max === undefined ||
    v < p.min ||
    v > p.max
  )
    return false;
  if (p.key.endsWith("Frequency")) return frequency(v) !== null;
  const ticks = (v - p.min) / (p.step ?? 1);
  return Math.abs(ticks - Math.round(ticks)) < 1e-8;
}
