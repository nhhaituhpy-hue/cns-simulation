import { hasSameJsonShape } from "@/lib/simulator-config/shape";
import { SELEX_DVOR_TRAINING_ACCOUNTS } from "@/lib/simulator-training-accounts";
import { certifyMonitor, completeMaintenance, idleMaintenance, limitRmsLogs, rmsConditionLogs, startOperationalSummary, updateOperationalSummary, type MaintenanceJob, type MaintenanceState, type PendingRmsCondition } from "@/lib/dvor1150/maintenance";
import { dvor1150AdStatus, faultSample, selectAntenna } from "@/lib/dvor1150/engine";
import { tryDvor1150Trip } from "@/lib/dvor1150/scenario";
import {
  applyDvor1150ConfigPatches,
  buildDvor1150Snapshot,
  cloneDvor1150Config,
  previewDvor1150Scenario,
  createDefaultDvor1150ScenarioDefinition,
  defaultDvor1150Config,
  getDvor1150ScenarioProtectedFieldChanges,
  isDvor1150ScenarioStudentEditable,
  type Dvor1150ScenarioDefinition,
  type Dvor1150ScenarioRuntime,
  formatDvor1150Timestamp,
  getDvor1150ConfigValue,
  setDvor1150ConfigValue,
  validateDvor1150Config,
  validateDvor1150ScenarioDefinition,
  type Dvor1150Config,
  type Dvor1150ConfigValue,
  type Dvor1150ConnectionType,
  type Dvor1150DiagnosticRun,
  type Dvor1150FaultSample,
  type Dvor1150IdentMode,
  type Dvor1150LogEntry,
  type Dvor1150MonitorId,
  type Dvor1150PmdtMode,
  type Dvor1150ScenarioEvidence,
  type Dvor1150ScreenId,
  type Dvor1150SecurityLevel,
  type Dvor1150Snapshot,
  type Dvor1150TransferState,
  type Dvor1150TransmitterId,
  type Dvor1150TransmitterMode,
  type Dvor1150ViewId,
} from "@/lib/dvor1150";
import {
  collectChangedConfigFields,
  createParameterChangeLogEntries,
  prependParameterChangeLogEntries,
  type SimulatorParameterChangeLogEntry,
} from "@/lib/simulator-config/parameter-change";
import { create, type StoreApi, type UseBoundStore } from "zustand";
import { createNativeParameterEvidence, recordNativeParameterChanges, type NativeParameterEvidence } from "@/lib/simulator-config/native-parameter-evidence";

const defaultViews: Record<Dvor1150ScreenId, Dvor1150ViewId> = {
  home: "home",
  "rms-status": "rms-status",
  "rms-data": "rms-maintenance-alerts",
  "rms-logs": "rms-logs-operational-summary",
  "rms-config": "rms-config-general",
  "monitor-data": "monitor-integrity",
  "monitor-config": "monitor-alarm-limits",
  "tx-data": "tx-data-tx1",
  "tx-config": "tx-config-nominal",
  diagnostics: "diagnostics-power-up",
  disabled: "disabled",
};

const viewGroups: Record<Dvor1150ScreenId, readonly Dvor1150ViewId[]> = {
  home: ["home"],
  "rms-status": ["rms-status"],
  "rms-data": ["rms-maintenance-alerts", "rms-ad-data"],
  "rms-config": ["rms-config-general", "rms-config-station", "rms-config-ad-limits", "rms-config-security-codes"],
  "rms-logs": ["rms-logs-operational-summary", "rms-logs-alarms", "rms-logs-maintenance-alerts", "rms-logs-command-activity", "rms-logs-parameter-change"],
  "monitor-data": ["monitor-integrity", "monitor-ground-check", "monitor-certification", "monitor-test-data", "monitor-notch", "monitor-sideband-vswr", "monitor-standby", "monitor-fault-history-data", "monitor-fault-history-system-status"],
  "monitor-config": ["monitor-alarm-limits", "monitor-offsets"],
  "tx-data": ["tx-data-tx1", "tx-data-tx2"],
  "tx-config": ["tx-config-nominal", "tx-config-offsets"],
  diagnostics: ["diagnostics-power-up", "diagnostics-fault-isolation"],
  disabled: ["disabled"],
};

type SecurityCode = { userId: string; level: Exclude<Dvor1150SecurityLevel, 0> };
export type Dvor1150SecurityCodeEdit = { userId: string; level: SecurityCode["level"]; password: string };
type Account = Dvor1150SecurityCodeEdit;

const initialAccounts = (): (Account | null)[] => [
  ...SELEX_DVOR_TRAINING_ACCOUNTS.filter(({ securityLevel }) => securityLevel !== 1).reverse()
    .map(({ userId, password, securityLevel }): Account => ({ userId, password, level: securityLevel })),
  ...Array<null>(8).fill(null),
];
const securityCodes = (accounts: readonly (Account | null)[]) =>
  accounts.map((account): SecurityCode | null => account ? { userId: account.userId, level: account.level } : null);
const validCode = (value: string) => /^[a-zA-Z0-9]{4,8}$/.test(value);

export type Dvor1150ScenarioStage = "pmdt" | "hardware" | "complete";

export interface Dvor1150DiagnosticRow {
  subsystem: string;
  status: "idle" | "pass" | "fault";
  progress: number;
  result: string;
}

export interface Dvor1150DiagnosticState {
  running: boolean;
  completed: boolean;
  run: Dvor1150DiagnosticRun | null;
  startedAt: string | null;
  result: string | null;
  cancelled: boolean;
  rows: Dvor1150DiagnosticRow[];
}

export interface Dvor1150PmdtStoreState {
  mode: Dvor1150PmdtMode;
  config: Dvor1150Config;
  configDraft: Dvor1150Config;
  configurationBackup: Dvor1150Config | null;
  configurationCommit: { action: "apply" | "backup" | "restore" } | null;
  configurationPersistenceReady: boolean;
  configurationBackupPending: boolean;
  configDirty: boolean;
  needBackup: boolean;
  parameterChangeLogs: SimulatorParameterChangeLogEntry[];
  parameterEvidence?: NativeParameterEvidence;
  derived: Dvor1150Snapshot;
  loginDialogOpen: boolean;
  accessDialog: "modem" | "password" | "about" | null;
  capsLock: boolean;
  connectionType: Dvor1150ConnectionType | null;
  pendingConnection: Dvor1150ConnectionType;
  securityCodes: (SecurityCode | null)[];
  authenticatedUserId: string | null;
  securityLevel: Dvor1150SecurityLevel;
  loginError: string | null;
  failedLoginAttempts: number;
  loginBlockedUntil: number | null;
  activeScreen: Dvor1150ScreenId;
  activeView: Dvor1150ViewId;
  activeMenuPath: string[];
  simulationParametersOpen: boolean;
  scenarioParametersOpen: boolean;
  scenarioAuthoringEnabled: boolean;
  scenario: Dvor1150ScenarioRuntime;
  scenarioDraft: Dvor1150ScenarioDefinition;
  scenarioVisitedViewIds: string[];
  scenarioAcceptedActionControlIds: string[];
  scenarioHardwareSelection: string[];
  scenarioHardwareInspected: string[];
  scenarioHardwareReasoning: string;
  scenarioHardwareDispositionConfirmed: boolean;
  scenarioStage: Dvor1150ScenarioStage;
  diagnosticState: Dvor1150DiagnosticState;
  powerUpAt: string;
  maintenance: MaintenanceState;
  operationalSummary: ReturnType<typeof startOperationalSummary>;
  hiddenParameterLogRows: ReadonlySet<string>;
  lastCommand: string | null;
}

