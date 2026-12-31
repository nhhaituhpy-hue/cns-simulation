import { dvor1150aSharedConfigurationFieldIds } from "@/lib/dvor1150a/scenario";
import { authoringAdapterFor } from "@/lib/ai/scenario-authoring/forms/registry";
import { canonicalJson } from "@/lib/ai/scenario-authoring/forms/helpers";
import {
  createTemplateDefinition,
  getScenarioCapabilities,
} from "@/lib/ai/scenario-generation/capabilities";
import type {
  AuthoringField,
  JsonValue,
} from "@/lib/ai/scenario-authoring/types";
import {
  parseScenarioParameters,
  type ScenarioParametersModuleId as ModuleId,
  type ScenarioParametersDefinition as Definition,
} from "@/lib/scenario-parameters";

// Only native templates whose fields are supported by the editor. The examiner's
// template name and diagnostic result are not suitable for the candidate brief.
const prompts: Record<string, string> = {
  "system-alarm-field-detector": "Cảnh báo hệ thống tại đài",
  "transmitter-1-fault": "Máy phát 1 báo lỗi",
  "transmitter-2-fault": "Máy phát 2 báo lỗi",
  "bcps-power-failure": "Nguồn dự phòng bất thường",
  "tx1-hpa-changeover": "Cảnh báo đường phát TX1",
  "tx1-high-vswr": "VSWR cao khi TX1 phát",
  "cabinet-overtemperature": "Nhiệt độ tủ máy cao",
  "facilities-cca-lru": "Cảnh báo giám sát phụ trợ",
  "rf-switch-lru": "Bất thường khi chuyển đường phát",
  "carrier-9960": "Suy giảm công suất sóng mang và điều chế 9960 Hz",
  "reference-modulation": "Điều chế tín hiệu chuẩn 30 Hz thấp",
  "sideband-vswr": "Cảnh báo VSWR biên tần",
  "rms-cpu-fault": "Bất thường hệ thống giám sát từ xa",
  "monitor-1-fault": "Bất thường đường giám sát 1",
  "monitor-2-fault": "Bất thường đường giám sát 2",
  "no-carrier-power-output": "Mất công suất sóng mang",
  "no-upper-sideband-output": "Mất biên tần trên",
  "no-lower-sideband-output": "Mất biên tần dưới",
  "configuration-values": "Kiểm tra cấu hình trạm",
  "tx1-changeover": "Cảnh báo trên đường phát TX1",
  "audio-generator-tx1": "Dạng tín hiệu TX1 bất thường",
  "synthesizer-tx2": "Tần số TX2 không ổn định",
  "monitor-1-cca": "Dữ liệu giám sát 1 bất thường",
  "lvps-tx1": "Điện áp TX1 bất thường",
  "bcps-tx2": "Bất thường nguồn TX2",
  "rf-monitor-vswr": "Chỉ số VSWR bất thường",
  "carrier-amplifier-tx2": "Công suất TX2 thấp",
  "sideband-amplifier-tx1": "Mức tín hiệu biên tần TX1 thấp",
  "commutator-distribution": "Bất thường tín hiệu Notch",
  "monitor-1-calibration": "Sai lệch số đo Monitor 1",
  "tx1-low-output": "Công suất phát TX1 thấp",
  "tx1-delay-drift": "Sai lệch thời gian trả lời TX1",
  "rtc-prf-overload": "Tần suất xung cao",
  "ident-keying-loss": "Mất tín hiệu nhận dạng",
  "monitor-calibration-error": "Sai lệch số đo giám sát",
  "monitor-1-lru": "Bất thường đường đo Monitor 1",
  "rtc-1-lru": "Bất thường xử lý tín hiệu trả lời",
  "lpa-1-lru": "Suy giảm tín hiệu phát TX1",
  "power-supply-1-lru": "Bất thường cấp nguồn TX1",
  "rms-processor-lru": "Gián đoạn giám sát trạm",
  "bcps-1-lru": "Cảnh báo hệ thống cấp nguồn",
  "interface-cca-lru": "Gián đoạn giao tiếp thiết bị",
  "lcu-lru": "Bất thường điều khiển tại trạm",
  "low-power": "Công suất phát thấp",
  "pulse-spacing": "Sai lệch khoảng cách xung",
  "hpa-fault": "Công suất và hiệu suất trả lời giảm",
};
export function examples(id: ModuleId) {
  return getScenarioCapabilities(id)
    .filter((t) => Object.hasOwn(prompts, t.templateId))
    .map((t) => {
      const d = createTemplateDefinition(id, t.templateId);
      return {
        ...t,
        hardware:
          "diagnosis" in d && d.diagnosis?.disposition === "replace-module",
        title: prompts[t.templateId],
      };
    });
}
export type Values = Record<string, JsonValue>;
export function startGuide(
  moduleId: ModuleId,
  source?: Definition,
  template = "",
  id = crypto.randomUUID() as string,
) {
  const adapter = authoringAdapterFor(moduleId);
  const defaults = adapter.createDefault();
  const base = source ?? {
    ...(template ? createTemplateDefinition(moduleId, template) : defaults),
    id,
  };
  const form = adapter.form(base);
  const baseline = new Map(
    adapter.form(defaults).fields.map((f) => [f.id, f.value]),
  );
  const different = (f: AuthoringField) =>
    canonicalJson(f.value) !== canonicalJson(baseline.get(f.id));
  const combined =
    "diagnosis" in base && base.diagnosis?.disposition === "replace-module";
  const changes: Values = source
    ? {}
    : {
        name: prompts[template] ?? "",
        description: template
          ? `${prompts[template]}. Kiểm tra trên PMDT, ${combined ? "khoanh vùng và chỉ ra phần cứng gặp sự cố." : "xử lý và kiểm tra lại trạng thái hoạt động."}`
          : "",
      };
  return {
    moduleId,
    base,
    form,
    different,
    changes,
    combined,
    template,
    defaults: baseline,
  };
}
export type Guide = ReturnType<typeof startGuide>;
export function resolveGuide(g: Guide) {
  const diag = diagnosis(g);
  if (g.combined && !diag?.expectedHardware.length)
    throw Error("Chọn ít nhất một vị trí phần cứng bị lỗi.");
  if (diag && !diag.pmdtCheckpoints.length)
    throw Error("Chọn ít nhất một màn hình PMDT cần kiểm tra.");
  const adapter = authoringAdapterFor(g.moduleId);
  const entries = Object.entries(g.changes).map(([fieldId, value]) => ({
    fieldId,
    value,
  }));
  const d = adapter.apply(
    {
      ...g.base,
      description:
        g.base.description.trim() || String(g.changes.description ?? ""),
    },
    entries,
  );
  if (
    g.moduleId === "dvor-1150a" &&
    "taskTargets" in d &&
    d.taskTargets?.length &&
    Object.hasOwn(g.changes, "taskTargets") &&
    !Array.isArray(d.successCriteria)
  )
    d.successCriteria.configurationValues ??= [];
  const parsed = parseScenarioParameters(g.moduleId, d);
  if (!parsed || parsed.id !== g.base.id)
    throw Error("Không thể xác nhận cấu trúc hoặc mã kịch bản.");
  const preview = adapter.preview(parsed);
  if (preview.status === "invalid")
    throw Error(
      preview.checks[0]?.detail ?? "Không thể mô phỏng trạng thái ban đầu.",
    );
  if (
    !g.combined &&
    "successCriteria" in parsed &&
    !Array.isArray(parsed.successCriteria) &&
    !Object.values(parsed.successCriteria).some(
      (v) => v === true || (Array.isArray(v) && v.length > 0),
    )
  )
    throw Error("Chọn ít nhất một điều kiện đạt trên PMDT.");
  if (!preview.checks.length) throw Error("Chọn ít nhất một điều kiện đạt.");
  if (g.moduleId === "dvor-220" && preview.checks.some(c => c.id === "monitor-coverage" && !c.passed))
    throw Error("Bật ít nhất một kênh Monitor để có thể xác nhận kết quả.");
  // Bypass is the default maintenance state, not a simulated failure.
  if (preview.checks.every((c) => c.passed || ((g.moduleId === "dvor-220" || g.moduleId === "dme-320") && c.id === "monitor-auto")))
    throw Error(
      "Bài đã đạt ngay khi bắt đầu. Hãy thêm sự cố hoặc yêu cầu một thao tác PMDT.",
    );
  return { definition: parsed, preview };
}

