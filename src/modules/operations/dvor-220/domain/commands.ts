import { configurationsEqual, mergeDvor220Patch } from "./configuration";
import { createNativeParameterEvidence, recordNativeParameterChanges } from "@/lib/simulator-config/native-parameter-evidence";
import { cloneDvor220, createDvor220AdvancedControls, createInitialDvor220State } from "./defaults";
import {
  collectChangedConfigFields,
  createParameterChangeLogEntries,
  prependParameterChangeLogEntries,
} from "@/lib/simulator-config/parameter-change";
import {
  appendDvor220Log,
  deriveDvor220Snapshot,
  dvor220NominalTransmitterSetpoint,
  getDvor220GroundCheckDurationMs,
  reconcileDvor220State,
  resetDvor220MonitorAveragesMutating,
} from "./engine";
import {
  getDvor220PermissionDecision,
  isDvor220LocalConnection,
  isDvor220MonitorEffectivelyBypassed,
} from "./permissions";
import {
  endDvor220Scenario,
  restartDvor220Scenario,
  startDvor220Scenario,
  validateDvor220ScenarioDefinition,
} from "./scenario";
import {
  DVOR220_MONITOR_CHANNEL_IDS,
  DVOR220_MONITOR_IDS,
  DVOR220_RF_OUTPUT_IDS,
  DVOR220_TRANSMITTER_IDS,
  type Dvor220CalibrationTarget,
  type Dvor220CalibrationValues,
  type Dvor220Command,
  type Dvor220CommandResult,
  type Dvor220Configuration,
  type Dvor220DeviceState,
  type Dvor220Permission,
  type Dvor220TransmitterId,
  type Dvor220UserAccount,
} from "./types";
import { hasDvor220ConfigurationErrors, isDvor220AdvancedControlValue, validateDvor220Configuration } from "./validation";

function failure(state: Dvor220DeviceState, error: string): Dvor220CommandResult {
  return { ok: false, state, error };
}

function success(state: Dvor220DeviceState): Dvor220CommandResult {
  return { ok: true, state };
}

function requirePermission(
  state: Dvor220DeviceState,
  permission: Dvor220Permission,
): string | null {
  const decision = getDvor220PermissionDecision(state, permission);
  return decision.allowed ? null : decision.reason ?? "Permission denied.";
}

function userSource(state: Dvor220DeviceState) {
  return state.session.username ? "PMDT" as const : "SYSTEM" as const;
}

function recordControl(state: Dvor220DeviceState, message: string) {
  appendDvor220Log(state, "control", message, userSource(state));
  if (state.session.username) state.session.lastActivityAtMs = state.nowMs;
}

function setAllRfOutputs(state: Dvor220DeviceState, transmitterId: Dvor220TransmitterId, on: boolean) {
  for (const output of DVOR220_RF_OUTPUT_IDS) state.transmitters[transmitterId].rfOutputs[output] = on;
}

function mainTransmitterId(state: Dvor220DeviceState): Dvor220TransmitterId {
  return DVOR220_TRANSMITTER_IDS.find((id) => state.transmitters[id].designation === "main") ?? "tx1";
}

export function synchronizeRuntimeWithConfiguration(state: Dvor220DeviceState) {
  const running = state.configuration.running;
  if (running.station.equipmentVersion === "single") {
    state.transmitters.tx2.powerOn = false;
    state.transmitters.tx2.path = "disconnected";
    setAllRfOutputs(state, "tx2", false);
    state.transmitters.tx1.designation = "main";
    state.transmitters.tx2.designation = "standby";
  }
  state.power.batteryCapacityMs = running.battery.backupRuntimeMinutes * 60_000;
  state.power.batteryRemainingMs = Math.min(state.power.batteryRemainingMs, state.power.batteryCapacityMs);
  state.power.batteryPresent = running.optionalUnits.battery;
  resetDvor220MonitorAveragesMutating(state);
}

function restoreAfterReset(state: Dvor220DeviceState) {
  for (const id of DVOR220_TRANSMITTER_IDS) {
    state.transmitters[id].advancedControls = createDvor220AdvancedControls();
  }
  const mainId = mainTransmitterId(state);
  const standbyId = mainId === "tx1" ? "tx2" : "tx1";
  const configuration = state.configuration.running;
  const outputOn = configuration.station.transmitterOutputOnBoot;

  state.transmitters[mainId].powerOn = true;
  state.transmitters[mainId].path = "antenna";
  state.transmitters[mainId].reverseFaultLatched = false;
  setAllRfOutputs(state, mainId, outputOn);

  const standbyAvailable = configuration.station.equipmentVersion === "dual";
  const standbyOn = standbyAvailable && configuration.station.standbyMode === "hot";
  state.transmitters[standbyId].powerOn = standbyOn;
  state.transmitters[standbyId].path = standbyOn ? "load" : "disconnected";
  state.transmitters[standbyId].reverseFaultLatched = false;
  setAllRfOutputs(state, standbyId, standbyOn && outputOn);

  state.executive = {
    phase: "idle",
    pendingSinceMs: null,
    powerOnHoldoffUntilMs: configuration.monitor.powerOnHoldoffMs > 0
      ? state.nowMs + configuration.monitor.powerOnHoldoffMs
      : null,
    postChangeoverUntilMs: null,
    shutdownLockedUntilMs: null,
    changeoverCountSinceReset: 0,
    changeoverFlag: false,
    shutdownReason: null,
  };
  resetDvor220MonitorAveragesMutating(state);
}