export interface Dvor1150PmdtStoreActions {
  setMode: (mode: Dvor1150PmdtMode) => void;
  initializeStudentScenario: (definition: Dvor1150ScenarioDefinition, context?: Dvor1150Attempt) => boolean;
  openLogin: (connection?: Dvor1150ConnectionType) => void;
  cancelLogin: () => void;
  openModem: () => void;
  openAbout: () => void;
  setCapsLock: (on: boolean) => void;
  openChangePassword: () => void;
  closeAccessDialog: () => void;
  changePassword: (current: string, next: string, confirmation: string) => string | null;
  applySecurityCodes: (edits: readonly Dvor1150SecurityCodeEdit[]) => string | null;
  noteActivity: () => void;
  login: (userId: string, password: string) => boolean;
  logout: () => void;
  refreshClock: () => void;
  setLocalMode: (enabled: boolean) => boolean;
  setMonitorBypass: (monitor: Dvor1150MonitorId, enabled: boolean) => boolean;
  setConfigValue: (fieldId: string, value: Dvor1150ConfigValue) => void;
  applyConfigChanges: () => boolean;
  resetConfigDraft: () => boolean;
  restoreConfig: () => boolean;
  backupConfig: () => boolean;
  finishConfigurationBackup: (backup: Dvor1150Config | null) => void;
  replaceConfig: (
    config: Dvor1150Config,
    backupConfig?: Dvor1150Config,
    parameterChangeLogs?: readonly SimulatorParameterChangeLogEntry[],
  ) => void;
  setTransmitterMode: (transmitterId: Dvor1150TransmitterId, mode: Dvor1150TransmitterMode) => boolean;
  executeCommand: (commandId: string) => boolean;
  openScreen: (screenId: Dvor1150ScreenId, menuPath: readonly string[], title?: string) => void;
  openView: (screenId: Dvor1150ScreenId, viewId: Dvor1150ViewId, menuPath: readonly string[], title?: string) => void;
  setSimulationParametersOpen: (open: boolean) => void;
  setScenarioParametersOpen: (open: boolean) => void;
  setScenarioAuthoringEnabled: (enabled: boolean) => void;
  replaceScenarioDraft: (definition: Dvor1150ScenarioDefinition) => void;
  applyScenario: () => boolean;
  restoreScenario: () => boolean;
  endScenario: () => boolean;
  runDiagnostics: (run: Exclude<Dvor1150DiagnosticRun, "not-required">) => boolean;
  cancelDiagnostics: () => void;
  startMaintenance: (kind: MaintenanceJob["kind"], monitor?: Dvor1150MonitorId) => boolean;
  resetRmsLog: (section: NonNullable<Dvor1150LogEntry["kind"]> | "parameters" | "summary") => boolean;
  toggleScenarioHardware: (occurrenceKey: string) => void;
  inspectScenarioHardware: (occurrenceKey: string) => void;
  setScenarioHardwareReasoning: (reasoning: string) => void;
  confirmScenarioSoftwareResolution: () => void;
  setScenarioStage: (stage: Dvor1150ScenarioStage) => void;
  nextView: () => void;
  closeScreen: () => void;
  reset: () => void;
}

export type Dvor1150PmdtStore = Dvor1150PmdtStoreState & Dvor1150PmdtStoreActions;

export interface Dvor1150Attempt {
  userId: string;
  sessionKey: string;
  revisionKey: string;
  restart?: boolean;
}

// Instrument history only. Never hydrate credentials, configuration, credit
// or a diagnosis from tab storage. Route and indications come from the engine.
function readFaultMemory(key: string, reference: Dvor1150FaultSample) {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as {
      startedAt: string; history: Dvor1150Snapshot["data"]["faultHistory"];
    } | null;
    const validSample = (sample: Dvor1150FaultSample) => sample && (sample.antenna === "tx1" || sample.antenna === "tx2") && hasSameJsonShape(sample,
      { ...reference, main: sample.main === null ? null : "tx1", antenna: "tx1" });
    if (value && typeof value.startedAt === "string" && Array.isArray(value.history) && value.history.length <= 3
      && value.history.every(row => validSample(row.alarm) && (!row.preAlarm || validSample(row.preAlarm)))) return value;
  } catch { /* Invalid or unavailable browser storage. */ }
  return null;
}

export interface Dvor1150PmdtStoreOptions {
  now?: () => Date;
}

function buildInitialState(now: () => Date): Dvor1150PmdtStoreState {
  const config = cloneDvor1150Config(defaultDvor1150Config);
  config.simulation.connected = false;
  const derived = buildDvor1150Snapshot(config, now());
  return {
    mode: "preview",
    config,
    configDraft: cloneDvor1150Config(config),
    configurationBackup: cloneDvor1150Config(defaultDvor1150Config),
    configurationCommit: null,
    configurationPersistenceReady: false,
    configurationBackupPending: false,
    configDirty: false,
    needBackup: false,
    parameterChangeLogs: [],
    parameterEvidence: createNativeParameterEvidence("dvor-1150", null, now().getTime()),
    derived,
    loginDialogOpen: true,
    accessDialog: null,
    connectionType: null,
    pendingConnection: "direct",
    securityCodes: securityCodes(initialAccounts()),
    capsLock: false,
    authenticatedUserId: null,
    securityLevel: 0,
    loginError: null,
    failedLoginAttempts: 0,
    loginBlockedUntil: null,
    activeScreen: "home",
    activeView: "home",
    activeMenuPath: [],
    simulationParametersOpen: false,
    scenarioParametersOpen: false,
    scenarioAuthoringEnabled: false,
    scenario: { active: false, definition: null, startedAt: null },
    scenarioDraft: createDefaultDvor1150ScenarioDefinition(),
    scenarioVisitedViewIds: [],
    scenarioAcceptedActionControlIds: [],
    scenarioHardwareSelection: [],
    scenarioHardwareInspected: [],
    scenarioHardwareReasoning: "",
    scenarioHardwareDispositionConfirmed: false,
    scenarioStage: "pmdt",
    diagnosticState: createIdleDvor1150DiagnosticState(),
    powerUpAt: derived.data.timestamp,
    maintenance: idleMaintenance(),
    operationalSummary: startOperationalSummary(now().getTime()),
    hiddenParameterLogRows: new Set(),
    lastCommand: null,
  };
}

export function canChangeDvor1150Password(state: Dvor1150PmdtStoreState) {
  return state.connectionType === "direct" && state.config.simulation.local
    && state.securityLevel > 0 && state.authenticatedUserId !== "GUEST" && !state.scenario.active;
}

export function canEditDvor1150SecurityCodes(state: Dvor1150PmdtStoreState) {
  return state.securityLevel === 4 && canChangeDvor1150Password(state);
}

function preserveLiveSimulation(next: Dvor1150Config, current: Dvor1150Config): Dvor1150Config {
  next.simulation = { ...current.simulation };
  return next;
}

