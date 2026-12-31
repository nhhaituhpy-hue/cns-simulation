import { hasSameJsonShape as hasExactShape } from "@/lib/simulator-config/shape";
import { cloneDvor220, createDefaultDvor220Configuration, createInitialDvor220State } from "./defaults";
import { createNativeParameterEvidence } from "@/lib/simulator-config/native-parameter-evidence";
import {
  advanceDvor220Time,
  synchronizeDvor220Clock,
  deriveDvor220AssignedSignal,
  deriveDvor220Snapshot,
  isDvor220MonitorChannelEnabled,
  reconcileDvor220State,
} from "./engine";
import {
  DVOR220_MONITOR_CHANNEL_IDS,
  DVOR220_MONITOR_IDS,
  DVOR220_MONITOR_PARAMETERS,
  DVOR220_RF_OUTPUT_IDS,
  DVOR220_TRANSMITTER_IDS,
  type Dvor220DeviceState,
  type Dvor220InjectedFault,
  type Dvor220ScenarioDefinition,
  type Dvor220ScenarioEvaluation,
  type Dvor220Snapshot,
  type Dvor220TransmitterId,
} from "./types";
import { validateDvor220Configuration } from "./validation";

export const DVOR220_SCENARIO_SCHEMA_VERSION = 1 as const;

function defaultTemperatures() {
  return {
    tx1: { cma: 35.5, usb: 36, lsb: 36.2 },
    tx2: { cma: 34.8, usb: 35.2, lsb: 35.4 },
  } satisfies Dvor220ScenarioDefinition["runtime"]["temperaturesC"];
}

export function createDefaultDvor220ScenarioDefinition(): Dvor220ScenarioDefinition {
  return {
    schemaVersion: DVOR220_SCENARIO_SCHEMA_VERSION,
    id: "custom-dvor220-scenario",
    name: "Custom DVOR 220 Scenario",
    description: "Session-only training baseline derived from Đài TEST/TST.",
    difficulty: "basic",
    configuration: createDefaultDvor220Configuration(),
    runtime: {
      mainTransmitterId: "tx1",
      startMonitorBypassed: true,
      acAvailable: true,
      batteryRemainingMinutes: 240,
      temperaturesC: defaultTemperatures(),
      environment: {
        temperatureC: 24,
        smoke: false,
        intrusion: false,
      },
      antennaVswr: [],
      faults: [],
      measurementOverrides: [],
    },
    successCriteria: {
      requireServiceNormal: true,
      requireEnabledMonitorChannelsNormal: true,
      requireNoPrimaryAlarm: true,
    },
  };
}

export function createCarrierAnd9960DegradationScenario(): Dvor220ScenarioDefinition {
  const scenario = createDefaultDvor220ScenarioDefinition();
  scenario.id = "tx1-carrier-9960-degradation";
  scenario.name = "Suy giảm công suất sóng mang và điều chế 9960 Hz";
  scenario.description = "Kiểm tra hiện trạng, xác định nguyên nhân và khôi phục hoạt động bình thường.";
  scenario.difficulty = "intermediate";
  scenario.configuration.transmitters.tx1.carrierScalePercent = 50;
  scenario.configuration.transmitters.tx1.sidebandPowerW = {
    usbCos: 0.32,
    usbSin: 0.32,
    lsbCos: 0.32,
    lsbSin: 0.32,
  };
  scenario.configuration.transmitterLimits.carrierPower.lowerAlarm = 60;
  scenario.configuration.transmitterLimits.carrierPower.lowerWarning = 80;
  scenario.configuration.monitor.measurementAverageCount = 2;
  return scenario;
}

export const DVOR220_BUILT_IN_SCENARIOS = [
  { id: "default", label: "New from Đài TEST/TST", create: createDefaultDvor220ScenarioDefinition },
  { id: "carrier-9960", label: "TX1 Carrier + 9960 Hz degradation", create: createCarrierAnd9960DegradationScenario },
] as const;

function preserveSessionContext(fresh: Dvor220DeviceState, current: Dvor220DeviceState) {
  fresh.keylock = current.keylock;
  fresh.connection = cloneDvor220(current.connection);
  fresh.session = cloneDvor220(current.session);
  fresh.accounts = cloneDvor220(current.accounts);
  fresh.history.parameterChanges = cloneDvor220(current.history.parameterChanges);
}

