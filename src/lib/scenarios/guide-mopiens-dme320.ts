import type { PracticeGuideStep } from "@/components/scenario/practice-guide";
import { getDme320ChannelAllocation } from "@/modules/operations/dme-320/domain/channel-allocation";
import { createDefaultDme320Config } from "@/modules/operations/dme-320/domain/defaults";
import { executeDme320Command } from "@/modules/operations/dme-320/domain/engine";
import { DME320_FAULT_CATALOG } from "@/modules/operations/dme-320/domain/faults";
import { changedDme320Limits, changedDme320MonitorSettings, DME320_SCENARIO_TRANSPONDERS, evaluateDme320Scenario } from "@/modules/operations/dme-320/domain/scenario";
import type { Dme320Config, Dme320SimulationState } from "@/modules/operations/dme-320/domain/types";
import { DME320_PARAMETER_LABELS, formatStatus } from "@/modules/operations/dme-320/ui/presentation";
import { bypass, nextSetupEdit, solved, type Edit } from "./guide-mopiens";

const local = { id: "local", text: "Tools → Keylock → LOCAL để trở lại chế độ vận hành." };
const txp = "Maintenance → Advanced Controls → TXP Advanced Control";
const faults = "Maintenance → Fault Controls";

function setupEdits(assigned: Dme320Config): Edit<Dme320Config>[] {
  const defaults = createDefaultDme320Config();
  const allocation = getDme320ChannelAllocation(assigned.station.channel);
  const limits = assigned.monitor.limits;
  const delay = Number((Number(limits.timeDelayUs.nominal) - allocation.nominalDelayUs).toFixed(2));
  const watts = Number(limits.peakPowerWatts.nominal);
  const pulses = Number(limits.transmissionRatePps.nominal);
  const ident = String(limits.identCode.nominal);
  const edits: Edit<Dme320Config>[] = [];
  const station = "Setup → Station Setup";
  for (const id of DME320_SCENARIO_TRANSPONDERS) {
    const target = defaults.transmitters[id].outputPowerPercent;
    edits.push({ id: `${id}.outputPowerPercent`, text: `Setup → Transponder Setup → ${id.toUpperCase()} → Power Output: đặt ${target} %.`,
      write: c => { c.transmitters[id].outputPowerPercent = target; } });
  }
  return [...edits,
    { id: "station.powerOutputWatts", text: `${station} → Peak Power Output: đặt ${watts} W.`, write: c => { c.station.powerOutputWatts = watts; } },
    { id: "station.delayOffsetUs", text: `${station} → Reply Delay Offset: đặt ${delay} µs.`, write: c => { c.station.delayOffsetUs = delay; } },
    { id: "station.minimumPulseRatePps", text: `${station} → Minimum Pulse Rate: đặt ${pulses} pp/s.`, write: c => { c.station.minimumPulseRatePps = pulses; } },
    { id: "station.identCode", text: `${station} → IDENT Code: đặt ${ident}.`, write: c => { c.station.identCode = ident; } },
  ];
}