function validateAccount(account: Dvor220UserAccount): string | null {
  if (!/^[A-Za-z][A-Za-z0-9]{0,15}$/.test(account.username)) {
    return "Username must start with a letter and contain at most 16 alphanumeric characters.";
  }
  if (account.password.length > 16) return "Password is limited to 16 characters.";
  if (account.level < 1 || account.level > 3) return "User level must be 1, 2 or 3.";
  return null;
}

function login(
  state: Dvor220DeviceState,
  username: string,
  password: string,
): Dvor220CommandResult {
  if (!state.connection.connected) return failure(state, "Connect to an equipment profile before login.");
  const normalized = username.trim().toLocaleLowerCase();
  const account = state.accounts.find(
    (candidate) => candidate.username.toLocaleLowerCase() === normalized && candidate.password === password,
  );
  if (!account) {
    state.session.failedLoginCount += 1;
    appendDvor220Log(state, "event", `Failed login attempt for ${username.trim() || "<blank>"}`, "PMDT");
    return failure(state, "Invalid username or password.");
  }
  state.session = {
    username: account.username,
    level: account.level,
    loggedInAtMs: state.nowMs,
    lastActivityAtMs: state.nowMs,
    failedLoginCount: state.session.failedLoginCount,
  };
  appendDvor220Log(state, "event", `User logged in: ${account.username}`, "PMDT");
  return success(state);
}

type SingleCalibrationTarget = Exclude<Dvor220CalibrationTarget, { kind: "monitor-frequency" }>;

function calibrationSlot(values: Dvor220CalibrationValues, target: SingleCalibrationTarget): { factors: Record<string, number>; key: string } {
  if (target.kind === "transmitter-reading") return { factors: values.transmitterReadingFactors[target.transmitterId], key: target.output };
  if (target.kind === "transmitter-setpoint") return { factors: values.transmitterSetpointFactors[target.transmitterId], key: target.parameter };
  if (target.kind === "pdc") return { factors: values.pdcFactors, key: target.parameter };
  if (target.parameter === "rfLevel") return { factors: values.monitorRfLevelOffsets[target.monitorId], key: target.channelId };
  if (target.parameter === "bearingError") {
    const offsets = values.monitorBearingErrorOffsets ??= {};
    const channels = offsets[target.monitorId] ??= {};
    channels[target.channelId] ??= 0;
    return { factors: channels as Record<string, number>, key: target.channelId };
  }
  return { factors: values.monitorFactors[target.monitorId][target.channelId], key: target.parameter };
}

function readCalibration(values: Dvor220CalibrationValues, target: SingleCalibrationTarget) {
  const { factors, key } = calibrationSlot(values, target);
  return factors[key];
}

function writeCalibration(values: Dvor220CalibrationValues, target: SingleCalibrationTarget, value: number) {
  if (target.kind === "monitor" && target.parameter === "bearingError") {
    values.monitorFactors[target.monitorId][target.channelId].bearingError = 1;
  }
  const { factors, key } = calibrationSlot(values, target);
  factors[key] = value;
}

function calibrationTargets(target: Dvor220CalibrationTarget): SingleCalibrationTarget[] {
  if (target.kind !== "monitor-frequency") return [target];
  return DVOR220_MONITOR_IDS.flatMap((monitorId) => DVOR220_MONITOR_CHANNEL_IDS.map((channelId) => ({
    kind: "monitor" as const, monitorId, channelId, parameter: "carrierFrequency" as const,
  })));
}

