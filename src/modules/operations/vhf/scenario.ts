import { hasControl, workstationName, validWorkstations, type Workstation } from "./workstations";
import {
  levels,
  connectors,
  faultIds,
  frequency,
  initial,
  params,
  replayEvents,
  snapshot,
  validValue,
} from "./engine";
import type { Event, Flags, State, Value, Values } from "./engine";

export type VhfBrief = {
  moduleId: "vhf";
  schemaVersion: 1;
  id: string;
  name: string;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  difficulty: "basic" | "intermediate" | "advanced";
  handover?: "standby";
  accessProfile?: "TST-A" | "TST-B";
  reference: string;
  values: Values;
  connections: Flags;
  faults: Flags;
  allowed: string[];
  allowedPanels?: readonly Workstation[];
};
export const stepKinds = [
  "set",
  "power",
  "recall",
  "store",
  "connect",
  "inspect",
  "ack",
  "press",
  "release",
  "timeout",
  "outage",
  "state",
] as const;
export type VhfStep = { kind: (typeof stepKinds)[number]; key: string; value: Value; max?: number };
export type VhfScenarioDefinition = VhfBrief & { steps: VhfStep[] };
export const step = (kind: VhfStep["kind"], key: string, value: Value = true): VhfStep => ({
  kind,
  key,
  value,
});
export const finalSignals = [
  "tx",
  "rx",
  "backup",
  "txStandby",
  "rxStandby",
  "audio",
  "sq",
  "rcms",
  "mdt",
  "sip",
  "low",
  "keyed",
  "timeout",
  "lan1",
  "lan2",
  "noTx",
] as const;
// Diagnostic IDs, not injector names. An offline unit cannot display its own power loss on the front panel.
export const alarmKeys = (kind: "inspect" | "ack") => [
  "pa", "modulator", "rxPower", "rxRf", "psu", "sip", "rcms", "stuck", "highSwr",
  "externalTx", "externalRx", "phase", "rxLo", "txLo", "txForced", "rxForced",
  "txSipAlarm", "rxSipAlarm", "timeout", "lan1", "lan2", "ac", "dc", "txAc", "rxAc",
  "psuBus", "link", "weak", "rxAnt", "mdt",
  ...(kind === "ack" ? ["txPowerLoss", "rxPowerLoss"] : []),
  "temperature", "txCurrent", "volts", "tx12V", "tx5V", "txMinus5V", "tx3V3", "txLoLevel",
  "rxTemperature", "rxCurrent", "rx12V", "rx5V", "rx3V3", "lnaCurrent", "ifCurrent", "rxLoLevel",
  "psuTemperature", "psuCurrent",
];
export const writable = () =>
  params.filter(
    (p) =>
      p.unit !== "system" &&
      p.key !== "rxLevel" &&
      p.key !== "txLevel" &&
      p.options?.length !== 1 &&
      !p.key.endsWith("Preset"),
  );
export const permissions = () => [
  ...writable().map((p) => p.key),
  ...connectors,
  "recall",
  "store",
  "power",
  "access",
];