function maintenanceStep(state: Dme320SimulationState, assigned: Dme320Config): PracticeGuideStep | null {
  const override = state.measurementOverrides[0];
  if (override) {
    const { monitorId, channel, parameter } = override;
    return { id: `clear.${monitorId}.${channel}.${parameter}`,
      text: `Maintenance → Advanced Controls → MON Advanced Control → ${monitorId.toUpperCase()} / ${formatStatus(channel)} / ${DME320_PARAMETER_LABELS[parameter]} → Clear Injection.` };
  }
  const fault = state.faults.find(item => item.active);
  if (fault) return { id: `clear.${fault.id}`, text: `${faults} → ${fault.target.toUpperCase()} / ${DME320_FAULT_CATALOG[fault.kind].component} / ${formatStatus(fault.kind)} → Clear.` };
  if (!state.power.acAvailable) return { id: "ac", text: `${faults} → AC Mains Available: bật ON.` };
  if (state.config.running.environment.emuEnabled) {
    if (state.environment.smokeDetected) return { id: "smoke", text: `${faults} → Smoke Detector: chọn OFF.` };
    if (state.environment.intrusionDetected) return { id: "intrusion", text: `${faults} → Intrusion Detector: chọn OFF.` };
  }
  const allocation = getDme320ChannelAllocation(state.config.running.station.channel);
  const offsetUs = Number((Number(assigned.monitor.limits.pulseSpacingUs.nominal) - allocation.replySpacingUs).toFixed(2));
  for (const channel of Object.values(state.monitors.mon1.channels)) {
    const id = channel.sourceTransponder;
    const tx = state.transmitters[id];
    if (tx.route === "load" && assigned.station.standbyMode === "cold") continue;
    if (!tx.rfEnabled || tx.dcPower === "off") continue;
    if (!tx.squitterEnabled && channel.alarms.transmissionRatePps.phase !== "normal") {
      return { id: `${id}.squitter`, text: `${txp} → ${id.toUpperCase()} → Squitter Pulse: chọn On → Apply.` };
    }
    if (tx.identKeying !== "on" && (channel.alarms.identCode.phase !== "normal" || channel.alarms.replyEfficiencyPct.phase !== "normal")) {
      return { id: `${id}.ident`, text: `${txp} → ${id.toUpperCase()} → IDENT Keying: chọn On → Apply.` };
    }
    if (channel.alarms.pulseSpacingUs.phase === "normal" || tx.spacingOffsetUs === offsetUs) continue;
    // The spacing editor owns its draft locally. Only its dedicated Apply is
    // observable by the simulator, so describe that single control together.
    if (state.keylock === "MAINT" && state.session.level === 3 && state.session.origin === "local") {
      const trial = executeDme320Command(state, { type: "set-transponder-spacing-offset", transponderId: id, offsetUs });
      const channels = Object.values(trial.state.monitors.mon1.channels);
      if (!trial.accepted || !channels.some(c => c.sourceTransponder === id && c.alarms.pulseSpacingUs.phase === "normal")) continue;
    }
    return { id: `${id}.spacingOffsetUs`, text: `${txp} → ${id.toUpperCase()} Spacing Offset: nhập ${offsetUs} µs → Apply ngay dưới ô này.` };
  }
  return null;
}

