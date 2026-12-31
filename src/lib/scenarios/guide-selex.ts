import type { DmePmdtStore } from "@/stores/dme-pmdt-store";
import type { VorPmdtStore } from "@/stores/vor-pmdt-store";
import { defaultDmePmdtData } from "@/lib/dme-pmdt-defaults";
import { getDmeParameterValue } from "@/lib/dme1119a/config";
import { dme1119aConfigurationTargetFields, dme1119aScenarioAllowedFieldIds, dmeAcceptedActionControlIds, evaluateDme1119aScenario } from "@/lib/dme1119a/scenario";
import { defaultDvor1150aConfig } from "@/lib/dvor1150a/defaults";
import { getDvorConfigValue } from "@/lib/dvor1150a/config-utils";
import { csbHistoryRequired, csbRepairBlock, dvor1150aConfigurationTargetFields, dvor1150aConfigurationViewId, dvor1150aScenarioAllowedFieldIds, evaluateDvor1150aScenario } from "@/lib/dvor1150a/scenario";
import { DVOR_1150_BLOCKS } from "@/modules/devices/dvor-1150/block-diagram-data";
import { DVOR_BLOCKS } from "@/modules/devices/dvor-1150a/block-diagram-data";
import { DME_1119A_BLOCKS } from "@/modules/devices/dme-1119a/block-diagram-data";
import type { Dvor1150PmdtStore } from "@/stores/dvor1150-pmdt-store";
import { dvor1150ScenarioAllowedFieldIds, evaluateDvor1150Scenario } from "@/lib/dvor1150/scenario";
import { defaultDvor1150Config } from "@/lib/dvor1150/defaults";
import { dvor1150ConfigFieldCatalog, getDvor1150ConfigValue } from "@/lib/dvor1150/config-utils";

type Step = { id: string; text: string; solved?: boolean };
type Evaluation = ReturnType<typeof evaluateDvor1150Scenario>;
type State = Pick<Dvor1150PmdtStore, "scenarioHardwareReasoning" | "scenarioStage" | "securityLevel" | "loginDialogOpen" | "configDirty"> & { activeView: string };
type Field = { id: string; label: string; unit?: string; section: string };
type Target = { fieldId: string; value: string | number | boolean };
type Diagnosis = {
  pmdtCheckpoints: { id: string; viewId: string; label: string }[];
  requiredActionControlIds: string[];
  disposition: string;
};

const views: Record<string, string> = {
  "monitor-integral": "Monitors → Data → Integral",
  "monitor-alarm-limits": "Monitors → Configuration → Alarm Limits",
  "monitor-config-general": "Monitors → Configuration → General",
  "monitor-1-offsets": "Monitor 1 → Offsets & Scale Factors",
  "monitor-2-offsets": "Monitor 2 → Offsets & Scale Factors",
  "tx-data-main": "Transmitters → Data → Transmitter Data",
  "tx-rtc-data": "Transmitters → Data → RTC Data",
  "tx-status-1": "Transmitters → Data → Status - Tx #1",
  "tx-status-2": "Transmitters → Data → Status - Tx #2",
  "rms-maintenance-alerts": "RMS → Data → Maintenance Alerts/Alarms",
  "rms-config-station": "RMS → Configuration → Station",
  "rms-config-general": "RMS → Configuration → General",
  "monitor-integrity": "Monitors → Data → Integrity",
  "monitor-fault-history-data": "Monitors → Fault History → Monitor Data",
  "tx-data-tx1": "Transmitters → Data → Transmitter 1",
  "tx-data-tx2": "Transmitters → Data → Transmitter 2",
  "tx-config-nominal": "Transmitters → Configuration → Nominal",
  "tx-config-offsets": "Transmitters → Configuration → Offsets and Scale Factors",
  "diagnostics-power-up": "Diagnostics → Power Up Results",
  "diagnostics-fault-isolation": "Diagnostics → Fault Isolation",
};

function view(id: string, fallback: string): Step {
  return { id: `view:${id}`, text: `Mở ${views[id] ?? fallback.replaceAll(" > ", " → ")}.` };
}

type Model = "1150" | "1150A" | "DME";

