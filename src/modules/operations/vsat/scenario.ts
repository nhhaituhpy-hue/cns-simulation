import { replayLegacyAlarm } from "./engine-control";
import { controlled, owner, snapshot, transition, type Command, type Event, type State } from "./engine";
import { portBanks } from "./rack-ports";
import {
  bootMs,
  lpodMuteState,
  correctionMs,
  maxCorrections,
  catalog,
  devices,
  params,
  faultIds,
  initial,
  validValue,
} from "./engine";
import type { Chain, Flags, Values, Value } from "./engine";

export type VsatBrief = {
  schemaVersion: 1;
  moduleId: "vsat";
  id: string;
  name: string;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  difficulty: "basic" | "intermediate" | "advanced";
  chain: Chain;
  values: Values;
  connections: Flags;
  faults: Flags;
  allowed: string[];
  timeLimitSeconds: number;
};
export type Step = {
  kind: "inspect" | "set" | "connect" | "save" | "switch" | "reboot" | "restore";
  key: string;
  value: Value;
};
export type Targets = {
  service: boolean;
  tx: boolean;
  rx: boolean;
  maxAlarms: number;
  maxLoss: number;
  minThroughput: number;
  minMargin: number;
  burst: boolean;
  backup: "cdm" | "buc" | "cel" | "either";
};
export type VsatScenarioDefinition = VsatBrief & { reference: string; steps: Step[]; targets: Targets };
export function record(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && Object.getPrototypeOf(x) === Object.prototype;
}
function exact(x: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k));
}
function text(x: unknown, max: number): x is string {
  return typeof x === "string" && !!x.trim() && x.length <= max && !x.includes("\0");
}
function id(x: unknown): x is string {
  return typeof x === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x);
}
function integer(x: unknown, low: number, high: number): x is number {
  return typeof x === "number" && Number.isSafeInteger(x) && x >= low && x <= high;
}
const publicKeys = [
  "schemaVersion",
  "moduleId",
  "id",
  "name",
  "title",
  "titleEn",
  "description",
  "descriptionEn",
  "difficulty",
  "chain",
  "values",
  "connections",
  "faults",
  "allowed",
  "timeLimitSeconds",
] as const;
export function scenarioBrief(d: VsatScenarioDefinition): VsatBrief {
  const {
    schemaVersion,
    moduleId,
    id,
    name,
    title,
    titleEn,
    description,
    descriptionEn,
    difficulty,
    chain,
    values,
    connections,
    faults,
    allowed,
    timeLimitSeconds,
  } = d;
  return {
    schemaVersion,
    moduleId,
    id,
    name,
    title,
    titleEn,
    description,
    descriptionEn,
    difficulty,
    chain,
    values,
    connections,
    faults,
    allowed,
    timeLimitSeconds,
  };
}
function brief(x: Record<string, unknown>): x is VsatBrief & Record<string, unknown> {
  return (
    x.schemaVersion === 1 &&
    x.moduleId === "vsat" &&
    id(x.id) &&
    x.title === x.name &&
    text(x.title, 180) &&
    text(x.titleEn, 180) &&
    text(x.description, 2000) &&
    text(x.descriptionEn, 2000) &&
    (x.difficulty === "basic" || x.difficulty === "intermediate" || x.difficulty === "advanced") &&
    (x.chain === "scpc" || x.chain === "tdma") &&
    integer(x.timeLimitSeconds, 5, 14400) &&
    Array.isArray(x.allowed) &&
    x.allowed.length <= permissions(x.chain).length &&
    new Set(x.allowed).size === x.allowed.length &&
    x.allowed.every(
      (k: unknown) => typeof k === "string" && permissions(x.chain as Chain).includes(k),
    ) &&
    record(x.values) &&
    Object.entries(x.values).every(
      ([k, v]) => applies(catalog.get(k)?.unit ?? "", x.chain as Chain) && validValue(k, v),
    ) &&
    flags(x.connections, choices("connect", x.chain)) &&
    flags(x.faults, faultIds)
  );
}
export function parseVsatBrief(x: unknown): VsatBrief | null {
  return record(x) && exact(x, publicKeys) && brief(x) ? x : null;
}
export const defaults: Targets = {
  service: true,
  rx: true,
  tx: true,
  maxAlarms: 0,
  maxLoss: 1,
  minThroughput: 1,
  minMargin: 0,
  burst: false,
  backup: "either",
};
const set = (key: string, value: Value): Step => ({ kind: "set", key, value });
const inspect = (key: string): Step => ({ kind: "inspect", key, value: true });
export function permission(step: Step) {
  return step.kind === "inspect"
    ? null
    : step.kind === "set" || step.kind === "connect"
      ? step.key
      : step.kind;
}
function sample(
  slug: string,
  chain: Chain,
  difficulty: VsatBrief["difficulty"],
  title: string,
  titleEn: string,
  description: string,
  descriptionEn: string,
  reference: string,
  values: Values,
  steps: Step[],
  options: { connections?: Flags; faults?: Flags; targets?: Partial<Targets> } = {},
): VsatScenarioDefinition {
  return {
    schemaVersion: 1,
    moduleId: "vsat",
    id: `vsat-tst-${slug}`,
    name: title,
    title,
    titleEn,
    description,
    descriptionEn,
    reference,
    chain,
    difficulty,
    timeLimitSeconds: 600,
    values,
    connections: options.connections ?? {},
    faults: options.faults ?? {},
    steps,
    allowed: [...new Set(steps.map(permission).filter((k): k is string => k !== null))],
    targets: { ...defaults, ...options.targets },
  };
}
export const samples: VsatScenarioDefinition[] = [
  sample(
    "carrier",
    "scpc",
    "basic",
    "Đưa tuyến SCPC vào hoạt động",
    "Commission an SCPC circuit",
    "Cấu hình CDM cho tuyến TST: kiểm tra modem, đặt TX 1200 rồi RX 1400 MHz khi tắt sóng mang. Chỉ bật phát khi cấu hình xong. Kiểm tra dịch vụ.",
    "Commission the TST modem: inspect it, set TX 1200 then RX 1400 MHz with carrier off. Only enable transmission after setup. Check service.",
    "CDM §6.3.2.3.5 / §6.3.2.4.5 · PDF 120, 129",
    { carrier: false, txFreq: 1210, rxFreq: 1410 },
    [inspect("cdm"), set("txFreq", 1200), set("rxFreq", 1400), set("carrier", true), inspect("service")],
  ),
  sample(
    "rain",
    "scpc",
    "intermediate",
    "Suy hao khi mưa",
    "Rain fade",
    "Eb/No giảm. Đánh giá thời tiết, thử AUPC trong mô phỏng đã cho phép rồi kiểm tra dự trữ tuyến trên CDM.",
    "Eb/No is falling. Assess weather, test AUPC in the authorised simulation and verify link margin at the CDM.",
    "CDM §6.3.3.6 / App. E · PDF 148, 495–497",
    { rain: 6 },
    [inspect("weather"), set("aupc", true), inspect("cdm")],
    { targets: { minMargin: 2, maxAlarms: 0 } },
  ),
  sample(
    "pointing",
    "tdma",
    "intermediate",
    "Căn chỉnh anten theo C/N",
    "Pointing by C/N",
    "Đo C/N tại anten, chỉnh phương vị theo chuẩn TST 180° rồi kiểm tra lại tại anten.",
    "Inspect antenna C/N, align to the TST azimuth of 180° and inspect the antenna again.",
    "CEL TDM/TDMA §5 · PDF 28–30",
    { azimuth: 184 },
    [inspect("antenna"), set("azimuth", 180), inspect("antenna")],
  ),
  sample(
    "hot",
    "scpc",
    "advanced",
    "Cô lập nhánh phát quá nhiệt",
    "Isolate an overheating uplink",
    "TX dừng. Kiểm tra BUC, đặt MUTE để cô lập và kiểm tra CDM phía thu. Không gỡ bảo vệ; giữ cảnh báo để xử lý kỹ thuật.",
    "TX stopped. Inspect BUC, isolate with MUTE and verify reception at CDM. Leave protection engaged and report the active alarm.",
    "LPOD §4.5.4.4.6 · PDF 95–99",
    {},
    [inspect("buc"), set("mute", true), inspect("cdm")],
    {
      faults: { bucHot: true },
      targets: {
        tx: false,
        service: false,
        maxAlarms: 2,
        maxLoss: 100,
        minThroughput: 0,
        minMargin: -100,
      },
    },
  ),
  sample(
    "lnb",
    "scpc",
    "basic",
    "Mất tín hiệu đường thu",
    "Downlink signal loss",
    "Tuyến SCPC mất khóa thu. Khoanh vùng nguyên nhân, khôi phục đường thu và xác nhận đã khóa lại.",
    "The SCPC downlink has lost receive lock. Isolate the cause, restore reception and verify lock.",
    "CDM §10.3.1.1.2.2.1 / §10.3.1.2.2 · PDF 409, 412",
    { lnbPower: false },
    [inspect("lnb"), set("lnbPower", true), inspect("cdm")],
  ),
  sample(
    "e1",
    "scpc",
    "intermediate",
    "Mất dịch vụ E1",
    "E1 service interruption",
    "Dịch vụ E1 bị gián đoạn trên tuyến SCPC. Khoanh vùng sự cố, khôi phục và kiểm tra lại dịch vụ.",
    "E1 service is interrupted on the SCPC circuit. Isolate the faults, restore service and verify operation.",
    "MP4100 · TS Assignment · PDF 328–333",
    { crossConnect: false },
    [
      inspect("mp"),
      { kind: "connect", key: "e1", value: true },
      set("crossConnect", true),
      inspect("service"),
    ],
    { connections: { e1: false } },
  ),
  sample(
    "sync",
    "tdma",
    "intermediate",
    "Mất đồng bộ TDMA",
    "TDMA sync loss",
    "Trạm TDMA mất đồng bộ. Xác định nguyên nhân, khôi phục theo cấu hình mạng TST và kiểm tra liên lạc với hub.",
    "The TDMA terminal is out of sync. Diagnose the loss, restore the TST network configuration and verify communication with the hub.",
    "CEL TDM/TDMA §2.3 · PDF 14–16",
    { profile: "Mesh", tdmaSync: false },
    [inspect("cel"), set("profile", "Star"), set("tdmaSync", true), inspect("hub")],
    { targets: { burst: true } },
  ),
  sample(
    "qos",
    "tdma",
    "advanced",
    "Nghẽn lưu lượng ưu tiên",
    "Priority traffic congestion",
    "Lưu lượng ưu tiên bị nghẽn. Khoanh vùng nguyên nhân, khôi phục dịch vụ theo chuẩn TST và kiểm tra hàng đợi.",
    "Priority traffic is congested. Identify the cause, restore service to the TST standard and verify the queue.",
    "CEL TDM/TDMA §2.4 · PDF 16–18 · QoS: TST",
    { routing: false, vlan: 101, mir: 512 },
    [inspect("cel"), set("routing", true), set("vlan", 100), set("mir", 2048), inspect("lan")],
    { targets: { minThroughput: 1000, burst: true } },
  ),
  sample(
    "snmp",
    "scpc",
    "basic",
    "Cảnh báo quản lý RADview",
    "RADview management alarm",
    "Đối chiếu NMS, trạng thái MP4100 tại chỗ rồi dịch vụ để phân biệt mất quản lý với mất tải. Không ngắt đường truyền.",
    "Compare NMS, local MP4100 status and service in that order to distinguish management loss from a payload outage. Do not interrupt the circuit.",
    "RADview EMS · Table 3-17 · PDF 153",
    {},
    [inspect("nms"), inspect("mp"), inspect("service")],
    { faults: { snmp: true }, targets: { maxAlarms: 1 } },
  ),
  sample(
    "backup",
    "scpc",
    "advanced",
    "Chuyển dự phòng modem",
    "Transfer to standby modem",
    "Kiểm tra CDM trước khi chuyển sang dự phòng, sau đó kiểm tra dịch vụ trên tuyến mới.",
    "Inspect CDM before transferring to standby, then verify service on the new path.",
    "CDM §N.3 · PDF 572–573 · TST",
    {},
    [inspect("cdm"), { kind: "switch", key: "cdm", value: true }, inspect("service")],
    { targets: { backup: "cdm" } },
  ),
  sample(
    "star",
    "tdma",
    "advanced",
    "Khởi tạo trạm Star",
    "Commission a Star terminal",
    "Kiểm tra CEL, cấu hình Star, outroute 1500 MHz, đồng bộ rồi mới mở bộ điều chế. Xác minh lưu lượng burst tại hub.",
    "Inspect CEL, configure Star, 1500 MHz outroute and sync before enabling modulation. Verify burst traffic at the hub.",
    "CEL TDM/TDMA §2.3 · PDF 14–16",
    { profile: "Mesh", outroute: 1510, tdmaSync: false, modulator: false },
    [
      inspect("cel"),
      set("profile", "Star"),
      set("outroute", 1500),
      set("tdmaSync", true),
      set("modulator", true),
      inspect("hub"),
    ],
    { targets: { burst: true } },
  ),
  sample(
    "power",
    "tdma",
    "intermediate",
    "Khôi phục sau mất nguồn",
    "Recover after power loss",
    "Kiểm tra CEL. Cấp lại nguồn, chờ khởi động. Sửa định tuyến, lưu cấu hình rồi kiểm tra dịch vụ.",
    "Inspect CEL. Reconnect its supply and wait for boot. Restore routing, save the configuration and check service.",
    "CEL-230 §2.2.4 · PDF 13 · TST",
    { routing: false },
    [
      inspect("cel"),
      { kind: "connect", key: "celPower", value: true },
      set("routing", true),
      { kind: "save", key: "cel", value: true },
      inspect("lan"),
    ],
    { connections: { celPower: false }, targets: { burst: true } },
  ),
];
export const stepKinds = ["inspect", "set", "connect", "switch", "save", "restore", "reboot"] as const;
export const nodes = [
  "service",
  "mp",
  "card",
  "e1",
  "cdm",
  "cel",
  "switch",
  "buc",
  "lnb",
  "feed",
  "antenna",
  "satellite",
  "hub",
  "remote",
  "weather",
  "power",
  "nms",
  "carrier",
  "lan",
  "ifTx",
  "ifRx",
];
export function applies(unit: string, chain: Chain) {
  return !(chain === "scpc" ? ["cel"] : ["cdm", "mp", "card", "e1"]).includes(unit);
}
export function choices(kind: Step["kind"], chain: Chain) {
  switch (kind) {
    case "set":
      return params.filter((p) => !p.trainer && applies(p.unit, chain)).map((p) => p.key);
    case "connect":
      return portBanks(chain).flatMap((b) => b.ports.map((p) => p.key));
    case "inspect":
      return nodes.filter(
        (n) => applies(n, chain) && !(chain === "scpc" ? ["switch", "lan"] : ["service"]).includes(n),
      );
    case "switch":
      return [chain === "scpc" ? "cdm" : "cel", "buc"];
    default:
      return devices.filter((n) => applies(n, chain));
  }
}
export function permissions(chain: Chain) {
  return [...choices("set", chain), ...choices("connect", chain), "switch", "reboot", "save", "restore"];
}
function flags(x: unknown, keys: string[]) {
  return record(x) && Object.entries(x).every(([k, v]) => keys.includes(k) && typeof v === "boolean");
}
export function validStep(x: unknown, chain: Chain): x is Step {
  if (
    !record(x) ||
    !exact(x, ["kind", "key", "value"]) ||
    typeof x.key !== "string" ||
    !stepKinds.some((k) => k === x.kind && choices(k, chain).includes(String(x.key)))
  )
    return false;
  if (x.kind === "set") return validValue(x.key, x.value);
  return x.kind === "connect" || x.kind === "switch" ? typeof x.value === "boolean" : x.value === true;
}
function targets(x: unknown, chain: Chain): x is Targets {
  return (
    record(x) &&
    exact(x, Object.keys(defaults)) &&
    typeof x.service === "boolean" &&
    typeof x.rx === "boolean" &&
    typeof x.tx === "boolean" &&
    typeof x.burst === "boolean" &&
    (!x.burst || (chain === "tdma" && x.service)) &&
    (x.backup === "either" ||
      (typeof x.backup === "string" && choices("switch", chain).includes(x.backup))) &&
    integer(x.maxAlarms, 0, 100) &&
    integer(x.maxLoss, 0, 100) &&
    integer(x.minThroughput, 0, 32768) &&
    integer(x.minMargin, -100, 100) &&
    (x.service ? x.tx && x.rx && x.minThroughput > 0 : x.minThroughput === 0)
  );
}
// No-op writes are not proof. Catch obvious impossible steps at authoring time;
// restoration, restarts and physical supply changes can legitimately reset values.
export function firstNoOp(d: VsatScenarioDefinition) {
  const { values, connections } = startScenario(d, "validate");
  for (const [i, s] of d.steps.entries()) {
    if (s.kind === "restore" || s.kind === "reboot") return -1;
    if (s.kind !== "set" && s.kind !== "connect") continue;
    if (s.kind === "set") {
      if (values[s.key] === s.value) return i;
      values[s.key] = s.value;
    } else {
      if (connections[s.key] === s.value) return i;
      connections[s.key] = Boolean(s.value);
      if (["ac", "dc", "ups", "buc", "cdmPower", "mpPower", "celPower"].includes(s.key)) return -1;
    }
  }
  return -1;
}
export function parseVsatScenarioDefinition(x: unknown): VsatScenarioDefinition | null {
  if (
    !record(x) ||
    !exact(x, [...publicKeys, "reference", "steps", "targets"]) ||
    !brief(x) ||
    !text(x.reference, 240) ||
    !targets(x.targets, x.chain) ||
    !Array.isArray(x.steps) ||
    !integer(x.steps.length, 1, 24)
  )
    return null;
  for (const s of x.steps) {
    if (!validStep(s, x.chain)) return null;
    const key = permission(s);
    if (key && !x.allowed.includes(key)) return null;
  }
  const definition = x as VsatScenarioDefinition;
  return firstNoOp(definition) === -1 ? definition : null;
}
export function startScenario(d: VsatBrief, runId: string) {
  const { chain, values, connections, faults, allowed } = d;
  return initial({ chain, values, connections, faults, allowed, runId, scenarioId: d.id });
}