function applyCalibration(
  state: Dvor220DeviceState,
  command: Extract<Dvor220Command, { type: "calibrate" }>["calibration"],
): string | null {
  const reference = command.referenceValue;
  if (!Number.isFinite(reference)) return "Enter a finite calibration reference.";
  if (command.kind === "monitor-frequency") {
    if (reference <= 0 || DVOR220_MONITOR_IDS.some((id) => !Number.isFinite(command.readings[id]) || command.readings[id] <= 0)) {
      return "Frequency calibration requires positive readings for MON1 and MON2 and a positive reference.";
    }
    const targets = calibrationTargets(command);
    const factors = targets.map((target) => {
      if (target.kind !== "monitor") return NaN;
      const current = state.calibration.monitorFactors[target.monitorId].cha.carrierFrequency;
      return current * (reference / command.readings[target.monitorId]);
    });
    if (factors.some((factor) => !Number.isFinite(factor) || factor <= 0)) return "Invalid frequency calibration factor.";
    targets.forEach((target, index) => writeCalibration(state.calibration, target, factors[index]));
    return null;
  }

  const indicated = command.indicatedValue;
  if (!Number.isFinite(indicated)) return "A finite current reading is required.";
  const current = readCalibration(state.calibration, command);
  let next: number;
  if (command.kind === "transmitter-setpoint") {
    if (indicated <= 0 || reference <= 0) return "Setpoint calibration requires positive current and reference readings.";
    next = dvor220NominalTransmitterSetpoint(state.configuration.running, command.transmitterId, command.parameter) / reference;
    if (next <= 0 || !Number.isFinite(1 / next)) return "Invalid setpoint calibration factor.";
  } else if (command.kind === "pdc" && command.parameter === "carrierVswr") {
    if (indicated <= 1 || reference < 1) return "VSWR calibration requires a current reading above 1.00 and a reference of at least 1.00.";
    next = current * ((reference - 1) / (indicated - 1));
    if (!Number.isFinite(next)) return "Invalid VSWR calibration factor.";
    writeCalibration(state.calibration, command, next);
    return null;
  } else if (command.kind === "monitor" && (command.parameter === "rfLevel" || command.parameter === "bearingError")) {
    next = current + (reference - indicated);
    if (command.parameter === "bearingError") {
      const legacyFactor = state.calibration.monitorFactors[command.monitorId][command.channelId].bearingError;
      next = reference - (indicated - current) / legacyFactor;
    }
    if (!Number.isFinite(next)) return "Invalid monitor calibration offset.";
    writeCalibration(state.calibration, command, next);
    return null;
  } else {
    if (indicated === 0 || reference === 0) return "Calibration requires nonzero current and reference readings.";
    if (command.kind !== "monitor" && (indicated < 0 || reference < 0)) return "Power calibration requires positive readings.";
    next = current * (reference / indicated);
  }
  if (!Number.isFinite(next) || next === 0) return "Invalid calibration factor.";
  writeCalibration(state.calibration, command, next);
  return null;
}

function defaultCalibrationValue(target: SingleCalibrationTarget): number {
  return target.kind === "monitor" && (target.parameter === "rfLevel" || target.parameter === "bearingError") ? 0 : 1;
}

type TransmitterHelperSettings = Extract<
  Dvor220Command,
  { type: "apply-transmitter-helper" }
>["settings"];

function carrierSetpointW(
  configuration: Dvor220Configuration,
  transmitterId: Dvor220TransmitterId,
): number {
  return configuration.station.carrierPowerW
    * configuration.transmitters[transmitterId].carrierScalePercent
    / 100;
}

function applyPersistentSidebandTracking(
  previous: Dvor220Configuration,
  next: Dvor220Configuration,
) {
  for (const transmitterId of DVOR220_TRANSMITTER_IDS) {
    const previousTransmitter = previous.transmitters[transmitterId];
    const nextTransmitter = next.transmitters[transmitterId];
    if (!previousTransmitter.trackingEnabled || !nextTransmitter.trackingEnabled) continue;
    const previousCarrier = carrierSetpointW(previous, transmitterId);
    const nextCarrier = carrierSetpointW(next, transmitterId);
    if (previousCarrier <= 0 || previousCarrier === nextCarrier) continue;
    const ratio = nextCarrier / previousCarrier;
    for (const output of ["usbCos", "usbSin", "lsbCos", "lsbSin"] as const) {
      nextTransmitter.sidebandPowerW[output] *= ratio;
    }
  }
}

function writeTransmitterHelperSettings(
  configuration: Dvor220Configuration,
  transmitterId: Dvor220TransmitterId,
  settings: TransmitterHelperSettings,
) {
  const transmitter = configuration.transmitters[transmitterId];
  transmitter.carrierScalePercent = settings.carrierScalePercent;
  transmitter.sidebandPowerW = cloneDvor220(settings.sidebandPowerW);
  transmitter.trackingEnabled = settings.trackingEnabled;
}

function transmitterHelperSettingsChanged(
  left: Dvor220Configuration,
  right: Dvor220Configuration,
  transmitterId: Dvor220TransmitterId,
): boolean {
  const a = left.transmitters[transmitterId];
  const b = right.transmitters[transmitterId];
  return a.carrierScalePercent !== b.carrierScalePercent
    || a.trackingEnabled !== b.trackingEnabled
    || !configurationsEqual(a.sidebandPowerW, b.sidebandPowerW);
}