function hardwareLabel(model: Model, key: string) {
  const [id, diagram, cabinet] = key.split("::");
  const ids = cabinet?.split(",") ?? [];
  const blocks = model === "1150" ? DVOR_1150_BLOCKS : model === "DME" ? DME_1119A_BLOCKS : DVOR_BLOCKS;
  const block = blocks.find(b => b.id === id);
  if (!block) return id;
  const spot = "diagramHotspots" in block ? block.diagramHotspots.find(o => o.id === diagram) : block.diagramOccurrences.find(o => o.id === diagram);
  const positions = block.cabinetHotspots.filter(h => ids.includes(h.id)).map(h => "assemblyId" in h ? h.assemblyId : h.label);
  return [block.name, spot && "label" in spot ? spot.label : undefined, ...positions].filter(Boolean).join(" · ");
}

function start(s: State, result: Evaluation, diagnosis: Diagnosis | undefined, local: boolean, model: Model, running: boolean): Step | null {
  if (running) return { id: "wait:diagnostics", text: "Chờ Diagnostics chạy xong, không nhấn Cancel." };
  if (result.solved) {
    if (s.scenarioStage === "hardware") return s.scenarioHardwareReasoning.trim()
      ? { id: "hardware:finish", text: "Nhấn Hoàn thành kịch bản." }
      : { id: "hardware:reason", text: "Nhập lý do chọn khối dựa trên kết quả kiểm tra PMDT." };
    return { id: "solved", text: "Đã đạt các yêu cầu của kịch bản.", solved: true };
  }
  if (result.pmdtComplete && diagnosis?.disposition === "replace-module" && !result.blockers.length) {
    if (s.scenarioStage === "pmdt") return { id: "hardware:open", text: "Nhấn Bước 2 · Xác định phần cứng." };
    const extra = result.hardware.extraKeys[0];
    const key = extra ?? result.hardware.missingKeys[0];
    if (key) return { id: `hardware:${extra ? "remove" : "select"}:${key}`, text: `${extra ? "Bỏ chọn" : "Chọn"} ${hardwareLabel(model, key)} trên sơ đồ hoặc tủ máy.` };
  }
  if (s.scenarioStage !== "pmdt") return { id: "back", text: "Nhấn Quay lại PMDT để hoàn tất kiểm tra." };
  if (s.loginDialogOpen || s.securityLevel < 3) return { id: "login", text: `${s.loginDialogOpen ? "" : "System → Logon RMS: "}Đăng nhập PMDT bằng tài khoản thực hành SEC3 hoặc SEC4.` };
  if (!local) return { id: "local", text: "Bật Local ở cột trạng thái PMDT." };
  const checkpoint = diagnosis?.pmdtCheckpoints.find(c => missing(result, `pmdt-${c.id}`));
  if (checkpoint) return view(checkpoint.viewId, checkpoint.label);
  const action = diagnosis?.requiredActionControlIds.find(id => id !== "config-apply" && missing(result, `action-${id}`));
  if (action?.startsWith("diagnostics-run-")) {
    const mode = action.endsWith("on-air") ? "On Air" : model === "1150" ? "Off Air" : "Full";
    return { id: action, text: `Trong Diagnostics → Fault Isolation, nhấn Run ${mode} Diagnostics.` };
  }
  if (action === "tx-command-transfer") return transfer();
  if (action?.startsWith("tx-transfer-tx")) return transfer(action.slice(-1));
  if (action === "local-off" || action === "local-on") return { id: action, text: "Nhấn Local ở cột trạng thái PMDT." };
  const tx = action?.match(/^transmitter-tx([12])-(antenna|main|load|off)$/);
  if (action && tx) return { id: action, text: `Chọn Transmitters → Commands → Transmitter ${tx[1]} → ${tx[2] === "load" ? "Load" : tx[2] === "off" ? "Off" : "Antenna"}.` };
  if (action?.startsWith("delay-tx")) return { id: action, text: `Chọn Transmitters → Commands → Transmitter ${action.slice(-1)} → Delay → Automatic (Normal).` };
  return null;
}

function transfer(tx?: string): Step {
  return { id: "transfer", text: `Chọn Transmitters → Commands → Transfer${tx ? ` → Transmitter ${tx}` : ""}.` };
}

function missing(result: Evaluation, id: string) {
  return result.checks.some(check => check.id === id && !check.passed);
}