type Lang = "vi" | "en";
export const verbs: Record<Step["kind"], [string, string]> = {
  inspect: ["Kiểm tra trên sơ đồ", "Inspect on diagram"],
  set: ["Áp dụng", "Apply"],
  connect: ["Đấu nối mặt sau", "Rear connection"],
  save: ["Lưu cấu hình", "Save configuration"],
  restore: ["Nạp lại cấu hình", "Restore configuration"],
  switch: ["Chuyển tuyến", "Transfer"],
  reboot: ["Khởi động lại", "Reboot"],
};
const names: Record<string, [string, string]> = {
  service: ["TST · E1 (dịch vụ)", "TST · E1 (service)"],
  weather: ["Rain (mưa)", "Rain"],
  antenna: ["Antenna (anten)", "Antenna"],
  nms: ["RADview (quản lý)", "RADview (NMS)"],
  power: ["Nguồn", "Power"],
  card: ["Card MP4100", "MP4100 card"],
  remote: ["Trạm xa", "Remote"],
  feed: ["Loa tiếp sóng", "Feed"],
  satellite: ["Vệ tinh", "Satellite"],
  switch: ["Bộ chuyển mạch", "Switch"],
  celPower: ["Nguồn CEL", "CEL supply"],
  mpPower: ["Nguồn MP4100", "MP4100 supply"],
  cdmPower: ["Nguồn CDM", "CDM supply"],
  management: ["Quản lý", "Management"],
  carrier: ["Sóng mang", "Carrier"],
  alarm: ["Cảnh báo", "Alarm"],
  select: ["Chọn tuyến", "Select"],
  mp: ["MP4100", "MP4100"],
  cel: ["CEL-230", "CEL-230"],
  cdm: ["CDM-570AL", "CDM-570AL"],
  ifTx: ["IF TX", "IF TX"],
  ifRx: ["IF RX", "IF RX"],
  mpCard: ["Lỗi card MP", "MP card fault"],
  e1Sync: ["Mất đồng bộ E1", "E1 loss of sync"],
  bucHot: ["BUC quá nhiệt", "BUC overheating"],
  bucCurrent: ["Quá dòng BUC", "BUC overcurrent"],
  lnbDrift: ["Trôi tần LNB", "LNB drift"],
  ifSwap: ["Đảo cáp IF", "IF swapped"],
  ifShort: ["Ngắn mạch IF", "IF short"],
  ifLoss: ["Suy hao IF", "IF loss"],
  failover: ["Lỗi tự chuyển", "Automatic transfer failure"],
  tdm: ["Mất TDM", "TDM loss"],
  tdma: ["Mất TDMA", "TDMA loss"],
};
export function display(key: string, lang: Lang): string {
  for (const suffix of ["Main", "Standby"])
    if (key.endsWith(suffix))
      return `${key.slice(0, -suffix.length).toUpperCase()} ${lang === "vi" ? (suffix === "Main" ? "chính" : "dự phòng") : suffix}`;
  return names[key]?.[lang === "vi" ? 0 : 1] ?? key.toUpperCase();
}
export function stepLabel(s: Step, lang: Lang) {
  const vi = lang === "vi";
  const name = display(s.key, lang);
  const verb = verbs[s.kind][vi ? 0 : 1];
  if (s.kind === "set") {
    const p = params.find((p) => p.key === s.key);
    if (!p) return `${verb} ${name}`;
    const value = typeof s.value === "boolean" ? (s.value ? "ON" : "OFF") : s.value;
    return `${vi ? "Đường truyền" : "Link"} · ${display(p.unit, lang)} · ${verb} ${vi ? p.vi : p.label} → ${value}${p.suffix ? " " + p.suffix : ""}`;
  }
  if (s.kind === "connect")
    return `${verb} · ${name} → ${s.value ? (vi ? "Cắm" : "Connect") : vi ? "Rút" : "Disconnect"}`;
  if (s.kind === "inspect") return `${verb} · ${name}`;
  const panel =
    s.key === "cdm" ? "CDM Web" : s.key === "cel" ? "CEL / UHP" : s.key === "buc" ? "BUC Web" : "MP4100";
  const route =
    s.key === "mp" ? panel : `${panel} › ${vi ? "Điều khiển › Bảo dưỡng" : "Control › Maintenance"}`;
  return `${route} · ${verb}${s.kind === "switch" ? (s.value ? " → Standby" : " → Main") : ""}`;
}
export function targetLabel(t: Targets, lang: Lang) {
  const vi = lang === "vi";
  const on = (v: boolean) => (v ? "ON" : "OFF");
  return [
    `TX ${on(t.tx)}`,
    `RX ${on(t.rx)}`,
    `${vi ? "Dịch vụ" : "Service"} ${on(t.service)}`,
    `${vi ? "Dự trữ" : "Margin"} ≥ ${t.minMargin} dB`,
    `${vi ? "Tải" : "Traffic"} ≥ ${t.minThroughput} kb/s`,
    `${vi ? "Mất gói" : "Loss"} ≤ ${t.maxLoss}%`,
    `${vi ? "Cảnh báo" : "Alarms"} ≤ ${t.maxAlarms}`,
    t.burst ? "TDMA burst" : "",
    t.backup === "either" ? "" : `${t.backup.toUpperCase()} standby`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function makePayload({ runId, scenarioId, events, now }: State) {
  return { runId, scenarioId, events, now };
}
export const evidenceLimit = 1200;
const sources = ["front", "rear", "web", "nms", "snmp", "telnet", "diagram"];
function nativeCommand(c: unknown, s: State): c is Command {
  if (!record(c) || typeof c.source !== "string" || !sources.includes(c.source) || !id(c.key))
    return false;
  if (c.source === "rear" && c.type !== "connect" && !(c.type === "reboot" && c.key === "cel"))
    return false;
  if (c.type === "connect" && c.source !== "rear") return false;
  if (c.source === "diagram" && c.type !== "inspect" && c.type !== "set") return false;
  const fields = ["type", "source", "key"];
  if (c.type === "connect" || c.type === "set" || c.type === "access") {
    if (!exact(c, [...fields, "value"])) return false;
    if (c.type === "set") {
      // Numeric drafts can be off step/range. Keep the engine's rejection as evidence.
      if (typeof c.value === "number")
        return Number.isFinite(c.value) && typeof catalog.get(c.key)?.default === "number";
      return validValue(c.key, c.value);
    }
    if (c.type === "connect")
      return typeof c.value === "boolean" && choices("connect", s.chain).includes(c.key);
    return controlled.includes(c.key) && ["control", "view", "off"].some((v) => v === c.value);
  }
  if (!exact(c, fields)) return false;
  switch (c.type) {
    case "save":
    case "reboot":
    case "restore":
      return devices.includes(c.key);
    case "switch":
      return ["cel", "cdm", "buc"].includes(c.key);
    case "inspect":
      return true; // Engine verifies node, connector, parameter or measurement ID.
    case "ack":
    case "clear":
      return [...snapshot(s).alarms, ...s.history].some((a) => a.id === c.key);
    default:
      return false;
  }
}
function matches(raw: Record<string, unknown>, event: Event) {
  return (
    exact(raw, Object.keys(event)) &&
    Object.entries(event).every(([k, v]) => k === "command" || raw[k] === v)
  );
}
type ReplayVisitor = (before: State, after: State, event?: Event) => void;
function advance(s: State, now: number, visit?: ReplayVisitor) {
  if (now === s.now) return s;
  if (!visit) return transition(s, { type: "tick", source: "system", ms: now - s.now });
  // Observe each engine deadline without inventing learner events. A later
  // correction or the next command can remove a transient RF alarm.
  const deadlines = new Set([now, ...Object.values(s.bootUntil)]);
  if (s.feedbackAt !== null && s.values.aupc) {
    for (let i = 1; i <= maxCorrections; i++) deadlines.add(s.feedbackAt + correctionMs * i);
  }
  for (const at of [...deadlines].sort((a, b) => a - b)) {
    if (at <= s.now || at > now) continue;
    const next = transition(s, { type: "tick", source: "system", ms: at - s.now });
    visit(s, next);
    s = next;
  }
  return s;
}
// Only native transition output crosses this boundary, never caller supplied snapshots or score.
function reconstitute(
  d: VsatBrief,
  p: unknown,
  runId?: string,
  visit?: ReplayVisitor,
): State | null {
  if (
    !record(p) ||
    !exact(p, ["runId", "scenarioId", "now", "events"]) ||
    !id(p.runId) ||
    (runId !== undefined && p.runId !== runId) ||
    p.scenarioId !== d.id ||
    !integer(p.now, 0, 86400000) ||
    !Array.isArray(p.events) ||
    p.events.length > evidenceLimit
  )
    return null;
  let state = startScenario(d, p.runId);
  for (const raw of p.events) {
    if (
      !record(raw) ||
      !integer(raw.at, state.now, p.now) ||
      raw.runId !== p.runId ||
      raw.scenarioId !== d.id ||
      raw.seq !== state.events.length + 1
    )
      return null;
    const before = advance(state, raw.at, visit);
    if (!nativeCommand(raw.command, before)) return null;
    state = transition(before, raw.command);
    let e = state.events.at(-1);
    if (e?.reason === "denied" && !matches(raw, e)) {
      const legacy = replayLegacyAlarm(before, raw.command);
      if (!legacy) return null;
      state = legacy;
      e = state.events.at(-1);
    }
    if (!e || e.reason === "invalid" || !matches(raw, e)) return null;
    visit?.(before, state, e);
  }
  return advance(state, p.now, visit);
}
export function replayScenario(d: VsatBrief, payload: unknown, runId?: string): State | null {
  return reconstitute(d, payload, runId);
}

export function solveSample(d: VsatScenarioDefinition, runId: string) {
  // Reference walk for QA only. Never invoked by a learner surface.
  let state = startScenario(d, runId);
  for (const { kind: type, key, value } of d.steps) {
    const unit = type === "set" ? params.find((p) => p.key === key)?.unit : key;
    const remote = (unit === "buc" || unit === "cel") && type !== "inspect" && type !== "connect";
    if (remote && state.access[unit] !== "control")
      state = transition(state, { type: "access", source: "web", key: unit, value: "control" });
    const source =
      type === "inspect" || unit === "antenna"
        ? "diagram"
        : type === "connect"
          ? "rear"
          : remote
            ? "web"
            : "front";
    state = transition(state, {
      type,
      source,
      key,
      ...(type === "set" || type === "connect" ? { value } : {}),
    });
    if (type === "set" && key === "aupc" && value === true)
      state = advance(state, state.now + correctionMs);
    if (type === "reboot" || type === "connect") state = advance(state, state.now + bootMs);
  }
  return state;
}
function held(s: Step, state: State) {
  switch (s.kind) {
    case "set":
      return state.values[s.key] === s.value;
    case "connect":
      return state.connections[s.key] === s.value;
    case "switch":
      return snapshot(state).backup[s.key] === s.value;
    case "save":
      return params
        .filter((p) => !p.trainer && owner(state, p.unit) === s.key)
        .every((p) => state.stored[p.key] === state.values[p.key]);
    default:
      return true;
  }
}
function match(s: Step, e: Event, after: State) {
  if (s.kind !== e.command.type || s.key !== e.command.key || !held(s, after)) return false;
  if (s.kind === "set" || s.kind === "connect" || s.kind === "switch")
    return e.before !== e.after && e.after === s.value;
  return true;
}
function energises(e: Event) {
  const { type, key } = e.command;
  return (
    type === "set" &&
    e.before !== e.after &&
    (((key === "carrier" || key === "modulator" || key === "amp") && e.after === true) ||
      (key === "mute" && e.after === false))
  );
}
function newHazard(s: State, after: State) {
  const hazards = ["overdrive", "rf-safety"];
  return snapshot(after).alarms.some(
    (a) => hazards.includes(a.id) && !snapshot(s).alarms.some((old) => old.id === a.id),
  );
}
// Each accepted occurrence can advance only the next step. When a prerequisite
// is undone, discard dependent evidence, not just its final-value check.
function waitingOnFeedback(d: VsatScenarioDefinition, s: State, next: Step) {
  return (
    next.kind === "inspect" &&
    next.key === "cdm" &&
    s.values.aupc &&
    s.feedbackAt !== null &&
    s.now < s.feedbackAt + correctionMs &&
    d.steps.some((step) => step.kind === "set" && step.key === "aupc" && step.value === true)
  );
}
export function gradeScenario(d: VsatScenarioDefinition, state: State) {
  const checks: { id: string; label: string; labelEn: string; passed: boolean }[] = [];
  let cursor = 0,
    safe = true;
  const canonical = reconstitute(d, makePayload(state), state.runId, (before, after, e) => {
    if (!e) {
      if (newHazard(before, after)) safe = false;
      return;
    }
    if (!e.accepted) return;
    const { key, type } = e.command;
    const next = d.steps[cursor];
    // A final service observation must actually see the requested service. Waiting
    // through boot after the observation cannot retroactively prove the check.
    const verification =
      cursor === d.steps.length - 1 &&
      next?.kind === "inspect" &&
      ["lan", "service", "hub"].includes(next.key);
    const matchesNext =
      !!next &&
      match(next, e, after) &&
      !waitingOnFeedback(d, after, next) &&
      (!verification || snapshot(after).service === d.targets.service);
    const energise = energises(e);
    const early =
      (type === "switch" || energise) &&
      !matchesNext &&
      d.steps.some((s) => s.key === key && s.kind === type);
    const inhibited =
      before.values.maintenance === true ||
      (key === "amp" ? lpodMuteState(before) === 2 : before.faults.bucHot || before.faults.bucCurrent);
    const changesStation = !["inspect", "access", "ack", "clear"].includes(type);
    if (early || (energise && inhibited) || (changesStation && newHazard(before, after))) safe = false;
    if (matchesNext) cursor++;
    for (let i = 0; i < cursor; i++) {
      const prior = d.steps[i];
      const superseded = d.steps
        .slice(i + 1, cursor)
        .some((later) => later.kind === prior.kind && later.key === prior.key);
      if (!superseded && !held(prior, after)) {
        cursor = i;
        break;
      }
    }
  });
  if (!canonical) cursor = 0;
  const s = canonical ?? startScenario(d, state.runId);
  const v = snapshot(s),
    t = d.targets;
  const add = (id: string, label: string, labelEn: string, passed: boolean) =>
    checks.push({ id, label, labelEn, passed });
  d.steps.forEach((step, i) =>
    add(`action-${i + 1}`, stepLabel(step, "vi"), stepLabel(step, "en"), i < cursor),
  );
  const complete = !!canonical && cursor === d.steps.length;
  const active = !!canonical && cursor > 0;
  add(
    "safety",
    "Đúng thứ tự an toàn RF và chuyển tuyến",
    "Safe RF and switchover order",
    active && safe,
  );
  add(
    "link",
    `Tuyến · ${targetLabel(t, "vi")}`,
    `Link · ${targetLabel(t, "en")}`,
    complete &&
      v.service === t.service &&
      v.tx === t.tx &&
      v.rx === t.rx &&
      (!t.rx || v.lock) &&
      v.margin >= t.minMargin &&
      (t.backup === "either" || v.backup[t.backup]),
  );
  add(
    "traffic",
    `Lưu lượng ≥ ${t.minThroughput} kb/s · mất gói ≤ ${t.maxLoss}%${t.burst ? " · TDMA burst" : ""}`,
    `Traffic ≥ ${t.minThroughput} kb/s · loss ≤ ${t.maxLoss}%${t.burst ? " · TDMA burst" : ""}`,
    complete &&
      v.throughput >= t.minThroughput &&
      v.loss <= t.maxLoss &&
      (!t.burst || (v.sync && v.allocated > 0 && v.queue === 0)),
  );
  add(
    "alarms",
    `Cảnh báo còn lại ≤ ${t.maxAlarms}`,
    `Active alarms ≤ ${t.maxAlarms}`,
    complete && v.alarms.length <= t.maxAlarms,
  );
  add(
    "time",
    `Thời gian mô phỏng ≤ ${d.timeLimitSeconds} s`,
    `Simulation time ≤ ${d.timeLimitSeconds} s`,
    complete && s.now <= 1000 * d.timeLimitSeconds,
  );
  const hits = checks.filter((c) => c.passed).length;
  return { checks, solved: hits === checks.length, score: Math.round((100 * hits) / checks.length) };
}

// Practice only. Return one grounded next action; never dispatch it, never use
// the current station as an oracle for the intended value of an earlier step.
export function guidance(d: VsatScenarioDefinition, s: State, lang: Lang, grade = gradeScenario(d, s)) {
  const vi = lang === "vi";
  const restart = vi
    ? "Làm lại để thực hiện đúng trình tự an toàn."
    : "Restart to follow the safe sequence.";
  if (s.now > d.timeLimitSeconds * 1000)
    return vi ? "Hết thời gian mô phỏng. Hãy làm lại." : "Simulation limit exceeded. Restart.";
  if (grade.solved) return "SOLVED";
  if (grade.checks[0]?.passed && grade.checks.some((c) => c.id === "safety" && !c.passed))
    return restart;
  const index = grade.checks.findIndex((c) => !c.passed);
  const next = d.steps[index];
  if (!next) return (vi ? grade.checks[index]?.label : grade.checks[index]?.labelEn) ?? restart;
  if (next.kind === "set" || next.kind === "connect" || next.kind === "switch") {
    if (held(next, s)) {
      if (
        next.kind === "switch" ||
        (next.kind === "set" && ["carrier", "modulator", "mute"].includes(next.key))
      )
        return restart;
      const previous = d.steps
        .slice(0, index)
        .reverse()
        .find((x) => x.kind === next.kind && x.key === next.key);
      const first = startScenario(d, s.runId);
      const original =
        previous?.value ?? (next.kind === "set" ? first.values : first.connections)[next.key];
      return original === next.value
        ? restart
        : `${vi ? "Sửa bước sai thứ tự" : "Correct the out-of-order step"}: ${stepLabel({ ...next, value: original }, lang)}`;
    }
  }
  if (waitingOnFeedback(d, s, next))
    return vi ? "Chờ chu kỳ hiệu chỉnh AUPC đầu tiên." : "Wait for the first AUPC correction cycle.";
  const unit = next.kind === "set" ? catalog.get(next.key)?.unit : next.key;
  if (unit && s.now < s.bootUntil[unit] && next.kind !== "connect")
    return vi ? `Chờ ${display(unit, lang)} khởi động.` : `Wait for ${display(unit, lang)} to boot.`;
  return stepLabel(next, lang);
}