export function record(x: unknown): x is Record<string, unknown> {
  return (
    typeof x === "object" && x !== null && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype
  );
}
function exact(x: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k));
}
function text(x: unknown, length: number): x is string {
  return typeof x === "string" && !!x.trim() && x.length <= length && !x.includes("\0");
}
function identifier(x: unknown): x is string {
  return typeof x === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
}
function flags(x: unknown, keys: string[]): x is Flags {
  return record(x) && Object.entries(x).every(([k, v]) => keys.includes(k) && typeof v === "boolean");
}
function settings(x: unknown): x is Values {
  return (
    record(x) && Object.entries(x).every(([k, v]) => params.some((p) => p.key === k && validValue(p, v)))
  );
}
const briefKeys = [
  "moduleId",
  "schemaVersion",
  "id",
  "name",
  "title",
  "titleEn",
  "description",
  "descriptionEn",
  "difficulty",
  "reference",
  "values",
  "connections",
  "faults",
  "allowed",
];
function keysFor(x: Record<string, unknown>) {
  return [...briefKeys, ...["accessProfile", "allowedPanels", "handover"].filter((key) => Object.hasOwn(x, key))];
}
function isBrief(x: Record<string, unknown>): x is Record<string, unknown> & VhfBrief {
  return (
    (!("handover" in x) || x.handover === "standby") &&
    (!("allowedPanels" in x) || validWorkstations(x.allowedPanels)) &&
    (!("accessProfile" in x) || x.accessProfile === "TST-A" || x.accessProfile === "TST-B") &&
    x.moduleId === "vhf" &&
    x.schemaVersion === 1 &&
    identifier(x.id) &&
    text(x.title, 180) &&
    x.title === x.name &&
    text(x.titleEn, 180) &&
    text(x.description, 2000) &&
    text(x.descriptionEn, 2000) &&
    text(x.reference, 240) &&
    (x.difficulty === "basic" || x.difficulty === "intermediate" || x.difficulty === "advanced") &&
    settings(x.values) &&
    flags(x.connections, connectors) &&
    flags(x.faults, faultIds) &&
    Array.isArray(x.allowed) &&
    x.allowed.length <= permissions().length &&
    new Set(x.allowed).size === x.allowed.length &&
    x.allowed.every((k: unknown) => typeof k === "string" && permissions().includes(k))
  );
}
export function parseVhfBrief(x: unknown): VhfBrief | null {
  return record(x) && exact(x, keysFor(x)) && isBrief(x) ? x : null;
}
export function scenarioBrief(def: VhfScenarioDefinition): VhfBrief {
  const {
    moduleId,
    schemaVersion,
    id,
    name,
    title,
    titleEn,
    description,
    descriptionEn,
    difficulty,
    reference,
    values,
    connections,
    faults,
    allowed,
  } = def;
  return {
    moduleId,
    schemaVersion,
    id,
    name,
    title,
    titleEn,
    description,
    descriptionEn,
    difficulty,
    reference,
    values,
    connections,
    faults,
    allowed,
    ...(def.handover ? { handover: def.handover } : {}),
    ...(def.allowedPanels ? { allowedPanels: [...def.allowedPanels] } : {}),
    ...(def.accessProfile ? { accessProfile: def.accessProfile } : {}),
  };
}
export function requiredPermission({ kind, key }: VhfStep) {
  if (kind === "outage") return "dc";
  if (kind === "connect" || kind === "set") return key;
  return kind === "power" || kind === "store" || kind === "recall" ? kind : null;
}
function isStep(x: unknown): x is VhfStep {
  if (
    !record(x) ||
    !text(x.key, 80) ||
    !exact(x, x.kind === "set" && "max" in x ? ["kind", "key", "value", "max"] : ["kind", "key", "value"])
  )
    return false;
  const { key, value, max } = x;
  switch (x.kind) {
    case "set":
      return writable().some(
        (p) =>
          p.key === key &&
          validValue(p, value) &&
          (!("max" in x) ||
            (typeof value === "number" &&
              typeof max === "number" &&
              validValue(p, max) &&
              max > value &&
              !key.endsWith("Frequency"))),
      );
    case "outage":
      return key === "dc" && value === false;
    case "connect":
      return connectors.includes(key) && typeof value === "boolean";
    case "power":
      return (key === "tx" || key === "rx") && typeof value === "boolean";
    case "recall":
    case "store":
      return (
        (key === "tx" || key === "rx") &&
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= 100
      );
    case "inspect":
    case "ack":
      return alarmKeys(x.kind).includes(key) && value === true;
    case "press":
    case "release":
      return (
        ((x.kind === "press" && key === "offline") || key === "front" || key === "rrc") && value === true
      );
    case "timeout":
      return key === "front" && value === true;
    case "state":
      return finalSignals.some((k) => k === key) && typeof value === "boolean";
    default:
      return false;
  }
}
// A rubric can be narrower than the protocol: BITE requires a front-panel
// inspection; a diagram click or a remote inspection cannot prove that step.
export function stepWorkstations(s: VhfStep, panels: readonly Workstation[]) {
  return panels.filter((id) => {
    switch (s.kind) {
      case "state": return true;
      case "inspect":
      case "timeout": return id === "rack";
      case "press":
      case "release": return s.key === "rrc" ? id === "rrc" || id === "vcs" : id === "rack";
      case "outage": return id === "rear";
      default: return hasControl(id, s.kind, s.key);
    }
  });
}