type Checkpoint = { id: string; label: string; viewId: string };
export type Diagnosis = {
  disposition: "software-adjustment" | "replace-module";
  diagnosticRun: "full" | "on-air" | "not-required";
  diagnosticSubsystem: string;
  diagnosticResult: string;
  faultSummary: string;
  manualReferences: string[];
  pmdtCheckpoints: Checkpoint[];
  requiredActionControlIds: string[];
  expectedHardware: Record<string, JsonValue>[];
};
export function diagnosis(g: Guide) {
  return (
    Object.hasOwn(g.changes, "diagnosis")
      ? g.changes.diagnosis
      : g.form.fields.find((f) => f.id === "diagnosis")?.value
  ) as Diagnosis | null | undefined;
}
export function blankDiagnosis(combined: boolean): Diagnosis {
  return {
    disposition: combined ? "replace-module" : "software-adjustment",
    diagnosticRun: "not-required",
    diagnosticSubsystem: "PMDT",
    diagnosticResult: combined
      ? "Xác định đúng phần cứng trên sơ đồ."
      : "Đạt các điều kiện kiểm tra trên PMDT.",
    faultSummary: "Kiểm tra trạng thái thiết bị trên PMDT.",
    manualReferences: [],
    pmdtCheckpoints: [],
    requiredActionControlIds: [],
    expectedHardware: [],
  };
}
export function switchMode(g: Guide, combined: boolean) {
  const d = diagnosis(g);
  const next = combined
    ? { ...(d ?? blankDiagnosis(true)), disposition: "replace-module" }
    : d
      ? {
          ...d,
          disposition: "software-adjustment",
          diagnosticRun: "not-required",
          expectedHardware: [],
          requiredActionControlIds: d.requiredActionControlIds.filter(
            (x) => !x.startsWith("diagnostics-run-"),
          ),
          diagnosticResult: blankDiagnosis(false).diagnosticResult,
          manualReferences: [],
          faultSummary: blankDiagnosis(false).faultSummary,
        }
      : null;
  const changes: Values = { ...g.changes, diagnosis: next };
  if (
    g.template &&
    g.changes.description ===
      `${prompts[g.template]}. Kiểm tra trên PMDT, ${g.combined ? "khoanh vùng và chỉ ra phần cứng gặp sự cố." : "xử lý và kiểm tra lại trạng thái hoạt động."}`
  ) {
    changes.description = `${prompts[g.template]}. Kiểm tra trên PMDT, ${combined ? "khoanh vùng và chỉ ra phần cứng gặp sự cố." : "xử lý và kiểm tra lại trạng thái hoạt động."}`;
  }
  return { ...g, combined, changes };
}
export function targetId(t: Record<string, JsonValue>) {
  return String(t.diagramHotspotId ?? t.diagramOccurrenceId);
}
export function readable(id: string) {
  return (
    (
      {
        "tx-command-transfer": "Chuyển máy phát",
        "tx-transfer-tx1": "Chuyển sang TX1",
        "tx-transfer-tx2": "Chuyển sang TX2",
        "config-apply": "Áp dụng cấu hình (Apply)",
        "diagnostics-run-full": "Full Diagnostics",
        "diagnostics-run-on-air": "On-Air Diagnostics",
        "rms-status-main": "RMS · Main Status",
        "tx-data-main": "Transmitter Data",
        "tx-config-nominal": "Transmitter Configuration · Nominal",
        "tx-config-offsets": "Transmitter Configuration · Offsets",
        "diagnostics-fault-isolation": "Diagnostics · Fault Isolation",
        "diagnostics-power-up": "Diagnostics · Power Up Results",
        "monitor-integral": "Monitor · Integral",
        "monitor-integrity": "Monitor · Integral",
      } as Record<string, string>
    )[id] ?? id.replace(/-/g, " ").replace(/\b\w/g, (s) => s.toUpperCase())
  );
}