function setRfOutputs(state: Dvor220DeviceState, transmitterId: Dvor220TransmitterId, on: boolean) {
  for (const output of DVOR220_RF_OUTPUT_IDS) state.transmitters[transmitterId].rfOutputs[output] = on;
}

function applyScenarioRuntime(
  state: Dvor220DeviceState,
  scenario: Dvor220ScenarioDefinition,
) {
  const mainId = scenario.runtime.mainTransmitterId;
  const standbyId = mainId === "tx1" ? "tx2" : "tx1";
  const outputOn = scenario.configuration.station.transmitterOutputOnBoot;
  const standbyAvailable = scenario.configuration.station.equipmentVersion === "dual";
  const standbyOn = standbyAvailable && scenario.configuration.station.standbyMode === "hot";

  state.transmitters[mainId].designation = "main";
  state.transmitters[mainId].path = "antenna";
  state.transmitters[mainId].powerOn = true;
  setRfOutputs(state, mainId, outputOn);

  state.transmitters[standbyId].designation = "standby";
  state.transmitters[standbyId].path = standbyOn ? "load" : "disconnected";
  state.transmitters[standbyId].powerOn = standbyOn;
  setRfOutputs(state, standbyId, standbyOn && outputOn);

  for (const transmitterId of DVOR220_TRANSMITTER_IDS) {
    state.transmitters[transmitterId].temperaturesC = cloneDvor220(
      scenario.runtime.temperaturesC[transmitterId],
    );
  }
  for (const monitorId of DVOR220_MONITOR_IDS) {
    state.monitors[monitorId].bypassRequested = scenario.runtime.startMonitorBypassed;
  }

  state.power.acAvailable = scenario.runtime.acAvailable;
  state.power.batteryRemainingMs = Math.max(
    0,
    Math.min(state.power.batteryCapacityMs, scenario.runtime.batteryRemainingMinutes * 60_000),
  );
  state.environment.temperatureC = scenario.runtime.environment.temperatureC;
  state.environment.smoke = scenario.runtime.environment.smoke;
  state.environment.intrusion = scenario.runtime.environment.intrusion;
  state.faults = [
    ...cloneDvor220(scenario.runtime.faults),
    ...scenario.runtime.antennaVswr.map((entry) => ({
      id: `scenario-antenna-${entry.antenna}`,
      kind: "antenna-vswr" as const,
      antenna: entry.antenna,
      usbVswr: entry.usbVswr,
      lsbVswr: entry.lsbVswr,
    })),
  ];
  state.measurementOverrides = cloneDvor220(scenario.runtime.measurementOverrides);
}

// Exercise only the detached equipment. Give the operator the resulting RF
// path and timed LMI history, not a simulated login or extra attempt time.
function handOverDvor220Protection(seed: Dvor220DeviceState) {
  const { monitor, system } = seed.configuration.running;
  const averagingMs = monitor.measurementAverageCount * 100;
  const readyMs = Math.max(averagingMs, monitor.powerOnHoldoffMs);
  let state = advanceDvor220Time(seed, readyMs);
  if (state.executive.pendingSinceMs !== null) {
    const delay = state.executive.phase === "pending-shutdown"
      ? system.controlFaultShutdownDelayMs : monitor.executiveAlarmDelayMs;
    const remaining = state.executive.pendingSinceMs + delay - state.nowMs;
    state = advanceDvor220Time(state, Math.max(0, remaining));
  }
  if (state.executive.changeoverFlag) {
    // Show the new signal rather than stale samples from the failed TX.
    state = advanceDvor220Time(state, averagingMs);
  } else if (!state.executive.phase.startsWith("shutdown")) {
    return seed;
  }
  const elapsed = state.nowMs - seed.nowMs;
  const result = synchronizeDvor220Clock(state, seed.nowMs);
  for (const row of result.history.lmi) row.timestampMs -= elapsed;
  return result;
}