export function parseVhfScenarioDefinition(x: unknown): VhfScenarioDefinition | null {
  if (
    !record(x) ||
    !exact(x, [...keysFor(x), "steps"]) ||
    !isBrief(x) ||
    !Array.isArray(x.steps) ||
    x.steps.length < 1 ||
    x.steps.length > 32 ||
    !x.steps.every(isStep)
  )
    return null;
  const steps = x.steps;
  if (!steps.some((s) => s.kind !== "state" && s.kind !== "timeout")) return null;
  for (const s of steps) {
    if (x.allowedPanels && !stepWorkstations(s, x.allowedPanels).length) return null;
    if (x.allowedPanels && s.kind === "press" && s.key === "offline" &&
      ["lan1", "lan2"].some((key) => x.connections[key] !== false &&
        (!x.allowedPanels?.includes("rear") || !x.allowed.includes(key)))) return null;
    const permission = requiredPermission(s);
    if (permission && !x.allowed.includes(permission)) return null;
    const target = s.kind === "set" ? params.find((p) => p.key === s.key) : null;
    const unit = target?.unit ?? s.key;
    const level = target?.level ?? (s.kind === "store" ? 1 : 0);
    if (
      level > 0 &&
      levels.indexOf(String(x.values[unit + "Level"] ?? "SysOp")) < level &&
      (!x.allowed.includes("access") || (x.allowedPanels && !x.allowedPanels.includes("rack")))
    )
      return null;
    if (s.kind === "state" && steps.some((b) => b !== s && b.kind === s.kind && b.key === s.key)) return null;
  }
  return { ...x, steps };
}

// Public training combinations only; not credentials, never entered into a source or event.
export const simulationCodes = { "TST-A": "7001", "TST-B": "7002" };
export function startScenario(d: VhfBrief, runId: string): State {
  const state = initial({
    pin: d.accessProfile ? simulationCodes[d.accessProfile] : undefined,
    values: d.values,
    connections: d.connections,
    faults: d.faults,
    allowed: d.allowed,
    allowedPanels: d.allowedPanels,
    runId,
    scenarioId: d.id,
  });
  // Rev. 21 p.175: only a wired, eligible main can transfer. Anchor the
  // existing TST delay to the handover boundary, never advance other clocks
  // or inject a learner command. Unmarked v1 briefs keep their pending edge.
  if (d.handover) state.handover = d.handover;
  if (d.handover === "standby" && state.backupAt !== null) {
    const delay = state.backupAt;
    // The paired radio may already be relaying the same alarm (p.55).
    state.history = state.history.map((entry) => ({ ...entry, at: -delay }));
    state.backupAt = 0;
  }
  return state;
}