function setting(field: Field, screen: string, value: Target["value"]): Step {
  const display = typeof value === "boolean" ? (value ? "bật" : "tắt") : `${value}${field.unit ? ` ${field.unit}` : ""}`;
  return { id: `set:${field.id}`, text: `${views[screen] ?? field.section}: đặt ${field.label} thành ${display}.` };
}

function apply(s: State, screen: string, path: string): Step {
  if (s.activeView !== screen) return view(screen, path);
  return { id: "config-apply", text: "Nhấn Apply (F7) để áp dụng giá trị vừa chỉnh." };
}

function bypass(monitor: "integral" | "standby" | "legacy"): Step {
  const label = monitor === "legacy" ? "" : monitor === "integral" ? "Integral " : "Standby ";
  return { id: `release:${monitor}`, text: `Chọn Monitors → Commands → ${label}Monitor Bypass → Off.` };
}

function checkMonitor(): Step {
  return { id: "monitor", text: "Mở Monitors → Data để kiểm tra thông số còn báo lỗi trên Integral." };
}

export function guideDvor1150(s: Dvor1150PmdtStore, scope: Dvor1150PmdtStore["scenario"]): Step | null {
  // This model can reuse the *same* simulation timestamp on restart.
  if (s.scenario !== scope || !scope.active || !scope.definition || s.mode !== "student") return null;
  const d = scope.definition;
  const result = evaluateDvor1150Scenario(scope, s.derived, s.config, {
    visitedViewIds: s.scenarioVisitedViewIds, acceptedActionControlIds: s.scenarioAcceptedActionControlIds,
    selectedHardwareOccurrenceKeys: s.scenarioHardwareSelection,
  });
  const first = start(s, result, d.diagnosis, s.config.simulation.local, "1150", s.diagnosticState.running);
  if (first) return first;
  if (missing(result, "action-config-apply") || missing(result, "integral-monitor")) {
    for (const id of dvor1150ScenarioAllowedFieldIds(d)) {
      const field = dvor1150ConfigFieldCatalog.find(f => f.id === id);
      if (!field || !id.startsWith("transmitters.")) continue;
      const target = getDvor1150ConfigValue(defaultDvor1150Config, id);
      if (target == null || Object.is(getDvor1150ConfigValue(s.config, id), target)) continue;
      const screen = id.includes(".nominal.") ? "tx-config-nominal" : "tx-config-offsets";
      if (s.configDirty && Object.is(getDvor1150ConfigValue(s.configDraft, id), target)) return apply(s, screen, field.section);
      return setting(field, screen, target);
    }
  }
  if (missing(result, "active-transmitter")) return transfer(d.startPolicy.mainTransmitterId.slice(-1));
  if (missing(result, "monitor-bypass")) return bypass("legacy");
  return checkMonitor();
}

function targetStep(s: State, field: Field, screen: string, value: Target["value"], draft: unknown): Step {
  if (s.configDirty && Object.is(draft, value)) return apply(s, screen, field.section);
  return setting(field, screen, value);
}