/** Compare only persisted fields offered by the exact-value grader. The
 * simulator baseline is a suggestion, not a manufacturer recommendation. */
export function suggestions(g: Guide) {
  if (g.combined || !["dvor-1150a", "dme-1119a"].includes(g.moduleId))
    return [];
  const fields = g.form.fields;
  const get = (id: string) =>
    Object.hasOwn(g.changes, id)
      ? g.changes[id]
      : fields.find((f) => f.id === id)?.value;
  const allowed = get("studentEditableFieldIds") as string[];
  const dme = g.moduleId === "dme-1119a";
  const criteriaId = dme
    ? "successCriteria"
    : "successCriteria.configurationValues";
  const criteria = get(criteriaId) as Record<string, JsonValue>[];
  const criterion = criteria.find((c) => c.kind === "configuration-values");
  const targets = dme
    ? ((criterion?.targets ?? []) as Record<string, JsonValue>[])
    : criteria;
  const schema = fields.find((f) => f.id === criteriaId)!.schema;
  const available = dme
    ? schema.variants?.find((x) => x.value === "configuration-values")?.schema
        .properties?.targets.variants
    : schema.variants;
  const ids = new Set(available?.map((x) => x.value));
  return fields.flatMap((f) => {
    if (!f.id.startsWith("configuration.") || f.schema.readOnly) return [];
    const fieldId = f.id.slice("configuration.".length);
    if (
      !ids.has(fieldId) ||
      targets.some((t) => t.fieldId === fieldId) ||
      (get("editPolicy.mode") !== "open" && !allowed.includes(fieldId))
    )
      return [];
    const value = g.defaults.get(f.id);
    if (value == null || typeof value === "object" || value === get(f.id))
      return [];
    const next = [...targets, { fieldId, value }];
    const update = dme
      ? criterion
        ? criteria.map((c) => (c === criterion ? { ...c, targets: next } : c))
        : [
            ...criteria,
            {
              id: "configuration-values",
              kind: "configuration-values",
              targets: next,
            },
          ]
      : next;
    const shared =
      dme || get("editPolicy.mode") === "open"
        ? []
        : dvor1150aSharedConfigurationFieldIds(fieldId).filter(
            (id) => !allowed.includes(id),
          );
    const changes: Values = { [criteriaId]: update };
    if (shared.length)
      changes.studentEditableFieldIds = [...allowed, ...shared];
    return [{ field: f, value, changes, shared }];
  });
}