function exercise(
  id: string,
  title: string,
  titleEn: string,
  description: string,
  descriptionEn: string,
  reference: string,
  difficulty: VhfBrief["difficulty"],
  values: Values,
  steps: VhfStep[],
  connections: Flags = {},
  faults: Flags = {},
): VhfScenarioDefinition {
  return {
    moduleId: "vhf",
    schemaVersion: 1,
    id: `vhf-tst-${id}`,
    title,
    name: title,
    titleEn,
    description,
    descriptionEn,
    reference,
    difficulty,
    values,
    connections,
    faults,
    steps,
    allowed: Array.from(new Set(steps.flatMap((s) => requiredPermission(s) ?? []))),
  };
}
const localTest = [step("press", "front"), step("release", "front")];
export const samples: VhfScenarioDefinition[] = [
  exercise(
    "local",
    "Khai thác tại chỗ",
    "Local operation",
    "Khởi động TX, gọi CH 02 trên TX, bật SQ trên RX rồi thử PTT tại chỗ, kiểm tra tiếng hồi và nhả phím.",
    "Start TX, recall TX CH 02, enable RX squelch, then test local PTT and sidetone. Release PTT.",
    "§3.1, §3.3, §5.1, §11.2.2 · PDF 28–31, 39–40, 75, 167",
    "basic",
    { txOn: false, squelch: false, rxFrequency: 118025 },
    [step("power", "tx"), step("recall", "tx", 2), step("set", "squelch"), ...localTest],
  ),
  exercise(
    "channel",
    "Độ rộng kênh và bộ nhớ TX",
    "TX channel spacing and memory",
    "Từ kênh 25 kHz, đặt TX 118.005 MHz (8.33 kHz), lưu và gọi lại CH 100.",
    "Starting at 25 kHz spacing, tune TX to 118.005 MHz (8.33 kHz), store and recall CH 100.",
    "§11.1.1, §11.2.2 · PDF 164–165, 167",
    "basic",
    { txFrequency: 118000 },
    [step("set", "txFrequency", 118005), step("store", "tx", 100), step("recall", "tx", 100)],
  ),
  exercise(
    "squelch",
    "Có tín hiệu nhưng mất tiếng thu",
    "Signal present but no RX audio",
    "Máy thu có tín hiệu nhưng không nghe được thoại. Tìm nguyên nhân, khôi phục tiếng thu theo chuẩn TST và kiểm tra lại.",
    "The receiver detects a signal but no speech is heard. Identify the cause, restore audio to the TST standard and verify reception.",
    "§11.3.4.2 · PDF 206–207",
    "basic",
    { squelch: true, sqMode: "RSSI", rssi: 18, rssiThreshold: 35 },
    [{ ...step("set", "rssiThreshold", 8), max: 12 }, step("state", "audio")],
  ),
  exercise(
    "swr",
    "Phản xạ cao ở đường anten",
    "High antenna reflection",
    "Kiểm tra BITE ở máy phát, chủ động chọn công suất thấp và xác nhận cảnh báo. Không thử phát khi còn lỗi.",
    "Check transmitter BITE, select low power and acknowledge the alert. Do not transmit into the fault.",
    "§3.1, §11.2.4.1, §12.4 · PDF 30–31, 175, 222–223",
    "intermediate",
    { txLow: false },
    [
      step("inspect", "highSwr"),
      step("set", "txLow"),
      step("ack", "highSwr"),
      step("state", "low"),
      step("state", "noTx"),
    ],
    {},
    { highSwr: true },
  ),
  {
    ...exercise(
      "standby",
      "Chuyển sang máy dự phòng",
      "Standby takeover",
      "Máy chính báo AL. Khoanh vùng bằng BITE, xác nhận cảnh báo và kiểm tra máy dự phòng tiếp quản.",
      "The main TX shows AL. Locate the problem in BITE, acknowledge it and verify backup takeover.",
      "§11.2.4.1, §12.4 · PDF 175, 222–223",
      "advanced",
      { txMain: true, backupEnabled: true },
      [step("inspect", "pa"), step("ack", "pa"), step("state", "txStandby"), step("state", "backup")],
      { alarm: true, select: true },
      { pa: true },
    ),
    handover: "standby",
  },
  exercise(
    "supply",
    "Mất nguồn chính và dự phòng",
    "Main and backup supply loss",
    "PSU đang chạy DC. Mô phỏng mất nốt nguồn dự phòng rồi khôi phục AC trước DC. Đợi TX hoạt động trở lại.",
    "The PSU is on DC. Simulate backup loss, then restore AC before DC. Wait for TX to recover.",
    "§3.5 · PDF 47–48",
    "intermediate",
    {},
    [step("outage", "dc", false), step("connect", "ac"), step("connect", "dc"), step("state", "tx")],
    { ac: false, dc: true },
  ),
  exercise(
    "lan",
    "Mất điều khiển từ xa",
    "Remote control unavailable",
    "Thử PTT tại chỗ khi mất mạng. Khôi phục LAN1 rồi LAN2, kiểm tra RCMS và SIP.",
    "Test local PTT during network loss. Restore LAN1 then LAN2 and verify RCMS and SIP.",
    "§7.1, §9.5 · PDF 108, 151",
    "intermediate",
    {},
    [
      step("press", "offline"),
      step("release", "front"),
      step("connect", "lan1"),
      step("connect", "lan2"),
      step("state", "rcms"),
      step("state", "sip"),
    ],
    { lan1: false, lan2: false },
  ),
  exercise(
    "service",
    "Trả máy về khai thác",
    "Return to service",
    "Sau bảo dưỡng, REM đỏ trên TX và RX. Khôi phục điều khiển xa theo thứ tự TX, RX rồi thử PTT từ RRC.",
    "Both REM indicators are red after maintenance. Restore remote control on TX then RX and test RRC PTT.",
    "§11.2.4.1, §11.3.4.1 · PDF 176, 204",
    "intermediate",
    { txService: true, rxService: true },
    [
      step("set", "txService", false),
      step("set", "rxService", false),
      step("press", "rrc"),
      step("release", "rrc"),
      step("state", "sip"),
    ],
  ),
  exercise(
    "timeout",
    "PTT bị giữ quá lâu",
    "Stuck PTT and timeout",
    "Mô phỏng kẹt phím bằng cách giữ PTT tại chỗ tới khi ngắt phát. Khôi phục và thử lại một lần ngắn.",
    "Simulate a stuck key by holding local PTT until timeout. Recover and make a short second test.",
    "§11.2.4.2 · PDF 181",
    "advanced",
    { txTimeout: 5 },
    [
      step("press", "front"),
      step("timeout", "front"),
      step("release", "front"),
      ...localTest,
      step("state", "timeout", false),
    ],
  ),
  exercise(
    "mic",
    "Không phát được từ micro",
    "Local microphone cannot transmit",
    "Không phát được từ micro tại chỗ. Tìm nguyên nhân, khôi phục khả năng phát và kiểm tra tiếng hồi.",
    "The local microphone cannot transmit. Identify the cause, restore transmission and verify sidetone.",
    "§5.1, §11.2.4.2 · PDF 75, 177–179",
    "basic",
    { keySource: "Line", audioSource: "Line" },
    [step("set", "audioSource", "Mic"), step("set", "keySource", "Mic"), ...localTest],
  ),
];