function initialConfigurationForSession(current: Dvor1150Config): Dvor1150Config {
  const initial = cloneDvor1150Config(defaultDvor1150Config);
  // Connection and clock belong to the active PMDT session. All configurable
  // station values and maintenance flags return to Simulation Parameters.
  initial.simulation.connected = current.simulation.connected;
  initial.simulation.timestamp = current.simulation.timestamp;
  return initial;
}

function persistentConfigValue(config: Dvor1150Config): Dvor1150Config {
  const next = copyTransmitterRoutes(defaultDvor1150Config, config);
  next.simulation = { ...defaultDvor1150Config.simulation };
  return next;
}

const diagnosticSubsystems = [
  "Logon / RMM",
  "Power Supplies",
  "Monitor",
  "Audio Generator",
  "Synthesizer",
  "Power Amplifier",
  "Distribution",
  "Alarm/Alert Analysis",
  "Control",
] as const;

const onAirSubsystems = new Set<string>(["Logon / RMM", "Power Supplies", "Monitor", "Alarm/Alert Analysis"]);

function finishDiagnostic(state: Dvor1150PmdtStoreState): Dvor1150DiagnosticState {
  const run = state.diagnosticState;
  // Training model: carrier loss cannot distinguish PA from synthesizer;
  // report a signal path, never the examiner's LRU or repair instructions.
  const transmitters = Object.values(state.derived.effectiveTransmitters).filter((tx) => tx.enabled);
  const carrierLoss = transmitters.filter((tx) => tx.outputPower === 0);
  const sidebandLoss = transmitters.some((tx) => tx.outputPower > 0 && tx.sidebandPower.some((power) => power === 0));
  const data = state.derived.data;
  const supplyAlert = [...data.adDataByTransmitter.tx1, ...data.adDataByTransmitter.tx2, ...data.temperatureData]
    .some((row) => dvor1150AdStatus(row) === "red");
  const rows: Dvor1150DiagnosticRow[] = run.rows.map((row) => {
    if (row.result === "Not run") return row;
    const failed = (row.subsystem === "Power Amplifier" && carrierLoss.length > 0)
      || (row.subsystem === "Distribution" && sidebandLoss)
      || (row.subsystem === "Power Supplies" && supplyAlert)
      || (row.subsystem === "Monitor" && state.derived.monitorAnnunciation.alarm);
    return { ...row, status: failed ? "fault" : "pass", progress: 100, result: failed ? "FAULT INDICATED" : "PASS" };
  });
  const failed = rows.filter((row) => row.status === "fault");
  const result = failed.map((row) => row.subsystem === "Power Amplifier"
    ? `${carrierLoss.map((tx) => tx.id.toUpperCase()).join("/")} carrier path (Synthesizer / CSB Power Amplifier)`
    : row.subsystem).join(", ") || "NO FAULT FOUND";
  return { ...run, rows, result, running: false, completed: true };
}

function createIdleDvor1150DiagnosticState(): Dvor1150DiagnosticState {
  return {
    running: false,
    completed: false,
    run: null,
    startedAt: null,
    result: null,
    cancelled: false,
    rows: diagnosticSubsystems.map((subsystem) => ({
      subsystem,
      status: "idle",
      progress: 0,
      result: "Chưa chạy",
    })),
  };
}

function copyTransmitterRoutes(source: Dvor1150Config, target: Dvor1150Config): Dvor1150Config {
  const next = cloneDvor1150Config(target);
  for (const transmitterId of ["tx1", "tx2"] as const) {
    next.transmitters[transmitterId].enabled = source.transmitters[transmitterId].enabled;
    next.transmitters[transmitterId].onAir = source.transmitters[transmitterId].onAir;
    next.transmitters[transmitterId].load = source.transmitters[transmitterId].load;
  }
  return next;
}

