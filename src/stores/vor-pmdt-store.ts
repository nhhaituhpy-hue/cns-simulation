import { createDvorSecuritySession, type SecurityField, type SecurityUser } from "@/lib/dvor1150a/security";
import { advanceDvorMonitorTests, initialDvorMonitorTests, projectDvorMonitorTests, MONITOR_TEST_STEP_SECONDS, type DvorMonitorTests } from "@/lib/dvor1150a/monitor-tests";
import { advanceDvorGroundCheckRuns, cancelDvorGroundCheckRun, groundCheckTransmitterUnavailable, initialDvorGroundCheckRuns, startDvorGroundCheckRun, type DvorGroundCheckRuns } from "@/lib/dvor1150a/ground-check";
import type { DvorMonitorId } from "@/lib/dvor1150a/config-types";
import { handoverEvidence, transitionLogs, rmsTime, readIncident, type StoredIncident } from "@/lib/dvor1150a/incident-history";
import { isolateDvorFault } from "@/lib/dvor1150a/indications";
import { appendDvorFault, initialDvorFaultHistory, sampleDvorFaultHistory, type DvorFaultHistory } from "@/lib/dvor1150a/fault-history";
import { dvorConfigurationLoadBlock, parseDvorConfigurationFile } from "@/lib/dvor1150a/configuration-file";
import { dvorSidebandAssembly, DVOR_SIDEBAND_TRIM_IDS, type DvorSidebandTrimId } from "@/lib/dvor1150a/sideband";
import { HARDWARE_TRIMS, type HardwareAssembly, type HardwareTrim } from "@/lib/dvor1150a/hardware-calibration";
import type {
  VorAttemptEvent,
  VorEditableValue,
  VorExpectedCheckpoint,
  VorFieldOverride,
  VorIndicatorColor,
  VorParameterStatus,
  VorPmdtData,
  VorPmdtMode,
  VorSecurityLevel,
  VorScreenId,
  VorStudentAnswer,
  VorViewId,
} from "@/lib/vor-types";
import {
  applyDvorConfigPatches,
  applyDvorProtectionOff,
  adoptDvorProtectionRoute,
  advanceDvorProtection,
  cancelDvorProtectionStart,
  clearDvorMonitorShutdownAfterRf,
  hasDvorTransmitterRfOutput,
  initialDvorProtectionState,
  isDvorProtectionInhibited,
  resetDvorProtectionRouting,
  type DvorProtectionState,
  buildDvor1150aSnapshot,
  cloneDvor1150aConfig,
  createDefaultDvor1150aConfig,
  DVOR_TRANSMITTER_IDS,
  dvorConfigFieldCatalog,
  getDvorConfigValue,
  selectDvorAntenna,
  setDvorConfigValue,
  type Dvor1150aConfig,
  type Dvor1150aSnapshot,
  type DvorConfigValue,
  projectDvor1150aKeyers,
  type DvorKeyerObservations,
  type DvorTransmitterMode,
  type DvorTransmitterId,
} from "@/lib/dvor1150a";
import {
  dvor1150aScenarioEntry,
  createDefaultDvor1150aScenarioDefinition,
  csbTx1Key, practiceCards, csbRepairBlock, csbHistoryRequired,
  isDvor1150aScenarioStudentEditable,
  getDvor1150aScenarioProtectedFieldChanges,
  type Dvor1150aScenarioDefinition,
  type Dvor1150aScenarioRuntime,
  validateDvor1150aScenarioDefinition,
} from "@/lib/dvor1150a/scenario";
import {
  collectChangedConfigFields,
  createParameterChangeLogEntries,
  prependParameterChangeLogEntries,
  type SimulatorParameterChangeLogEntry,
} from "@/lib/simulator-config/parameter-change";
import { extractDvor1150aConfig } from "@/lib/simulator-config/dvor-1150a";
import type {
  ScenarioEvidenceScope,
  ScenarioParameterChange,
  ScenarioActionEvent,
  ScenarioEvidenceStats,
  ScenarioEvidenceSnapshot,
  ScenarioEvidenceValue,
} from "@/lib/scenario-evidence";
import {
  appendScenarioEvidenceEvent,
  createScenarioEvidenceStats,
} from "@/lib/scenario-evidence";
import { create, type StoreApi, type UseBoundStore } from "zustand";
import { advanceDvorLcuTime, initialDvorLcuState, projectDvorHardware, type DvorLcuState } from "@/lib/dvor1150a/hardware";

const emptyAnswer: VorStudentAnswer = {
  suspectedFault: "",
  reasoning: "",
  remediation: "",
};

// Operator-observed processor RESET duration. RF protection uses a separate inhibit.
const LCU_RESET_SECONDS = 1.5;

function dvorRfRouteBlock({ lcu, protectionState }: Pick<VorPmdtStore, "lcu" | "protectionState">): string | undefined {
  if (lcu.interlockedOff) return "Remote interlock is active.";
  if (isDvorProtectionInhibited(protectionState)) return "RF inhibited by protection delay.";
  if (lcu.initialization) return "LCU initialization is in progress.";
}

function dvorRouteChanged(before: Dvor1150aConfig, after: Dvor1150aConfig) {
  return DVOR_TRANSMITTER_IDS.some(id => before.transmitters[id].onAir !== after.transmitters[id].onAir
    || before.transmitters[id].load !== after.transmitters[id].load);
}

function dvorRfStarts(before: Dvor1150aSnapshot, after: Dvor1150aSnapshot, id: DvorTransmitterId) {
  const current = before.effectiveTransmitters[id];
  const next = after.effectiveTransmitters[id];
  return (next.onAir && !current.onAir) || (next.load && !current.load)
    || (hasDvorTransmitterRfOutput(next) && !hasDvorTransmitterRfOutput(current));
}

function suppressDvorResetRouteRestore(lcu: DvorLcuState): DvorLcuState {
  return lcu.initialization?.restoreRoutes
    ? { ...lcu, initialization: { ...lcu.initialization, restoreRoutes: false } } : lcu;
}

/** Prepare the RESET config without resetting clocks, protection or fault history. */
function restoreDvorResetBaseline(
  baseline: Dvor1150aConfig, running: Dvor1150aConfig, runningSnapshot: Dvor1150aSnapshot,
  canRestoreRoutes: boolean, excluded: readonly DvorMonitorId[],
) {
  const config = cloneDvor1150aConfig(baseline);
  config.simulation = { ...running.simulation };
  if (!canRestoreRoutes) copyDvorRoutes(config, running);
  const main = canRestoreRoutes ? undefined : runningSnapshot.mainTransmitter ?? undefined;
  const build = () => buildDvor1150aSnapshot(config, undefined, main, undefined, excluded);
  let snapshot = build();
  if (!canRestoreRoutes) {
    // Keeping relay flags alone can still enable RF by restoring permission or power.
    const starting = DVOR_TRANSMITTER_IDS.filter(id => dvorRfStarts(runningSnapshot, snapshot, id));
    for (const id of starting) {
      config.transmitters[id].onAir = false;
      config.transmitters[id].load = false;
    }
    if (starting.length) snapshot = build();
  }
  return { config, snapshot };
}

function copyDvorRoutes(target: Dvor1150aConfig, source: Dvor1150aConfig) {
  for (const id of DVOR_TRANSMITTER_IDS) {
    target.transmitters[id].onAir = source.transmitters[id].onAir;
    target.transmitters[id].load = source.transmitters[id].load;
  }
}

type DeferredProfileReset = {
  restoreRoutes: boolean;
  /** Remember touched fields, including edits back to their provisional value. */
  appliedFields: readonly string[];
  draftFields: readonly string[];
};

const dvorRouteField = /^transmitters\.(tx1|tx2)\.(onAir|load)$/;

function vetoDvorDeferredResetRoutes(reset: DeferredProfileReset | null) {
  return reset?.restoreRoutes ? { deferredProfileReset: { ...reset, restoreRoutes: false } } : {};
}

function rebaseDvorResetFields(base: Dvor1150aConfig, source: Dvor1150aConfig, fields: readonly string[]) {
  const settings = new Set(fields.filter(field => !field.startsWith("simulation.") && !dvorRouteField.test(field)));
  // A severity edit also specifies the paired routing bit, even if that bit did not change.
  for (const field of [...settings]) {
    if (field.startsWith("monitor.routing.")) {
      if (field.endsWith(".primary")) settings.add(field.replace(/\.primary$/, ".secondary"));
      if (field.endsWith(".secondary")) settings.add(field.replace(/\.secondary$/, ".primary"));
    }
  }
  return [...settings].reduce((config, field) => setDvorConfigValue(config, field, getDvorConfigValue(source, field)), base);
}

const defaultViews: Record<VorScreenId, VorViewId> = {
  home: "home",
  "rms-status": "rms-status-main",
  "rms-data": "rms-maintenance-alerts",
  "rms-logs": "rms-logs-operational-summary",
  "rms-config": "rms-config-general",
  "monitor-data": "monitor-integral",
  "monitor-config": "monitor-alarm-limits",
  "monitor-test-results": "monitor-test-results",
  "monitor-fault-history": "monitor-fault-history",
  "monitor-1-offsets": "monitor-1-offsets",
  "monitor-2-offsets": "monitor-2-offsets",
  "tx-data": "tx-data-main",
  "tx-config": "tx-config-nominal",
  diagnostics: "diagnostics-power-up",
  disabled: "disabled",
};

export interface VorSessionInitialization {
  mode: VorPmdtMode;
  scenarioId?: string;
  sessionKey?: string;
  revisionKey?: string;
  userId?: string;
  studentName?: string;
  workUnit?: string;
  overrides?: readonly VorFieldOverride[];
  expectedCheckpoints?: readonly VorExpectedCheckpoint[];
}

export interface VorReviewSessionContext {
  userId?: string;
  sessionKey?: string;
  revisionKey?: string;
}

export type DvorScenarioStage = "pmdt" | "hardware" | "complete";
export type DvorDiagnosticRun = "full" | "on-air";
export type DvorDiagnosticRunStatus = "idle" | "running" | "completed" | "failed" | "canceled";

/** Trainer model durations in simulated seconds; the manual states none. */
export const DVOR_DIAGNOSTICS_DURATION_SECONDS: Record<DvorDiagnosticRun, number> = {
  full: 60,
  "on-air": 30,
};

export interface VorDiagnosticState {
  run: DvorDiagnosticRun | null;
  completed: boolean;
  subsystem: string | null;
  result: string | null;
  status: DvorDiagnosticRunStatus;
  elapsed: number;
  duration: number;
}

export function initialVorDiagnosticState(): VorDiagnosticState {
  return {
    run: null,
    completed: false,
    subsystem: null,
    result: null,
    status: "idle",
    elapsed: 0,
    duration: 0,
  };
}

function normalizeVorDiagnosticState(value: VorDiagnosticState): VorDiagnosticState {
  return {
    ...initialVorDiagnosticState(),
    ...value,
    status: value.status ?? (value.completed ? "completed" : "idle"),
    elapsed: value.elapsed ?? 0,
    duration: value.duration ?? 0,
  };
}

export interface DvorConfigurationBackupRequest {
  snapshot: Dvor1150aConfig;
  operatorUserId?: string;
  timeTag: string;
}

export interface DvorConfigurationSync {
  status: "loading" | "saving" | "saved" | "error";
  error?: string;
  conflict?: boolean;
}

export interface VorPmdtStoreState {
  lcu: DvorLcuState;
  mode: VorPmdtMode;
  configPanelOpen: boolean;
  scenarioParametersOpen: boolean;
  scenarioAuthoringEnabled: boolean;
  aboutDialogOpen: boolean;
  config: Dvor1150aConfig;
  configDraft: Dvor1150aConfig;
  /** Boot snapshot, independent of live config, draft and backup. */
  originalConfig: Dvor1150aConfig;
  configurationBackup: Dvor1150aConfig;
  hasConfigurationBackup: boolean;
  configurationSession: symbol;
  configurationSync: DvorConfigurationSync | null;
  profileBaselineLoaded: boolean;
  deferredProfileReset: DeferredProfileReset | null;
  queueProfileBackup: ((request: DvorConfigurationBackupRequest) => void) | null;
  configDirty: boolean;
  needBackup: boolean;
  parameterChangeLogs: SimulatorParameterChangeLogEntry[];
  lastCommand: string | null;
  monitorElapsed: number;
  monitorTests: DvorMonitorTests;
  groundChecks: DvorGroundCheckRuns;
  protectionState: DvorProtectionState;
  loginDialogOpen: boolean;
  authenticatedUserId: string | null;
  securityLevel: VorSecurityLevel;
  loginError: string | null;
  loginLockRemaining: number;
  securityRevision: number;
  securityDraftDirty: boolean;
  securityNeedsBackup: boolean;
  securityError: string | null;
  changePasswordDialogOpen: boolean;
  data: VorPmdtData;
  derived: Dvor1150aSnapshot;
  faultHistory: DvorFaultHistory;
  /** Instructor stimulus; never persisted as a station setting/profile. */
  keyerObservations?: DvorKeyerObservations;
  activeScreen: VorScreenId;
  activeView: VorViewId;
  activeMenuPath: string[];
  scenarioId: string | null;
  sessionKey: string | null;
  scenarioRevisionKey: string | null;
  userId: string;
  studentName: string;
  workUnit: string;
  overrides: VorFieldOverride[];
  expectedCheckpoints: VorExpectedCheckpoint[];
  studentFieldStates: VorFieldOverride[];
  attemptEvents: VorAttemptEvent[];
  actionHistory: ScenarioActionEvent[];
  evidenceStats: ScenarioEvidenceStats;
  answer: VorStudentAnswer;
  scenario: Dvor1150aScenarioRuntime;
  scenarioDraft: Dvor1150aScenarioDefinition;
  scenarioStage: DvorScenarioStage;
  scenarioHardwareSelection: string[];
  scenarioHardwareInspected: string[];
  scenarioHardwareReasoning: string;
  scenarioHardwareDispositionConfirmed: boolean;
  diagnosticState: VorDiagnosticState;
}