export function makePayload({ runId, scenarioId, events, now }: State) {
  return { runId, scenarioId, events, now };
}

export function replayScenario(d: VhfBrief, payload: unknown, runId?: string): State | null {
  if (
    !record(payload) ||
    !exact(payload, ["runId", "scenarioId", "events", "now"]) ||
    payload.scenarioId !== d.id ||
    !identifier(payload.runId) ||
    (runId !== undefined && payload.runId !== runId) ||
    typeof payload.now !== "number" ||
    !Number.isSafeInteger(payload.now) ||
    payload.now < 0 ||
    !Array.isArray(payload.events) ||
    payload.events.some((e) => !record(e) || !record(e.command) || "pin" in e.command)
  )
    return null;
  return replayEvents(startScenario(d, payload.runId), payload.events, payload.now);
}

// The physical menu path stays in English in both languages, as on the rack.
export const equipment: Record<string, [string, string]> = {
  pa: ["Khuếch đại công suất TX", "TX power amplifier"],
  modulator: ["Điều chế TX", "TX modulator"],
  rxPower: ["Nguồn RX", "RX power"],
  rxRf: ["Cao tần RX", "RX RF frontend"],
  psu: ["Nguồn phát", "TX power supply"],
  sip: ["Lỗi SIP", "SIP failure"],
  txSipAlarm: ["TX · Không có phiên SIP", "TX · No SIP session"],
  rxSipAlarm: ["RX · Không có phiên SIP", "RX · No SIP session"],
  rcms: ["Mất RCMS", "RCMS failure"],
  stuck: ["Kẹt PTT", "Stuck PTT"],
  highSwr: ["SWR cao", "High SWR"],
  externalTx: ["Báo động ngoài TX", "TX external alarm"],
  externalRx: ["Báo động ngoài RX", "RX external alarm"],
  phase: ["Lệch pha RF", "RF phase error"],
  keepalive: ["Mất bản tin duy trì", "Keepalive loss"],
  rxLo: ["Dao động nội RX", "RX local oscillator"],
  txLo: ["Dao động nội TX", "TX local oscillator"],
  lowInput: ["Ép công suất thấp", "Low power input"],
  standbyTx: ["Ép dự phòng TX", "TX standby input"],
  standbyRx: ["Ép dự phòng RX", "RX standby input"],
  ac: ["Nguồn AC của PSU", "PSU AC input"],
  dc: ["Nguồn DC của PSU", "PSU DC input"],
  rxAc: ["Nguồn AC của RX", "RX AC input"],
  rxDc: ["Nguồn DC của RX", "RX DC input"],
  txDc: ["Nguồn DC của TX", "TX DC input"],
  txAnt: ["Anten phát", "TX antenna"],
  rxAnt: ["Anten thu", "RX antenna"],
  lan1: ["LAN 1", "LAN 1"],
  lan2: ["LAN 2", "LAN 2"],
  link: ["Cáp TX–RX", "TX–RX cable"],
  rem: ["TX REM ↔ PSU REM1", "TX REM ↔ PSU REM1"],
  rem2: ["PSU REM2 · Thoại xa", "PSU REM2 · Remote line"],
  aux: ["AUX", "AUX"],
  alarm: ["Rơ-le báo động", "Alarm relay"],
  select: ["Chọn máy", "Select"],
  mic: ["Micro", "Microphone"],
  headset: ["Tai nghe", "Headset"],
};
export function deviceName(key: string, lang: "vi" | "en") {
  return equipment[key]?.[lang === "vi" ? 0 : 1] ?? key;
}