export function createDvor1150PmdtStore(
  options: Dvor1150PmdtStoreOptions = {},
): UseBoundStore<StoreApi<Dvor1150PmdtStore>> {
  const now = options.now ?? (() => new Date());
  let memoryKey: string | null = null;
  const store = create<Dvor1150PmdtStore>()((set, get) => {
    let accounts = initialAccounts();
    let lastActivityAt = now().getTime();
    let identMode: Dvor1150IdentMode = "Normal";
    let onAirSince = lastActivityAt;
    let alarmSince: number | null = null;
    let shutdownAt: number | null = null;
    let attemptedRestart = false;
    let triedStandby = false;
    let preAlarm: Dvor1150FaultSample | null = null;
    let settledTransfer: Dvor1150TransferState | undefined;
    let diagnosticStarted = 0;
    const pendingConditions = new Map<string, PendingRmsCondition>();
    const appendCommand = (derived: Dvor1150Snapshot, user: string | null, message: string) => ({
      ...derived, data: { ...derived.data, logs: limitRmsLogs([...derived.data.logs, {
        timeTag: formatDvor1150Timestamp(now()), user: user ?? "GUEST", message, severity: "green", kind: "command",
      }]) },
    });
    const recompute = (
      config: Dvor1150Config,
      previous?: Dvor1150Snapshot,
      mainTransmitter?: Dvor1150TransmitterId | null,
      transfer?: Dvor1150TransferState,
    ): Dvor1150Snapshot => {
      const next = buildDvor1150Snapshot(
        config,
        now(),
        mainTransmitter ?? previous?.mainTransmitter ?? undefined,
        transfer ?? settledTransfer,
      );
      for (const monitor of Object.values(next.monitors)) {
        if (next.activeTransmitter && monitor.commStatus !== "gray" && identMode !== "Normal") {
          if (identMode === "Off") monitor.ident = { value: "No Ident", indicator: "red" };
          if (identMode === "Continuous" && monitor.ident.value === "Normal") {
            monitor.ident = { value: "Continuous Ident", indicator: "green" };
          }
        }
      }
      if (previous) {
        next.data.logs = previous.data.logs;
        next.data.faultHistory = previous.data.faultHistory;
      }
      return next;
    };

    const resetOperation = () => {
      memoryKey = null;
      onAirSince = now().getTime();
      alarmSince = shutdownAt = null;
      attemptedRestart = triedStandby = false;
      preAlarm = null;
      identMode = "Normal";
      settledTransfer = undefined;
      pendingConditions.clear();
    };

    const advanceOperation = (config: Dvor1150Config, previous: Dvor1150Snapshot): { derived: Dvor1150Snapshot; lastCommand?: string } => {
      const ms = now().getTime();
      config.simulation.timestamp = formatDvor1150Timestamp(new Date(ms));
      const snapshot = recompute(config, previous);
      const active = snapshot.activeTransmitter;
      const main = snapshot.mainTransmitter;
      const logTransition = (transfer: Dvor1150TransferState, severity: "yellow" | "red") => {
        settledTransfer = transfer;
        const derived = recompute(config, snapshot, main, transfer);
        if (derived.activeTransmitter && derived.data.monitorIntegral.alarm) {
          alarmSince = ms + config.monitor.monitorStartupDelay * 1000;
        }
        derived.data.logs = limitRmsLogs([...snapshot.data.logs, {
          timeTag: snapshot.data.timestamp,
          user: "Op System",
          message: transfer.message,
          severity,
          kind: "command",
        }]);
        return { derived, lastCommand: transfer.message };
      };
      if (!active) {
        alarmSince = null;
        if (
          shutdownAt !== null && !attemptedRestart && main && !config.simulation.integralMonitorBypass
          && config.rms.automaticRestartsEnabled && ms >= shutdownAt + config.rms.firstRestartDelay * 1000
        ) {
          attemptedRestart = true;
          triedStandby = false;
          onAirSince = ms;
          preAlarm = null;
          selectAntenna(config, main);
          return logTransition({
            cause: "monitor-alarm", phase: "restarted", from: null, to: main,
            message: `Automatic restart on ${main.toUpperCase()}`,
          }, "yellow");
        }
        return { derived: snapshot };
      }
      if (!snapshot.data.monitorIntegral.alarm) {
        if (!snapshot.monitorAnnunciation.alarm) preAlarm = faultSample(config, snapshot);
        alarmSince = null;
        return { derived: snapshot };
      }
      if (config.simulation.integralMonitorBypass) {
        alarmSince = null;
        return { derived: snapshot };
      }
      const eligibleAt = onAirSince + config.monitor.monitorStartupDelay * 1000;
      alarmSince ??= Math.max(ms, eligibleAt);
      if (ms < Math.max(alarmSince, eligibleAt) + config.monitor.monitorShutdownDelay * 1000) {
        snapshot.transfer = {
          cause: "monitor-alarm", phase: "alarm-detected", from: active, to: null,
          message: `Monitor alarm on ${active.toUpperCase()} — waiting for timer`,
        };
        return { derived: snapshot };
      }

      const alarm = faultSample(config, snapshot);
      const { scenario } = get();
      const transfer = tryDvor1150Trip(scenario.active ? scenario.definition : null, config, snapshot, active, triedStandby);
      if (!transfer) return { derived: snapshot };
      snapshot.data.faultHistory = [{ preAlarm, alarm }, ...snapshot.data.faultHistory].slice(0, 3);
      alarmSince = null;
      if (transfer.phase === "transferred") {
        triedStandby = true;
        onAirSince = ms;
        return logTransition(transfer, "yellow");
      }
      shutdownAt = ms;
      return logTransition(transfer, "red");
    };

    const parameterProof = (state: Dvor1150PmdtStoreState, after: Dvor1150Config,
      phase: "apply" | "command" | "restore", controlId: string, actionLabel: string, fields?: readonly string[]) => {
      const timestampMs = now().getTime();
      const scenarioId = state.scenario.active ? state.scenario.definition?.id ?? null : null;
      const evidence = state.parameterEvidence?.scenarioId === scenarioId ? state.parameterEvidence
        : createNativeParameterEvidence("dvor-1150", scenarioId, timestampMs);
      const recorded = recordNativeParameterChanges({ existing: state.parameterChangeLogs, evidence,
        before: state.config, after, timestampMs, userName: state.authenticatedUserId, phase, controlId, actionLabel, fields });
      return { parameterChangeLogs: recorded.logs, parameterEvidence: recorded.evidence };
    };

    const scenarioStart = (definition: Dvor1150ScenarioDefinition, current: Dvor1150Config) => {
      resetOperation();
      const at = now();
      const { config, snapshot } = previewDvor1150Scenario(definition, {
        ...current, simulation: { ...current.simulation, timestamp: formatDvor1150Timestamp(at) },
      });
      if (snapshot.transfer.cause === "monitor-alarm") {
        settledTransfer = snapshot.transfer;
        triedStandby = true;
        if (!snapshot.activeTransmitter) shutdownAt = at.getTime();
      }
      return { config, derived: snapshot };
    };

    const applyScenarioBaseline = (
      definition: Dvor1150ScenarioDefinition,
      command: string,
      startedAt: string | null,
    ) => {
      const state = get();
      const storedDefinition = structuredClone(definition);
      const { config, derived } = scenarioStart(storedDefinition, state.config);
      derived.data.logs = [...derived.data.logs, {
        timeTag: config.simulation.timestamp,
        user: state.authenticatedUserId ?? "SYSTEM",
        message: command,
        severity: "yellow",
      }];
      set({
        config,
        configDraft: cloneDvor1150Config(config),
        configurationBackup: cloneDvor1150Config(config),
        configDirty: false,
        needBackup: false,
        derived,
        scenario: { active: true, definition: storedDefinition, startedAt: startedAt ?? config.simulation.timestamp },
        parameterEvidence: createNativeParameterEvidence("dvor-1150", storedDefinition.id, now().getTime()),
        scenarioDraft: structuredClone(storedDefinition),
        scenarioVisitedViewIds: [],
        scenarioAcceptedActionControlIds: [],
        scenarioHardwareSelection: [],
        scenarioHardwareInspected: [],
        scenarioHardwareReasoning: "",
        scenarioHardwareDispositionConfirmed: false,
        scenarioStage: "pmdt",
        diagnosticState: createIdleDvor1150DiagnosticState(),
        maintenance: idleMaintenance(),
        lastCommand: command,
      });
      return true;
    };

    const initial = buildInitialState(now);
    return {
      ...initial,
      setMode: (mode) => set({ mode }),
      initializeStudentScenario: (definition, context) => {
        const issues = validateDvor1150ScenarioDefinition(definition);
        if (issues.length > 0) {
          set({ lastCommand: `Student scenario initialization failed: ${issues[0]}` });
          return false;
        }
        const studentState = buildInitialState(now);
        const start = scenarioStart(definition, studentState.config);
        const config = start.config;
        let derived = start.derived;
        if (context?.userId && context.sessionKey && context.revisionKey) {
          memoryKey = `cns-training:dvor1150:history:${JSON.stringify([context.userId, context.sessionKey, context.revisionKey, definition.id])}`;
        }
        const saved = memoryKey && !context?.restart ? readFaultMemory(memoryKey, faultSample(config, derived)) : null;
        if (saved) {
          // An already qualified Local fault must not restart the delay on
          // refresh. Re-evaluate the assigned fault rather than trusting a
          // cached route or treating the protection as a manual command.
          for (const { alarm } of [...saved.history].reverse()) {
            const active = derived.activeTransmitter;
            if (!config.simulation.local || config.simulation.integralMonitorBypass || !active
              || !derived.data.monitorIntegral.alarm || active !== alarm.antenna) continue;
            const transfer = tryDvor1150Trip(definition, config, derived, active, triedStandby);
            if (!transfer) break;
            settledTransfer = transfer;
            triedStandby = true;
            derived = recompute(config, derived, derived.mainTransmitter, settledTransfer);
            if (!derived.activeTransmitter) shutdownAt = now().getTime();
          }
          derived.data.faultHistory = saved.history;
          for (const log of derived.data.logs) log.timeTag = saved.startedAt;
        }
        set({
          ...studentState,
          mode: "student",
          config,
          configDraft: cloneDvor1150Config(config),
          configurationBackup: cloneDvor1150Config(config),
          derived,
          scenario: {
            active: true,
            definition: structuredClone(definition),
            startedAt: saved?.startedAt ?? config.simulation.timestamp,
          },
          scenarioDraft: structuredClone(definition),
          parameterEvidence: createNativeParameterEvidence("dvor-1150", definition.id, now().getTime()),
          lastCommand: null,
        });
        return true;
      },
      openLogin: (connection) => set((state) => ({
        loginDialogOpen: true,
        accessDialog: null,
        pendingConnection: connection ?? state.connectionType ?? "direct",
        loginError: null,
        simulationParametersOpen: false,
        scenarioParametersOpen: false,
      })),
      cancelLogin: () => set({ loginDialogOpen: false, loginError: null }),
      openModem: () => set({ loginDialogOpen: false, accessDialog: "modem" }),
      openAbout: () => set({ accessDialog: "about" }),
      setCapsLock: (on) => { if (get().capsLock !== on) set({ capsLock: on }); },
      openChangePassword: () => {
        if (canChangeDvor1150Password(get())) set({ accessDialog: "password" });
      },
      closeAccessDialog: () => set({ accessDialog: null }),
      changePassword: (current, next, confirmation) => {
        const state = get();
        if (!canChangeDvor1150Password(state)) return "Password change requires direct Local access.";
        const account = accounts.find((entry) => entry?.userId === state.authenticatedUserId);
        if (!account || account.password !== current) return "Current password is incorrect.";
        if (!validCode(next)) return "Use 4–8 letters or digits.";
        if (next !== confirmation) return "The new passwords do not match.";
        account.password = next;
        set({ accessDialog: null, lastCommand: "Password changed" });
        return null;
      },
      applySecurityCodes: (edits) => {
        if (!canEditDvor1150SecurityCodes(get())) return "Security Codes require direct Local Level 4 access.";
        if (edits.length !== accounts.length) return "Invalid Security Codes rows.";
        const ids = new Set(["GUEST"]);
        const next: (Account | null)[] = [];
        for (const [index, edit] of edits.entries()) {
          if (index === 0 && (edit.userId !== "SEC4" || edit.level !== 4)) return "The Level 4 account is reserved.";
          if (!edit.userId && !edit.password) { next.push(null); continue; }
          const id = edit.userId;
          if (!validCode(edit.userId) || ids.has(id)) return "Use distinct User IDs of 4–8 letters or digits.";
          if (index !== 0 && ![1, 2, 3].includes(edit.level)) return "Choose Level 1, 2 or 3.";
          const previous = accounts[index];
          const password = edit.password || (previous?.userId === edit.userId ? previous.password : "");
          if (!validCode(password)) return "Use 4–8 letters or digits for each new password.";
          ids.add(id);
          next.push({ ...edit, password });
        }
        accounts = next;
        set({ securityCodes: securityCodes(accounts), lastCommand: "Security Codes applied" });
        return null;
      },
      noteActivity: () => { lastActivityAt = now().getTime(); },
      login: (rawUserId, password) => {
        const state = get();
        const currentTime = now().getTime();
        if (state.loginBlockedUntil && currentTime < state.loginBlockedUntil) {
          set({ loginError: "Đăng nhập đang tạm khóa sau nhiều lần sai." });
          return false;
        }
        const userId = rawUserId.trim();
        const account = userId === "GUEST" && password === ""
          ? { userId, level: 1 as const }
          : accounts.find((item) => item?.userId === userId && item.password === password);
        if (!account) {
          const attempts = state.failedLoginAttempts + 1;
          set({
            loginError: attempts >= 3 ? "Sai thông tin. Đăng nhập bị khóa trong 5 phút." : "Sai User ID hoặc Password.",
            failedLoginAttempts: attempts >= 3 ? 0 : attempts,
            loginBlockedUntil: attempts >= 3 ? currentTime + 5 * 60 * 1000 : null,
          });
          return false;
        }
        const config = cloneDvor1150Config(state.config);
        const connectionType = state.loginDialogOpen ? state.pendingConnection : state.connectionType ?? "direct";
        config.simulation.connected = true;
        if (connectionType === "modem") {
          config.simulation.local = false;
          config.simulation.integralMonitorBypass = false;
        }
        config.simulation.timestamp = formatDvor1150Timestamp(now());
        const configDraft = cloneDvor1150Config(state.configDraft);
        configDraft.simulation = { ...config.simulation };
        const derived = recompute(config, state.derived);
        lastActivityAt = currentTime;
        const securityScreenRevoked = state.activeView === "rms-config-security-codes" && account.level !== 4;
        set({
          config,
          configDraft,
          derived,
          loginDialogOpen: false,
          accessDialog: null,
          connectionType,
          authenticatedUserId: account.userId,
          securityLevel: account.level,
          ...(securityScreenRevoked ? { activeView: "rms-config-general", activeMenuPath: ["RMS", "Configuration"] } : {}),
          loginError: null,
          failedLoginAttempts: 0,
          loginBlockedUntil: null,
        });
        return true;
      },
      logout: () => {
        const state = get();
        const config = cloneDvor1150Config(state.config);
        config.simulation.connected = false;
        config.simulation.local = false;
        config.simulation.integralMonitorBypass = false;
        set({
          config,
          configDraft: cloneDvor1150Config(config),
          derived: recompute(config, state.derived),
          configDirty: false,
          loginDialogOpen: false,
          accessDialog: null,
          connectionType: null,
          pendingConnection: "direct",
          authenticatedUserId: null,
          securityLevel: 0,
          loginError: null,
          activeScreen: "home",
          activeView: "home",
          activeMenuPath: [],
          simulationParametersOpen: false,
          scenarioParametersOpen: false,
        });
      },
      refreshClock: () => {
        const state = get();
        const ms = now().getTime();
        if (state.securityLevel > 0 && ms - lastActivityAt >= 15 * 60 * 1000) {
          get().logout();
          return;
        }
        const config = cloneDvor1150Config(state.config);
        const operation = advanceOperation(config, state.derived);
        const configDraft = copyTransmitterRoutes(config, state.configDraft);
        configDraft.simulation.timestamp = config.simulation.timestamp;
        const entries = rmsConditionLogs(config, operation.derived, ms, pendingConditions);
        if (entries.length) operation.derived.data.logs = limitRmsLogs([...operation.derived.data.logs, ...entries]);
        const diagnostic = state.diagnosticState;
        const progress = diagnostic.running ? Math.min(100, Math.floor((ms - diagnosticStarted) / (diagnostic.run === "full" ? 80 : 50))) : 0;
        const diagnosticState = !diagnostic.running ? diagnostic : progress < 100 ? {
          ...diagnostic,
          rows: diagnostic.rows.map((row) => row.result === "Not run" ? row : { ...row, progress }),
        } : finishDiagnostic({ ...state, derived: operation.derived });
        set({
          config, configDraft, ...operation, diagnosticState,
          operationalSummary: updateOperationalSummary(state.operationalSummary, ms, state.derived),
          maintenance: completeMaintenance(state.maintenance, ms, operation.derived),
          scenarioAcceptedActionControlIds: diagnostic.running && diagnosticState.completed && state.scenario.active
            ? [...new Set([...state.scenarioAcceptedActionControlIds, `diagnostics-run-${diagnostic.run}`])]
            : state.scenarioAcceptedActionControlIds,
        });
      },
      setLocalMode: (enabled) => {
        const state = get();
        if (state.securityLevel < 3 || state.connectionType !== "direct") return false;
        const config = cloneDvor1150Config(state.config);
        config.simulation.local = enabled;
        if (!enabled) config.simulation.integralMonitorBypass = false;
        const operation = advanceOperation(config, state.derived);
        const configDraft = copyTransmitterRoutes(config, state.configDraft);
        configDraft.simulation = { ...config.simulation };
        const command = enabled ? "Local On" : "Local Off";
        set({ config, configDraft, lastCommand: command, ...operation, derived: appendCommand(operation.derived, state.authenticatedUserId, command) });
        return true;
      },
      setMonitorBypass: (_monitor, enabled) => {
        const state = get();
        if (state.securityLevel < 3 || (enabled && !state.config.simulation.local)) return false;
        const config = cloneDvor1150Config(state.config);
        config.simulation.integralMonitorBypass = enabled;
        const operation = advanceOperation(config, state.derived);
        const configDraft = copyTransmitterRoutes(config, state.configDraft);
        configDraft.simulation = { ...config.simulation };
        set({
          config,
          configDraft,
          lastCommand: enabled ? "Integral Monitor Bypass On" : "Integral Monitor Bypass Off",
          ...operation,
          derived: appendCommand(operation.derived, state.authenticatedUserId, enabled ? "Integral Monitor Bypass On" : "Integral Monitor Bypass Off"),
          ...parameterProof(state, config, "command", "integral-monitor-bypass", "Integral Monitor Bypass", ["simulation.integralMonitorBypass"]),
        });
        return true;
      },
      setConfigValue: (fieldId, value) => {
        const state = get();
        if (state.securityLevel < 3 || !state.config.simulation.local) return;
        if (
          state.scenario.active
          && (!state.scenario.definition || !isDvor1150ScenarioStudentEditable(state.scenario.definition, fieldId))
        ) {
          set({ lastCommand: "Scenario control locked: examiner recovery controls only" });
          return;
        }
        const configDraft = setDvor1150ConfigValue(state.configDraft, fieldId, value);
        set({
          configDraft,
          configDirty: JSON.stringify(configDraft) !== JSON.stringify(state.config),
        });
      },
      applyConfigChanges: () => {
        const state = get();
        if (!state.configDirty || state.securityLevel < 3 || !state.config.simulation.local) return false;
        const errors = validateDvor1150Config(state.configDraft);
        if (errors.length > 0) {
          set({ lastCommand: `Apply failed: ${errors[0]}` });
          return false;
        }
        if (state.scenario.active && state.scenario.definition) {
          const protectedChanges = getDvor1150ScenarioProtectedFieldChanges(
            state.scenario.definition,
            state.configDraft,
          );
          if (protectedChanges.length > 0) {
            set({ lastCommand: `Apply blocked: ${protectedChanges[0].label} is protected by the scenario.` });
            return false;
          }
        }
        const config = cloneDvor1150Config(state.configDraft);
        const { derived, lastCommand } = advanceOperation(config, state.derived);
        derived.data.logs = appendCommand(derived, state.authenticatedUserId, "Configuration applied").data.logs;
        const changedFields = collectChangedConfigFields(
          persistentConfigValue(state.config),
          persistentConfigValue(config),
        );

        set({
          config,
          configDraft: cloneDvor1150Config(config),
          derived,
          configDirty: false,
          // Training changes must be contained in the current browser session.
          needBackup: state.scenario.active ? false : true,
          configurationCommit: state.scenario.active ? null : { action: "apply" },
          ...parameterProof(state, config, "apply", "config-apply", "Configuration Apply", changedFields),
          scenarioAcceptedActionControlIds: state.scenario.active
            ? [...new Set([...state.scenarioAcceptedActionControlIds, "config-apply"])]
            : state.scenarioAcceptedActionControlIds,
          lastCommand: lastCommand ?? "Apply (F7)",
        });
        return true;
      },
      resetConfigDraft: () => {
        const state = get();
        if (state.securityLevel < 3 || !state.config.simulation.local || !state.configDirty) return false;
        set({
          configDraft: cloneDvor1150Config(state.config),
          configDirty: false,
          lastCommand: "Reset (F8): Unapplied changes discarded",
        });
        return true;
      },
      restoreConfig: () => {
        const state = get();
        if (state.securityLevel < 3 || !state.config.simulation.local || state.scenario.active || !state.configurationBackup || state.configurationBackupPending) return false;
        const config = preserveLiveSimulation(copyTransmitterRoutes(state.config, state.configurationBackup), state.config);
        set({
          config,
          configDraft: cloneDvor1150Config(config),
          derived: recompute(config, state.derived),
          configDirty: false,
          needBackup: false,
          configurationCommit: { action: "restore" },
          lastCommand: "RMS Config Restore",
          ...parameterProof(state, config, "restore", "rms-config-restore", "RMS Configuration Restore"),
        });
        return true;
      },
      backupConfig: () => {
        const state = get();
        if (state.securityLevel < 3 || !state.needBackup || state.scenario.active || state.configurationBackupPending) return false;
        if (state.configurationPersistenceReady) {
          set({ configurationBackupPending: true, configurationCommit: { action: "backup" }, lastCommand: "RMS Config Backup" });
          return true;
        }
        get().finishConfigurationBackup(state.config);
        set({ lastCommand: "RMS Config Backup" });
        return true;
      },
      finishConfigurationBackup: (backup) => {
        const state = get();
        if (!backup || state.scenario.active) {
          set({ configurationBackupPending: false });
          return;
        }
        const previousBackup = state.configurationBackup ?? defaultDvor1150Config;
        const saved = persistentConfigValue(backup);
        const changedFields = collectChangedConfigFields(
          persistentConfigValue(previousBackup),
          saved,
        );
        const nextLogs = createParameterChangeLogEntries({
          changedFields,
          timeTag: state.derived.data.timestamp,
          userName: state.authenticatedUserId,
          file: "RMS",
          actionLabel: "RMS Configuration Backup",
        });
        set({
          configurationBackup: saved,
          configurationBackupPending: false,
          parameterChangeLogs: prependParameterChangeLogEntries(state.parameterChangeLogs, nextLogs),
          needBackup: collectChangedConfigFields(saved, persistentConfigValue(state.config)).length > 0,
        });
      },
      replaceConfig: (persistedConfig, persistedBackup = persistedConfig, parameterChangeLogs) => {
        const state = get();
        // A delayed persistence hydration must never overwrite a loaded exercise.
        if (state.scenario.active) return;
        const config = preserveLiveSimulation(cloneDvor1150Config(persistedConfig), state.config);
        const configurationBackup = preserveLiveSimulation(
          cloneDvor1150Config(persistedBackup),
          state.config,
        );
        const derived = recompute(config, state.derived);
        set({
          config,
          configDraft: cloneDvor1150Config(config),
          configurationBackup,
          configDirty: false,
          needBackup: JSON.stringify(persistentConfigValue(config)) !== JSON.stringify(persistentConfigValue(configurationBackup)),
          parameterChangeLogs: parameterChangeLogs ? [...parameterChangeLogs] : state.parameterChangeLogs,
          derived,
          lastCommand: "User configuration loaded",
        });
      },
      setTransmitterMode: (transmitterId, mode) => {
        const state = get();
        if (state.securityLevel < 3) return false;
        if (state.config.station.transmitterConfig === "Single Transmitter" && transmitterId === "tx2") return false;
        if (mode !== "main" && !state.config.simulation.local) return false;
        const config = cloneDvor1150Config(state.config);
        const commandAt = now();
        config.simulation.timestamp = formatDvor1150Timestamp(commandAt);
        if (mode === "main" || mode === "antenna") {
          selectAntenna(config, transmitterId);
          if (state.derived.activeTransmitter !== transmitterId) {
            onAirSince = commandAt.getTime();
            alarmSince = null;
            preAlarm = null;
          }
        } else if (mode === "load") {
          config.transmitters[transmitterId].enabled = true;
          config.transmitters[transmitterId].onAir = false;
          config.transmitters[transmitterId].load = true;
        } else {
          config.transmitters[transmitterId].enabled = false;
          config.transmitters[transmitterId].onAir = false;
          config.transmitters[transmitterId].load = false;
        }
        shutdownAt = null;
        attemptedRestart = triedStandby = false;
        const configDraft = copyTransmitterRoutes(config, state.configDraft);
        configDraft.simulation.timestamp = config.simulation.timestamp;
        const derived = recompute(
          config,
          state.derived,
          mode === "main" ? transmitterId : state.derived.mainTransmitter,
        );
        if (derived.activeTransmitter !== state.derived.activeTransmitter) {
          alarmSince = null;
          preAlarm = null;
        }
        const transfer: Dvor1150TransferState = {
          cause: "manual",
          phase: "manual",
          from: state.derived.activeTransmitter,
          to: mode === "main" || mode === "antenna" ? transmitterId : null,
          message: mode === "main"
            ? `Manual transfer to ${transmitterId.toUpperCase()}`
            : mode === "antenna" ? `Manual antenna switch to ${transmitterId.toUpperCase()}` : `Manual ${transmitterId.toUpperCase()} ${mode}`,
        };
        settledTransfer = transfer;
        derived.transfer = transfer;
        derived.data.logs = appendCommand(derived, state.authenticatedUserId, transfer.message).data.logs;
        set({
          config,
          configDraft,
          derived,
          scenarioAcceptedActionControlIds: state.scenario.active && mode === "main"
            ? [...new Set([...state.scenarioAcceptedActionControlIds, `tx-transfer-${transmitterId}`])]
            : state.scenarioAcceptedActionControlIds,
          lastCommand: transfer.message,
        });
        return true;
      },
      runDiagnostics: (run) => {
        const state = get();
        const allowed = run === "full"
          ? state.securityLevel >= 3 && state.config.simulation.local
          : state.securityLevel >= 2;
        if (!allowed || state.loginDialogOpen || state.diagnosticState.running || state.maintenance.job) return false;
        diagnosticStarted = now().getTime();
        const lastCommand = run === "full" ? "Run Off Air Diagnostics" : "Run On Air Diagnostics";
        set({
          diagnosticState: {
            ...createIdleDvor1150DiagnosticState(),
            running: true,
            run,
            startedAt: formatDvor1150Timestamp(new Date(diagnosticStarted)),
            rows: diagnosticSubsystems.map((subsystem) => ({
              subsystem, status: "idle", progress: 0,
              result: run === "full" || onAirSubsystems.has(subsystem) ? "Running" : "Not run",
            })),
          },
          derived: appendCommand(state.derived, state.authenticatedUserId, lastCommand), lastCommand,
        });
        return true;
      },
      cancelDiagnostics: () => set((state) => state.diagnosticState.running ? {
        diagnosticState: { ...state.diagnosticState, running: false, cancelled: true, rows: state.diagnosticState.rows.map((row) => row.result === "Not run" ? row : { ...row, result: "Cancelled" }) },
        derived: appendCommand(state.derived, state.authenticatedUserId, "Cancel Diagnostics"),
        lastCommand: "Cancel Diagnostics",
      } : state),
      startMaintenance: (kind, target = "mon1") => {
        const state = get();
        if (state.loginDialogOpen || state.securityLevel < 3 || !state.config.simulation.local
          || state.maintenance.job || state.diagnosticState.running) return false;
        const ms = now().getTime();
        const active = state.derived.activeTransmitter;
        const monitor = state.derived.data.monitorTestResults[target];
        const job: MaintenanceJob | null = kind === "ground" ? (active
          ? { kind, target: active, finishesAt: ms + 4000, values: state.derived.data.groundCheck } : null)
          : !monitor.available ? null : kind === "monitor"
            ? { kind, target, finishesAt: ms + 5000, values: monitor.values }
            : { kind, target, finishesAt: ms + 8000, values: certifyMonitor(state.config, target) };
        if (!job) return false;
        const lastCommand = kind === "ground" ? "Run Ground Check" : `Run ${kind} test: Monitor ${target === "mon1" ? 1 : 2}`;
        set({ maintenance: { ...state.maintenance, job }, derived: appendCommand(state.derived, state.authenticatedUserId, lastCommand), lastCommand });
        return true;
      },
      resetRmsLog: (section) => {
        const state = get();
        if (state.loginDialogOpen || state.securityLevel < 3 || !state.config.simulation.local) return false;
        if (section === "summary") set({ operationalSummary: startOperationalSummary(now().getTime()) });
        else if (section === "parameters") set({ hiddenParameterLogRows: new Set(state.parameterChangeLogs.map((row) => row.id)) });
        else set({ derived: { ...state.derived, data: { ...state.derived.data, logs: state.derived.data.logs.filter((row) => (row.kind ?? "command") !== section) } } });
        return true;
      },
      toggleScenarioHardware: (occurrenceKey) => set((state) => ({
        scenarioHardwareSelection: state.scenarioHardwareSelection.includes(occurrenceKey)
          ? state.scenarioHardwareSelection.filter((key) => key !== occurrenceKey)
          : [...state.scenarioHardwareSelection, occurrenceKey],
      })),
      inspectScenarioHardware: (occurrenceKey) => set((state) => ({
        scenarioHardwareInspected: state.scenarioHardwareInspected.includes(occurrenceKey)
          ? state.scenarioHardwareInspected
          : [...state.scenarioHardwareInspected, occurrenceKey],
      })),
      setScenarioHardwareReasoning: (reasoning) => set({ scenarioHardwareReasoning: reasoning }),
      confirmScenarioSoftwareResolution: () => set({ scenarioHardwareDispositionConfirmed: true }),
      setScenarioStage: (stage) => set({ scenarioStage: stage }),
      executeCommand: (commandId) => {
        const state = get();
        if (commandId === "enable-command-mode" || commandId === "disable-command-mode") {
          return get().setLocalMode(commandId === "enable-command-mode");
        }
        if (state.securityLevel < 2) return false;
        if (commandId === "set-time") {
          get().refreshClock();
          set({ lastCommand: "Set Time and Date" });
          return true;
        }
        if (commandId === "run-full-diagnostics") return get().runDiagnostics("full");
        if (commandId === "run-on-air-diagnostics") return get().runDiagnostics("on-air");
        if (commandId === "ident-normal" || commandId === "ident-off" || commandId === "ident-continuous") {
          identMode = commandId === "ident-off" ? "Off" : commandId === "ident-continuous" ? "Continuous" : "Normal";
          const derived = recompute(state.config, state.derived);
          const lastCommand = `VOR Ident: ${identMode}`;
          derived.data.logs = [...derived.data.logs, {
            timeTag: formatDvor1150Timestamp(now()), user: state.authenticatedUserId ?? "", message: lastCommand, severity: "green",
          }];
          set({ derived, lastCommand });
          return true;
        }
        if (commandId === "abort-tests") {
          if (!state.maintenance.job || state.loginDialogOpen || state.securityLevel < 3 || !state.config.simulation.local) return false;
          const lastCommand = "Abort All Tests";
          set({ maintenance: { ...state.maintenance, job: null }, derived: appendCommand(state.derived, state.authenticatedUserId, lastCommand), lastCommand });
          return true;
        }
        if (commandId === "run-ground-check") return get().startMaintenance("ground");
        if (commandId === "run-monitor-test") return get().startMaintenance("monitor");
        if (commandId === "run-certification-mon1" || commandId === "run-certification-mon2") {
          return get().startMaintenance("certification", commandId === "run-certification-mon1" ? "mon1" : "mon2");
        }
        if (commandId === "reset-rms" || commandId === "reset-intrusion" || commandId === "reset-smoke" || commandId === "dme-1-on" || commandId === "dme-2-on" || commandId === "dme-off" || commandId === "dme-transfer" || commandId === "record-notch-baseline") {
          set({ lastCommand: commandId });
          return true;
        }
        return false;
      },
      openScreen: (screenId, menuPath) => set((state) => ({
        activeScreen: screenId,
        activeView: defaultViews[screenId],
        activeMenuPath: [...menuPath],
        scenarioVisitedViewIds: state.mode === "student" && state.scenario.active
          ? [...new Set([...state.scenarioVisitedViewIds, defaultViews[screenId]])]
          : state.scenarioVisitedViewIds,
      })),
      openView: (screenId, viewId, menuPath) => {
        const state = get();
        if (viewId === "rms-config-security-codes" && state.securityLevel !== 4) return;
        set({
          activeScreen: screenId,
          activeView: viewId,
          activeMenuPath: [...menuPath],
          scenarioVisitedViewIds: state.mode === "student" && state.scenario.active
            ? [...new Set([...state.scenarioVisitedViewIds, viewId])]
            : state.scenarioVisitedViewIds,
        });
      },
      setSimulationParametersOpen: (open) => set((state) => ({
        simulationParametersOpen: open,
        scenarioParametersOpen: open ? false : state.scenarioParametersOpen,
      })),
      setScenarioParametersOpen: (open) => set((state) => ({
        scenarioParametersOpen: open && state.scenarioAuthoringEnabled,
        simulationParametersOpen: open ? false : state.simulationParametersOpen,
        lastCommand: open && !state.scenarioAuthoringEnabled
          ? "Scenario Parameters are restricted to Examiner accounts."
          : state.lastCommand,
      })),
      setScenarioAuthoringEnabled: (enabled) => set({
        scenarioAuthoringEnabled: enabled,
        scenarioParametersOpen: enabled ? get().scenarioParametersOpen : false,
      }),
      replaceScenarioDraft: (definition) => {
        if (!get().scenarioAuthoringEnabled) {
          set({ lastCommand: "Scenario editing is restricted to Examiner accounts." });
          return;
        }
        set({ scenarioDraft: structuredClone(definition) });
      },
      applyScenario: () => {
        const state = get();
        if (!state.scenarioAuthoringEnabled) {
          set({ lastCommand: "Scenario apply is restricted to Examiner accounts." });
          return false;
        }
        const issues = validateDvor1150ScenarioDefinition(state.scenarioDraft);
        if (issues.length > 0) {
          set({ lastCommand: `Scenario apply failed: ${issues[0]}` });
          return false;
        }
        return applyScenarioBaseline(
          state.scenarioDraft,
          `Scenario applied: ${state.scenarioDraft.name}`,
          null,
        );
      },
      restoreScenario: () => {
        const state = get();
        if (!state.scenario.active || !state.scenario.definition) return false;
        return applyScenarioBaseline(
          state.scenario.definition,
          `Scenario restored: ${state.scenario.definition.name}`,
          state.scenario.startedAt,
        );
      },
      endScenario: () => {
        const state = get();
        if (!state.scenarioAuthoringEnabled) {
          set({ lastCommand: "Scenario end is restricted to Examiner accounts." });
          return false;
        }
        if (!state.scenario.active) return false;
        const config = initialConfigurationForSession(state.config);
        resetOperation();
        const derived = recompute(config, state.derived, "tx1");
        derived.data.faultHistory = [];
        derived.data.logs = [...derived.data.logs, {
          timeTag: config.simulation.timestamp,
          user: state.authenticatedUserId ?? "SYSTEM",
          message: "Scenario ended; Đài TEST/TST defaults restored",
          severity: "green",
        }];
        set({
          config,
          configDraft: cloneDvor1150Config(config),
          configurationBackup: cloneDvor1150Config(config),
          configDirty: false,
          needBackup: false,
          derived,
          scenario: { active: false, definition: null, startedAt: null },
          scenarioDraft: createDefaultDvor1150ScenarioDefinition(),
          scenarioVisitedViewIds: [],
          scenarioAcceptedActionControlIds: [],
          scenarioHardwareSelection: [],
          scenarioHardwareInspected: [],
          scenarioHardwareReasoning: "",
          scenarioHardwareDispositionConfirmed: false,
          scenarioStage: "pmdt",
          diagnosticState: createIdleDvor1150DiagnosticState(),
          maintenance: idleMaintenance(),
          lastCommand: "Scenario ended; Đài TEST/TST defaults restored",
        });
        return true;
      },
      nextView: () => {
        const state = get();
        const views = viewGroups[state.activeScreen].filter((view) => view !== "rms-config-security-codes" || state.securityLevel === 4);
        const index = views.indexOf(state.activeView);
        const next = views[(index + 1) % views.length] ?? views[0];
        if (next !== state.activeView) get().openView(state.activeScreen, next, state.activeMenuPath);
      },
      closeScreen: () => set({ activeScreen: "home", activeView: "home", activeMenuPath: [] }),
      reset: () => {
        accounts = initialAccounts();
        lastActivityAt = now().getTime();
        resetOperation();
        set(buildInitialState(now));
      },
    };
  });
  store.subscribe((state, previous) => {
    const history = state.derived.data.faultHistory;
    if (!memoryKey || !state.scenario.active || history === previous.derived.data.faultHistory) return;
    try {
      sessionStorage.setItem(memoryKey, JSON.stringify({ startedAt: state.scenario.startedAt, history }));
    } catch { /* PMDT remains usable when browser storage is blocked. */ }
  });
  return store;
}

export const useDvor1150PmdtStore = createDvor1150PmdtStore();

export function getDvor1150ScenarioEvidence(
  state: Pick<
    Dvor1150PmdtStoreState,
    "scenarioVisitedViewIds"
    | "scenarioAcceptedActionControlIds"
    | "scenarioHardwareSelection"
    | "scenarioHardwareDispositionConfirmed"
  >,
): Dvor1150ScenarioEvidence {
  return {
    visitedViewIds: state.scenarioVisitedViewIds,
    acceptedActionControlIds: state.scenarioAcceptedActionControlIds,
    selectedHardwareOccurrenceKeys: state.scenarioHardwareSelection,
    hardwareDispositionConfirmed: state.scenarioHardwareDispositionConfirmed,
  };
}

export function getDvor1150DisplayValue(config: Dvor1150Config, fieldId: string): Dvor1150ConfigValue {
  return getDvor1150ConfigValue(config, fieldId);
}

export function applyDvor1150Patches(config: Dvor1150Config, patches: readonly { fieldId: string; value: Dvor1150ConfigValue }[]) {
  return applyDvor1150ConfigPatches(config, patches);
}