export function startDvor220Scenario(
  current: Dvor220DeviceState,
  definition: Dvor220ScenarioDefinition,
): Dvor220DeviceState {
  const scenario = cloneDvor220(definition);
  let next = createInitialDvor220State({
    nowMs: current.nowMs,
    configuration: scenario.configuration,
  });
  next.keylock = current.keylock;
  applyScenarioRuntime(next, scenario);
  next = reconcileDvor220State(next);
  if (!scenario.runtime.startMonitorBypassed && current.keylock !== "MAINT") {
    next = handOverDvor220Protection(next);
  }
  preserveSessionContext(next, current);
  next.scenario = {
    active: true,
    definition: scenario,
    startedAtMs: current.nowMs,
  };
  next.parameterEvidence = createNativeParameterEvidence("dvor-220", scenario.id, current.nowMs);

  return next;
}

export function restartDvor220Scenario(current: Dvor220DeviceState): Dvor220DeviceState | null {
  if (!current.scenario.active || !current.scenario.definition) return null;
  return startDvor220Scenario(current, current.scenario.definition);
}

export function endDvor220Scenario(current: Dvor220DeviceState): Dvor220DeviceState {
  let next = createInitialDvor220State({
    nowMs: current.nowMs,
    configuration: createDefaultDvor220Configuration(),
  });
  preserveSessionContext(next, current);
  next.scenario = { active: false, definition: null, startedAtMs: null };
  next = reconcileDvor220State(next);
  return next;
}

export function previewDvor220Scenario(
  definition: Dvor220ScenarioDefinition,
  nowMs = 0,
): { device: Dvor220DeviceState; snapshot: Dvor220Snapshot } {
  const seed = createInitialDvor220State({ nowMs });
  let device = startDvor220Scenario(seed, definition);
  if (definition.runtime.startMonitorBypassed) {
    device = advanceDvor220Time(device, definition.configuration.monitor.measurementAverageCount * 100);
  }
  return { device, snapshot: deriveDvor220Snapshot(device) };
}