export interface VorPmdtStoreActions {
  turnSidebandTrim: (occurrenceId: string, trim: DvorSidebandTrimId, delta: number) => boolean;
  turnHardwareTrim: (assembly: HardwareAssembly, trim: HardwareTrim, delta: number) => boolean;
  lcuCommand: (command: "local" | "bypass" | "main" | "antenna" | "load" | "off" | "reset" | "silence" | "lamp-test", transmitterId?: DvorTransmitterId) => boolean;
  setLcuVolume: (volume: number) => void;
  setLcuInterlockedOff: (interlocked: boolean) => void;
  initializeSession: (initialization: VorSessionInitialization) => void;
  setMode: (mode: VorPmdtMode) => void;
  setConfigPanelOpen: (open: boolean) => void;
  setScenarioParametersOpen: (open: boolean) => void;
  setScenarioAuthoringEnabled: (enabled: boolean) => void;
  setKeyerObservation: (transmitterId: DvorTransmitterId, observation?: DvorKeyerObservations[DvorTransmitterId]) => boolean;
  replaceScenarioDraft: (definition: Dvor1150aScenarioDefinition) => void;
  applyScenario: () => boolean;
  startReviewScenario: (definition: Dvor1150aScenarioDefinition, context?: VorReviewSessionContext) => boolean;
  setScenarioStage: (stage: DvorScenarioStage) => void;
  replacePracticeCard: (key: string) => boolean;
  toggleScenarioHardware: (occurrenceKey: string) => void;
  inspectScenarioHardware: (occurrenceKey: string) => void;
  setScenarioHardwareReasoning: (reasoning: string) => void;
  confirmScenarioSoftwareResolution: () => void;
  runDiagnostics: (run: DvorDiagnosticRun) => boolean;
  cancelDiagnostics: () => void;
  runGroundCheck: (transmitterId: DvorTransmitterId, source: DvorMonitorId) => boolean;
  cancelGroundCheck: (transmitterId: DvorTransmitterId) => void;
  restoreScenario: () => boolean;
  endScenario: () => boolean;
  setAboutDialogOpen: (open: boolean) => void;
  openLogin: () => void;
  login: (userId: string, password: string) => boolean;
  logout: () => void;
  advanceSecurityTime: (seconds: number) => void;
  noteSecurityActivity: () => void;
  getSecurityRows: () => SecurityUser[];
  stageSecurityField: (index: number, field: SecurityField, value: string | number) => boolean;
  applySecurityUsers: () => boolean;
  setChangePasswordDialogOpen: (open: boolean) => void;
  changeOwnPassword: (current: string, password: string, confirmation: string) => boolean;
  setConfigValue: (fieldId: string, value: DvorConfigValue, mirrorFieldIds?: readonly string[]) => void;
  applyConfigChanges: () => boolean;
  /** Explicit deterministic clock used by the native PMDT ticker and tests. */
  advanceMonitorTime: (seconds: number, endTime?: Date) => void;
  setMonitorTestResponse: (monitor: "mon1" | "mon2", responding: boolean) => boolean;
  discardConfigChanges: () => void;
  resetConfigDraft: () => boolean;
  restoreBackupConfig: () => boolean;
  restoreDefaultConfig: () => boolean;
  backupConfig: () => boolean;
  confirmProfileBackup: (request: DvorConfigurationBackupRequest, snapshot: Dvor1150aConfig) => void;
  returnFromReviewScenario: () => void;
  loadConfigurationFile: (text: string) => boolean;
  replaceConfig: (
    config: Dvor1150aConfig,
    backupConfig?: Dvor1150aConfig,
    parameterChangeLogs?: readonly SimulatorParameterChangeLogEntry[],
    preserveRunning?: boolean,
  ) => void;
  setTransmitterMode: (transmitterId: DvorTransmitterId, mode: DvorTransmitterMode, preserveMainSelection?: boolean) => boolean;
  transferTransmitter: () => boolean;
  selectMainTransmitter: (transmitterId: DvorTransmitterId) => boolean;
  openScreen: (screenId: VorScreenId, menuPath: readonly string[], title: string) => void;
  openView: (screenId: VorScreenId, viewId: VorViewId, menuPath: readonly string[], title: string) => void;
  setOverride: (
    fieldId: string,
    value: VorEditableValue,
    status?: VorIndicatorColor | VorParameterStatus,
  ) => void;
  removeOverride: (fieldId: string) => void;
  applyOverlay: (overrides: readonly VorFieldOverride[]) => void;
  clearOverlay: () => void;
  addCurrentViewAsCheckpoint: (guidance?: string, points?: number) => void;
  removeCheckpoint: (checkpointId: string) => void;
  interactWithSidebar: (
    fieldId: string,
    title: string,
    resultValue: VorEditableValue,
    resultStatus: VorIndicatorColor | VorParameterStatus,
  ) => void;
  updateEventAnnotation: (eventId: string, annotation: string) => void;
  removeEvent: (eventId: string) => void;
  restoreScenarioEvidence: (evidence: {
    actionHistory: readonly ScenarioActionEvent[];
    attemptEvents: readonly VorAttemptEvent[];
    answer?: Partial<VorStudentAnswer>;
    scenarioHardwareSelection?: readonly string[];
    scenarioHardwareInspected?: readonly string[];
    scenarioHardwareReasoning?: string;
    scenarioHardwareDispositionConfirmed?: boolean;
    evidenceStats?: ScenarioEvidenceStats;
    checkpoint?: {
      config: Dvor1150aConfig;
      configDraft: Dvor1150aConfig;
      configurationBackup: Dvor1150aConfig;
      configDirty: boolean;
      needBackup: boolean;
      scenarioStage: DvorScenarioStage;
      mainTransmitter?: "tx1" | "tx2";
      incidentHistory?: StoredIncident;
      diagnosticState: VorDiagnosticState;
      scenarioId?: string;
      scenarioRunId?: string;
      scenarioStartedAt?: string | null;
    };
  }) => void;
  updateAnswer: (changes: Partial<VorStudentAnswer>) => void;
  reset: () => void;
}

export type VorPmdtStore = VorPmdtStoreState & VorPmdtStoreActions;

export function canBackupDvorConfiguration(state: VorPmdtStoreState): boolean {
  return state.securityLevel >= 3 && !state.scenario.active && !state.configurationSync?.conflict
    && (!state.hasConfigurationBackup || state.needBackup || state.securityNeedsBackup || state.configurationSync?.status === "error"
      || DVOR_TRANSMITTER_IDS.some((id) =>
        state.config.transmitters[id].onAir !== state.configurationBackup.transmitters[id].onAir
        || state.config.transmitters[id].load !== state.configurationBackup.transmitters[id].load));
}

export interface VorPmdtStoreOptions {
  now?: () => Date;
  generateId?: () => string;
}