export const signalLabels: Record<string, [string, string]> = {
  noTx: ["Không thử phát trong lượt này", "No transmission during this attempt"],
  tx: ["TX hoạt động", "TX running"],
  rx: ["RX hoạt động", "RX running"],
  backup: ["Dự phòng tiếp quản", "Backup takeover"],
  txStandby: ["TX dự bị", "TX standby"],
  rxStandby: ["RX dự bị", "RX standby"],
  audio: ["Âm thanh thu", "RX audio"],
  sq: ["Mở SQ", "Open squelch"],
  rcms: ["Kết nối RCMS", "RCMS online"],
  mdt: ["Kết nối MDT", "MDT online"],
  sip: ["Kết nối SIP", "SIP connected"],
  low: ["Công suất thấp", "Low power"],
  keyed: ["Đang phát", "Transmitting"],
  timeout: ["Ngắt do quá giờ", "PTT timeout"],
  lan1: ["LAN1", "LAN1"],
  lan2: ["LAN2", "LAN2"],
};
export function stepLabel(s: VhfStep, lang: "vi" | "en", panels?: readonly Workstation[]) {
  const usable = panels && stepWorkstations(s, panels);
  const location = usable?.map((id) => workstationName(id, lang)).join(" / ");
  const operator = location || "RRC";
  const prefix = location ? `${location} › ` : "";
  const vi = lang === "vi";
  const unit = s.key.toUpperCase();
  const on = s.value ? "ON" : "OFF";
  switch (s.kind) {
    case "set": {
      const p = params.find((x) => x.key === s.key);
      const band =
        s.key.endsWith("Frequency") && typeof s.value === "number" ? frequency(s.value)?.bandwidth : null;
      const target =
        typeof s.value === "boolean"
          ? on
          : `${s.value}${s.max === undefined ? "" : `–${s.max}`} ${p?.suffix ?? ""}`;
      const threshold = s.key === "rssiThreshold" || s.key === "snThreshold";
      const remote = usable && !usable.includes("rack");
      const menu = !remote ? `${p?.group} › ` : threshold ? (vi ? "Điều khiển › " : "Control › ") : "";
      return `${prefix}${vi ? "Đặt" : "Set"} ${p?.unit.toUpperCase()} › ${menu}${threshold ? "Squelch › " : ""}${p?.label}: ${target}${band ? ` (${band} kHz)` : ""}`;
    }
    case "power":
      return `${vi ? "Giữ" : "Hold"} ${unit} ON/OFF (2 s) → ${on}`;
    case "outage":
      return vi
        ? "Khi PSU đang chạy DC, rút DC INPUT ở mặt sau"
        : "With the PSU on DC, disconnect rear DC INPUT";
    case "connect":
      return `${s.value ? (vi ? "Cắm" : "Connect") : vi ? "Rút" : "Disconnect"} ${deviceName(s.key, lang)} · ${location || workstationName("rear", lang)}`;
    case "recall":
      return `${prefix}${unit} › ${vi ? "Gọi" : "Recall"} CH ${String(s.value).padStart(2, "0")}`;
    case "store":
      return `${prefix}${unit} › ${vi ? "Lưu" : "Store"} CH ${String(s.value).padStart(2, "0")}`;
    case "inspect":
      return `${vi ? "Mặt máy" : "Front panel"} › BITE › Alarms / Alerts › ${s.key === "highSwr" ? "PA · High SWR" : s.key === "pa" ? "PA · PA output power error" : s.key}`;
    case "ack":
      return `${usable?.includes("rack") && !usable.includes("rcms") ? `${workstationName("rack", lang)} · TST` : "RCMS"} › ${vi ? "Xác nhận" : "Acknowledge"}: ${deviceName(s.key, lang)}`;
    case "press":
      if (s.key === "offline" && panels)
        return vi ? "Khi cả hai LAN mất kết nối, nhấn PTT trên TX" : "With both LANs offline, press TX PTT";
      return s.key === "offline"
        ? vi
          ? "Ngắt cả hai LAN rồi nhấn PTT trên TX"
          : "Disconnect both LANs and press TX PTT"
        : s.key === "rrc"
          ? vi
            ? `Nhấn PTT trên ${operator}`
            : `Press ${operator} PTT`
          : vi
            ? "Nhấn PTT trên TX và kiểm tra tiếng hồi"
            : "Press TX PTT and check sidetone";
    case "release":
      return `${vi ? "Nhả" : "Release"} PTT · ${s.key === "front" ? "TX" : operator}`;
    case "timeout":
      return vi ? "Tiếp tục giữ PTT tới khi TX Timeout" : "Keep holding PTT until TX timeout";
    case "state":
      if (s.key === "noTx" && s.value)
        return vi
          ? "Không phát khi có lỗi SWR. Nếu đã phát, hãy làm lại."
          : "Do not transmit into high SWR. Restart if already keyed.";
      return `${vi ? "Kiểm tra" : "Verify"}: ${signalLabels[s.key]?.[vi ? 0 : 1]} · ${on}`;
  }
}