export function evaluateDvor220Scenario(
  state: Dvor220DeviceState,
  snapshot = deriveDvor220Snapshot(state),
): Dvor220ScenarioEvaluation {
  const definition = state.scenario.definition;
  if (!state.scenario.active || !definition) {
    return { solved: false, correctable: true, checks: [], blockers: [] };
  }

  const blockers = definition.runtime.measurementOverrides.length > 0
    ? ["Forced Monitor overrides are active and can hide PMDT corrections."]
    : [];
  const assigned = definition.configuration;
  const running = state.configuration.running;
  const changedChannels = DVOR220_MONITOR_CHANNEL_IDS.filter((id) => {
    const required = isDvor220MonitorChannelEnabled(assigned, id);
    const original = assigned.monitor.channels[id];
    const current = running.monitor.channels[id];
    return required !== isDvor220MonitorChannelEnabled(running, id)
      || (required && (current.type !== original.type || current.executiveAction !== original.executiveAction));
  });
  const signal = deriveDvor220AssignedSignal(state, assigned);
  const enabledChannels = DVOR220_MONITOR_IDS.flatMap((monitorId) =>
    DVOR220_MONITOR_CHANNEL_IDS.filter((id) => signal.monitors[monitorId].channels[id].enabled)
      .map((id) => ({
        name: `${monitorId}/${id}`.toUpperCase(),
        live: snapshot.monitors[monitorId].channels[id],
        reference: signal.monitors[monitorId].channels[id],
      })),
  );
  const primaryAlarmActive = enabledChannels.some(({ live, reference }) => live.primaryAlarm || reference.primaryAlarm);
  const abnormal = enabledChannels.find(({ live, reference }) => live.status !== "normal" || reference.status !== "normal");
  const allEnabledChannelsNormal = enabledChannels.length > 0 && !abnormal;
  const signalDetail = abnormal?.live.stabilizing ? `${abnormal.name}: wait for averaging.`
    : abnormal ? `${abnormal.name}: check signal and calibration against assigned limits.` : "No active channels.";
  const serviceNormal = snapshot.serviceStatus === "normal" && signal.serviceStatus === "normal";
  const checks = [
    ...(definition.successCriteria.requireServiceNormal ? [{
      id: "service",
      label: "Service status",
      passed: serviceNormal,
      detail: snapshot.serviceStatus !== "normal" || serviceNormal ? snapshot.serviceStatus.toUpperCase()
        : `${signal.serviceStatus.toUpperCase()} under assigned limits. Check RF, calibration and alarms.`,
    }] : []),
    ...(definition.successCriteria.requireEnabledMonitorChannelsNormal ? [{
      id: "monitors",
      label: "Enabled monitor channels",
      passed: allEnabledChannelsNormal,
      detail: allEnabledChannelsNormal ? "All Normal" : signalDetail,
    }] : []),
    ...(definition.successCriteria.requireNoPrimaryAlarm ? [{
      id: "primary",
      label: "Primary alarms",
      passed: !primaryAlarmActive,
      detail: primaryAlarmActive ? "Check primary alarms against assigned limits." : "Clear",
    }] : []),
  ];
  if (!checks.length) return { solved: false, correctable: false, checks, blockers: [...blockers, "Select a success criterion."] };
  const coverage = enabledChannels.length > 0 && changedChannels.length === 0;
  checks.push({
    id: "monitor-coverage",
    label: "Monitor channels",
    passed: coverage,
    detail: coverage ? "Assigned channels active" : changedChannels.length
      ? `Monitor Setup: restore Type and Executive Action for ${changedChannels.join(", ").toUpperCase()}.`
      : "Monitor Setup: no active channels in the assignment. Contact the instructor.",
  });
  const mainId = definition.runtime.mainTransmitterId;
  const requiredSamples = assigned.monitor.measurementAverageCount;
  const faultyMonitor = DVOR220_MONITOR_IDS.find((id) => snapshot.monitors[id].hardwareStatus !== "normal");
  const forced = state.faults.some((fault) => fault.kind === "monitor-parameter"
    && isDvor220MonitorChannelEnabled(assigned, fault.channelId)) || state.measurementOverrides.length > 0;
  const averaged = enabledChannels.length > 0 && enabledChannels.every(({ live }) =>
    !live.stabilizing && live.sampleCount >= requiredSamples);
  checks.push({
    id: "monitor-samples",
    label: "Monitor averaging",
    passed: !faultyMonitor && !forced && averaged,
    detail: faultyMonitor ? `Check ${faultyMonitor.toUpperCase()} hardware.`
      : forced ? "Clear forced Monitor readings before verifying the RF signal."
      : averaged ? "Stable" : running.monitor.measurementAverageCount < requiredSamples
      ? "Monitor Setup: restore the assigned sample count."
      : "Wait for averaging on all assigned channels.",
  });
  const hotStandby = assigned.station.equipmentVersion === "dual" && assigned.station.standbyMode === "hot";
  const muted = DVOR220_TRANSMITTER_IDS.find((id) => (id === mainId || hotStandby)
    && (!state.transmitters[id].powerOn || DVOR220_RF_OUTPUT_IDS.some((output) => state.transmitters[id].rfOutputs[output] !== true)));
  const onAir = snapshot.activeTransmitterId === mainId && !muted;
  checks.push({
    id: "assigned-rf",
    label: "Assigned RF path",
    passed: onAir,
    detail: onAir ? "On air" : muted ? `Restore ${muted.toUpperCase()} power and RF outputs.`
      : `Restore ${mainId.toUpperCase()} on the antenna.`,
  });
  const auto = (state.keylock === "LOCAL" || state.keylock === "REM")
    && DVOR220_MONITOR_IDS.every((id) => state.monitors[id].bypassRequested === false);
  checks.push({
    id: "monitor-auto",
    label: "MON1/MON2 Auto",
    passed: auto,
    detail: auto ? "Auto" : state.keylock === "MAINT"
      ? "Leave MAINT, then check both monitors are in Auto."
      : "After recovery: Monitor Bypass → Set Both Auto.",
  });
  const correctable = blockers.length === 0;
  return {
    solved: correctable && checks.every((check) => check.passed),
    correctable,
    checks,
    blockers,
  };
}

function hasSameJsonShape(value: unknown, reference: unknown): boolean {
  if (reference === null || value === null) return reference === value;
  if (Array.isArray(reference)) return Array.isArray(value);
  if (typeof reference !== "object") return typeof value === typeof reference;
  if (typeof value !== "object" || Array.isArray(value)) return false;
  const source = value as Record<string, unknown>;
  const target = reference as Record<string, unknown>;
  const sourceKeys = Object.keys(source).sort();
  const targetKeys = Object.keys(target).sort();
  return sourceKeys.length === targetKeys.length
    && sourceKeys.every((key, index) => key === targetKeys[index] && hasSameJsonShape(source[key], target[key]));
}