export function reduceDvor220Command(
  currentState: Dvor220DeviceState,
  command: Dvor220Command,
): Dvor220CommandResult {
  let state = cloneDvor220(currentState);

  switch (command.type) {
    case "connect": {
      state.connection = {
        connected: true,
        profile: cloneDvor220(command.profile),
        connectedAtMs: state.nowMs,
        txActive: true,
        rxActive: true,
      };
      appendDvor220Log(state, "event", `Connected to ${command.profile.name}`, "PMDT");
      if (command.profile.automaticLogin) {
        return login(
          state,
          command.profile.automaticLogin.username,
          command.profile.automaticLogin.password,
        );
      }
      return success(state);
    }

    case "disconnect": {
      if (state.connection.connected) appendDvor220Log(state, "event", "PMDT disconnected", "PMDT");
      state.connection = {
        connected: false,
        profile: null,
        connectedAtMs: null,
        txActive: false,
        rxActive: false,
      };
      state.session = {
        username: null,
        level: 0,
        loggedInAtMs: null,
        lastActivityAtMs: null,
        failedLoginCount: state.session.failedLoginCount,
      };
      return success(state);
    }

    case "login":
      return login(state, command.username, command.password);

    case "login-guest": {
      if (!state.connection.connected) return failure(state, "Connect before using guest access.");
      if (!state.configuration.running.system.allowGuestAccess) return failure(state, "Guest access is disabled.");
      state.session = {
        username: "Guest",
        level: 0,
        loggedInAtMs: state.nowMs,
        lastActivityAtMs: state.nowMs,
        failedLoginCount: state.session.failedLoginCount,
      };
      appendDvor220Log(state, "event", "Guest session opened", "PMDT");
      return success(state);
    }

    case "logout": {
      if (state.session.username) appendDvor220Log(state, "event", `User logged out: ${state.session.username}`, "PMDT");
      state.session = {
        username: null,
        level: 0,
        loggedInAtMs: null,
        lastActivityAtMs: null,
        failedLoginCount: state.session.failedLoginCount,
      };
      return success(state);
    }

    case "touch-activity":
      if (state.session.username) state.session.lastActivityAtMs = state.nowMs;
      return success(state);

    case "set-keylock": {
      state.keylock = command.mode;
      appendDvor220Log(state, "control", `Keylock changed to ${command.mode}`, "LMI");
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "select-main": {
      const denied = requirePermission(state, "control");
      if (denied) return failure(state, denied);
      if (state.configuration.running.station.equipmentVersion === "single" && command.transmitterId === "tx2") {
        return failure(state, "TX2 is unavailable in single-equipment configuration.");
      }
      for (const transmitterId of DVOR220_TRANSMITTER_IDS) {
        state.transmitters[transmitterId].designation = transmitterId === command.transmitterId ? "main" : "standby";
      }
      recordControl(state, `${command.transmitterId.toUpperCase()} selected as Main transmitter`);
      return success(state);
    }

    case "changeover": {
      const denied = requirePermission(state, "control");
      if (denied) return failure(state, denied);
      if (state.configuration.running.station.equipmentVersion === "single") {
        return failure(state, "Changeover is unavailable in single-equipment configuration.");
      }
      const snapshot = deriveDvor220Snapshot(state);
      const current = snapshot.activeTransmitterId;
      const next = DVOR220_TRANSMITTER_IDS.find((id) => id !== current);
      if (!current || !next) return failure(state, "No valid transmitter path is available for changeover.");
      state.transmitters[current].path = "load";
      state.transmitters[next].powerOn = true;
      state.transmitters[next].path = "antenna";
      if (!Object.values(state.transmitters[next].rfOutputs).some(Boolean)) setAllRfOutputs(state, next, true);
      state.executive.changeoverFlag = true;
      state.executive.phase = "post-changeover-holdoff";
      state.executive.pendingSinceMs = null;
      state.executive.postChangeoverUntilMs = state.nowMs + state.configuration.running.monitor.postChangeoverHoldoffMs;
      resetDvor220MonitorAveragesMutating(state);
      recordControl(state, `Manual changeover: ${current.toUpperCase()} to ${next.toUpperCase()}`);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "set-transmitter-power": {
      const denied = requirePermission(state, "control");
      if (denied) return failure(state, denied);
      const activeBefore = deriveDvor220Snapshot(state).activeTransmitterId;
      const runtime = state.transmitters[command.transmitterId];
      runtime.powerOn = command.on;
      if (!command.on) {
        runtime.path = "disconnected";
        setAllRfOutputs(state, command.transmitterId, false);
      } else if (runtime.path === "disconnected") {
        runtime.path = "load";
      }
      if (deriveDvor220Snapshot(state).activeTransmitterId !== activeBefore) {
        resetDvor220MonitorAveragesMutating(state);
      }
      if (command.on && state.configuration.running.monitor.powerOnHoldoffMs > 0) {
        state.executive.powerOnHoldoffUntilMs = state.nowMs + state.configuration.running.monitor.powerOnHoldoffMs;
      }
      recordControl(state, `${command.transmitterId.toUpperCase()} power ${command.on ? "On" : "Off"}`);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "set-rf-output": {
      const denied = requirePermission(state, "control");
      if (denied) return failure(state, denied);
      const runtime = state.transmitters[command.transmitterId];
      if (!runtime.powerOn && command.on) return failure(state, "Turn on transmitter DC power first.");
      runtime.rfOutputs[command.output] = command.on;
      recordControl(state, `${command.transmitterId.toUpperCase()} ${command.output} RF ${command.on ? "On" : "Off"}`);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "set-monitor-bypass": {
      const denied = requirePermission(state, "control");
      if (denied) return failure(state, denied);
      const monitorIds = command.monitorId ? [command.monitorId] : DVOR220_MONITOR_IDS;
      for (const monitorId of monitorIds) state.monitors[monitorId].bypassRequested = command.bypass;
      recordControl(state, `${command.monitorId?.toUpperCase() ?? "All monitors"} set to ${command.bypass ? "Bypass" : "Auto"}`);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "reset": {
      const denied = requirePermission(state, "control");
      if (denied) return failure(state, denied);
      if (
        state.executive.phase === "shutdown-locked" &&
        (state.executive.shutdownLockedUntilMs ?? Infinity) > state.nowMs
      ) return failure(state, "Reset is locked for at least 20 seconds after shutdown.");
      // Fig. 4-75: a protective trip is reset on the live equipment, not
      // by replaying the exercise (which would instantly trip again).
      if (state.scenario.active && state.scenario.definition?.runtime.startMonitorBypassed === false
        && (state.executive.changeoverCountSinceReset > 0 || state.executive.phase === "shutdown")) {
        restoreAfterReset(state);
        recordControl(state, "System Reset");
        return success(reconcileDvor220State(state));
      }
      if (state.scenario.active) {
        const restarted = restartDvor220Scenario(state);
        return restarted ? success(restarted) : failure(state, "The active scenario baseline is unavailable.");
      }
      state.configuration.running = cloneDvor220(state.configuration.flash);
      state.configuration.draft = cloneDvor220(state.configuration.flash);
      state.configuration.draftDirty = false;
      state.configuration.flashDirty = false;
      const savedCalibration = cloneDvor220(state.calibration.saved);
      state.calibration = {
        ...cloneDvor220(savedCalibration),
        saved: savedCalibration,
      };
      synchronizeRuntimeWithConfiguration(state);
      restoreAfterReset(state);
      recordControl(state, "System Reset restored non-volatile configuration and calibration");
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "set-advanced-control": {
      const denied = requirePermission(state, "control");
      if (denied) return failure(state, denied);
      if (!DVOR220_TRANSMITTER_IDS.includes(command.transmitterId)
        || !isDvor220AdvancedControlValue(command.control, command.value)) {
        return failure(state, "Invalid advanced control.");
      }
      if (command.control === "standbyAzimuthEmulation" && state.transmitters[command.transmitterId].designation === "main") {
        return failure(state, "Azimuth emulation is available only on the standby transmitter.");
      }
      const controls = state.transmitters[command.transmitterId].advancedControls ??= createDvor220AdvancedControls();
      if (command.control === "identKeying") controls.identKeying = command.value;
      else controls[command.control] = command.value as "normal" | "off";
      recordControl(state, `${command.transmitterId.toUpperCase()} ${command.control}: ${command.value}`);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "fault-clear": {
      const denied = requirePermission(state, "control");
      if (denied) return failure(state, denied);
      const targets = command.transmitterId ? [command.transmitterId] : DVOR220_TRANSMITTER_IDS;
      for (const transmitterId of targets) state.transmitters[transmitterId].reverseFaultLatched = false;
      recordControl(state, `Fault Clear${command.transmitterId ? ` ${command.transmitterId.toUpperCase()}` : ""}`);
      return success(state);
    }

    case "patch-draft": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      state.configuration.draft = mergeDvor220Patch<Dvor220Configuration>(
        state.configuration.draft,
        command.patch,
      );
      state.configuration.draftDirty = !configurationsEqual(state.configuration.draft, state.configuration.running);
      if (state.session.username) state.session.lastActivityAtMs = state.nowMs;
      return success(state);
    }

    case "replace-draft": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      state.configuration.draft = cloneDvor220(command.configuration);
      state.configuration.draftDirty = !configurationsEqual(state.configuration.draft, state.configuration.running);
      return success(state);
    }

    case "reset-draft": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      state.configuration.draft = cloneDvor220(state.configuration.running);
      state.configuration.draftDirty = false;
      return success(state);
    }

    case "apply-draft": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      const authoredFields = collectChangedConfigFields(state.configuration.running, state.configuration.draft);
      const nextRunning = cloneDvor220(state.configuration.draft);
      applyPersistentSidebandTracking(state.configuration.running, nextRunning);
      const issues = validateDvor220Configuration(nextRunning);
      const firstError = issues.find((item) => item.severity === "error");
      if (firstError) return failure(state, `${firstError.path}: ${firstError.message}`);
      const proof = recordNativeParameterChanges({ existing: state.history.parameterChanges,
        evidence: state.parameterEvidence ?? createNativeParameterEvidence("dvor-220", state.scenario.definition?.id ?? null, state.nowMs),
        before: state.configuration.running, after: nextRunning, timestampMs: state.nowMs, userName: state.session.username,
        authoredFields,
        phase: "apply", controlId: "apply-draft", actionLabel: "Configuration Apply" });
      state.history.parameterChanges = proof.logs;
      state.parameterEvidence = proof.evidence;
      state.configuration.running = nextRunning;
      state.configuration.draft = cloneDvor220(nextRunning);
      state.configuration.draftDirty = false;
      state.configuration.flashDirty = !configurationsEqual(state.configuration.running, state.configuration.flash);
      synchronizeRuntimeWithConfiguration(state);
      recordControl(state, "Running configuration applied");
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "apply-transmitter-helper": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      const transmitterIds = [...new Set(command.transmitterIds)];
      if (transmitterIds.length === 0) return failure(state, "Select at least one transmitter in Helper.");
      const nextRunning = cloneDvor220(state.configuration.running);
      for (const transmitterId of transmitterIds) {
        writeTransmitterHelperSettings(nextRunning, transmitterId, command.settings);
      }
      const firstError = validateDvor220Configuration(nextRunning).find(
        (item) => item.severity === "error" && item.path.startsWith("transmitters."),
      );
      if (firstError) return failure(state, `${firstError.path}: ${firstError.message}`);
      const proof = recordNativeParameterChanges({ existing: state.history.parameterChanges,
        evidence: state.parameterEvidence ?? createNativeParameterEvidence("dvor-220", state.scenario.definition?.id ?? null, state.nowMs),
        before: state.configuration.running, after: nextRunning, timestampMs: state.nowMs, userName: state.session.username,
        phase: "apply", controlId: "apply-transmitter-helper", actionLabel: "Transmitter Helper Apply" });
      state.history.parameterChanges = proof.logs;
      state.parameterEvidence = proof.evidence;
      for (const transmitterId of transmitterIds) {
        writeTransmitterHelperSettings(state.configuration.running, transmitterId, command.settings);
        writeTransmitterHelperSettings(state.configuration.draft, transmitterId, command.settings);
      }
      state.configuration.draftDirty = !configurationsEqual(
        state.configuration.draft,
        state.configuration.running,
      );
      state.configuration.flashDirty = !configurationsEqual(
        state.configuration.running,
        state.configuration.flash,
      );
      recordControl(
        state,
        `Transmitter Helper applied to ${transmitterIds.map((id) => id.toUpperCase()).join(" and ")} (RAM)`,
      );
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "save-transmitter-helper": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      if (state.scenario.active) {
        return failure(state, "Transmitter Helper Save is disabled during a session-only training scenario.");
      }
      const transmitterIds = [...new Set(command.transmitterIds)];
      const changedIds = transmitterIds.filter((transmitterId) => transmitterHelperSettingsChanged(
        state.configuration.flash,
        state.configuration.running,
        transmitterId,
      ));
      if (changedIds.length === 0) return failure(state, "No applied Helper values require Save.");
      const previousFlash = cloneDvor220(state.configuration.flash);
      for (const transmitterId of changedIds) {
        const running = state.configuration.running.transmitters[transmitterId];
        writeTransmitterHelperSettings(state.configuration.flash, transmitterId, {
          carrierScalePercent: running.carrierScalePercent,
          sidebandPowerW: running.sidebandPowerW,
          trackingEnabled: running.trackingEnabled,
        });
      }
      state.configuration.flashDirty = !configurationsEqual(
        state.configuration.running,
        state.configuration.flash,
      );
      const parameterChanges = createParameterChangeLogEntries({
        changedFields: collectChangedConfigFields(previousFlash, state.configuration.flash),
        timestampMs: state.nowMs,
        userName: state.session.username,
        file: "RMS",
        actionLabel: "Transmitter Helper Save",
      });
      state.history.parameterChanges = prependParameterChangeLogEntries(
        state.history.parameterChanges,
        parameterChanges,
      );
      recordControl(
        state,
        `Transmitter Helper saved to non-volatile flash for ${changedIds.map((id) => id.toUpperCase()).join(" and ")}`,
      );
      return success(state);
    }

    case "save-profile": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      if (state.scenario.active) {
        return failure(state, "Profile Save is disabled during a session-only training scenario.");
      }
      if (!state.configuration.flashDirty) return failure(state, "No running configuration changes require Profile Save.");
      const previousFlash = cloneDvor220(state.configuration.flash);
      const changedFields = collectChangedConfigFields(previousFlash, state.configuration.running);
      state.configuration.flash = cloneDvor220(state.configuration.running);
      state.configuration.flashDirty = false;
      const parameterChanges = createParameterChangeLogEntries({
        changedFields,
        timestampMs: state.nowMs,
        userName: state.session.username,
        file: "RMS",
        actionLabel: "Profile Save",
      });
      state.history.parameterChanges = prependParameterChangeLogEntries(
        state.history.parameterChanges,
        parameterChanges,
      );
      recordControl(state, "Running profile saved to non-volatile flash");
      return success(state);
    }

    case "load-configuration": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      if (hasDvor220ConfigurationErrors(command.configuration)) {
        return failure(state, "The loaded configuration contains validation errors.");
      }
      state.configuration.running = cloneDvor220(command.configuration);
      state.configuration.draft = cloneDvor220(command.configuration);
      state.configuration.draftDirty = false;
      state.configuration.flashDirty = !configurationsEqual(command.configuration, state.configuration.flash);
      synchronizeRuntimeWithConfiguration(state);
      recordControl(state, "Configuration loaded into running memory");
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "power-cycle": {
      if (state.scenario.active) {
        const restarted = restartDvor220Scenario(state);
        return restarted ? success(restarted) : failure(state, "The active scenario baseline is unavailable.");
      }
      const flash = cloneDvor220(state.configuration.flash);
      const fresh = createInitialDvor220State({ nowMs: state.nowMs, configuration: flash });
      fresh.connection = cloneDvor220(state.connection);
      fresh.session = cloneDvor220(state.session);
      fresh.accounts = cloneDvor220(state.accounts);
      fresh.history = cloneDvor220(state.history);
      const savedCalibration = cloneDvor220(state.calibration.saved);
      fresh.calibration = {
        ...cloneDvor220(savedCalibration),
        saved: savedCalibration,
      };
      fresh.faults = cloneDvor220(state.faults);
      appendDvor220Log(fresh, "event", "Equipment power cycle restored the non-volatile profile");
      state = reconcileDvor220State(fresh);
      return success(state);
    }

    case "set-ac-available": {
      state.power.acAvailable = command.available;
      appendDvor220Log(state, command.available ? "event" : "alarm", `AC mains ${command.available ? "restored" : "failed"}`);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "set-battery-remaining-minutes": {
      if (!Number.isFinite(command.minutes) || command.minutes < 0) return failure(state, "Battery time must be non-negative.");
      state.power.batteryRemainingMs = Math.min(command.minutes * 60_000, state.power.batteryCapacityMs);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "set-temperature": {
      if (!Number.isFinite(command.temperatureC)) return failure(state, "Temperature must be a finite number.");
      state.transmitters[command.transmitterId].temperaturesC[command.unit] = command.temperatureC;
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "inject-fault": {
      if (command.fault.kind === "antenna-vswr" && (command.fault.antenna < 1 || command.fault.antenna > 48)) {
        return failure(state, "Antenna number must be from 1 to 48.");
      }
      state.faults = [...state.faults.filter((fault) => fault.id !== command.fault.id), cloneDvor220(command.fault)];
      if (
        command.fault.kind === "transmitter-unit" &&
        ["cma", "smaUsb", "smaLsb"].includes(command.fault.unit) &&
        ["alarm", "fault"].includes(command.fault.condition)
      ) state.transmitters[command.fault.transmitterId].reverseFaultLatched = true;
      if (command.fault.kind === "environment" && command.fault.value === true
        && (command.fault.sensor === "smoke" || command.fault.sensor === "intrusion")
        && !state.environment[command.fault.sensor]) {
        appendDvor220Log(state, "alarm", `${command.fault.sensor} alarm active`);
      }
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "clear-fault": {
      const exists = state.faults.some((fault) => fault.id === command.faultId);
      state.faults = state.faults.filter((fault) => fault.id !== command.faultId);
      if (!exists) return failure(state, `Unknown fault: ${command.faultId}`);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "clear-all-faults": {
      state.faults = [];
      state.environment.smoke = false;
      state.environment.intrusion = false;
      state.environment.temperatureC = 24;
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "inject-measurement": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      if (!Number.isFinite(command.override.value)) {
        return failure(state, "Simulation measurement must be a finite number.");
      }
      const matches = (candidate: typeof command.override) => (
        candidate.monitorId === command.override.monitorId
        && candidate.channelId === command.override.channelId
        && candidate.parameter === command.override.parameter
      );
      state.measurementOverrides = [
        ...state.measurementOverrides.filter((candidate) => !matches(candidate)),
        cloneDvor220(command.override),
      ];
      recordControl(state, `Simulation parameter override applied: ${command.override.parameter}`);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "clear-measurement": {
      const denied = requirePermission(state, "configure");
      if (denied) return failure(state, denied);
      state.measurementOverrides = state.measurementOverrides.filter(
        (override) => !(
          override.monitorId === command.monitorId
          && override.channelId === command.channelId
          && override.parameter === command.parameter
        ),
      );
      recordControl(state, `Simulation parameter reset: ${command.parameter}`);
      state = reconcileDvor220State(state);
      return success(state);
    }

    case "apply-scenario": {
      const issues = validateDvor220ScenarioDefinition(command.scenario);
      if (issues.length > 0) return failure(state, issues[0]);
      return success(startDvor220Scenario(state, command.scenario));
    }

    case "restart-scenario": {
      const restarted = restartDvor220Scenario(state);
      return restarted ? success(restarted) : failure(state, "No training scenario is active.");
    }

    case "end-scenario":
      return state.scenario.active
        ? success(endDvor220Scenario(state))
        : failure(state, "No training scenario is active.");

    case "calibrate": {
      const denied = requirePermission(state, "calibrate");
      if (denied) return failure(state, denied);
      const error = applyCalibration(state, command.calibration);
      if (error) return failure(state, error);
      resetDvor220MonitorAveragesMutating(state);
      recordControl(state, `Calibration applied: ${command.calibration.kind}`);
      return success(state);
    }

    case "initialize-calibration": {
      const denied = requirePermission(state, "calibrate");
      if (denied) return failure(state, denied);
      for (const target of calibrationTargets(command.target)) {
        writeCalibration(state.calibration, target, defaultCalibrationValue(target));
      }
      resetDvor220MonitorAveragesMutating(state);
      recordControl(state, `Calibration initialized: ${command.target.kind}`);
      return success(state);
    }

    case "save-calibration": {
      const denied = requirePermission(state, "calibrate");
      if (denied) return failure(state, denied);
      for (const target of calibrationTargets(command.target)) {
        writeCalibration(state.calibration.saved, target, readCalibration(state.calibration, target));
      }
      recordControl(state, "Calibration factors saved to non-volatile memory");
      return success(state);
    }

    case "close-calibration": {
      const denied = requirePermission(state, "calibrate");
      if (denied) return failure(state, denied);
      const unsaved = calibrationTargets(command.target).filter((target) =>
        readCalibration(state.calibration, target) !== readCalibration(state.calibration.saved, target));
      if (unsaved.length > 0) {
        for (const target of unsaved) writeCalibration(state.calibration, target, defaultCalibrationValue(target));
        resetDvor220MonitorAveragesMutating(state);
        recordControl(state, `Unsaved calibration discarded; parameter default restored: ${command.target.kind}`);
      }
      return success(state);
    }

    case "start-ground-check": {
      const denied = requirePermission(state, "calibrate");
      if (denied) return failure(state, denied);
      if (!isDvor220LocalConnection(state) || state.keylock !== "MAINT") {
        return failure(state, "Automatic ground check requires a local PMDT with the keylock in MAINT.");
      }
      if (!isDvor220MonitorEffectivelyBypassed(state)) return failure(state, "Ground check requires monitor bypass.");
      if (state.groundCheck.status === "running") return failure(state, "A ground check is already running.");
      const transmitterId = command.transmitterId ?? deriveDvor220Snapshot(state).activeTransmitterId;
      if (!transmitterId) return failure(state, "No transmitter is available for ground check.");
      state.groundCheck = {
        status: "running",
        transmitterId,
        startedAtMs: state.nowMs,
        completesAtMs: state.nowMs + getDvor220GroundCheckDurationMs(),
        points: [],
        withinTolerance: null,
      };
      recordControl(state, `Automatic ground error check started for ${transmitterId.toUpperCase()}`);
      return success(state);
    }

    case "add-user": {
      const denied = requirePermission(state, "manage-users");
      if (denied) return failure(state, denied);
      const error = validateAccount(command.account);
      if (error) return failure(state, error);
      if (state.accounts.length >= 16) return failure(state, "The maximum of 16 user accounts has been reached.");
      if (state.accounts.some((account) => account.username.toLocaleLowerCase() === command.account.username.toLocaleLowerCase())) {
        return failure(state, "Username already exists.");
      }
      state.accounts.push(cloneDvor220(command.account));
      recordControl(state, `User added: ${command.account.username} (Level ${command.account.level})`);
      return success(state);
    }

    case "delete-user": {
      const denied = requirePermission(state, "manage-users");
      if (denied) return failure(state, denied);
      if (state.session.username?.toLocaleLowerCase() === command.username.toLocaleLowerCase()) {
        return failure(state, "The active user cannot delete their own account.");
      }
      const before = state.accounts.length;
      state.accounts = state.accounts.filter(
        (account) => account.username.toLocaleLowerCase() !== command.username.toLocaleLowerCase(),
      );
      if (state.accounts.length === before) return failure(state, "User not found.");
      recordControl(state, `User deleted: ${command.username}`);
      return success(state);
    }

    case "change-password": {
      const denied = requirePermission(state, "manage-users");
      if (denied) return failure(state, denied);
      if (command.password.length > 16) return failure(state, "Password is limited to 16 characters.");
      const account = state.accounts.find(
        (candidate) => candidate.username.toLocaleLowerCase() === command.username.toLocaleLowerCase(),
      );
      if (!account) return failure(state, "User not found.");
      account.password = command.password;
      recordControl(state, `Password changed: ${account.username}`);
      return success(state);
    }
  }
}

export function getDvor220ConfigurationWarnings(configuration: Dvor220Configuration) {
  return validateDvor220Configuration(configuration).filter((item) => item.severity === "warning");
}