function within(s: VhfStep, v: Value | undefined) {
  return s.max === undefined
    ? v === s.value
    : typeof v === "number" && typeof s.value === "number" && v >= s.value && v <= s.max;
}
function pressInput(s: VhfStep, state: State, e: Event) {
  const source = s.key === "rrc" ? "rrc" : "front";
  if (!e.accepted || e.command.type !== "press" || e.command.source !== source) return false;
  if (state.held[source] !== e.at || state.expired[source]) return false;
  if (s.key !== "offline") return true;
  const view = snapshot(state);
  return !view.lan1 && !view.lan2;
}
function observed(s: VhfStep, state: State, e: Event) {
  const c = e.command;
  if (s.kind === "outage")
    return (
      e.accepted &&
      c.type === "connect" &&
      c.key === "dc" &&
      c.value === false &&
      e.before === true &&
      !state.connections.ac &&
      !snapshot(state).psu
    );
  if (!e.accepted || (s.kind !== c.type && s.kind !== "timeout")) return false;
  switch (s.kind) {
    case "set":
      return c.key === s.key && within(s, c.value) && within(s, state.values[s.key]) && e.before !== c.value;
    case "connect":
      return (
        c.key === s.key && c.value === s.value && e.before !== c.value && state.connections[s.key] === s.value
      );
    case "power":
      return c.unit === s.key && e.after === s.value;
    case "recall":
    case "store":
      return (!c.unit || c.unit === s.key) && c.value === s.value && c.key !== "clear";
    case "inspect":
      return c.source === "front" && c.key === s.key && snapshot(state).alarms.some((a) => a.id === s.key);
    case "ack":
      return c.key === s.key && snapshot(state).alarms.some((a) => a.id === s.key && a.ack);
    case "press": {
      const view = snapshot(state);
      // A competing key's RF cannot confirm this input.
      return (
        pressInput(s, state, e) &&
        Object.keys(state.held).length === 1 &&
        view.keyed &&
        (s.key === "rrc" || view.sidetone)
      );
    }
    case "release":
      return c.source === s.key && !snapshot(state).keyed;
    case "timeout":
      return (
        c.type === "tick" && e.reason === "timeout" && snapshot(state).timeout && state.expired.front === true
      );
  }
}
function finalMatch(s: VhfStep, state: State) {
  switch (s.kind) {
    case "set":
      return within(s, state.values[s.key]);
    case "connect":
      return state.connections[s.key] === s.value;
    case "power":
      return state.on[s.key === "tx" ? "tx" : "rx"] === s.value;
    case "recall":
    case "store":
      return (
        state.channels[s.key === "tx" ? "tx" : "rx"][Number(s.value) - 1] ===
        state.values[`${s.key}Frequency`]
      );
    case "release":
      return !snapshot(state).keyed && Object.keys(state.held).length === 0;
    case "state": {
      const view = snapshot(state);
      if (s.key === "noTx")
        return !state.events.some((e) => e.accepted && e.command.type === "press") === s.value;
      const signal = finalSignals.find((k) => k === s.key);
      return (
        signal &&
        signal !== "noTx" &&
        (signal === "sip" ? view.sip === "connected" : view[signal]) === s.value
      );
    }
    default:
      return true;
  }
}