function validFault(fault: unknown): fault is Dvor220InjectedFault {
  if (!fault || typeof fault !== "object") return false;
  const candidate = fault as Partial<Dvor220InjectedFault> & { kind?: string; id?: string };
  return typeof candidate.id === "string"
    && [
      "transmitter-unit",
      "monitor-hardware",
      "monitor-parameter",
      "pdc",
      "antenna-vswr",
      "communication",
      "environment",
    ].includes(candidate.kind ?? "");
}

export function validateDvor220ScenarioDefinition(
  definition: Dvor220ScenarioDefinition,
): string[] {
  const issues: string[] = [];
  if (definition.schemaVersion !== DVOR220_SCENARIO_SCHEMA_VERSION) issues.push("Unsupported scenario schema version.");
  if (!definition.id.trim()) issues.push("Scenario ID is required.");
  if (!definition.name.trim()) issues.push("Scenario name is required.");
  issues.push(...validateDvor220Configuration(definition.configuration)
    .filter((item) => item.severity === "error")
    .map((item) => `${item.path}: ${item.message}`));
  if (!Number.isFinite(definition.runtime.batteryRemainingMinutes) || definition.runtime.batteryRemainingMinutes < 0) {
    issues.push("Battery remaining time must be a non-negative finite number.");
  }
  for (const transmitterId of DVOR220_TRANSMITTER_IDS) {
    for (const [unit, value] of Object.entries(definition.runtime.temperaturesC[transmitterId])) {
      if (!Number.isFinite(value) || value < -100 || value > 200) {
        issues.push(`${transmitterId.toUpperCase()} ${unit.toUpperCase()} temperature must be between -100 and 200 °C.`);
      }
    }
  }
  if (!Number.isFinite(definition.runtime.environment.temperatureC)) issues.push("Ambient temperature must be finite.");
  for (const antenna of definition.runtime.antennaVswr) {
    if (!Number.isInteger(antenna.antenna) || antenna.antenna < 1 || antenna.antenna > 48) {
      issues.push("Antenna number must be an integer from 1 to 48.");
    }
    if (!Number.isFinite(antenna.usbVswr) || !Number.isFinite(antenna.lsbVswr) || antenna.usbVswr < 1 || antenna.lsbVswr < 1) {
      issues.push(`Antenna ${antenna.antenna} VSWR must be finite and at least 1.00:1.`);
    }
  }
  if (!definition.runtime.faults.every(validFault)) issues.push("One or more typed faults are invalid.");
  for (const override of definition.runtime.measurementOverrides) {
    if (!DVOR220_MONITOR_IDS.includes(override.monitorId)
      || !DVOR220_MONITOR_CHANNEL_IDS.includes(override.channelId)
      || !DVOR220_MONITOR_PARAMETERS.includes(override.parameter)
      || !Number.isFinite(override.value)) {
      issues.push("One or more forced Monitor overrides are invalid.");
      break;
    }
  }
  return [...new Set(issues)];
}

export function parseDvor220ScenarioDefinition(value: unknown): Dvor220ScenarioDefinition | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<Dvor220ScenarioDefinition>;
  const reference = createDefaultDvor220ScenarioDefinition();
  const config = candidate.configuration;
  if (!config || typeof config !== "object" || Array.isArray(config)) return null;
  // Early v1 scenarios predate Environmental Setup. Only fill an absent branch
  // in the read model. runtime.environment holds independent fault conditions.
  const configuration = Object.hasOwn(config, "environment")
    ? config
    : { ...config, environment: reference.configuration.environment };
  if (candidate.schemaVersion !== DVOR220_SCENARIO_SCHEMA_VERSION
    || typeof candidate.id !== "string"
    || typeof candidate.name !== "string"
    || typeof candidate.description !== "string"
    || !["basic", "intermediate", "advanced"].includes(candidate.difficulty ?? "")
    || !hasSameJsonShape(configuration, reference.configuration)
    || !hasExactShape(configuration.environment, reference.configuration.environment)
    || !candidate.runtime
    || !candidate.successCriteria) {
    return null;
  }
  const parsed = cloneDvor220({ ...candidate, configuration } as Dvor220ScenarioDefinition);
  try {
    return validateDvor220ScenarioDefinition(parsed).length === 0 ? parsed : null;
  } catch {
    return null;
  }
}