export function guideDvor1150a(s: VorPmdtStore, scope: VorPmdtStore["scenario"]): Step | null {
  if (s.scenario !== scope || !scope.active || !scope.definition || s.mode !== "student") return null;
  const d = scope.definition;
  if (scope.scenarioId && scope.scenarioId !== d.id) return null;
  const result = evaluateDvor1150aScenario(scope, s.derived, s.config, {
    runId: scope.runId, actionHistory: s.actionHistory, evidenceStats: s.evidenceStats,
    visitedViewIds: s.attemptEvents.map(e => e.viewId),
    acceptedActionControlIds: s.actionHistory.flatMap(e => e.accepted && e.controlId &&
      (!e.controlId.startsWith("diagnostics-run-") || (s.diagnosticState.completed && e.controlId === `diagnostics-run-${s.diagnosticState.run}`)) && (!e.scope ||
      (e.scope.runId === scope.runId && e.scope.scenarioId === d.id && e.scope.startedAt === scope.startedAt)) ? [e.controlId] : []),
    selectedHardwareOccurrenceKeys: s.scenarioHardwareSelection,
  });
  if (d.practiceRepair && !d.startPolicy.startMonitorBypassed && s.securityLevel >= 3 && !result.solved) {
    if (s.config.simulation.csbTx1 === "failed") {
      if (s.derived.voting.transferRequested) return { id: "repair:transfer", text: "Chờ TX2 tiếp quản, rồi kiểm tra Monitor 1 → Fault History." };
      const block = csbRepairBlock(s.config, s.actionHistory, csbHistoryRequired(d));
      if (block) return { id: `repair:${block}`, text: block };
    } else if (s.config.simulation.local && s.derived.voting.activeTransmitter !== "tx1") {
      return !s.config.simulation.integralMonitorBypass ? {id:"repair:bypass",text:"Bật Integral Monitor Bypass."}
        : { id: "repair:antenna", text: "Chọn Transmitters → Commands → Transmitter 1 → Antenna, rồi kiểm tra Carrier TX1." };
    }
  }
  if (d.practiceRepair && !result.hardwareComplete && !missing(result, "pmdt-read-cs") && s.securityLevel >= 3 && s.config.simulation.local) {
    return s.scenarioStage === "hardware"
      ? { id: "repair:pick", text: "Tích CARRIER AMP TX1 (1A5A3), rồi nhấn Thay." }
      : { id: "repair:open", text: "Nhấn Thay khối/card để chọn khối cần thay." };
  }
  const first = start(s, result, d.diagnosis, s.config.simulation.local, "1150A", s.diagnosticState.status === "running");
  if (first) return first;
  if (s.protectionState.remaining > 0) return { id: "wait:transfer", text: "Chờ PMDT hoàn tất chuyển máy hoặc khởi động lại." };
  const exact = d.successCriteria.configurationValues ?? [];
  const fields = dvor1150aConfigurationTargetFields();
  const allowed = new Set(dvor1150aScenarioAllowedFieldIds(d));
  const tasks = d.taskTargets?.filter(t => missing(result, `task-target-${t.fieldId}`)) ?? [];
  for (const t of tasks) {
    const screen = dvor1150aConfigurationViewId(t.fieldId);
    if (t.requirement === "inspect" && screen) return view(screen, fields.find(f => f.id === t.fieldId)?.section ?? screen);
  }
  const ids = new Set([...exact, ...tasks].map(t => t.fieldId));
  if (missing(result, "action-config-apply") || missing(result, "integral-monitor")) {
    for (const id of d.studentEditableFieldIds) if (!exact.length) ids.add(id);
  }
  for (const id of ids) {
    const field = fields.find(f => f.id === id);
    const screen = dvor1150aConfigurationViewId(id);
    if (!field || !screen || !allowed.has(id)) continue;
    const value = exact.find(t => t.fieldId === id)?.value ?? getDvorConfigValue(defaultDvor1150aConfig, id);
    const column = id.includes("standbyCalibration") ? "Standby" : id.includes("testGeneratorCalibration") ? "Test Generator" : "Integral";
    const label = id.endsWith(".rfLevelOffset") ? "RF Level Offset"
      : id === "transmitters.tx1.nominal.outputPower" ? "Output Power (chung TX1/TX2)" : field.label;
    const display = { ...field, label: screen.startsWith("monitor-") && screen.endsWith("offsets") ? `${label} (${column})` : id.includes(".offsets.") ? `${field.section} · ${label}` : label };
    if (value != null && !Object.is(getDvorConfigValue(s.config, id), value)) return targetStep(s, display, screen, value, getDvorConfigValue(s.configDraft, id));
    if (tasks.some(t => t.fieldId === id)) {
      if (s.configDirty && !Object.is(getDvorConfigValue(s.configDraft, id), getDvorConfigValue(s.config, id))) return apply(s, screen, field.section);
      return { id: `change:${id}`, text: `${views[screen] ?? field.section}: chỉnh ${label} sang một giá trị hợp lệ khác để ghi nhận thay đổi.` };
    }
  }
  if (d.practiceRepair && missing(result, "repair-order")) {
    if (!s.config.simulation.integralMonitorBypass) return { id: "repair:bypass", text: "Bật lại Integral Monitor Bypass trước khi hoàn tất hiệu chỉnh." };
    if (missing(result, "phase-after-power")) return s.configDirty ? apply(s, "tx-config-offsets", "Offsets and Scale Factors")
      : { id: "repair:phase", text: "Công suất đã đổi sau lần chỉnh pha. Chỉnh lại pha Fine TX1 một bước rồi Apply, sau đó đưa về 33°." };
  }
  if (missing(result, "active-transmitter") || (s.derived.voting.activeTransmitter && s.config.transmitters[s.derived.voting.activeTransmitter].faults.carrierVswr)) return transfer();
  if (missing(result, "monitor-bypass")) return bypass("integral");
  return checkMonitor();
}