/** Only consume accepted occurrences in order. A timer or final reading cannot itself prove a learner action. */
export function gradeScenario(d: VhfScenarioDefinition, state: State) {
  const actions = d.steps.filter((s) => s.kind !== "state");
  let cursor = 0;
  let pendingPress: Event | undefined;
  const positions = d.steps.map((s, i) =>
    s.kind === "state" ? -1 : d.steps.slice(0, i).filter((b) => b.kind !== "state").length,
  );
  const replay =
    state.scenarioId === d.id && identifier(state.runId)
      ? replayEvents(startScenario(d, state.runId), state.events, state.now, (after, e) => {
          // Rewriting a required channel invalidates its subsequent recall, even
          // when the caller changes it back before submitting the final snapshot.
          const c = e.command;
          if (e.accepted && c.type === "store") {
            const recall = actions
              .slice(0, cursor)
              .findIndex((a) => a.kind === "recall" && a.value === c.value && (!c.unit || a.key === c.unit));
            if (recall >= 0) cursor = recall;
          }
          // A timed out second test must be repeated briefly before credit.
          if (
            e.reason === "timeout" &&
            actions[cursor]?.kind === "release" &&
            actions[cursor - 1]?.kind === "press"
          )
            cursor--;
          // Rewind dependent proof as soon as a prerequisite stops holding.
          // Only the latest target per control applies; an authored change
          // to that same control supersedes it rather than breaking the chain.
          if (e.accepted) {
            const next = actions[cursor];
            const seen = new Set<string>();
            for (let i = cursor - 1; i >= 0; i--) {
              const a = actions[i];
              if (a.kind !== "set" && a.kind !== "connect" && a.kind !== "recall" && a.kind !== "power")
                continue;
              const id = `${a.kind}:${a.key}`;
              if (seen.has(id)) continue;
              seen.add(id);
              if (next?.kind === a.kind && next.key === a.key && observed(next, after, e)) continue;
              const changedChannel =
                a.kind === "recall" &&
                c.type === "recall" &&
                (!c.unit || c.unit === a.key) &&
                c.value !== a.value;
              if (changedChannel || !finalMatch(a, after)) cursor = i;
            }
          }
          const expected = actions[cursor];
          // A verified RF edge can confirm only a press accepted in order,
          // still held on that same input. A tick never starts a press.
          if (expected?.kind !== "press") pendingPress = undefined;
          else {
            if (pendingPress && !pressInput(expected, after, pendingPress)) pendingPress = undefined;
            if (pressInput(expected, after, e) && Number(after.values.rfDelay) > 0) pendingPress = e;
            if (
              pendingPress &&
              c.type === "tick" &&
              e.reason === "rf-delay" &&
              e.at === pendingPress.at + Number(after.values.rfDelay)
            ) {
              if (observed(expected, after, pendingPress)) cursor++;
              pendingPress = undefined;
              return;
            }
          }
          if (expected && observed(expected, after, e)) {
            pendingPress = undefined;
            cursor++;
          }
        })
      : null;
  const checks = d.steps.map((s, i) => {
    const last = !d.steps.slice(i + 1).some((next) => next.kind === s.kind && next.key === s.key);
    const proved = s.kind === "state" ? cursor === actions.length : positions[i] < cursor;
    const passed = Boolean(replay && proved && (!last || finalMatch(s, replay)));
    return { id: `vhf-${i + 1}-${s.kind}`, label: stepLabel(s, "vi", d.allowedPanels), labelEn: stepLabel(s, "en", d.allowedPanels), passed };
  });
  const total = checks.filter((c) => c.passed).length;
  return {
    solved: checks.length > 0 && total === checks.length,
    score: checks.length ? Math.round((total * 100) / checks.length) : 0,
    checks,
  };
}