export function getDme320GuideStep(state: Dme320SimulationState, connection?: {
  connected: boolean; guestSession: boolean; origin: string;
}): PracticeGuideStep | null {
  const definition = state.scenario.definition;
  if (!state.scenario.active || !definition) return null;
  const result = evaluateDme320Scenario(state);
  if (result.solved) return solved;
  const maintenance = maintenanceStep(state, definition.configuration);
  const level = maintenance ? 3 : 2;
  if (connection && !connection.connected) return { id: "connect", text: "File → New Connection → LAB-DME Local Ethernet → Connect." };
  if ((connection?.origin ?? state.session.origin) !== "local") {
    return { id: "reconnect", text: "File → Reconnect → LAB-DME Local Ethernet → Connect." };
  }
  if (connection?.guestSession || (state.session.userId && (state.session.level < level || state.session.origin !== "local"))) {
    return { id: "logout", text: `File → Logout để đổi sang tài khoản PMDT Local Level ${level}.` };
  }
  if (!state.session.userId) return { id: "login", text: `File → Login: đăng nhập PMDT Local Level ${level}${level === 2 ? " hoặc 3" : ""}.` };
  if (maintenance && state.keylock !== "MAINT") return { id: "maint", text: "Tools → Keylock → MAINT để mở quyền Maintenance và Bypass cả hai monitor." };
  if (!maintenance && state.keylock !== "LOCAL") return local;
  if (definition.successCriteria.requireMainPowerRecovery && !result.blockers.length
    && result.checks.every(item => item.passed || item.id === "monitor-auto")) {
    return { id: "monitor-auto", text: "Tools → Monitor Bypass → Set Both Auto để đưa cả hai Monitor về Auto." };
  }
  if (Object.values(state.monitors).some(m => m.mode !== "bypass")) return bypass;
  if (maintenance) return maintenance;
  const { running, draft, draftDirty } = state.config;
  for (const id of DME320_SCENARIO_TRANSPONDERS) {
    const tx = state.transmitters[id];
    if (tx.route === "load" && running.station.standbyMode === "cold") continue;
    if (tx.shutdown || state.systemShutdown) return { id: "shutdown", text: "Máy đã khóa Shutdown. Tools → System Reset sẽ khởi động lại bài từ đầu." };
    const path = `Tools → Power and RF Control → ${id.toUpperCase()}`;
    if (tx.dcPower === "off") return { id: `${id}.dc`, text: `${path} DC power: chọn DC ON.` };
    if (!tx.rfEnabled && !tx.interlocked) return { id: `${id}.rf`, text: `${path} RF output: chọn RF ON.` };
  }
  const edits = setupEdits(definition.configuration).filter(edit => !definition.successCriteria.requireMainPowerRecovery || edit.id !== "station.powerOutputWatts");
  if (definition.successCriteria.requireMainPowerRecovery) {
    const assigned = definition.configuration;
    const stationPower = assigned.station.powerOutputWatts;
    const main = definition.runtime.mainTransponder;
    if (state.mainTransponder !== main) return { id: "main", text: `Tools → Main TXP Selection → Select ${main.toUpperCase()} Main.` };
    if (state.transmitters[main].route !== "antenna" && running.transmitters[main].outputPowerPercent === 100
      && state.monitors.mon1.channels.standby.overallStatus === "normal" && state.monitors.mon2.channels.standby.overallStatus === "normal") {
      return { id: "route", text: `Tools → Change Over: đưa ${main.toUpperCase()} trở lại anten.` };
    }
    edits.push({ id: "standby", text: `Setup → Station Setup → Standby Mode: ${assigned.station.standbyMode}.`,
      write: c => { c.station.standbyMode = assigned.station.standbyMode; } });
    const labels = { votingLogic: "MON Voting Logic", monitorActionDelayMs: "Monitor Action Delay",
      postChangeoverHoldoffMs: "Post-changeover Holdoff", identFaultDelayMs: "IDENT Fault Delay",
      selfTestHoldoffMs: "Self-Test Holdoff", powerOnHoldoffMs: "Power-On Holdoff" };
    for (const key of changedDme320MonitorSettings(state)) {
      edits.push({ id: `monitor.${key}`, text: `Setup → Monitor Setup → ${labels[key]}: ${assigned.monitor[key]}${key === "votingLogic" ? "" : " ms"}.`,
        write: c => { Object.assign(c.monitor, { [key]: assigned.monitor[key] }); } });
    }
    edits.unshift({ id: "station.assignedPower", text: `Setup → Station Setup → Power Output: đặt ${stationPower} W.`,
      write: c => { c.station.powerOutputWatts = stationPower; } });
  }
  for (const parameter of changedDme320Limits(state)) {
    const limit = definition.configuration.monitor.limits[parameter];
    edits.unshift({ id: `limits.${parameter}`, text: `Setup → Monitor Limit Setup → ${DME320_PARAMETER_LABELS[parameter]}: khôi phục Alarm / Warning / Nominal / Warning / Alarm: ${[limit.alarmLow, limit.warningLow, limit.nominal, limit.warningHigh, limit.alarmHigh].map(v => v ?? "—").join(" / ")}; ${limit.classification}, ${limit.alarmDelayMs / 1000} s.`,
      write: c => { c.monitor.limits[parameter] = structuredClone(limit); } });
  }
  const step = nextSetupEdit(running, draft, draftDirty, edits, config => {
    const edited = executeDme320Command(state, { type: "set-draft-config", config });
    if (!edited.accepted) return false;
    const applied = executeDme320Command(edited.state, { type: "apply-draft" });
    if (!applied.accepted) return false;
    let projected = applied.state;
    // Verify a possible changeover only on a detached copy. Never command live RF from the guide.
    const main = definition.runtime.mainTransponder;
    if (definition.successCriteria.requireMainPowerRecovery && projected.transmitters[main].route !== "antenna") {
      const transfer = executeDme320Command(projected, { type: "changeover" });
      if (!transfer.accepted) return false;
      projected = transfer.state;
    }
    const evaluation = evaluateDme320Scenario(projected);
    return !evaluation.blockers.length && evaluation.checks.length > 0
      && evaluation.checks.every(item => item.passed || item.id === "monitor-auto");
  }, "Restore Draft");
  if (step) return step;
  return { id: "blocked", text: `Báo giảng viên: ${result.checks.find(c => !c.passed)?.detail ?? "Thiếu tiêu chí"}. Chưa xác minh được cách sửa qua PMDT.` };
}