function dmeView(id: string) {
  if (id.startsWith("txConfigNominal.")) return "tx-config-nominal";
  if (id.startsWith("txOffsets.")) return "tx-config-offsets";
  if (id.startsWith("monitorOffsets.")) return id.startsWith("monitorOffsets.monitor2") ? "monitor-2-offsets" : "monitor-1-offsets";
  if (id.startsWith("alarmLimits.")) return "monitor-alarm-limits";
  if (id.startsWith("monitorConfigGeneral.")) return "monitor-config-general";
  return id.startsWith("rmsConfigGeneral.") ? "rms-config-general" : "rms-config-station";
}

export function guideDme1119a(s: DmePmdtStore, scope: DmePmdtStore["scenario"]): Step | null {
  if (s.scenario !== scope || !scope.active || !scope.definition || s.mode !== "student") return null;
  const d = scope.definition;
  const result = evaluateDme1119aScenario(scope, s.data, {
    visitedViewIds: s.attemptEvents.map(e => e.viewId),
    acceptedActionControlIds: dmeAcceptedActionControlIds(s.actionHistory),
    selectedHardwareOccurrenceKeys: s.scenarioHardwareSelection,
  });
  const first = start(s, result, d.diagnosis, s.data.local, "DME", s.diagnosticsRunning);
  if (first) return first;
  const exact = d.successCriteria.flatMap(c => c.kind === "configuration-values" ? c.targets : []);
  const allowed = new Set(dme1119aScenarioAllowedFieldIds(d));
  const fields = dme1119aConfigurationTargetFields();
  const ids = new Set(exact.map(t => t.fieldId));
  const active = s.data.monitorTransmitterStatus.antennaSelect === 2 ? "tx2" : "tx1";
  const drift = s.data.simulationFaults.transmitters[active].replyDelayDriftUs ?? 0;
  const delay = "txConfigNominal.rtcParameters.replyDelayOffset";
  if (!exact.length && d.diagnosis?.disposition !== "replace-module") {
    if (drift) ids.add(allowed.has(delay) ? delay : `txOffsets.2.${active}`);
    for (const id of d.studentEditableFieldIds) ids.add(id);
  }
  for (const id of ids) {
    const field = fields.find(f => f.id === id);
    if (!field || !allowed.has(id)) continue;
    // Native Delay adds signed drift to the RTC offset; exact published settings take priority.
    const nominal = getDmeParameterValue(defaultDmePmdtData, id);
    const value = exact.find(t => t.fieldId === id)?.value ?? ((id === delay || (!allowed.has(delay) && id === `txOffsets.2.${active}`)) && typeof nominal === "number" && drift ? nominal - drift : nominal);
    if (value == null || Object.is(getDmeParameterValue(s.data, id), value)) continue;
    const label = id === delay ? "Reply Delay Offset" : id.endsWith(".powerOutput") ? "Power Output" : field.label;
    const display = { ...field, label: id.includes(".rtcParameters.") ? `RTC Parameters → ${label}` : label, unit: field.unit === "us" ? "µs" : field.unit };
    return targetStep(s, display, dmeView(id), value, getDmeParameterValue(s.configDraft, id));
  }
  for (const c of d.successCriteria) {
    if (!missing(result, c.id)) continue;
    if (c.kind === "fan-control") return { id: c.id, text: `Chọn RMS → Commands → System Fan Control → ${c.expected}.` };
    if (c.kind === "ident-normal" && s.data.identMode !== "normal") return { id: c.id, text: "Chọn Transmitters → Commands → Transmitter Ident → Normal." };
    if (c.kind === "active-transmitter") return { id: c.id, text: `Chọn Transmitters → Commands → Transmitter ${(c.expected === "any" ? active : c.expected).slice(-1)} → Antenna.` };
  }
  for (const monitor of ["integral", "standby"] as const) {
    if (missing(result, `action-${monitor}-monitor-bypass`) || (s.data.monitors[monitor].bypass && d.successCriteria.some(c =>
      (c.kind === "bypass-cleared" && (c.monitor === "both" || c.monitor === monitor)) || (c.kind === "monitor-normal" && c.monitor === monitor)))) return bypass(monitor);
  }
  return checkMonitor();
}