function defaultId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `vor-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function initialState(timestamp: string): VorPmdtStoreState {
  const config = createDefaultDvor1150aConfig();
  const monitorTests = initialDvorMonitorTests(config, timestamp);
  const derived = projectDvorMonitorTests(buildDvor1150aSnapshot(config), monitorTests);
  return {
    mode: "preview",
    faultHistory: sampleDvorFaultHistory(initialDvorFaultHistory(), config, derived, timestamp),
    configPanelOpen: false,
    scenarioParametersOpen: false,
    scenarioAuthoringEnabled: false,
    aboutDialogOpen: false,
    config,
    configDraft: cloneDvor1150aConfig(config),
    originalConfig: cloneDvor1150aConfig(config),
    configurationBackup: cloneDvor1150aConfig(config),
    hasConfigurationBackup: false,
    configurationSession: Symbol(),
    configurationSync: null,
    profileBaselineLoaded: false,
    deferredProfileReset: null,
    queueProfileBackup: null,
    configDirty: false,
    needBackup: false,
    parameterChangeLogs: derived.data.rmsParameterLogs.map((entry, index) => ({
      id: `default-vor-parameter-${index}`,
      timeTag: entry.timeTag,
      userName: entry.userName,
      file: entry.file,
      parameter: entry.file,
      state: "normal",
    })),
    lastCommand: null,
    monitorElapsed: 0,
    monitorTests,
    groundChecks: initialDvorGroundCheckRuns(),
    protectionState: initialDvorProtectionState(),
    lcu: initialDvorLcuState(),
    loginDialogOpen: true,
    authenticatedUserId: null,
    securityLevel: 0,
    loginError: null,
    loginLockRemaining: 0,
    securityRevision: 0,
    securityDraftDirty: false,
    securityNeedsBackup: false,
    securityError: null,
    changePasswordDialogOpen: false,
    data: derived.data,
    derived,
    keyerObservations: undefined,
    activeScreen: "home",
    activeView: "home",
    activeMenuPath: ["Home"],
    scenarioId: null,
    sessionKey: null,
    scenarioRevisionKey: null,
    userId: "",
    studentName: "",
    workUnit: "",
    overrides: [],
    expectedCheckpoints: [],
    studentFieldStates: [],
    attemptEvents: [],
    actionHistory: [],
    evidenceStats: createScenarioEvidenceStats(),
    answer: { ...emptyAnswer },
    scenario: { active: false, definition: null, startedAt: null },
    scenarioDraft: createDefaultDvor1150aScenarioDefinition(),
    scenarioStage: "pmdt",
    scenarioHardwareSelection: [],
    scenarioHardwareInspected: [],
    scenarioHardwareReasoning: "",
    scenarioHardwareDispositionConfirmed: false,
    diagnosticState: initialVorDiagnosticState(),
  };
}

export function resolveVorField<T extends VorEditableValue>(
  baseValue: T,
  fieldId: string,
  overrides: readonly VorFieldOverride[],
): T {
  const override = overrides.find((item) => item.fieldId === fieldId);
  return (override ? override.value : baseValue) as T;
}

export function resolveVorStatus<T extends VorIndicatorColor | VorParameterStatus>(
  baseStatus: T,
  fieldId: string,
  overrides: readonly VorFieldOverride[],
): T {
  const override = overrides.find((item) => item.fieldId === fieldId);
  const status = override?.status ?? baseStatus;

  // Map green/yellow/red to normal/warning/alarm when context requires parameter status
  if (baseStatus === "normal" || baseStatus === "warning" || baseStatus === "alarm") {
    if (status === "green") return "normal" as T;
    if (status === "yellow") return "warning" as T;
    if (status === "red") return "alarm" as T;
    if (status === "gray") return "normal" as T;
  }

  // Map normal/warning/alarm to green/yellow/red when context requires indicator color
  if (baseStatus === "green" || baseStatus === "yellow" || baseStatus === "red" || baseStatus === "gray") {
    if (status === "normal") return "green" as T;
    if (status === "warning") return "yellow" as T;
    if (status === "alarm") return "red" as T;
  }

  return status as T;
}

function vorEvidenceSnapshot(state: VorPmdtStoreState): ScenarioEvidenceSnapshot {
  return {
    screen: state.activeScreen,
    view: state.activeView,
    local: state.config.simulation.local,
    monitorBypass: state.data.monitorIntegral.bypass,
    monitorNormal: state.data.monitorIntegral.normal,
    primaryMonitorAlarm: state.data.monitorIntegral.priAlarm,
    secondaryMonitorAlarm: state.data.monitorIntegral.secAlarm,
    activeTransmitter: state.derived.voting.activeTransmitter,
    ...(state.scenario.definition?.practiceRepair ? {
      tx1Load: state.derived.effectiveTransmitters.tx1.load, tx1Carrier: state.data.txPower[0].tx1,
      ...(state.activeView === "monitor-fault-history" ? {
        tx1Trip: state.faultHistory.events[0]?.lcu.antenna === "tx1" && state.faultHistory.events[0].lcu.primaryAlarm,
      } : {}),
    } : {}),
    sidebandVswrAlarm: Object.values(state.derived.monitors).some(
      (monitor) => monitor.enabled && monitor.parameters.sidebandVswr.status === "alarm",
    ),
    activeAlerts: state.data.generalAlerts.filter((alert) => alert.checked).map((alert) => alert.label),
    scenarioStage: state.scenarioStage,
    diagnosticRun: state.diagnosticState.run,
    diagnosticCompleted: state.diagnosticState.completed,
    hardwareDispositionConfirmed: state.scenarioHardwareDispositionConfirmed,
  };
}

function dvorParameterChanges(
  before: Dvor1150aConfig,
  after: Dvor1150aConfig,
  fieldIds: readonly string[],
  phase: ScenarioParameterChange["phase"],
): ScenarioParameterChange[] {
  return [...new Set(fieldIds)].flatMap((fieldId) => {
    const beforeValue = getDvorConfigValue(before, fieldId);
    const afterValue = getDvorConfigValue(after, fieldId);
    if (Object.is(beforeValue, afterValue)) return [];
    return [{
      fieldId,
      label: dvorConfigFieldCatalog.find((field) => field.id === fieldId)?.label ?? fieldId,
      before: beforeValue,
      after: afterValue,
      phase,
      accepted: true,
    }];
  });
}

export function createVorPmdtStore(
  options: VorPmdtStoreOptions = {},
): UseBoundStore<StoreApi<VorPmdtStore>> {
  const now = options.now ?? (() => new Date());
  const generateId = options.generateId ?? defaultId;
  const security = createDvorSecuritySession();

  return create<VorPmdtStore>()((setState, get) => {
    // Combine native measurements with runtime RMS and digital keyer state.
    // These status projections do not drive monitor votes or RF timing.
    const set = (update: Partial<VorPmdtStore> | ((state: VorPmdtStore) => Partial<VorPmdtStore>)) => {
      setState(state => {
        const next = typeof update === "function" ? update(state) : update;
        // With a provisional RESET outstanding, capture direct hardware changes as
        // well as the explicit draft/Apply intents recorded at those command boundaries.
        if (state.deferredProfileReset && next.deferredProfileReset === undefined && next.config) {
          const reset = state.deferredProfileReset;
          const changes = collectChangedConfigFields(state.config, next.config);
          const settings = changes.filter(field => !field.startsWith("simulation.") && !dvorRouteField.test(field));
          next.deferredProfileReset = { ...reset,
            restoreRoutes: reset.restoreRoutes && !changes.some(field => dvorRouteField.test(field)),
            appliedFields: [...new Set([...reset.appliedFields, ...settings])],
          };
        }
        if (next.derived && !next.faultHistory) {
          next.faultHistory = sampleDvorFaultHistory(state.faultHistory, next.config ?? state.config, next.derived, now().toISOString());
        }
        // Capture handover/checkpoint logs before a watchdog exclusion change
        // rebuilds the measurement snapshot with default display data.
        const scenarioLogs = next.scenario && next.derived?.data;
        const merged = { ...state, ...next };
        if (next.derived || next.monitorTests) {
          const tests = next.monitorTests ?? state.monitorTests;
          let snapshot = next.derived ?? state.derived;
          if (tests.excluded.length || state.monitorTests.excluded.length) snapshot = buildDvor1150aSnapshot(
            merged.config, undefined, snapshot.mainTransmitter ?? undefined, undefined, tests.excluded,
          );
          const projected = projectDvorMonitorTests(snapshot, tests);
          if (next.derived || projected !== state.derived) {
            next.derived = projected;
            next.data = projected.data;
            merged.derived = projected;
            merged.data = projected.data;
          }
        }
        if (next.config && JSON.stringify(next.config.monitor.testGenerator) !== JSON.stringify(state.config.monitor.testGenerator)) {
          next.monitorTests = { ...(next.monitorTests ?? state.monitorTests), setupTimestamp: now().toISOString() };
        }
        const relayRoutes = { ...merged.lcu.relayRoutes };
        for (const id of DVOR_TRANSMITTER_IDS) {
          if (merged.config.transmitters[id].onAir) {
            relayRoutes[id] = "antenna";
            relayRoutes[id === "tx1" ? "tx2" : "tx1"] = "load";
          } else if (merged.config.transmitters[id].load) relayRoutes[id] = "load";
        }
        const projection = projectDvorHardware(merged);
        const alarms = projection.alarms;
        const alarmElapsed = Object.fromEntries(Object.entries(merged.lcu.alarmElapsed).filter(([key]) => projection.detectors.some(detector => detector.key === key)));
        const silencedAlarms = merged.lcu.silencedAlarms.filter(alarm => alarms.includes(alarm));
        if (DVOR_TRANSMITTER_IDS.some(id => relayRoutes[id] !== merged.lcu.relayRoutes[id]) || silencedAlarms.length !== merged.lcu.silencedAlarms.length || Object.keys(alarmElapsed).length !== Object.keys(merged.lcu.alarmElapsed).length) {
          next.lcu = { ...merged.lcu, relayRoutes, silencedAlarms, alarmElapsed };
        }
        const protection = clearDvorMonitorShutdownAfterRf(merged.protectionState, merged.derived);
        if (protection !== merged.protectionState) next.protectionState = protection;
        const shutdownChanged = protection.monitorShutdown !== state.protectionState.monitorShutdown;
        if (!next.derived && !shutdownChanged && !("keyerObservations" in next)) return next;
        const derived = merged.derived;
        const observations = "keyerObservations" in next ? next.keyerObservations : state.keyerObservations;
        const rmsStatus = derived.data.rmsMonitorTransmitterStatus;
        const antennaSelect: 1 | 2 = relayRoutes.tx1 === "antenna" ? 1 : relayRoutes.tx2 === "antenna" ? 2 : rmsStatus.antennaSelect;
        const monitorAlarmShutdown = protection.monitorShutdown;
        let data = rmsStatus.antennaSelect === antennaSelect && rmsStatus.monitorAlarmShutdown === monitorAlarmShutdown ? derived.data
          : { ...derived.data, rmsMonitorTransmitterStatus: { ...rmsStatus, antennaSelect, monitorAlarmShutdown } };
        if (merged.scenario.active) {
          const logs = scenarioLogs ?? transitionLogs(state.data, state.derived, derived, now().toISOString());
          data = { ...data, alarmLogs: logs.alarmLogs, maintenanceLogs: logs.maintenanceLogs,
            rmsCommandLogs: logs.rmsCommandLogs, rmsParameterLogs: [] };
        }
        return { ...next, ...(next.derived || shutdownChanged ? { data } : {}), derived: { ...derived, data, keyers: projectDvor1150aKeyers(
          next.config ?? state.config, derived.mainTransmitter, observations,
        ) } };
      });
    };
    // Only lifecycle entrypoints mint proof scope, never a generic setState payload.
    let nativeEvidenceScope: ScenarioEvidenceScope | undefined;
    const recordAction = (input: {
      actor?: ScenarioActionEvent["actor"];
      kind: ScenarioActionEvent["kind"];
      controlId?: string;
      menuPath?: readonly string[];
      label: string;
      input?: ScenarioEvidenceValue;
      accepted: boolean;
      reason?: string;
      before?: ScenarioEvidenceSnapshot;
      parameterChanges?: readonly ScenarioParameterChange[];
    }) => {
      const state = get();
      if (state.mode !== "student" && input.actor !== "system") return;
      const draftOnly = input.accepted
        && input.kind === "configuration"
        && input.label.startsWith("Stage ")
        && (!input.parameterChanges?.length || input.parameterChanges.every((change) => change.phase === "draft"));
      // Keystrokes update the draft continuously. They are not independent
      // business events and must not consume the capped evidence slots.
      if (draftOnly) return;
      const sequence = state.evidenceStats.totalEventCount + 1;
      // A VM wall clock can step back a few milliseconds between two actions.
      // The native evidence chain rejects non-monotonic timestamps, so clamp
      // every event to the run start and the previous event instead of losing
      // a genuine Apply to clock jitter.
      const stamp = now().getTime();
      const previous = state.actionHistory[state.actionHistory.length - 1]?.occurredAt;
      const floor = Math.max(
        previous ? Date.parse(previous) : -Infinity,
        nativeEvidenceScope?.startedAt ? Date.parse(nativeEvidenceScope.startedAt) : -Infinity,
      );
      const occurredAt = new Date(Number.isFinite(stamp) ? Math.max(stamp, floor) : stamp).toISOString();
      const event: ScenarioActionEvent = {
        ...(nativeEvidenceScope ? { scope: { ...nativeEvidenceScope } } : {}),
        id: generateId(),
        sequence,
        occurredAt,
        actor: input.actor ?? "student",
        kind: input.kind,
        ...(input.controlId ? { controlId: input.controlId } : {}),
        menuPath: [...(input.menuPath ?? state.activeMenuPath)],
        label: input.label,
        ...(input.input !== undefined ? { input: structuredClone(input.input) } : {}),
        accepted: input.accepted,
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.before ? { before: structuredClone(input.before) } : {}),
        after: vorEvidenceSnapshot(state),
        ...(input.parameterChanges?.length ? { parameterChanges: structuredClone(input.parameterChanges) } : {}),
      };
      const appended = appendScenarioEvidenceEvent(state.actionHistory, event, state.evidenceStats);
      const logCommand = state.scenario.active && event.accepted && event.actor === "student" && event.kind === "control"
        && !!event.controlId && /^(transmitter-|simulation\.(local|integralMonitorBypass)|diagnostics-|lcu-)/.test(event.controlId);
      const data = logCommand ? { ...state.data, rmsCommandLogs: [{ timeTag: rmsTime(occurredAt),
        userName: state.authenticatedUserId ?? "LOCAL", command: event.label }, ...state.data.rmsCommandLogs].slice(0, 100) } : null;
      // Evidence only: reprojecting the device here would replace the new command
      // with the previous log and sample Fault History a second time.
      setState({ actionHistory: appended.history, evidenceStats: appended.stats,
        ...(data ? { data, derived: { ...state.derived, data } } : {}) });
    };

    const recordVisit = (
      screenId: VorScreenId,
      viewId: VorViewId,
      menuPath: readonly string[],
      title: string,
    ): VorAttemptEvent[] => {
      const state = get();
      if (state.mode !== "student" || viewId === "disabled") {
        return state.attemptEvents;
      }
      const event: VorAttemptEvent = {
        id: generateId(),
        sequence: state.attemptEvents.length + 1,
        eventType: "view",
        screenId,
        viewId,
        menuPath: [...menuPath],
        title,
        visitedAt: now().toISOString(),
        annotation: "",
      };
      return [...state.attemptEvents, event];
    };

    // An exercise temporarily owns the device. Suspend the attached operator's
    // configuration and matching runtime layers, not UI state or credentials.
    let operatorLayers: Pick<VorPmdtStoreState, "configurationSession" | "config" | "configDraft"
      | "configDirty" | "needBackup" | "configurationBackup" | "hasConfigurationBackup"
      | "parameterChangeLogs" | "data" | "derived" | "faultHistory" | "lcu"
      | "protectionState" | "monitorElapsed" | "monitorTests" | "deferredProfileReset"> | undefined;
    const applyScenarioBaseline = (
      definition: Dvor1150aScenarioDefinition,
      message: string,
      startedAt: string | null,
    ) => {
      const state = get();
      if (!state.scenario.active && state.queueProfileBackup) {
        const { configurationSession, config, configDraft, configDirty, needBackup, configurationBackup,
          hasConfigurationBackup, parameterChangeLogs, data, derived, faultHistory, lcu,
          protectionState, monitorElapsed, monitorTests, deferredProfileReset } = state;
        operatorLayers = { configurationSession, config, configDraft, configDirty, needBackup, configurationBackup,
          hasConfigurationBackup, parameterChangeLogs, data, derived, faultHistory, lcu,
          protectionState, monitorElapsed, monitorTests, deferredProfileReset };
      }
      const entry = dvor1150aScenarioEntry(definition, state.config);
      const { config, snapshot, state: protectionState } = entry;
      const timestamp = startedAt ?? now().toISOString();
      const { history, logs } = handoverEvidence(entry, timestamp);
      const derived = { ...snapshot, data: { ...snapshot.data, ...logs, rmsParameterLogs: [] } };
      nativeEvidenceScope = { moduleId: "dvor-1150a", scenarioId: definition.id, runId: defaultId(), startedAt: startedAt ?? timestamp };
      set({
        faultHistory: history,
        parameterChangeLogs: [],
        config,
        configDraft: cloneDvor1150aConfig(config),
        configurationBackup: cloneDvor1150aConfig(config),
        hasConfigurationBackup: false,
        configDirty: false,
        needBackup: false,
        monitorElapsed: protectionState.alarmElapsed,
        monitorTests: initialDvorMonitorTests(config, timestamp),
        protectionState,
        lcu: { ...state.lcu, initialization: null },
        deferredProfileReset: null,
        keyerObservations: undefined,
        actionHistory: [],
        attemptEvents: [],
        evidenceStats: createScenarioEvidenceStats(),
        data: derived.data,
        derived,
        scenario: {
          active: true,
          definition: structuredClone(definition),
          scenarioId: nativeEvidenceScope.scenarioId,
          runId: nativeEvidenceScope.runId,
          startedAt: nativeEvidenceScope.startedAt,
        },
        scenarioDraft: structuredClone(definition),
        scenarioStage: "pmdt",
        scenarioHardwareSelection: [],
        scenarioHardwareInspected: [],
        scenarioHardwareReasoning: "",
        scenarioHardwareDispositionConfirmed: false,
        diagnosticState: initialVorDiagnosticState(),
        groundChecks: initialDvorGroundCheckRuns(),
        lastCommand: message,
      });
      return true;
    };

    const resumeOperatorConfiguration = () => {
      const state = get();
      const saved = operatorLayers?.configurationSession === state.configurationSession ? operatorLayers : undefined;
      operatorLayers = undefined;
      nativeEvidenceScope = undefined;
      if (!saved) return false;
      set({ ...saved, scenario: { active: false, definition: null, startedAt: null },
        mode: "preview", sessionKey: null, scenarioId: null, scenarioRevisionKey: null, userId: "",
        scenarioDraft: createDefaultDvor1150aScenarioDefinition(), scenarioStage: "pmdt",
        scenarioHardwareSelection: [], scenarioHardwareInspected: [], scenarioHardwareReasoning: "",
        scenarioHardwareDispositionConfirmed: false, diagnosticState: initialVorDiagnosticState(),
        groundChecks: initialDvorGroundCheckRuns(), keyerObservations: undefined,
        lastCommand: "Scenario ended; operator session restored" });
      return true;
    };

    return {
      ...initialState(now().toISOString()),

      turnSidebandTrim: (occurrenceId, trim, delta) => {
        const state = get();
        const before = vorEvidenceSnapshot(state);
        const assembly = dvorSidebandAssembly(occurrenceId);
        const fieldId = assembly ? `sidebandTrims.${assembly.id}.${trim}` : "sideband-trim";
        const reject = (reason: string) => {
          set({ lastCommand: `Sideband trim rejected: ${reason}` });
          recordAction({ kind: "configuration", controlId: fieldId, label: "Physical sideband trim", accepted: false, reason, before });
          return false;
        };
        if (!assembly || !DVOR_SIDEBAND_TRIM_IDS.includes(trim) || !Number.isFinite(delta)) return reject("Invalid assembly, trim or angle.");
        if (assembly.tx === "tx2" && state.config.station.transmitterConfig === "Single Transmitter") return reject("TX2 is not installed.");
        if (state.scenario.active && !isDvor1150aScenarioStudentEditable(state.scenario.definition, fieldId)) return reject("Protected scenario field.");
        const limit = trim === "R3" || trim === "R6" ? 1800 : 180;
        const angle = Number(getDvorConfigValue(state.config, fieldId));
        const value = Math.max(-limit, Math.min(limit, angle + delta));
        if (value === angle) return reject("Trim limit or unchanged angle.");
        const patch = [{ fieldId, value }];
        const result = applyDvorConfigPatches(state.config, patch);
        const draft = applyDvorConfigPatches(state.configDraft, patch);
        if (!result.ok || !draft.ok) return reject("Invalid calibration configuration.");
        const snapshot = buildDvor1150aSnapshot(result.config, undefined, state.derived.mainTransmitter ?? undefined);
        const logs = createParameterChangeLogEntries({ changedFields: [fieldId], timeTag: state.data.timestamp,
          userName: state.authenticatedUserId || state.studentName || "LOCAL", actionLabel: "Physical sideband trim", idPrefix: generateId() });
        set({ config: result.config, configDraft: draft.config, derived: snapshot, data: snapshot.data,
          needBackup: !state.scenario.active, lastCommand: "Physical sideband trim",
          parameterChangeLogs: prependParameterChangeLogEntries(state.parameterChangeLogs, logs) });
        recordAction({ kind: "configuration", controlId: fieldId, label: "Physical sideband trim", accepted: true, before,
          input: { occurrenceId, trim, delta }, parameterChanges: dvorParameterChanges(state.config, result.config, [fieldId], "apply") });
        return true;
      },

      turnHardwareTrim: (assembly, trim, delta) => {
        const state = get();
        const before = vorEvidenceSnapshot(state);
        const fieldId = `hardwareCalibration.${assembly}.${trim}`;
        const reject = (reason: string) => {
          set({ lastCommand: `Hardware trim rejected: ${reason}` });
          recordAction({ kind: "configuration", controlId: fieldId, label: "Physical detector trim", accepted: false, reason, before });
          return false;
        };
        if (!Object.hasOwn(HARDWARE_TRIMS, assembly) || !(HARDWARE_TRIMS[assembly] as readonly string[]).includes(trim) || !Number.isFinite(delta)) return reject("Invalid assembly, trim or angle.");
        if (assembly === "bcps2" && state.config.station.transmitterConfig === "Single Transmitter") return reject("BCPS2 is not installed.");
        if (!state.config.simulation.local || !state.config.simulation.integralMonitorBypass) return reject("Local and Monitor Bypass are required for calibration.");
        if (state.scenario.active && !isDvor1150aScenarioStudentEditable(state.scenario.definition, fieldId)) return reject("Protected scenario field.");
        const angle = Number(getDvorConfigValue(state.config, fieldId));
        const value = Math.max(-180, Math.min(180, angle + delta));
        if (value === angle) return reject("Trim limit or unchanged angle.");
        const patch = [{ fieldId, value }];
        const result = applyDvorConfigPatches(state.config, patch);
        const draft = applyDvorConfigPatches(state.configDraft, patch);
        if (!result.ok || !draft.ok) return reject("Invalid calibration configuration.");
        const snapshot = buildDvor1150aSnapshot(result.config, undefined, state.derived.mainTransmitter ?? undefined);
        const logs = createParameterChangeLogEntries({ changedFields: [fieldId], timeTag: state.data.timestamp,
          userName: state.authenticatedUserId || state.studentName || "LOCAL", actionLabel: "Physical detector trim", idPrefix: generateId() });
        set({ config: result.config, configDraft: draft.config, derived: snapshot, data: snapshot.data,
          needBackup: !state.scenario.active, lastCommand: "Physical detector trim",
          parameterChangeLogs: prependParameterChangeLogEntries(state.parameterChangeLogs, logs) });
        recordAction({ kind: "configuration", controlId: fieldId, label: "Physical detector trim", accepted: true, before,
          input: { assembly, trim, delta }, parameterChanges: dvorParameterChanges(state.config, result.config, [fieldId], "apply") });
        return true;
      },

      setLcuVolume: (volume) => {
        if (Number.isFinite(volume)) set({ lcu: { ...get().lcu, volume: Math.min(100, Math.max(0, volume)) } });
      },

      setLcuInterlockedOff: (interlocked) => {
        if (typeof interlocked !== "boolean") return;
        const state = get();
        const config = cloneDvor1150aConfig(state.config);
        if (interlocked) for (const id of DVOR_TRANSMITTER_IDS) {
          config.transmitters[id].onAir = false;
          config.transmitters[id].load = false;
        }
        const snapshot = buildDvor1150aSnapshot(config, undefined, state.derived.mainTransmitter ?? undefined);
        const draft = cloneDvor1150aConfig(state.configDraft);
        if (interlocked) for (const id of DVOR_TRANSMITTER_IDS) {
          draft.transmitters[id].onAir = false;
          draft.transmitters[id].load = false;
        }
        const lcu = { ...state.lcu, interlockedOff: interlocked };
        set({ lcu: interlocked ? suppressDvorResetRouteRestore(lcu) : lcu, config, configDraft: draft, derived: snapshot, data: snapshot.data,
          ...(interlocked ? { protectionState: cancelDvorProtectionStart(state.protectionState), monitorElapsed: 0,
            ...vetoDvorDeferredResetRoutes(state.deferredProfileReset) } : {}) });
      },

      lcuCommand: (command, transmitterId) => {
        const state = get();
        const before = vorEvidenceSnapshot(state);
        const finish = (accepted: boolean, reason?: string) => {
          recordAction({ kind: "control", controlId: `lcu-${command}${transmitterId ? `-${transmitterId}` : ""}`,
            label: `LCU ${command}${transmitterId ? ` ${transmitterId}` : ""}`, accepted, reason, before });
          return accepted;
        };
        if (!projectDvorHardware(state).lcuPower) return finish(false, "LCU power is unavailable.");
        const routeBlock = dvorRfRouteBlock(state);
        if (routeBlock && ["main", "antenna", "load", "reset"].includes(command)) return finish(false, routeBlock);
        if (command === "lamp-test" || command === "silence") {
          set({ lcu: { ...state.lcu, ...(command === "lamp-test" ? { lampTest: !state.lcu.lampTest }
            : { silencedAlarms: projectDvorHardware(state).alarms }) } });
          return finish(true);
        }
        if (!["local", "reset"].includes(command) && !state.config.simulation.local) return finish(false, "Local control is required.");
        const config = cloneDvor1150aConfig(state.config);
        let main = state.derived.mainTransmitter;
        if (command === "local") {
          config.simulation.local = !config.simulation.local;
          if (!config.simulation.local) config.simulation.integralMonitorBypass = false;
        } else if (command === "bypass") {
          config.simulation.integralMonitorBypass = !config.simulation.integralMonitorBypass;
        } else if (command === "reset") {
          security.restore();
          config.simulation.local = false;
          config.simulation.integralMonitorBypass = false;
        } else {
          const vetoesQueuedStart = command === "off" && transmitterId === state.protectionState.target;
          if (!transmitterId || (transmitterId === "tx2" && config.station.transmitterConfig === "Single Transmitter" && !vetoesQueuedStart)) return finish(false, "Transmitter is not installed.");
          const target = config.transmitters[transmitterId];
          if (command !== "off" && (!target.enabled || target.faults.disabled)) return finish(false, "Transmitter is unavailable.");
          if (command === "main" || command === "antenna") {
            selectDvorAntenna(config, transmitterId);
            if (command === "main") main = transmitterId;
          } else {
            target.onAir = false;
            target.load = command === "load";
          }
        }
        const draft = command === "reset" ? cloneDvor1150aConfig(config) : cloneDvor1150aConfig(state.configDraft);
        draft.simulation.local = config.simulation.local;
        draft.simulation.integralMonitorBypass = config.simulation.integralMonitorBypass;
        for (const id of DVOR_TRANSMITTER_IDS) {
          draft.transmitters[id].onAir = config.transmitters[id].onAir;
          draft.transmitters[id].load = config.transmitters[id].load;
        }
        const snapshot = buildDvor1150aSnapshot(config, undefined, main ?? undefined);
        const selectsRoute = command === "main" || command === "antenna" || command === "load";
        const antennaChanged = state.derived.voting.activeTransmitter !== snapshot.voting.activeTransmitter;
        const protectionState = command === "off" && transmitterId
          ? applyDvorProtectionOff(state.protectionState, transmitterId)
          : selectsRoute && antennaChanged ? resetDvorProtectionRouting(state.protectionState)
            : command === "main" && snapshot.voting.activeTransmitter === transmitterId
              ? adoptDvorProtectionRoute(state.protectionState) : state.protectionState;
        // OFF/LOAD on the other transmitter cannot buy time for an on-air fault.
        set({ config, configDraft: draft, derived: snapshot, data: snapshot.data,
          ...(antennaChanged || config.simulation.integralMonitorBypass !== state.config.simulation.integralMonitorBypass
            ? { monitorElapsed: 0 } : {}),
          lastCommand: `LCU ${command}`,
          ...(command === "off" ? { lcu: suppressDvorResetRouteRestore(state.lcu) } : {}),
          ...(selectsRoute || command === "off" ? vetoDvorDeferredResetRoutes(state.deferredProfileReset) : {}),
          protectionState,
          ...(command === "reset" ? { deferredProfileReset: null, lcu: { ...state.lcu, lampTest: false, silencedAlarms: [],
            initialization: { remaining: LCU_RESET_SECONDS, restoreRoutes: !state.scenario.active && !state.protectionState.automaticRoute } }, configDirty: false,
            securityDraftDirty: false, securityNeedsBackup: false, securityError: null, changePasswordDialogOpen: false, securityRevision: state.securityRevision + 1,
            loginDialogOpen: true, securityLevel: 0, authenticatedUserId: null } : {}),
        });
        return finish(true);
      },

      initializeSession: (initialization) => {
        nativeEvidenceScope = undefined;
        const config = createDefaultDvor1150aConfig();
        const derived = buildDvor1150aSnapshot(config);
        set({
          ...initialState(now().toISOString()),
          config,
          data: derived.data,
          derived,
          mode: initialization.mode,
          scenarioId: initialization.scenarioId ?? null,
          sessionKey: initialization.sessionKey ?? initialization.scenarioId ?? null,
          scenarioRevisionKey: initialization.revisionKey?.trim()
            || initialization.sessionKey
            || initialization.scenarioId
            || null,
          userId: initialization.userId?.trim() ?? "",
          studentName: initialization.studentName?.trim() ?? "",
          workUnit: initialization.workUnit?.trim() ?? "",
          overrides: initialization.overrides?.map((item) => ({ ...item })) ?? [],
          expectedCheckpoints:
            initialization.expectedCheckpoints?.map((item) => ({
              ...item,
              menuPath: [...item.menuPath],
            })) ?? [],
        });
      },

      setMode: (mode) => set({ mode }),

      setConfigPanelOpen: (open) => set((state) => ({
        configPanelOpen: open,
        scenarioParametersOpen: open ? false : state.scenarioParametersOpen,
      })),

      setScenarioParametersOpen: (open) => set((state) => ({
        scenarioParametersOpen: open && state.scenarioAuthoringEnabled,
        configPanelOpen: open ? false : state.configPanelOpen,
        lastCommand: open && !state.scenarioAuthoringEnabled
          ? "Scenario Parameters are restricted to Examiner accounts."
          : state.lastCommand,
      })),

      setScenarioAuthoringEnabled: (enabled) => set((state) => ({
        scenarioAuthoringEnabled: enabled,
        scenarioParametersOpen: enabled ? state.scenarioParametersOpen : false,
      })),

      setKeyerObservation: (transmitterId, observation) => {
        const state = get();
        if (!state.scenarioAuthoringEnabled || state.mode === "student"
          || !["tx1", "tx2"].includes(transmitterId)) return false;
        if (observation !== undefined) {
          if (!observation || typeof observation !== "object" || Array.isArray(observation)
            || Object.keys(observation).some(key => !["externalSignal", "shutdownCause"].includes(key))) return false;
          const { externalSignal: signal, shutdownCause } = observation;
          if (shutdownCause !== undefined && shutdownCause !== "keying-loss" && shutdownCause !== "other") return false;
          if (signal !== undefined && (!signal || typeof signal !== "object" || Array.isArray(signal)
            || (signal.state === "lost" ? Object.keys(signal).some(key => key !== "state")
              : !["present", "resumed"].includes(signal.state)
                || !["high/open", "low/closed"].includes(signal.level)
                || Object.keys(signal).some(key => !["state", "level", "decodedIdentCode"].includes(key))
                || (signal.decodedIdentCode !== undefined && (typeof signal.decodedIdentCode !== "string" || !/^[A-Za-z0-9]{2,4}$/.test(signal.decodedIdentCode)))))) return false;
        }
        const keyerObservations = { ...state.keyerObservations };
        if (observation === undefined) delete keyerObservations[transmitterId];
        else keyerObservations[transmitterId] = structuredClone(observation);
        set({ keyerObservations });
        return true;
      },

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
        const issues = validateDvor1150aScenarioDefinition(state.scenarioDraft);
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

      startReviewScenario: (definition, context) => {
        const previous = get();
        const issues = validateDvor1150aScenarioDefinition(definition);
        if (issues.length > 0) {
          set({ lastCommand: `Review scenario initialization failed: ${issues[0]}` });
          return false;
        }
        const applied = applyScenarioBaseline(
          definition,
          `Review scenario started: ${definition.name}`,
          null,
        );
        if (applied) {
          set({
            mode: "student",
            scenarioParametersOpen: false,
            userId: context?.userId?.trim() || previous.userId,
            sessionKey: context?.sessionKey?.trim() || previous.sessionKey || definition.id,
            scenarioRevisionKey: context?.revisionKey?.trim()
              || previous.scenarioRevisionKey
              || definition.id,
          });
        }
        return applied;
      },

      setScenarioStage: (stage) => {
        const state = get();
        if (!state.scenario.active || !state.scenario.definition?.diagnosis) return;
        const before = vorEvidenceSnapshot(state);
        set({ scenarioStage: stage });
        recordAction({
          kind: "control",
          controlId: `scenario-stage-${stage}`,
          label: stage === "hardware" ? "Continue to hardware identification" : `Scenario stage: ${stage}`,
          accepted: true,
          before,
        });
      },

      replacePracticeCard: (key) => {
        const state = get();
        if (state.mode !== "student" || !state.scenario.active || state.scenario.definition?.practiceRepair !== "csb-tx1-v1"
          || state.scenarioStage !== "hardware" || state.config.simulation.csbTx1 !== "failed"
          || (!state.scenario.definition.startPolicy.startMonitorBypassed && csbRepairBlock(state.config, state.actionHistory, csbHistoryRequired(state.scenario.definition)))
          || !state.attemptEvents.some(e => e.viewId === "tx-data-main") || !practiceCards.some(c => c.key === key)
          || state.securityLevel < 3 || !state.config.simulation.local || state.configDirty) return false;
        const before = vorEvidenceSnapshot(state);
        const config = cloneDvor1150aConfig(state.config);
        if (key === csbTx1Key) config.simulation.csbTx1 = "installed";
        const derived = buildDvor1150aSnapshot(config, undefined, state.derived.mainTransmitter ?? undefined);
        set({ config, configDraft: cloneDvor1150aConfig(config), data: derived.data, derived,
          scenarioStage: "pmdt", scenarioHardwareSelection: [key] });
        recordAction({ kind: "control", controlId: "practice-replace-card", label: "Thay khối/card", input: key, accepted: true, before });
        return true;
      },

      toggleScenarioHardware: (occurrenceKey) => {
        const state = get();
        if (!state.scenario.active || !state.scenario.definition?.diagnosis) return;
        const before = vorEvidenceSnapshot(state);
        const selected = state.scenarioHardwareSelection.includes(occurrenceKey);
        set({
          scenarioHardwareSelection: selected
            ? state.scenarioHardwareSelection.filter((key) => key !== occurrenceKey)
            : [...state.scenarioHardwareSelection, occurrenceKey],
        });
        recordAction({
          kind: "control",
          controlId: `hardware-occurrence-${occurrenceKey}`,
          label: selected ? "Unselect hardware occurrence" : "Select hardware occurrence",
          input: { occurrenceKey, selected: !selected },
          accepted: true,
          before,
        });
      },

      inspectScenarioHardware: (occurrenceKey) => {
        const state = get();
        if (!state.scenario.active || !state.scenario.definition?.diagnosis) return;
        if (state.scenarioHardwareInspected.includes(occurrenceKey)) return;
        set({ scenarioHardwareInspected: [...state.scenarioHardwareInspected, occurrenceKey] });
      },

      setScenarioHardwareReasoning: (reasoning) => set({ scenarioHardwareReasoning: reasoning }),

      confirmScenarioSoftwareResolution: () => {
        const state = get();
        if (state.scenario.definition?.diagnosis?.disposition !== "software-adjustment") return;
        const before = vorEvidenceSnapshot(state);
        set({ scenarioHardwareDispositionConfirmed: true });
        recordAction({
          kind: "control",
          controlId: "hardware-no-replacement",
          label: "Confirm no hardware replacement",
          accepted: true,
          before,
        });
      },

      runDiagnostics: (run) => {
        const state = get();
        const before = vorEvidenceSnapshot(state);
        const diagnosis = state.scenario.definition?.diagnosis;
        if (state.scenario.active && !diagnosis) return false;
        if (!state.scenario.active) {
          // Free mode (no practice scenario): the station self-test runs on
          // demand, under the same Local + Security Level 3 guards as the
          // scenario contract. A healthy station completes NO FAULT FOUND.
          if (state.securityLevel < 3 || !state.config.simulation.local) {
            const reason = run === "full"
              ? "Full diagnostics require Local mode and Security Level 3 or higher."
              : "On-Air diagnostics require an authenticated maintenance account.";
            set({
              diagnosticState: {
                run,
                completed: false,
                subsystem: null,
                result: reason,
                status: "failed",
                elapsed: 0,
                duration: DVOR_DIAGNOSTICS_DURATION_SECONDS[run],
              },
              lastCommand: reason,
            });
            return false;
          }
          if (state.diagnosticState.status === "running") {
            set({ lastCommand: "Diagnostics are already in progress." });
            return false;
          }
          set({
            diagnosticState: {
              run,
              completed: false,
              subsystem: null,
              result: null,
              status: "running",
              elapsed: 0,
              duration: DVOR_DIAGNOSTICS_DURATION_SECONDS[run],
            },
            lastCommand: `${run === "full" ? "Full" : "On-Air"} Diagnostics running`,
          });
          recordAction({
            kind: "control",
            controlId: `diagnostics-run-${run}`,
            label: `Run ${run} diagnostics`,
            accepted: true,
            input: { run },
            before,
          });
          return true;
        }
        if (!diagnosis) return false;
        if (diagnosis.diagnosticRun !== run) {
          recordAction({
            kind: "control",
            controlId: `diagnostics-run-${run}`,
            label: `Run ${run} diagnostics`,
            accepted: false,
            reason: "This diagnostic mode is not part of the scenario contract.",
            before,
          });
          return false;
        }
        if (state.securityLevel < 3 || !state.config.simulation.local) {
          recordAction({
            kind: "control",
            controlId: `diagnostics-run-${run}`,
            label: `Run ${run} diagnostics`,
            accepted: false,
            reason: run === "full"
              ? "Full diagnostics require Local mode and Security Level 3 or higher."
              : "On-Air diagnostics require an authenticated maintenance account.",
            before,
          });
          return false;
        }
        if (state.diagnosticState.status === "running") {
          recordAction({
            kind: "control",
            controlId: `diagnostics-run-${run}`,
            label: `Run ${run} diagnostics`,
            accepted: false,
            reason: "Diagnostics are already in progress.",
            before,
          });
          return false;
        }
        set({
          diagnosticState: {
            run,
            completed: false,
            subsystem: null,
            result: null,
            status: "running",
            elapsed: 0,
            duration: DVOR_DIAGNOSTICS_DURATION_SECONDS[run],
          },
          lastCommand: `${run === "full" ? "Full" : "On-Air"} Diagnostics running`,
        });
        recordAction({
          kind: "control",
          controlId: `diagnostics-run-${run}`,
          label: `Run ${run} diagnostics`,
          accepted: true,
          input: { run },
          before,
        });
        return true;
      },

      cancelDiagnostics: () => {
        const state = get();
        if (!state.diagnosticState.run) return;
        if (state.diagnosticState.status === "running") {
          set({
            diagnosticState: {
              ...state.diagnosticState,
              completed: false,
              result: null,
              status: "canceled",
            },
            lastCommand: "Diagnostics canceled",
          });
          return;
        }
        set({
          diagnosticState: initialVorDiagnosticState(),
          lastCommand: "Diagnostics canceled",
        });
      },

      runGroundCheck: (transmitterId, source) => {
        const state = get();
        const before = vorEvidenceSnapshot(state);
        const controlId = `ground-check-run-${transmitterId}`;
        const label = `Run Ground Check ${transmitterId === "tx1" ? "Tx 1" : "Tx 2"}`;
        if (state.groundChecks[transmitterId].status === "running") {
          recordAction({
            kind: "control",
            controlId,
            label,
            accepted: false,
            reason: "A ground check is already in progress for this transmitter.",
            before,
          });
          return false;
        }
        if (groundCheckTransmitterUnavailable(state.config, transmitterId)) {
          recordAction({
            kind: "control",
            controlId,
            label,
            accepted: false,
            reason: "The transmitter is disabled or faulted off.",
            before,
          });
          return false;
        }
        if (!state.monitorTests.responding[source]) {
          recordAction({
            kind: "control",
            controlId,
            label,
            accepted: false,
            reason: `${source === "mon1" ? "Monitor 1" : "Monitor 2"} is not responding.`,
            before,
          });
          return false;
        }
        set({
          groundChecks: {
            ...state.groundChecks,
            [transmitterId]: startDvorGroundCheckRun(state.groundChecks[transmitterId], source, now().toISOString()),
          },
          lastCommand: `Ground Check ${transmitterId === "tx1" ? "Tx 1" : "Tx 2"} running`,
        });
        recordAction({
          kind: "control",
          controlId,
          label,
          accepted: true,
          input: { transmitterId, source },
          before,
        });
        return true;
      },

      cancelGroundCheck: (transmitterId) => {
        const state = get();
        if (state.groundChecks[transmitterId].status !== "running") return;
        set({
          groundChecks: {
            ...state.groundChecks,
            [transmitterId]: cancelDvorGroundCheckRun(state.groundChecks[transmitterId]),
          },
          lastCommand: `Ground Check ${transmitterId === "tx1" ? "Tx 1" : "Tx 2"} canceled`,
        });
      },

      restoreScenario: () => {
        const state = get();
        if (!state.scenario.active || !state.scenario.definition) return false;
        return applyScenarioBaseline(
          state.scenario.definition,
          `Scenario restored: ${state.scenario.definition.name}`,
          null,
        );
      },

      endScenario: () => {
        const state = get();
        if (!state.scenarioAuthoringEnabled || !state.scenario.active) {
          if (!state.scenarioAuthoringEnabled) {
            set({ lastCommand: "Scenario end is restricted to Examiner accounts." });
          }
          return false;
        }
        if (resumeOperatorConfiguration()) return true;
        const config = createDefaultDvor1150aConfig();
        config.simulation = {
          ...state.config.simulation,
          local: false,
          integralMonitorBypass: false,
        };
        delete config.simulation.csbTx1;
        delete config.simulation.incident;
        const derived = buildDvor1150aSnapshot(config);
        set({
          faultHistory: sampleDvorFaultHistory(initialDvorFaultHistory(), config, derived, now().toISOString()),
          config,
          configDraft: cloneDvor1150aConfig(config),
          configurationBackup: cloneDvor1150aConfig(config),
          hasConfigurationBackup: false,
          configDirty: false,
          needBackup: false,
          data: derived.data,
          derived,
          scenario: { active: false, definition: null, startedAt: null },
          protectionState: initialDvorProtectionState(),
          lcu: { ...state.lcu, initialization: null },
          monitorElapsed: 0,
          monitorTests: initialDvorMonitorTests(config, now().toISOString()),
          scenarioDraft: createDefaultDvor1150aScenarioDefinition(),
          scenarioStage: "pmdt",
          scenarioHardwareSelection: [],
          scenarioHardwareInspected: [],
          scenarioHardwareReasoning: "",
          scenarioHardwareDispositionConfirmed: false,
          diagnosticState: initialVorDiagnosticState(),
          groundChecks: initialDvorGroundCheckRuns(),
          lastCommand: "Scenario ended; Đài TEST/TST defaults restored",
        });
        return true;
      },

      returnFromReviewScenario: () => {
        const state = get();
        if (!state.scenario.active || state.sessionKey === null) return;
        if (!resumeOperatorConfiguration()) {
          state.reset();
          set({ scenarioAuthoringEnabled: state.scenarioAuthoringEnabled });
        }
      },

      setAboutDialogOpen: (open) => set({ aboutDialogOpen: open }),

      openLogin: () => { security.discard(); set({
        loginDialogOpen: true,
        authenticatedUserId: null,
        securityLevel: 0,
        loginError: null,
        securityDraftDirty: false, securityError: null, changePasswordDialogOpen: false, securityRevision: get().securityRevision + 1,
        ...(get().activeView === "rms-config-security" ? { activeView: "rms-config-general" as const } : {}),
      }); },

      login: (userId, password) => {
        const before = vorEvidenceSnapshot(get());
        security.discard();
        const identity = security.login(userId.trim(), password);
        if (!identity) {
          get().logout();
          const remaining = security.remaining();
          set({ loginLockRemaining: remaining, loginError: remaining > 0 ? "Logon blocked for 5 minutes after 3 failed attempts." : "Invalid User ID or Password." });
          recordAction({
            kind: "authentication",
            controlId: "pmdt-login",
            label: "PMDT login",
            input: { userId: userId.trim() },
            accepted: false,
            reason: "Invalid User ID or Password.",
            before,
          });
          return false;
        }
        set({
          loginDialogOpen: false,
          authenticatedUserId: identity.userId,
          securityLevel: identity.securityLevel,
          loginError: null,
          loginLockRemaining: 0,
          securityDraftDirty: false, securityError: null, changePasswordDialogOpen: false, securityRevision: get().securityRevision + 1,
          ...(identity.securityLevel !== 4 && get().activeView === "rms-config-security" ? { activeView: "rms-config-general" as const } : {}),
        });
        recordAction({
          kind: "authentication",
          controlId: "pmdt-login",
          label: "PMDT login",
          input: { userId: identity.userId, securityLevel: identity.securityLevel },
          accepted: true,
          before,
        });
        return true;
      },

      logout: () => { security.discard(); set({
        loginDialogOpen: true,
        authenticatedUserId: null,
        securityLevel: 0,
        loginError: null,
        configPanelOpen: false,
        aboutDialogOpen: false,
        securityDraftDirty: false, securityError: null, changePasswordDialogOpen: false, securityRevision: get().securityRevision + 1,
        ...(get().activeView === "rms-config-security" ? { activeView: "rms-config-general" as const } : {}),
      }); },

      noteSecurityActivity: () => security.activity(),
      advanceSecurityTime: (seconds) => {
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        const state = get();
        if (security.advance(seconds, state.securityLevel > 0, state.config.simulation.local)) {
          const before = vorEvidenceSnapshot(state);
          get().logout();
          set({ loginError: "Logged off after 15 minutes of inactivity." });
          recordAction({ kind: "authentication", controlId: "pmdt-idle-logoff", label: "PMDT inactivity logoff", accepted: true, before });
        }
        const remaining = security.remaining();
        if (remaining !== get().loginLockRemaining) set({ loginLockRemaining: remaining,
          ...(remaining === 0 && state.loginLockRemaining > 0 ? { loginError: null } : {}) });
      },
      getSecurityRows: () => get().securityLevel === 4 ? security.rows() : [],
      stageSecurityField: (index, field, value) => {
        const state = get();
        if (state.securityLevel !== 4 || !state.config.simulation.local || !state.config.simulation.connected || state.scenario.active) return false;
        if (!security.edit(index, field, value)) return false;
        set({ securityDraftDirty: true, securityError: null });
        return true;
      },
      applySecurityUsers: () => {
        const state = get(), before = vorEvidenceSnapshot(state);
        let error: string | undefined;
        if (state.securityLevel !== 4 || !state.config.simulation.local || !state.config.simulation.connected || state.scenario.active) error = "Requires Level 4, Local and a direct maintenance connection, outside scenarios.";
        if (!state.securityDraftDirty && !error) return false;
        const result = error ? { error, identity: null } : security.apply(state.authenticatedUserId);
        if (result.error) set({ securityError: result.error });
        else {
          if (!result.identity) get().logout();
          set({ ...(result.identity ? { authenticatedUserId: result.identity.userId, securityLevel: result.identity.securityLevel } : {}),
            securityRevision: state.securityRevision + 1, securityDraftDirty: false, securityNeedsBackup: true, securityError: null,
            ...(result.identity?.securityLevel !== 4 && state.activeView === "rms-config-security" ? { activeView: "rms-config-general" as const } : {}),
            lastCommand: "Security Codes Apply" });
        }
        recordAction({ kind: "authentication", controlId: "security-codes-apply", label: "Security Codes Apply", accepted: !result.error, reason: result.error, before });
        return !result.error;
      },
      setChangePasswordDialogOpen: (open) => {
        const state = get();
        if (open && (state.securityLevel < 1 || state.authenticatedUserId === "GUEST" || !state.config.simulation.local || !state.config.simulation.connected || state.scenario.active)) return;
        set({ changePasswordDialogOpen: open, securityError: null });
      },
      changeOwnPassword: (current, password, confirmation) => {
        const state = get(), before = vorEvidenceSnapshot(state);
        const error = state.securityLevel < 1 || !state.authenticatedUserId || !state.config.simulation.local || !state.config.simulation.connected || state.scenario.active
          ? "Requires an authenticated user and a direct Local maintenance connection, outside scenarios."
          : security.changePassword(state.authenticatedUserId, current, password, confirmation);
        set({ securityError: error, ...(!error ? { securityNeedsBackup: true, changePasswordDialogOpen: false, lastCommand: "Password changed" } : {}) });
        recordAction({ kind: "authentication", controlId: "change-own-password", label: "Change own password", accepted: !error, reason: error ?? undefined, before });
        return !error;
      },

      setConfigValue: (fieldId, value, mirrorFieldIds = []) => {
        const state = get();
        const isLocalModeField = fieldId === "simulation.local";
        const isBypassField = fieldId === "simulation.integralMonitorBypass";
        const before = vorEvidenceSnapshot(state);

        if (state.securityLevel < (isLocalModeField ? 2 : 3)) {
          recordAction({ kind: "configuration", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: false, reason: "Security level is insufficient.", before });
          return;
        }

        if (state.scenario.definition?.practiceRepair && state.config.simulation.csbTx1 === "failed" && !isLocalModeField && !isBypassField) {
          recordAction({ kind: "configuration", controlId: fieldId, label: `Set ${fieldId}`, accepted: false, reason: "Thay khối lỗi trước khi hiệu chỉnh.", before });
          return;
        }
        if (isLocalModeField || isBypassField) {
          if (isBypassField && value === true && !state.config.simulation.local) {
            recordAction({ kind: "control", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: false, reason: "Local mode is required before enabling Monitor Bypass.", before });
            return;
          }
          const patches = [{ fieldId, value }];
          if (isLocalModeField && value === false) {
            patches.push({ fieldId: "simulation.integralMonitorBypass", value: false });
          }
          const result = applyDvorConfigPatches(state.config, patches);
          if (!result.ok) {
            recordAction({ kind: "configuration", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: false, reason: "PMDT rejected the configuration value.", before });
            return;
          }
          const nextConfig = result.config;
          const nextSnapshot = buildDvor1150aSnapshot(nextConfig, undefined, state.derived.mainTransmitter ?? undefined);
          const draftResult = applyDvorConfigPatches(state.configDraft, patches);
          const nextDraft = draftResult.ok ? draftResult.config : cloneDvor1150aConfig(nextConfig);
          set({
            config: nextConfig,
            configDraft: nextDraft,
            configDirty: state.configDirty,
            monitorElapsed: 0,
            data: nextSnapshot.data,
            derived: nextSnapshot,
          });
          recordAction({ kind: "control", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: true, before });
          return;
        }

        if (!state.config.simulation.local) {
          recordAction({ kind: "configuration", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: false, reason: "Local mode is disabled.", before });
          return;
        }
        const fieldIds = [...new Set([fieldId, ...mirrorFieldIds])];
        if (
          state.scenario.active
          && fieldIds.some((id) => !isDvor1150aScenarioStudentEditable(state.scenario.definition, id))
        ) {
          set({ lastCommand: "Scenario control locked: examiner recovery controls only" });
          recordAction({ kind: "configuration", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: false, reason: "Scenario recovery controls only.", before });
          return;
        }
        // Shared Nominal controls stage both transmitters atomically. Keep the
        // engine untouched until Apply, and never bypass either scenario lock.
        const result = applyDvorConfigPatches(
          state.configDraft,
          fieldIds.map((id) => ({ fieldId: id, value })),
        );
        if (!result.ok) {
          recordAction({ kind: "configuration", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: false, reason: "PMDT rejected the configuration value.", before });
          return;
        }
        set({
          configDraft: result.config,
          configDirty: JSON.stringify(result.config) !== JSON.stringify(state.config),
          ...(state.deferredProfileReset ? { deferredProfileReset: { ...state.deferredProfileReset,
            draftFields: [...new Set([...state.deferredProfileReset.draftFields, ...fieldIds])],
          } } : {}),
        });
        recordAction({
          kind: "configuration",
          controlId: fieldId,
          label: `Stage ${fieldId}`,
          input: { fieldId, value: String(value) },
          accepted: true,
          before,
          parameterChanges: dvorParameterChanges(state.configDraft, result.config, fieldIds, "draft"),
        });
      },

      applyConfigChanges: () => {
        if (get().activeView === "rms-config-security") return get().applySecurityUsers();
        const state = get();
        const before = vorEvidenceSnapshot(state);
        if (
          !state.configDirty
          || state.securityLevel < 3
          || !state.config.simulation.local
        ) {
          recordAction({ kind: "configuration", controlId: "config-apply", label: "Configuration Apply", accepted: false, reason: "PMDT is not ready to Apply the draft.", before });
          return false;
        }
        const result = applyDvorConfigPatches(state.configDraft);
        if (!result.ok) {
          recordAction({ kind: "configuration", controlId: "config-apply", label: "Configuration Apply", accepted: false, reason: "Configuration validation failed.", before });
          return false;
        }
        const routeBlock = dvorRfRouteBlock(state);
        const routeChanged = dvorRouteChanged(state.config, result.config);
        if (routeBlock && (routeChanged || DVOR_TRANSMITTER_IDS.some(id => dvorRfStarts(state.derived, result.snapshot, id)))) {
          set({ lastCommand: `Apply blocked: ${routeBlock}` });
          recordAction({ kind: "configuration", controlId: "config-apply", label: "Configuration Apply", accepted: false, reason: routeBlock, before });
          return false;
        }
        if (state.scenario.active && state.scenario.definition) {
          const protectedChanges = getDvor1150aScenarioProtectedFieldChanges(
            state.scenario.definition,
            result.config,
          );
          if (protectedChanges.length > 0) {
            set({ lastCommand: `Apply blocked: ${protectedChanges[0].label} is protected by the scenario.` });
            recordAction({ kind: "configuration", controlId: "config-apply", label: "Configuration Apply", accepted: false, reason: `Protected field: ${protectedChanges[0].label}.`, before });
            return false;
          }
        }
        const nextConfig = result.config;
        const nextSnapshot = buildDvor1150aSnapshot(nextConfig, undefined, state.derived.mainTransmitter ?? undefined);
        const standbyRouteOnly = routeChanged && state.derived.voting.activeTransmitter === nextSnapshot.voting.activeTransmitter
          && collectChangedConfigFields(state.config, nextConfig).every(field => dvorRouteField.test(field));
        // Explicit Apply can cancel the committed restart. Reloading baseline
        // settings at the end of RESET is not an operator cancellation.
        const restartDisabled = state.config.station.automaticRestartsEnabled && !nextConfig.station.automaticRestartsEnabled;
        const protectionState = routeChanged && !standbyRouteOnly ? resetDvorProtectionRouting(state.protectionState)
          : restartDisabled && state.protectionState.phase === "restart-wait"
            ? cancelDvorProtectionStart(state.protectionState) : state.protectionState;
        set({
          config: nextConfig,
          configDraft: cloneDvor1150aConfig(nextConfig),
          configDirty: false,
          ...(standbyRouteOnly ? {} : { monitorElapsed: 0 }),
          protectionState,
          // A scenario is session-only and must never create a profile backup.
          needBackup: state.scenario.active ? false : true,
          ...(state.deferredProfileReset ? { deferredProfileReset: {
            restoreRoutes: state.deferredProfileReset.restoreRoutes && !routeChanged
              && !state.deferredProfileReset.draftFields.some(field => dvorRouteField.test(field)),
            appliedFields: [...new Set([...state.deferredProfileReset.appliedFields, ...state.deferredProfileReset.draftFields,
              ...collectChangedConfigFields(state.config, nextConfig)])],
            draftFields: [],
          } } : {}),
          data: nextSnapshot.data,
          derived: nextSnapshot,
          lastCommand: "Configuration Apply",
        });
        const appliedFields = collectChangedConfigFields(
          extractDvor1150aConfig(state.config),
          extractDvor1150aConfig(nextConfig),
        );
        recordAction({
          kind: "configuration",
          controlId: "config-apply",
          label: "Configuration Apply",
          accepted: true,
          before,
          parameterChanges: dvorParameterChanges(state.config, nextConfig, appliedFields, "apply"),
        });
        return true;
      },

      setMonitorTestResponse: (monitor, responding) => {
        const state = get();
        if (state.scenario.active || !["mon1", "mon2"].includes(monitor) || typeof responding !== "boolean") return false;
        set({ monitorTests: { ...state.monitorTests, responding: { ...state.monitorTests.responding, [monitor]: responding } } });
        return true;
      },

      advanceMonitorTime: (seconds, endTime) => {
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        const tickTime = endTime ?? now();
        const state = get();
        const untilBoundary = (current: VorPmdtStore) => {
          const phase = current.monitorTests.phase;
          const untilTestStep = MONITOR_TEST_STEP_SECONDS - ((phase % MONITOR_TEST_STEP_SECONDS + MONITOR_TEST_STEP_SECONDS) % MONITOR_TEST_STEP_SECONDS);
          return Math.min(untilTestStep, current.lcu.initialization?.remaining ?? Infinity);
        };
        if (seconds > untilBoundary(state)) {
          let remaining = seconds;
          while (remaining > 0) {
            const step = Math.min(remaining, untilBoundary(get()));
            remaining -= step;
            get().advanceMonitorTime(step, new Date(tickTime.getTime() - remaining * 1000));
          }
          return;
        }
        let next = advanceDvorProtection(state.config, { ...state.protectionState, alarmElapsed: state.monitorElapsed },
          seconds, state.derived.mainTransmitter, state.monitorTests.excluded);
        let lcu = advanceDvorLcuTime(state, seconds);
        let initializationEvent: string | undefined;
        let restoredOriginal = false;
        let deferredProfileReset: DeferredProfileReset | undefined;
        if (lcu.initialization) {
          const { remaining } = lcu.initialization;
          // Protection commits first, including at a shared deadline. Its
          // ownership outlives the transfer phase (e.g. a completed hot transfer).
          const restoreRoutes = lcu.initialization.restoreRoutes && !next.state.automaticRoute;
          if (seconds + 1e-9 < remaining) {
            lcu = { ...lcu, initialization: { remaining: remaining - seconds, restoreRoutes } };
          } else {
            lcu = { ...lcu, initialization: null };
            initializationEvent = "LCU/RMS/MON initialization complete";
            if (!state.scenario.active) {
              const canRestoreRoutes = restoreRoutes && !dvorRfRouteBlock({ lcu, protectionState: next.state })
                && projectDvorHardware(state).lcuPower && !next.config.simulation.integralMonitorBypass;
              const { config, snapshot } = restoreDvorResetBaseline(state.originalConfig,
                next.config, next.snapshot, canRestoreRoutes, state.monitorTests.excluded);
              next = { ...next, config, snapshot, state: snapshot.voting.activeTransmitter === next.snapshot.voting.activeTransmitter
                ? next.state : { ...next.state, alarmElapsed: 0 } };
              restoredOriginal = true;
              if (!state.profileBaselineLoaded && state.queueProfileBackup) {
                deferredProfileReset = { restoreRoutes: canRestoreRoutes, appliedFields: [], draftFields: [] };
              }
            }
          }
        }
        const before = vorEvidenceSnapshot(state);
        const draft = restoredOriginal ? cloneDvor1150aConfig(next.config)
          : next.config === state.config ? state.configDraft : cloneDvor1150aConfig(state.configDraft);
        if (!restoredOriginal && next.config !== state.config) for (const id of DVOR_TRANSMITTER_IDS) {
          draft.transmitters[id].onAir = next.config.transmitters[id].onAir;
          draft.transmitters[id].load = next.config.transmitters[id].load;
        }
        let diagnosticState = state.diagnosticState;
        if (diagnosticState.status === "running") {
          const elapsed = diagnosticState.elapsed + seconds;
          const guardsHold = state.securityLevel >= 3 && state.config.simulation.local;
          if (!guardsHold) {
            diagnosticState = {
              ...diagnosticState,
              status: "failed",
              completed: false,
              result: "Diagnostics aborted: Local mode or Security Level 3 access was lost during the run.",
              elapsed,
            };
          } else if (elapsed >= diagnosticState.duration) {
            const outcome = isolateDvorFault(next.config, next.snapshot);
            diagnosticState = {
              ...diagnosticState,
              status: "completed",
              completed: true,
              ...outcome,
              elapsed: diagnosticState.duration,
            };
          } else {
            diagnosticState = { ...diagnosticState, elapsed };
          }
        }
        set({
          lcu,
          monitorTests: advanceDvorMonitorTests(state.monitorTests, state.config, seconds),
          groundChecks: advanceDvorGroundCheckRuns(state.groundChecks, state.config, state.monitorTests.responding, seconds),
          ...(diagnosticState !== state.diagnosticState ? { diagnosticState } : {}),
          faultHistory: sampleDvorFaultHistory(next.faults.reduce((history, fault) => appendDvorFault(history, fault.config, fault.snapshot,
            new Date(tickTime.getTime() - (seconds - fault.elapsed) * 1000).toISOString()), state.faultHistory), next.config, next.snapshot, tickTime.toISOString()),
          ...(next.config !== state.config ? {
            config: next.config, configDraft: draft,
            derived: next.snapshot, data: next.snapshot.data,
          } : {}),
          ...(restoredOriginal ? { configDirty: false, needBackup: false } : {}),
          ...(deferredProfileReset ? { deferredProfileReset } : {}),
          protectionState: next.state,
          monitorElapsed: next.state.alarmElapsed,
          ...(next.events.length || initializationEvent ? { lastCommand: next.events.at(-1) ?? initializationEvent } : {}),
        });
        for (const label of next.events) recordAction({
          actor: "system", kind: "system", controlId: "automatic-monitor-transfer",
          label, accepted: true, before,
        });
        if (initializationEvent) recordAction({
          actor: "system", kind: "system", controlId: "lcu-initialization", label: initializationEvent, accepted: true, before,
        });
      },

      discardConfigChanges: () => {
        if (get().activeView === "rms-config-security") {
          security.discard();
          set({ securityDraftDirty: false, securityError: null, securityRevision: get().securityRevision + 1 });
          return;
        }
        const state = get();
        set({ configDraft: cloneDvor1150aConfig(state.config), configDirty: false,
          ...(state.deferredProfileReset ? { deferredProfileReset: { ...state.deferredProfileReset, draftFields: [] } } : {}),
        });
      },

      resetConfigDraft: () => {
        const state = get();
        if (state.scenario.active) return false;
        if (
          state.securityLevel < 3
          || !state.config.simulation.local
        ) {
          return false;
        }
        const defaults = createDefaultDvor1150aConfig();
        defaults.simulation = { ...state.config.simulation };
        set({
          configDraft: defaults,
          configDirty: JSON.stringify(defaults) !== JSON.stringify(state.config),
          ...(state.deferredProfileReset ? { deferredProfileReset: { ...state.deferredProfileReset,
            draftFields: dvorConfigFieldCatalog.map(field => field.id),
          } } : {}),
        });
        return true;
      },

      restoreDefaultConfig: () => get().restoreBackupConfig(),

      restoreBackupConfig: () => {
        const state = get();
        if (state.scenario.active) return false;
        if (
          state.securityLevel < 3
          || !state.config.simulation.local
        ) {
          return false;
        }

        if (!state.hasConfigurationBackup) {
          set({ lastCommand: "RMS Config Restore unavailable: no backup. Use Config Backup first." });
          return false;
        }
        const backup = cloneDvor1150aConfig(state.configurationBackup);
        const routeBlock = dvorRfRouteBlock(state);
        if (routeBlock) {
          set({ lastCommand: `Restore blocked: ${routeBlock}` });
          return false;
        }
        backup.simulation = { ...state.config.simulation };
        const result = applyDvorConfigPatches(backup);
        if (!result.ok) return false;
        set({
          config: result.config,
          configDraft: cloneDvor1150aConfig(result.config),
          configDirty: false,
          needBackup: false,
          data: result.snapshot.data,
          derived: result.snapshot,
          lastCommand: "RMS Config Restore",
          deferredProfileReset: null,
          protectionState: resetDvorProtectionRouting(state.protectionState),
          monitorElapsed: 0,
        });
        return true;
      },

      loadConfigurationFile: (text) => {
        const state = get();
        const before = vorEvidenceSnapshot(state);
        let reason = dvorConfigurationLoadBlock(state);
        let config: Dvor1150aConfig | undefined;
        if (!reason) {
          try { config = parseDvorConfigurationFile(text); }
          catch (error) { reason = error instanceof Error ? error.message : "Invalid configuration file."; }
        }
        if (reason || !config) {
          set({ lastCommand: reason ?? "Invalid configuration file." });
          recordAction({ kind: "configuration", controlId: "configuration-file-load", label: "Configuration Load", accepted: false, reason, before });
          return false;
        }
        config.simulation = { ...state.config.simulation };
        for (const id of DVOR_TRANSMITTER_IDS) {
          config.transmitters[id].onAir = false;
          config.transmitters[id].load = false;
        }
        const result = applyDvorConfigPatches(config);
        if (!result.ok) { set({ lastCommand: "Configuration Load: validation failed." }); return false; }
        const changedFields = collectChangedConfigFields(extractDvor1150aConfig(state.config), extractDvor1150aConfig(config));
        const logs = createParameterChangeLogEntries({ changedFields, timeTag: state.data.timestamp,
          userName: state.authenticatedUserId, file: "RMS", actionLabel: "Configuration Load" });
        set({ config: result.config, configDraft: cloneDvor1150aConfig(result.config), configDirty: false,
          data: result.snapshot.data, derived: result.snapshot, needBackup: true, monitorElapsed: 0,
          lastCommand: "Configuration Load", deferredProfileReset: null,
          parameterChangeLogs: prependParameterChangeLogEntries(logs, state.parameterChangeLogs) });
        recordAction({ kind: "configuration", controlId: "configuration-file-load", label: "Configuration Load", accepted: true,
          before, parameterChanges: dvorParameterChanges(state.config, result.config, changedFields, "apply") });
        return true;
      },

      backupConfig: () => {
        const state = get();
        if (!canBackupDvorConfiguration(state)) return false;
        const request = { snapshot: extractDvor1150aConfig(state.config),
          operatorUserId: state.authenticatedUserId ?? undefined, timeTag: state.data.timestamp };
        security.backup();
        set({ lastCommand: "RMS Config Backup", securityNeedsBackup: false });
        if (state.queueProfileBackup) state.queueProfileBackup(request);
        else get().confirmProfileBackup(request, state.config);
        return true;
      },

      confirmProfileBackup: (request, snapshot) => {
        const state = get();
        if (state.scenario.active) return;
        const changedFields = collectChangedConfigFields(
          extractDvor1150aConfig(state.configurationBackup),
          extractDvor1150aConfig(snapshot),
        );
        const nextLogs = createParameterChangeLogEntries({
          changedFields,
          timeTag: request.timeTag,
          userName: request.operatorUserId ?? null,
          file: "RMS",
          actionLabel: "RMS Configuration Backup",
        });
        set({
          configurationBackup: cloneDvor1150aConfig(snapshot),
          hasConfigurationBackup: true,
          parameterChangeLogs: prependParameterChangeLogEntries(state.parameterChangeLogs, nextLogs),
          needBackup: collectChangedConfigFields(extractDvor1150aConfig(snapshot), extractDvor1150aConfig(state.config)).length > 0,
        });
      },

      replaceConfig: (config, backupConfig, parameterChangeLogs, preserveRunning) => {
        // A delayed user-profile hydration must never overwrite a loaded
        // examiner scenario or a student's recovery attempt.
        if (get().scenario.active) return;
        const state = get();
        const nextConfig = cloneDvor1150aConfig(config);
        const nextBackupConfig = cloneDvor1150aConfig(backupConfig ?? config);
        if (state.deferredProfileReset) {
          const reset = state.deferredProfileReset;
          const canRestoreRoutes = reset.restoreRoutes && !state.protectionState.automaticRoute && !dvorRfRouteBlock(state)
            && projectDvorHardware(state).lcuPower && !state.config.simulation.integralMonitorBypass;
          const restored = restoreDvorResetBaseline(rebaseDvorResetFields(cloneDvor1150aConfig(nextConfig), state.config, reset.appliedFields),
            state.config, state.derived, canRestoreRoutes, state.monitorTests.excluded);
          const draftFields = [...reset.draftFields, ...collectChangedConfigFields(state.config, state.configDraft)];
          const draft = rebaseDvorResetFields(cloneDvor1150aConfig(restored.config), state.configDraft, draftFields);
          if (draftFields.some(field => dvorRouteField.test(field))) copyDvorRoutes(draft, state.configDraft);
          // Two individually valid snapshots can conflict when combined (e.g. coupled limits).
          // An explicit newer edit wins: retain the operator's running and draft snapshots.
          const incompatible = (!canRestoreRoutes && DVOR_TRANSMITTER_IDS.some(id =>
            dvorRfStarts(restored.snapshot, state.derived, id)))
            || ((reset.appliedFields.length > 0 || draftFields.length > 0)
              && (!applyDvorConfigPatches(restored.config).ok || (draftFields.length > 0 && !applyDvorConfigPatches(draft).ok)));
          set({ originalConfig: nextConfig, configurationBackup: nextBackupConfig, hasConfigurationBackup: backupConfig !== undefined,
            profileBaselineLoaded: true, deferredProfileReset: null,
            ...(parameterChangeLogs?.length ? { parameterChangeLogs: prependParameterChangeLogEntries([...parameterChangeLogs], state.parameterChangeLogs) } : {}),
            ...(incompatible ? { lastCommand: "RESET baseline conflicts with newer running configuration or draft; current settings retained" } : {
              config: restored.config, configDraft: draft, configDirty: collectChangedConfigFields(restored.config, draft).length > 0,
              derived: restored.snapshot, data: restored.snapshot.data,
              ...(restored.snapshot.voting.activeTransmitter !== state.derived.voting.activeTransmitter ? {
                monitorElapsed: 0, protectionState: { ...state.protectionState, alarmElapsed: 0 },
              } : {}),
            }),
          });
          return;
        }
        if (preserveRunning) {
          set({ originalConfig: nextConfig, configurationBackup: nextBackupConfig,
            profileBaselineLoaded: true,
            hasConfigurationBackup: backupConfig !== undefined,
            ...(parameterChangeLogs?.length ? { parameterChangeLogs: prependParameterChangeLogEntries([...parameterChangeLogs], state.parameterChangeLogs) } : {}),
          });
          return;
        }
        const derived = buildDvor1150aSnapshot(nextConfig);
        set({
          faultHistory: sampleDvorFaultHistory(initialDvorFaultHistory(), nextConfig, derived, now().toISOString()),
          config: nextConfig,
          configDraft: cloneDvor1150aConfig(nextConfig),
          originalConfig: cloneDvor1150aConfig(nextConfig),
          profileBaselineLoaded: true,
          configurationBackup: nextBackupConfig,
          hasConfigurationBackup: backupConfig !== undefined,
          configDirty: false,
          monitorElapsed: 0,
          monitorTests: initialDvorMonitorTests(nextConfig, now().toISOString()),
          needBackup: false,
          parameterChangeLogs: parameterChangeLogs ? [...parameterChangeLogs] : get().parameterChangeLogs,
          data: derived.data,
          derived,
          lastCommand: "User configuration loaded",
          protectionState: initialDvorProtectionState(),
          lcu: { ...get().lcu, initialization: null },
        });
      },

      setTransmitterMode: (transmitterId, mode, preserveMainSelection = false) => {
        const state = get();
        const before = vorEvidenceSnapshot(state);
        const routeBlock = dvorRfRouteBlock(state);
        if (mode !== "off" && routeBlock) {
          recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: routeBlock, accepted: false, before });
          return false;
        }

        if (state.securityLevel < 2) {
          recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: `TX ${transmitterId.toUpperCase()} ${mode}`, accepted: false, reason: "Security level is insufficient.", before });
          return false;
        }
        const vetoesQueuedStart = mode === "off" && transmitterId === state.protectionState.target;
        if (state.config.station.transmitterConfig === "Single Transmitter" && transmitterId === "tx2" && !vetoesQueuedStart) {
          recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: `TX ${transmitterId.toUpperCase()} ${mode}`, accepted: false, reason: "TX2 is unavailable in Single Transmitter mode.", before });
          return false;
        }
        if (
          mode !== "main"
          && !state.config.simulation.local
        ) {
          recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: `TX ${transmitterId.toUpperCase()} ${mode}`, accepted: false, reason: "Local mode is required for this routing command.", before });
          return false;
        }

        const target = state.config.transmitters[transmitterId];
        if (mode !== "off" && (!target.enabled || target.faults.disabled)) {
          recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: `TX ${transmitterId.toUpperCase()} ${mode}`, accepted: false, reason: "Target transmitter is unavailable.", before });
          return false;
        }

        const patches = mode === "main"
          ? [{ fieldId: `transmitters.${transmitterId}.onAir`, value: true }]
          : [
              { fieldId: `transmitters.${transmitterId}.onAir`, value: false },
              { fieldId: `transmitters.${transmitterId}.load`, value: mode === "load" },
            ];

        const result = applyDvorConfigPatches(state.config, patches);
        if (!result.ok) {
          recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: `TX ${transmitterId.toUpperCase()} ${mode}`, accepted: false, reason: "PMDT rejected the routing command.", before });
          return false;
        }
        const draftResult = applyDvorConfigPatches(state.configDraft, patches);
        const configDraft = draftResult.ok ? draftResult.config : cloneDvor1150aConfig(result.config);
        if (mode === "main") copyDvorRoutes(configDraft, result.config);
        const mainTransmitter = mode === "main" && !preserveMainSelection ? transmitterId : state.derived.mainTransmitter;
        const snapshot = buildDvor1150aSnapshot(result.config, undefined, mainTransmitter ?? undefined);
        const antennaChanged = state.derived.voting.activeTransmitter !== snapshot.voting.activeTransmitter;
        const protectionState = mode === "off"
          ? applyDvorProtectionOff(state.protectionState, transmitterId)
          : antennaChanged ? resetDvorProtectionRouting(state.protectionState)
            : mode === "main" && !preserveMainSelection && snapshot.voting.activeTransmitter === transmitterId
              ? adoptDvorProtectionRoute(state.protectionState) : state.protectionState;
        set({
          config: result.config,
          configDraft,
          data: snapshot.data,
          derived: snapshot,
          protectionState,
          ...(antennaChanged ? { monitorElapsed: 0 } : {}),
          ...(mode === "off" ? { lcu: suppressDvorResetRouteRestore(state.lcu) } : {}),
          ...vetoDvorDeferredResetRoutes(state.deferredProfileReset),
        });
        recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: `TX ${transmitterId.toUpperCase()} ${mode}`, input: { transmitterId, mode }, accepted: true, before });
        return true;
      },

      selectMainTransmitter: (transmitterId) => get().setTransmitterMode(transmitterId, "main"),
      transferTransmitter: () => {
        const active = get().derived.voting.activeTransmitter;
        return active ? get().setTransmitterMode(active === "tx1" ? "tx2" : "tx1", "main", true) : false;
      },

      openScreen: (screenId, menuPath, title) => {
        const viewId = defaultViews[screenId];
        const before = vorEvidenceSnapshot(get());
        set({
          activeScreen: screenId,
          activeView: viewId,
          activeMenuPath: [...menuPath],
          attemptEvents: recordVisit(screenId, viewId, menuPath, title),
        });
        recordAction({ kind: "view", controlId: viewId, menuPath, label: title, accepted: true, before });
      },

      openView: (screenId, viewId, menuPath, title) => {
        if (viewId === "rms-config-security" && get().securityLevel !== 4) return;
        const before = vorEvidenceSnapshot(get());
        set({
          activeScreen: screenId,
          activeView: viewId,
          activeMenuPath: [...menuPath],
          attemptEvents: recordVisit(screenId, viewId, menuPath, title),
        });
        recordAction({ kind: "view", controlId: viewId, menuPath, label: title, accepted: true, before });
      },

      setOverride: (fieldId, value, status) => {
        const override: VorFieldOverride = { fieldId, value, ...(status ? { status } : {}) };
        set((state) => ({
          overrides: [
            ...state.overrides.filter((item) => item.fieldId !== fieldId),
            override,
          ],
        }));
      },

      removeOverride: (fieldId) =>
        set((state) => ({
          overrides: state.overrides.filter((item) => item.fieldId !== fieldId),
        })),

      applyOverlay: (overrides) =>
        set({ overrides: overrides.map((item) => ({ ...item })) }),

      clearOverlay: () => set({ overrides: [] }),

      addCurrentViewAsCheckpoint: (guidance = "", points = 10) => {
        const state = get();
        if (state.activeView === "disabled") return;
        const existing = state.expectedCheckpoints.find(
          (item) => item.viewId === state.activeView,
        );
        if (existing) return;
        const checkpoint: VorExpectedCheckpoint = {
          id: generateId(),
          order: state.expectedCheckpoints.length + 1,
          viewId: state.activeView,
          menuPath: [...state.activeMenuPath],
          title: state.activeMenuPath.at(-1) ?? state.activeView,
          guidance,
          required: true,
          points,
        };
        set({ expectedCheckpoints: [...state.expectedCheckpoints, checkpoint] });
      },

      removeCheckpoint: (checkpointId) =>
        set((state) => ({
          expectedCheckpoints: state.expectedCheckpoints
            .filter((item) => item.id !== checkpointId)
            .map((item, index) => ({ ...item, order: index + 1 })),
        })),

      interactWithSidebar: (fieldId, title, resultValue, resultStatus) => {
        const state = get();
        if (state.mode !== "student") return;
        const before = vorEvidenceSnapshot(state);
        const event: VorAttemptEvent = {
          id: generateId(),
          sequence: state.attemptEvents.length + 1,
          eventType: "sidebar",
          screenId: state.activeScreen,
          viewId: state.activeView,
          menuPath: ["Sidebar", title],
          title,
          visitedAt: now().toISOString(),
          annotation: "",
          fieldId,
          resultValue,
          resultStatus,
        };
        set({
          studentFieldStates: [
            ...state.studentFieldStates.filter((item) => item.fieldId !== fieldId),
            { fieldId, value: resultValue, status: resultStatus },
          ],
          attemptEvents: [...state.attemptEvents, event],
        });
        recordAction({ kind: "control", controlId: fieldId, menuPath: ["Sidebar", title], label: title, input: { fieldId, value: String(resultValue), status: resultStatus }, accepted: true, before });
      },

      updateEventAnnotation: (eventId, annotation) =>
        set((state) => ({
          attemptEvents: state.attemptEvents.map((event) =>
            event.id === eventId ? { ...event, annotation } : event,
          ),
        })),
      
      removeEvent: (eventId) =>
        set((state) => {
          const filtered = state.attemptEvents.filter((event) => event.id !== eventId);
          return {
            attemptEvents: filtered.map((event, index) => ({
              ...event,
              sequence: index + 1,
            })),
          };
        }),

      restoreScenarioEvidence: (evidence) => {
        const state = get();
        if (!state.scenario.active) return;
        const checkpoint = evidence.checkpoint && structuredClone(evidence.checkpoint);
        const savedScope = checkpoint && typeof checkpoint.scenarioId === "string" && checkpoint.scenarioId === state.scenario.scenarioId
          && typeof checkpoint.scenarioRunId === "string" && !!checkpoint.scenarioRunId.trim()
          && typeof checkpoint.scenarioStartedAt === "string" && Number.isFinite(Date.parse(checkpoint.scenarioStartedAt))
          ? { moduleId: "dvor-1150a", scenarioId: checkpoint.scenarioId, runId: checkpoint.scenarioRunId, startedAt: checkpoint.scenarioStartedAt } : undefined;
        if (checkpoint?.scenarioId !== undefined && checkpoint.scenarioId !== state.scenario.scenarioId) return;
        const definition = state.scenario.definition;
        if (checkpoint?.config?.simulation?.incident !== undefined && checkpoint.config.simulation.incident !== definition?.incident) return;
        if (checkpoint && definition?.incident) {
          for (const config of [checkpoint.config, checkpoint.configDraft, checkpoint.configurationBackup]) {
            if (config?.simulation) config.simulation.incident = definition.incident;
          }
        }
        nativeEvidenceScope = savedScope;
        const savedMain = checkpoint?.mainTransmitter;
        const mainTransmitter = definition?.practiceRepair === "csb-tx1-v1" && !definition.startPolicy.startMonitorBypassed
          ? (savedMain === "tx1" || savedMain === "tx2" ? savedMain : definition.startPolicy.mainTransmitterId)
          : undefined;
        const checkpointSnapshot = checkpoint
          ? buildDvor1150aSnapshot(checkpoint.config, undefined, mainTransmitter)
          : null;
        const history = savedScope && definition && checkpointSnapshot
          ? handoverEvidence(dvor1150aScenarioEntry(definition, state.config), savedScope.startedAt) : null;
        const saved = savedScope && checkpointSnapshot ? readIncident(checkpoint?.incidentHistory) : null;
        if (checkpointSnapshot) {
          const logs = saved ?? history?.logs ?? state.data;
          Object.assign(checkpointSnapshot.data, { alarmLogs: logs.alarmLogs, maintenanceLogs: logs.maintenanceLogs,
            rmsCommandLogs: logs.rmsCommandLogs, rmsParameterLogs: [] });
        }
        set({
          scenario: { ...state.scenario, scenarioId: state.scenario.scenarioId, runId: savedScope?.runId, startedAt: savedScope?.startedAt ?? null },
          ...(history ? { faultHistory: { ...history.history, events: saved?.events ?? history.history.events },
            parameterChangeLogs: saved?.parameters ?? [] } : {}),
          actionHistory: [...evidence.actionHistory].slice(0, 500),
          evidenceStats: evidence.evidenceStats ?? createScenarioEvidenceStats(evidence.actionHistory),
          attemptEvents: [...evidence.attemptEvents],
          ...(evidence.answer ? { answer: { ...state.answer, ...evidence.answer } } : {}),
          ...(evidence.scenarioHardwareSelection ? { scenarioHardwareSelection: [...evidence.scenarioHardwareSelection] } : {}),
          ...(evidence.scenarioHardwareInspected ? { scenarioHardwareInspected: [...evidence.scenarioHardwareInspected] } : {}),
          ...(evidence.scenarioHardwareReasoning !== undefined ? { scenarioHardwareReasoning: evidence.scenarioHardwareReasoning } : {}),
          ...(evidence.scenarioHardwareDispositionConfirmed !== undefined
            ? { scenarioHardwareDispositionConfirmed: evidence.scenarioHardwareDispositionConfirmed }
            : {}),
          ...(checkpoint && checkpointSnapshot ? {
            config: structuredClone(checkpoint.config),
            configDraft: structuredClone(checkpoint.configDraft),
            configurationBackup: structuredClone(checkpoint.configurationBackup),
            configDirty: checkpoint.configDirty,
            needBackup: checkpoint.needBackup,
            scenarioStage: checkpoint.scenarioStage,
            diagnosticState: normalizeVorDiagnosticState(structuredClone(checkpoint.diagnosticState)),
            data: checkpointSnapshot.data,
            derived: checkpointSnapshot,
          } : {}),
        });
      },

      updateAnswer: (changes) =>
        set((state) => ({ answer: { ...state.answer, ...changes } })),

      reset: () => { operatorLayers = undefined; nativeEvidenceScope = undefined; security.reset(); set(initialState(now().toISOString())); },
    };
  });
}

export const useVorPmdtStore = createVorPmdtStore();
