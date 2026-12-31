import { cloneDefaultDmePmdtData } from "@/lib/dme-pmdt-defaults";
import { dmeLcuRoute, type DmeLcuCommand } from "@/lib/dme1119a/lcu-controls";
import { dmeLcuAlarmKeys, dmeLcuScreen, sampleDmeLcuMonitors, type DmeLcuMonitors } from "@/lib/dme1119a/lcu-display";
import {
  hydrateDme1119aData,
  extractDme1119aConfig,
  type Dme1119aPersistedConfig,
} from "@/lib/simulator-config/dme-1119a";
import {
  collectChangedConfigFields,
  createParameterChangeLogEntries,
  prependParameterChangeLogEntries,
  type SimulatorParameterChangeLogEntry,
} from "@/lib/simulator-config/parameter-change";
import {
  dmeParameterFieldCatalog,
  applyAutomaticDmeTransfer,
  dmeTransferVotes,
  dmeScenarioHandoverSteps,
  dmeTransferCompletesDrill,
  applyDme1119aScenarioFaults,
  cloneDme1119aScenarioDefinition,
  configurationForDme1119aScenario,
  createDefaultDme1119aScenarioDefinition,
  dmeAcceptedActionControlIds,
  evaluateDme1119aScenario,
  hasRequiredDmeDiagnostics,
  getDme1119aScenarioProtectedFieldChanges,
  previewDme1119aScenario,
  recoverDme1119aScenarioData,
  validateDme1119aScenarioDefinition,
  accumulateDmeOperationalSummary,
  capDmeFaultHistory,
  computeDmeSelfCalibratedParameters,
  createEmptyDmeOperationalSummary,
  deriveDmeDiagnosticOutcome,
  deriveDmeRuntimeTransitions,
  DME_DIAGNOSTIC_DURATIONS_SECONDS,
  DME_SELF_CALIBRATION_DURATION_SECONDS,
  getDmeParameterValue,
  isDme1119aScenarioStudentEditable,
  prependDmeLogEntries,
  recomputeDmeDerivedData,
  updateDmeLastGoodRows,
  type DmeLastGoodRows,
  type DmeLatchedAlarms,
  setDmeParameterValue,
  validateDmeParameterField,
  type DmeParameterValue,
  type Dme1119aScenarioDefinition,
  type Dme1119aScenarioRuntime,
} from "@/lib/dme1119a";
import type {
  DmeAttemptEvent,
  DmeCommandActivityEntry,
  DmeEditableValue,
  DmeExpectedCheckpoint,
  DmeFanControlMode,
  DmeFaultHistorySnapshot,
  DmeFieldOverride,
  DmeIndicatorColor,
  DmeMeasuredDecoderResults,
  DmeMonitorCalibrationSettings,
  DmeMonitorTriggerSource,
  DmeOperationalSummaryState,
  DmeParameterStatus,
  DmePmdtData,
  DmePmdtMode,
  DmeSecurityAccount,
  DmeSecurityLevel,
  DmeScreenId,
  DmeSpecialTestParameters,
  DmeStudentAnswer,
  DmeTransmitterId,
  DmeTransmitterMode,
  DmeViewId,
} from "@/lib/dme-types";
import type {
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

const emptyAnswer: DmeStudentAnswer = {
  suspectedFault: "",
  reasoning: "",
  remediation: "",
};

const defaultViews: Record<DmeScreenId, DmeViewId> = {
  home: "home",
  "rms-status": "rms-status-main",
  "rms-data": "rms-maintenance-alerts",
  "rms-logs": "rms-logs-operational-summary",
  "rms-config": "rms-config-general",
  "monitor-data": "monitor-integral",
  "monitor-config": "monitor-config-general",
  "monitor-special-tests": "monitor-special-tests",
  "monitor-fault-history": "monitor-fault-history",
  "monitor-1-test-results": "monitor-1-test-alarm-limits",
  "monitor-2-test-results": "monitor-2-test-alarm-limits",
  "monitor-1-offsets": "monitor-1-offsets",
  "monitor-2-offsets": "monitor-2-offsets",
  "monitor-1-data": "monitor-1-data-detail-integral",
  "monitor-2-data": "monitor-2-data-detail-integral",
  "monitor-1-calibration": "monitor-1-calibration",
  "monitor-2-calibration": "monitor-2-calibration",
  "tx-data": "tx-data-main",
  "tx-config": "tx-config-nominal",
  diagnostics: "diagnostics-power-up",
  disabled: "disabled",
};

export interface DmeSessionInitialization {
  mode: DmePmdtMode;
  scenarioId?: string;
  sessionKey?: string;
  revisionKey?: string;
  userId?: string;
  studentName?: string;
  workUnit?: string;
  overrides?: readonly DmeFieldOverride[];
  expectedCheckpoints?: readonly DmeExpectedCheckpoint[];
}

export interface DmeReviewSessionContext {
  userId?: string;
  sessionKey?: string;
  revisionKey?: string;
}

export type DmeScenarioStage = "pmdt" | "hardware" | "complete";
// The session serializer already checkpoints this runtime object, not the
// station configuration. Keep instrument memory independent of test credit.
interface DmeInstrumentMemory {
  startedAt: string;
  history: DmeFaultHistorySnapshot[];
  votes: [string, number][];
  scope: string;
}

function memoryScope(state: DmePmdtStoreState) {
  return JSON.stringify([state.userId, state.sessionKey, state.scenarioRevisionKey, state.scenario.definition?.id]);
}

export interface DmeScenarioDiagnosticState {
  instrumentMemory?: DmeInstrumentMemory;
  faultedSubsystems?: string[];
  run: "full" | "on-air" | null;
  completed: boolean;
  subsystem: string | null;
  result: string | null;
}

export interface DmePmdtStoreState {
  mode: DmePmdtMode;
  configPanelOpen: boolean;
  scenarioParametersOpen: boolean;
  scenarioAuthoringEnabled: boolean;
  scenarioDraft: Dme1119aScenarioDefinition;
  scenario: Dme1119aScenarioRuntime;
  data: DmePmdtData;
  lcuMonitors: DmeLcuMonitors;
  lcuPage: number;
  lcuLampTest: boolean;
  lcuVolume: number;
  lcuSilencedKeys: string[];
  /** Accepted PMDT power edits in this draft, not LCU or derived transitions. */
  draftPowerIntent: Partial<Record<DmeTransmitterId, boolean>>;
  configDraft: DmePmdtData;
  configDirty: boolean;
  needBackup: boolean;
  configurationBackup: DmePmdtData | null;
  parameterChangeLogs: SimulatorParameterChangeLogEntry[];
  /** Runtime/session records (Stage 1 G01/G02/G10); never persisted as configuration. */
  faultHistory: DmeFaultHistorySnapshot[];
  commandActivityLogs: DmeCommandActivityEntry[];
  operationalSummary: DmeOperationalSummaryState;
  savedConfiguration: DmePmdtData | null;
  specialTestRunning: boolean;
  diagnosticsRunning: boolean;
  diagnosticsMode: "full" | "on-air" | null;
  /** Stage 2 maintenance lifecycles (G03/G04/G05); session-only state. */
  selfCalibrationRuns: Record<"monitor1" | "monitor2", { running: boolean; elapsedSeconds: number }>;
  lastSelfCalibrationAt: Record<"monitor1" | "monitor2", string | null>;
  calibrationParametersDisabled: Record<"monitor1" | "monitor2", boolean>;
  savedCalibrationSnapshot: { monitor1: DmeMonitorCalibrationSettings; monitor2: DmeMonitorCalibrationSettings } | null;
  specialTestParameters: { monitor1: DmeSpecialTestParameters; monitor2: DmeSpecialTestParameters };
  specialTestSelection: "normal" | "monitor1" | "monitor2" | "both";
  specialTestRun: { targets: readonly (1 | 2)[]; elapsedSeconds: number } | null;
  measuredDecoderResults: { monitor1: DmeMeasuredDecoderResults; monitor2: DmeMeasuredDecoderResults };
  diagnosticsRunState: { mode: "full" | "on-air"; elapsedSeconds: number; startedAtMs: number } | null;
  diagnosticsOutcome: { mode: "full" | "on-air"; result: string; faultedSubsystems: string[]; completedAt: string } | null;
  identShutdownLatched: boolean;
  /** Stage 4 G19: epoch ms of the last flash write (Apply/Save/Load/Backup/Restore). */
  flashWriteAtMs: number | null;
  /** Stage 4 G20: PMDT Print Setup choices, honoured by the print actions via @page. */
  printSetup: { paperSize: "A4" | "Letter"; orientation: "portrait" | "landscape" };
  printSetupDialogOpen: boolean;
  loginDialogOpen: boolean;
  passwordDialogOpen: boolean;
  authenticatedUserId: string | null;
  securityLevel: DmeSecurityLevel;
  loginError: string | null;
  failedLoginAttempts: number;
  loginBlockedUntil: number | null;
  lastActivityAt: number | null;
  lastCommand: string | null;
  activeScreen: DmeScreenId;
  activeView: DmeViewId;
  activeMenuPath: string[];
  aboutDialogOpen: boolean;
  scenarioId: string | null;
  sessionKey: string | null;
  scenarioRevisionKey: string | null;
  userId: string;
  studentName: string;
  workUnit: string;
  overrides: DmeFieldOverride[];
  expectedCheckpoints: DmeExpectedCheckpoint[];
  studentFieldStates: DmeFieldOverride[];
  attemptEvents: DmeAttemptEvent[];
  actionHistory: ScenarioActionEvent[];
  evidenceStats: ScenarioEvidenceStats;
  answer: DmeStudentAnswer;
  scenarioStage: DmeScenarioStage;
  scenarioHardwareSelection: string[];
  scenarioHardwareInspected: string[];
  scenarioHardwareReasoning: string;
  scenarioHardwareDispositionConfirmed: boolean;
  scenarioDiagnosticState: DmeScenarioDiagnosticState;
}

export interface DmePmdtStoreActions {
  initializeSession: (initialization: DmeSessionInitialization) => void;
  replaceConfig: (
    config: Dme1119aPersistedConfig,
    backupConfig?: Dme1119aPersistedConfig,
    parameterChangeLogs?: readonly SimulatorParameterChangeLogEntry[],
  ) => void;
  setMode: (mode: DmePmdtMode) => void;
  setConfigPanelOpen: (open: boolean) => void;
  setScenarioParametersOpen: (open: boolean) => void;
  setScenarioAuthoringEnabled: (enabled: boolean) => void;
  replaceScenarioDraft: (definition: Dme1119aScenarioDefinition) => void;
  applyScenario: () => boolean;
  startReviewScenario: (definition: Dme1119aScenarioDefinition, context?: DmeReviewSessionContext) => boolean;
  setScenarioStage: (stage: DmeScenarioStage) => void;
  toggleScenarioHardware: (occurrenceKey: string) => void;
  inspectScenarioHardware: (occurrenceKey: string) => void;
  setScenarioHardwareReasoning: (reasoning: string) => void;
  confirmScenarioSoftwareResolution: () => void;
  restoreScenario: () => boolean;
  endScenario: () => boolean;
  setAboutDialogOpen: (open: boolean) => void;
  setPasswordDialogOpen: (open: boolean) => void;
  openLogin: () => void;
  login: (userId: string, password: string) => boolean;
  changePassword: (currentPassword: string, nextPassword: string, confirmation: string) => boolean;
  updateSecurityAccount: (index: number, changes: Partial<Pick<DmeSecurityAccount, "userId" | "password" | "securityLevel">>) => boolean;
  addSecurityAccount: () => boolean;
  removeSecurityAccount: (index: number) => boolean;
  logout: () => void;
  recordActivity: () => void;
  checkActivity: () => void;
  setLocalMode: (enabled: boolean) => boolean;
  setLcuPage: (page: number) => void;
  setLcuLampTest: (held: boolean) => void;
  setLcuVolume: (percent: number) => void;
  lcuCommand: (command: DmeLcuCommand, tx?: 1 | 2) => boolean;
  refreshClock: () => void;
  setParameterValue: (fieldId: string, value: DmeParameterValue) => void;
  applyConfigChanges: () => boolean;
  discardConfigChanges: () => void;
  resetConfigDraft: () => boolean;
  restoreDefaultConfig: () => boolean;
  backupConfig: () => boolean;
  saveConfig: () => boolean;
  loadConfig: () => boolean;
  restoreConfig: () => boolean;
  resetParameters: () => void;
  setTransmitterMode: (transmitterId: DmeTransmitterId, mode: DmeTransmitterMode) => boolean;
  setMonitorBypass: (monitor: "integral" | "standby", enabled: boolean) => boolean;
  setDelayMode: (transmitterId: DmeTransmitterId, mode: "automatic" | "fixed") => boolean;
  executeRmsCommand: (commandId: string) => boolean;
  resetFacilityDetector: (kind: "intrusion" | "smoke") => boolean;
  setPrintSetup: (setup: { paperSize: "A4" | "Letter"; orientation: "portrait" | "landscape" }) => void;
  setPrintSetupDialogOpen: (open: boolean) => void;
  refreshLogs: () => boolean;
  resetLog: (kind: "alarms" | "maintenance") => boolean;
  resetOperationalSummary: () => void;
  setSpecialTestRunning: (running: boolean) => boolean;
  startSelfCalibration: (monitor: 1 | 2) => boolean;
  stopSelfCalibration: (monitor: 1 | 2) => void;
  disableCalibrationParameters: (monitor: 1 | 2) => boolean;
  saveCalibrationSnapshot: () => void;
  loadCalibrationSnapshot: () => boolean;
  setSpecialTestSelection: (selection: "normal" | "monitor1" | "monitor2" | "both") => void;
  setSpecialTestParameter: (monitor: 1 | 2, key: keyof DmeSpecialTestParameters, value: number | boolean | string | null) => void;
  resetSpecialTestParameters: () => void;
  startSpecialTests: () => boolean;
  stopSpecialTests: () => void;
  runDiagnostics: (mode: "full" | "on-air") => boolean;
  cancelDiagnostics: () => void;
  nextView: () => void;
  closeScreen: () => void;
  openScreen: (screenId: DmeScreenId, menuPath: readonly string[], title: string) => void;
  openView: (screenId: DmeScreenId, viewId: DmeViewId, menuPath: readonly string[], title: string) => void;
  setOverride: (
    fieldId: string,
    value: DmeEditableValue,
    status?: DmeIndicatorColor | DmeParameterStatus,
  ) => void;
  removeOverride: (fieldId: string) => void;
  applyOverlay: (overrides: readonly DmeFieldOverride[]) => void;
  clearOverlay: () => void;
  addCurrentViewAsCheckpoint: (guidance?: string, points?: number) => void;
  removeCheckpoint: (checkpointId: string) => void;
  interactWithSidebar: (
    fieldId: string,
    title: string,
    resultValue: DmeEditableValue,
    resultStatus: DmeIndicatorColor | DmeParameterStatus,
  ) => void;
  updateEventAnnotation: (eventId: string, annotation: string) => void;
  removeEvent: (eventId: string) => void;
  restoreScenarioEvidence: (evidence: {
    actionHistory: readonly ScenarioActionEvent[];
    attemptEvents: readonly DmeAttemptEvent[];
    answer?: Partial<DmeStudentAnswer>;
    scenarioHardwareSelection?: readonly string[];
    scenarioHardwareInspected?: readonly string[];
    scenarioHardwareReasoning?: string;
    scenarioHardwareDispositionConfirmed?: boolean;
    evidenceStats?: ScenarioEvidenceStats;
    checkpoint?: {
      data: DmePmdtData;
      configDraft: DmePmdtData;
      configurationBackup: DmePmdtData | null;
      savedConfiguration: DmePmdtData | null;
      configDirty: boolean;
      needBackup: boolean;
      scenarioStage: DmeScenarioStage;
      scenarioDiagnosticState: DmeScenarioDiagnosticState;
    };
  }) => void;
  updateAnswer: (changes: Partial<DmeStudentAnswer>) => void;
  reset: () => void;
}

export type DmePmdtStore = DmePmdtStoreState & DmePmdtStoreActions;

export interface DmePmdtStoreOptions {
  now?: () => Date;
  generateId?: () => string;
}

function defaultId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `dme-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatDmeTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${String(date.getFullYear()).slice(-2)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

const triggerDelayLabels = {
  normal: "Normal",
  "first-pulse-delay": "1st Pulse Delay",
  "second-pulse-delay": "2nd Pulse Delay",
  "interrogation-spacing": "Interrogation Spacing",
  "reply-spacing": "Reply Spacing",
} as const;

type DmeTriggerDelayId = keyof typeof triggerDelayLabels;

const directTriggerLabels = {
  "integral-efficiency": "Integral Efficiency",
  "reflected-power": "Reflected Power",
  "forward-power": "Forward Power",
} as const satisfies Record<string, DmeMonitorTriggerSource>;

function resolveMonitorTriggerCommand(commandId: string): {
  monitor: 1 | 2;
  source: DmeMonitorTriggerSource;
} | null {
  const delayMatch = commandId.match(/^monitor-(1|2)-(integral|standby)-(.+)$/);
  if (delayMatch && delayMatch[3] in triggerDelayLabels) {
    const monitor = Number(delayMatch[1]) as 1 | 2;
    const delayKind = delayMatch[2] === "integral" ? "Integral Delay" : "Standby Delay";
    const delayId = delayMatch[3] as DmeTriggerDelayId;
    const label = triggerDelayLabels[delayId];
    return {
      monitor,
      source: (delayId === "normal" ? delayKind : `${delayKind} - ${label}`) as DmeMonitorTriggerSource,
    };
  }

  const directMatch = commandId.match(/^monitor-(1|2)-trigger-(integral-efficiency|reflected-power|forward-power)$/);
  if (directMatch) {
    const label = directTriggerLabels[directMatch[2] as keyof typeof directTriggerLabels];
    return { monitor: Number(directMatch[1]) as 1 | 2, source: label };
  }
  return null;
}

/** Special Tests run duration on the simulated clock (manual §3.6.8.3:
 * decoder tests complete in under a minute instead of the 10+ minute
 * certification cycle). */
export const DME_SPECIAL_TEST_DURATION_SECONDS = 20;

export function createDefaultDmeSpecialTestParameters(): DmeSpecialTestParameters {
  return {
    delayLevelDbm: -50.0,
    efficiencyLevelDbm: -88.0,
    prfTestEnabled: false,
    prfPpps: 5400,
    echoMode: null,
    echoDelayUs: 0,
    echoLevelDb: 0,
    repeatEcho: false,
    recoveryPulseEnabled: false,
    recoveryPulseLevelDb: 0,
    cwModeEnabled: false,
    sensitivityTestEnabled: false,
    cwFloorEnabled: false,
    cwFloorDb: -10.0,
    decoderTestsEnabled: false,
  };
}

function baselineMeasuredDecoderResults(
  data: DmePmdtData,
  measuredAt: string,
): DmePmdtStoreState["measuredDecoderResults"] {
  // The baseline snapshot is taken from the data as the session (re)starts
  // it, so its "Measured:" footer must carry the live session clock — never
  // data.timestamp, which for fresh default data is still the seeded
  // "08/09/26 09:10:05" (same seed family as the Operational Summary Start
  // Time defect fixed in PR #61). A completed Special Test run overwrites
  // this with the real run time.
  return {
    monitor1: { rows: structuredClone(data.decoderResults.monitor1), measuredAt },
    monitor2: { rows: structuredClone(data.decoderResults.monitor2), measuredAt },
  };
}

function initialState(sessionStartTimestamp: string): DmePmdtStoreState {
  const data = cloneDefaultDmePmdtData();
  data.rmsStatus.logonLevel = 0;
  return {
    mode: "preview",
    configPanelOpen: false,
    scenarioParametersOpen: false,
    scenarioAuthoringEnabled: false,
    scenarioDraft: createDefaultDme1119aScenarioDefinition(),
    scenario: { active: false, definition: null, startedAt: null },
    data,
    lcuMonitors: sampleDmeLcuMonitors(data, 0, new Map()),
    lcuPage: 0,
    lcuLampTest: false,
    lcuVolume: 50,
    lcuSilencedKeys: [],
    configDraft: structuredClone(data),
    configDirty: false, draftPowerIntent: {},
    needBackup: false,
    configurationBackup: structuredClone(data),
    parameterChangeLogs: [],
    faultHistory: [],
    commandActivityLogs: [],
    operationalSummary: createEmptyDmeOperationalSummary(),
    specialTestRunning: false,
    diagnosticsRunning: false,
    diagnosticsMode: null,
    selfCalibrationRuns: {
      monitor1: { running: false, elapsedSeconds: 0 },
      monitor2: { running: false, elapsedSeconds: 0 },
    },
    lastSelfCalibrationAt: { monitor1: null, monitor2: null },
    calibrationParametersDisabled: { monitor1: false, monitor2: false },
    savedCalibrationSnapshot: null,
    specialTestParameters: {
      monitor1: createDefaultDmeSpecialTestParameters(),
      monitor2: createDefaultDmeSpecialTestParameters(),
    },
    specialTestSelection: "normal",
    specialTestRun: null,
    measuredDecoderResults: baselineMeasuredDecoderResults(data, sessionStartTimestamp),
    diagnosticsRunState: null,
    diagnosticsOutcome: null,
    identShutdownLatched: false,
    flashWriteAtMs: null,
    printSetup: { paperSize: "A4", orientation: "portrait" },
    printSetupDialogOpen: false,
    loginDialogOpen: true,
    passwordDialogOpen: false,
    authenticatedUserId: null,
    securityLevel: 0,
    loginError: null,
    failedLoginAttempts: 0,
    loginBlockedUntil: null,
    lastActivityAt: null,
    lastCommand: null,
    activeScreen: "home",
    activeView: "home",
    activeMenuPath: ["Home"],
    aboutDialogOpen: false,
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
    scenarioStage: "pmdt",
    scenarioHardwareSelection: [],
    scenarioHardwareInspected: [],
    scenarioHardwareReasoning: "",
    scenarioHardwareDispositionConfirmed: false,
    scenarioDiagnosticState: { run: null, completed: false, subsystem: null, result: null },
    // A disk/file save is only available after the explicit System
    // Configuration Save command. Keep it distinct from the simulated RMS
    // NVRAM backup so Config Restore selects the correct source.
    savedConfiguration: null,
  };
}

function setLogonLevel(data: DmePmdtData, securityLevel: DmeSecurityLevel): DmePmdtData {
  const next = structuredClone(data);
  next.rmsStatus.logonLevel = securityLevel;
  return next;
}

function syncMaintenanceAlert(data: DmePmdtData): void {
  data.rmsStatus.maintenanceAlert = data.local
    || data.txStatus.maintenanceAlert.tx1
    || data.txStatus.maintenanceAlert.tx2;
}

function setTransmitterState(
  data: DmePmdtData,
  transmitterId: DmeTransmitterId,
  mode: DmeTransmitterMode,
): void {
  const transmitter = data.transmitters[transmitterId];
  transmitter.main = "gray";
  transmitter.antenna = "gray";
  transmitter.load = "gray";
  transmitter.off = "gray";
  if (mode === "antenna") {
    transmitter.main = "green";
    transmitter.antenna = "green";
  } else if (mode === "load") {
    transmitter.load = "green";
  } else {
    transmitter.off = "green";
  }
}

/**
 * Apply the DME relay invariant used by the dual 1119A installation:
 * the selected transmitter is Main + Antenna and the other transmitter is
 * powered on and routed to the dummy Load.  The LCU's Off command is a
 * separate maintenance operation: it turns only that transmitter off and
 * deliberately leaves the relay selectors unchanged (manual §3.9.1.2).
 */
function routeTransmitter(
  source: DmePmdtData,
  transmitterId: DmeTransmitterId,
  mode: DmeTransmitterMode,
): DmePmdtData {
  const data = structuredClone(source);
  const otherId: DmeTransmitterId = transmitterId === "tx1" ? "tx2" : "tx1";
  const otherMode: DmeTransmitterMode = mode === "antenna" ? "load" : "antenna";

  if (mode === "off") {
    setTransmitterState(data, transmitterId, "off");
    data.monitorTransmitterStatus.transmitterOn[transmitterId] = false;
    return recomputeDmeDerivedData(data);
  }

  setTransmitterState(data, transmitterId, mode);
  setTransmitterState(data, otherId, otherMode);
  data.monitorTransmitterStatus.mainSelect = mode === "antenna"
    ? (transmitterId === "tx1" ? 1 : 2)
    : (otherId === "tx1" ? 1 : 2);
  data.monitorTransmitterStatus.antennaSelect = data.monitorTransmitterStatus.mainSelect;
  data.monitorTransmitterStatus.transmitterOn.tx1 = true;
  data.monitorTransmitterStatus.transmitterOn.tx2 = true;
  return recomputeDmeDerivedData(data);
}

function copyDmeTransmitterRoute(source: DmePmdtData, target: DmePmdtData): DmePmdtData {
  const next = structuredClone(target);
  next.monitorTransmitterStatus.mainSelect = source.monitorTransmitterStatus.mainSelect;
  next.monitorTransmitterStatus.antennaSelect = source.monitorTransmitterStatus.antennaSelect;
  next.monitorTransmitterStatus.transmitterOn = { ...source.monitorTransmitterStatus.transmitterOn };
  return recomputeDmeDerivedData(next);
}

type DmeIdentTrips = Map<DmeTransmitterId, "restart-eligible" | "operator-off">;

function enforceDmeIdentShutdown(data: DmePmdtData, trippedTxs: DmeIdentTrips): DmePmdtData {
  const ident = data.txConfigNominal.ident;
  if (data.simulationFaults?.identSignal !== "missing" || !ident.shutdownOnLoss || ident.selfKeyOnLoss) return data;

  const { antennaSelect, transmitterOn } = data.monitorTransmitterStatus;
  const antennaTx = antennaSelect === 2 ? "tx2" : "tx1";
  if (transmitterOn[antennaTx] && !trippedTxs.has(antennaTx)) trippedTxs.set(antennaTx, "restart-eligible");

  // A tripped TX stays off even when a route command moves it onto the load.
  if (![...trippedTxs.keys()].some((tx) => transmitterOn[tx])) return data;
  const next = structuredClone(data);
  for (const tx of trippedTxs.keys()) next.monitorTransmitterStatus.transmitterOn[tx] = false;
  return recomputeDmeDerivedData(next);
}

function setIdentMode(data: DmePmdtData, mode: "normal" | "off" | "continuous"): DmePmdtData {
  const next = structuredClone(data);
  next.identMode = mode;
  for (const rows of [next.integralData, next.standbyData]) {
    const statusRow = rows.find((row) => row.label === "Ident Status");
    if (statusRow) statusRow.mon1Value = mode === "normal" ? "Normal" : mode === "off" ? "Off" : "Continuous";
    if (statusRow) statusRow.mon2Value = mode === "normal" ? "Normal" : mode === "off" ? "Off" : "Continuous";
  }
  return recomputeDmeDerivedData(next);
}

function defaultConfigForSession(
  state: DmePmdtStoreState,
  mainTransmitterId?: DmeTransmitterId,
): DmePmdtData {
  const defaults = cloneDefaultDmePmdtData();
  defaults.connected = state.data.connected;
  defaults.local = state.data.local;
  defaults.timestamp = state.data.timestamp;
  defaults.rmsStatus = {
    ...defaults.rmsStatus,
    localControlMode: state.data.local,
    logonLevel: state.securityLevel,
  };
  const routed = routeTransmitter(
    defaults,
    mainTransmitterId ?? (state.data.monitorTransmitterStatus.mainSelect === 2 ? "tx2" : "tx1"),
    "antenna",
  );
  syncMaintenanceAlert(routed);
  return routed;
}

function restoreConfigForSession(source: DmePmdtData, state: DmePmdtStoreState): DmePmdtData {
  const restored = structuredClone(source);
  restored.connected = state.data.connected;
  restored.local = state.data.local;
  restored.timestamp = state.data.timestamp;
  restored.rmsStatus.localControlMode = state.data.local;
  restored.rmsStatus.logonLevel = state.securityLevel;
  syncMaintenanceAlert(restored);
  return recomputeDmeDerivedData(restored);
}

function validateSecurityAccounts(accounts: readonly DmeSecurityAccount[]): string | null {
  const seen = new Set<string>();
  for (const account of accounts) {
    const userId = account.userId.trim();
    if (!userId) continue;
    if (userId.length < 4 || userId.length > 32) return "User ID must be 4-32 characters";
    if (seen.has(userId)) return "User IDs must be unique";
    seen.add(userId);
    // The supplied PMDT reference uses the factory SEC2/TWO credential even
    // though operator passwords created by the UI must be 4-32 characters.
    // Keep that documented training credential usable while validating all
    // other configured accounts against the manual's password rule.
    const isFactoryCredential = (userId === "GUEST" && account.password.length === 0)
      || (userId === "SEC2" && account.password === "TWO");
    if (!isFactoryCredential
      && (account.password.length < 4 || account.password.length > 32)) {
      return "Passwords must be 4-32 characters";
    }
    if (![1, 2, 3, 4].includes(account.securityLevel)) return "Security level must be 1-4";
  }
  return null;
}

function validateDmeConfiguration(data: DmePmdtData): string | null {
  const invalidField = dmeParameterFieldCatalog.find((field) => (
    !field.readOnly && validateDmeParameterField(field, getDmeParameterValue(data, field.id)) !== null
  ));
  if (invalidField) {
    return invalidField.label;
  }
  return validateSecurityAccounts(data.securityAccounts);
}

function isLiveDmeOperationalField(fieldId: string): boolean {
  return fieldId === "monitorTransmitterStatus.mainSelect"
    || fieldId === "monitorTransmitterStatus.antennaSelect"
    || fieldId.startsWith("monitorTransmitterStatus.transmitterOn.");
}

const screenViewGroups: Partial<Record<DmeScreenId, readonly DmeViewId[]>> = {
  "rms-status": ["rms-status-main", "rms-status-monitor-tx"],
  "rms-data": ["rms-maintenance-alerts", "rms-power-supply", "rms-ad-data", "rms-digital-io"],
  "rms-logs": ["rms-logs-operational-summary", "rms-logs-alarms", "rms-logs-maintenance", "rms-logs-command-activity", "rms-logs-parameter-change"],
  "rms-config": ["rms-config-general", "rms-config-station", "rms-config-power-limits", "rms-config-ad-limits", "rms-config-security-codes"],
  "monitor-data": ["monitor-integral", "monitor-standby"],
  "monitor-config": ["monitor-config-general", "monitor-alarm-limits"],
  "monitor-special-tests": ["monitor-special-tests"],
  "monitor-fault-history": ["monitor-fault-history"],
  "monitor-1-test-results": ["monitor-1-test-alarm-limits", "monitor-1-test-interrogator", "monitor-1-test-transponder", "monitor-1-decoder-results"],
  "monitor-2-test-results": ["monitor-2-test-alarm-limits", "monitor-2-test-interrogator", "monitor-2-test-transponder", "monitor-2-decoder-results"],
  "monitor-1-offsets": ["monitor-1-offsets"],
  "monitor-2-offsets": ["monitor-2-offsets"],
  "monitor-1-data": ["monitor-1-data-detail-integral", "monitor-1-data-detail-standby", "monitor-1-data-detail-maintenance", "monitor-1-data-detail-status"],
  "monitor-2-data": ["monitor-2-data-detail-integral", "monitor-2-data-detail-standby", "monitor-2-data-detail-maintenance", "monitor-2-data-detail-status"],
  "monitor-1-calibration": ["monitor-1-calibration"],
  "monitor-2-calibration": ["monitor-2-calibration"],
  "tx-data": ["tx-data-main", "tx-rtc-data"],
  "tx-config": ["tx-config-nominal", "tx-config-offsets", "tx-config-integral-monitor", "tx-config-standby-monitor"],
  diagnostics: ["diagnostics-power-up", "diagnostics-fault-isolation"],
};

export function resolveDmeField<T extends DmeEditableValue>(
  baseValue: T,
  fieldId: string,
  overrides: readonly DmeFieldOverride[],
): T {
  const override = overrides.find((item) => item.fieldId === fieldId);
  return (override ? override.value : baseValue) as T;
}

export function resolveDmeStatus<T extends DmeIndicatorColor | DmeParameterStatus>(
  baseStatus: T,
  fieldId: string,
  overrides: readonly DmeFieldOverride[],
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

function dmeEvidenceSnapshot(state: DmePmdtStoreState): ScenarioEvidenceSnapshot {
  return {
    screen: state.activeScreen,
    view: state.activeView,
    local: state.data.local,
    monitorIntegralBypass: state.data.monitors.integral.bypass,
    monitorStandbyBypass: state.data.monitors.standby.bypass,
    monitorIntegralNormal: state.data.monitors.integral.normal,
    monitorStandbyNormal: state.data.monitors.standby.normal,
    primaryMonitorAlarm: state.data.monitors.integral.priAlarm || state.data.monitors.standby.priAlarm,
    secondaryMonitorAlarm: state.data.monitors.integral.secAlarm || state.data.monitors.standby.secAlarm,
    activeTransmitter: `TX${state.data.monitorTransmitterStatus.mainSelect}`,
    antennaTransmitter: `TX${state.data.monitorTransmitterStatus.antennaSelect}`,
    transmitterOn: {
      tx1: state.data.monitorTransmitterStatus.transmitterOn.tx1,
      tx2: state.data.monitorTransmitterStatus.transmitterOn.tx2,
    },
    identMode: state.data.identMode,
    alarm: state.data.alert,
    activeAlarms: state.data.alarmLogs.filter((entry) => entry.state !== "Normal").map((entry) => entry.alarm),
    scenarioStage: state.scenarioStage,
    diagnosticRun: state.scenarioDiagnosticState.run,
    diagnosticCompleted: state.scenarioDiagnosticState.completed,
    hardwareDispositionConfirmed: state.scenarioHardwareDispositionConfirmed,
  };
}

function dmeParameterChanges(
  before: DmePmdtData,
  after: DmePmdtData,
  fieldIds: readonly string[],
  phase: ScenarioParameterChange["phase"],
): ScenarioParameterChange[] {
  return [...new Set(fieldIds)].flatMap((fieldId) => {
    const beforeValue = getDmeParameterValue(before, fieldId);
    const afterValue = getDmeParameterValue(after, fieldId);
    if (Object.is(beforeValue, afterValue)) return [];
    return [{
      fieldId,
      label: dmeParameterFieldCatalog.find((field) => field.id === fieldId)?.label ?? fieldId,
      before: beforeValue,
      after: afterValue,
      phase,
      accepted: true,
    }];
  });
}

export function createDmePmdtStore(
  options: DmePmdtStoreOptions = {},
): UseBoundStore<StoreApi<DmePmdtStore>> {
  const now = options.now ?? (() => new Date());
  const generateId = options.generateId ?? defaultId;

  // Runtime log engine tracking (Stage 1 G01/G02): the last-good row cache
  // feeds Fault History pre-alarm columns; the flag prevents the log-append
  // setState from re-entering the transition subscriber.
  let voteStarts = new Map<string, number>();
  const sampleProtection = (data: DmePmdtData, ms: number) => {
    const votes = dmeTransferVotes(data);
    voteStarts = new Map(votes.map(({ key }) => [key, Math.min(ms, voteStarts.get(key) ?? ms)]));
    return votes.some(({ key, delayMs }) => ms - voteStarts.get(key)! >= delayMs);
  };
  const lcuAlarmStarts = new Map<string, number>();
  let lastGoodRows: DmeLastGoodRows = {};
  const latchedAlarms: DmeLatchedAlarms = new Map();
  const explicitNonMonitorRoutes = new WeakSet<DmePmdtData>();
  let applyingRuntimeTransitions = false;

  // More than one TX can trip if the antenna relay moves during the same loss.
  const identTrippedTxs: DmeIdentTrips = new Map();
  let applyingIdentLatch = false;

  const store = create<DmePmdtStore>()((set, get) => {
    let lastClockMs: number | null = null;

    const appendCommandActivity = (command: string, userName?: string | null) => {
      const state = get();
      const entry: DmeCommandActivityEntry = {
        id: generateId(),
        timeTag: state.data.timestamp,
        userName: userName?.trim() || state.authenticatedUserId || "Local User",
        command,
      };
      set({ commandActivityLogs: prependDmeLogEntries(state.commandActivityLogs, [entry]) });
    };

    const recordAction = (input: {
      actor?: ScenarioActionEvent["actor"];
      commandUserName?: string;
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
      // The Command Activity log is the equipment's own record (manual
      // §3.6.7.3.4) and is kept in every mode, unlike scenario evidence.
      // Draft staging ("Stage …") is not a command; the Apply is logged
      // separately and also feeds the Parameter Change log.
      if (input.kind !== "view" && !input.label.startsWith("Stage ")) {
        const inputUser = input.input && typeof input.input === "object" && !Array.isArray(input.input)
          && typeof (input.input as Record<string, unknown>).userId === "string"
          ? (input.input as Record<string, unknown>).userId as string
          : null;
        appendCommandActivity(
          input.accepted ? input.label : `${input.label} (rejected)`,
          input.actor === "system" ? "Op System" : input.commandUserName ?? inputUser,
        );
      }
      const state = get();
      if (state.mode !== "student" && input.actor !== "system") return;
      const draftOnly = input.accepted
        && input.kind === "configuration"
        && input.label.startsWith("Stage ")
        && (!input.parameterChanges?.length || input.parameterChanges.every((change) => change.phase === "draft"));
      if (draftOnly) return;
      const sequence = state.evidenceStats.totalEventCount + 1;
      const event: ScenarioActionEvent = {
        id: generateId(),
        sequence,
        occurredAt: now().toISOString(),
        actor: input.actor ?? "student",
        kind: input.kind,
        ...(input.controlId ? { controlId: input.controlId } : {}),
        menuPath: [...(input.menuPath ?? state.activeMenuPath)],
        label: input.label,
        ...(input.input !== undefined ? { input: structuredClone(input.input) } : {}),
        accepted: input.accepted,
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.before ? { before: structuredClone(input.before) } : {}),
        after: dmeEvidenceSnapshot(state),
        ...(input.parameterChanges?.length ? { parameterChanges: structuredClone(input.parameterChanges) } : {}),
      };
      const appended = appendScenarioEvidenceEvent(state.actionHistory, event, state.evidenceStats);
      set({ actionHistory: appended.history, evidenceStats: appended.stats });
    };

    const recordVisit = (
      screenId: DmeScreenId,
      viewId: DmeViewId,
      menuPath: readonly string[],
      title: string,
    ): DmeAttemptEvent[] => {
      const state = get();
      if (state.mode !== "student" || viewId === "disabled") {
        return state.attemptEvents;
      }
      const event: DmeAttemptEvent = {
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

    /**
     * Stage 2 lifecycles (G03/G04/G05) advance on the same 1 s simulated
     * clock as the Operational Summary. Returns the partial state to merge
     * into the refreshClock set(), plus replaced data/configDraft when a
     * self-calibration run completes into the applied configuration.
     */
    const advanceStage2Lifecycles = (
      state: DmePmdtStoreState,
      deltaSeconds: number,
      timestamp: string,
    ): {
      partial: Partial<DmePmdtStoreState>;
      data?: DmePmdtData;
      configDraft?: DmePmdtData;
    } | null => {
      if (deltaSeconds <= 0) return null;
      const partial: Partial<DmePmdtStoreState> = {};
      let data: DmePmdtData | undefined;
      let configDraft: DmePmdtData | undefined;

      // G03: self-calibration runs complete into the applied settings.
      const runs = { ...state.selfCalibrationRuns };
      const lastCal = { ...state.lastSelfCalibrationAt };
      let runsChanged = false;
      (["monitor1", "monitor2"] as const).forEach((key) => {
        const run = runs[key];
        if (!run.running) return;
        runsChanged = true;
        const elapsed = run.elapsedSeconds + deltaSeconds;
        if (elapsed < DME_SELF_CALIBRATION_DURATION_SECONDS) {
          runs[key] = { running: true, elapsedSeconds: elapsed };
          return;
        }
        data ??= structuredClone(state.data);
        configDraft ??= structuredClone(state.configDraft);
        const computed = computeDmeSelfCalibratedParameters(data.monitorCalibrationSettings[key]);
        data.monitorCalibrationSettings[key].selfCalibrated = computed;
        configDraft.monitorCalibrationSettings[key].selfCalibrated = structuredClone(computed);
        lastCal[key] = timestamp;
        runs[key] = { running: false, elapsedSeconds: 0 };
      });
      if (runsChanged) {
        partial.selfCalibrationRuns = runs;
        partial.lastSelfCalibrationAt = lastCal;
      }

      // G04: a completed Special Test run refreshes the measured Decoder
      // Results snapshot for the tested monitor(s) from the live derivation.
      if (state.specialTestRun) {
        const elapsed = state.specialTestRun.elapsedSeconds + deltaSeconds;
        if (elapsed >= DME_SPECIAL_TEST_DURATION_SECONDS) {
          const measured = { ...state.measuredDecoderResults };
          const source = data ?? state.data;
          for (const target of state.specialTestRun.targets) {
            const key = target === 1 ? "monitor1" : "monitor2";
            measured[key] = { rows: structuredClone(source.decoderResults[key]), measuredAt: timestamp };
          }
          partial.measuredDecoderResults = measured;
          partial.specialTestRun = null;
          partial.specialTestRunning = false;
          partial.lastCommand = "Monitor Special Tests Complete";
        } else {
          partial.specialTestRun = { ...state.specialTestRun, elapsedSeconds: elapsed };
        }
      }

      // G05: one timed lifecycle for both practice and free operation (§3.6.11).
      if (state.diagnosticsRunState) {
        const run = state.diagnosticsRunState;
        if (state.securityLevel < 2 || (run.mode === "full" && (!state.data.local || state.securityLevel < 3))) {
          partial.diagnosticsRunState = null;
          partial.diagnosticsRunning = false;
          partial.diagnosticsMode = null;
          partial.lastCommand = run.mode === "full" ? "Full Diagnostics Aborted" : "On Air Diagnostics Aborted";
        } else {
          const elapsed = Math.max(0, (now().getTime() - run.startedAtMs) / 1000);
          if (elapsed >= DME_DIAGNOSTIC_DURATIONS_SECONDS[run.mode]) {
            const outcome = deriveDmeDiagnosticOutcome(data ?? state.data);
            if (state.scenario.active) {
              partial.scenarioDiagnosticState = {
                run: run.mode, completed: true, subsystem: outcome.faultedSubsystems.join(", ") || null,
                result: outcome.result, faultedSubsystems: outcome.faultedSubsystems,
              };
            }
            partial.diagnosticsOutcome = {
              mode: run.mode,
              result: outcome.result,
              faultedSubsystems: outcome.faultedSubsystems,
              completedAt: timestamp,
            };
            partial.diagnosticsRunState = null;
            partial.diagnosticsRunning = false;
            partial.diagnosticsMode = null;
            partial.lastCommand = run.mode === "full" ? "Full Diagnostics Complete" : "On Air Diagnostics Complete";
          } else {
            partial.diagnosticsRunState = { ...run, elapsedSeconds: elapsed };
          }
        }
      }

      if (Object.keys(partial).length === 0 && !data) return null;
      return { partial, data, configDraft };
    };

    /**
     * Commit the alarmed (pre-transfer) state on its own before the caller
     * commits the protection response, then carry the log entries the
     * runtime-log subscription recorded for it into the caller's final
     * objects.  Committing only the post-transfer state would mask the
     * alarm entirely: after a shutdown the monitor rows read 0/"gray", so
     * the log engine's diff sees no transition and the RMS alarm log, the
     * maintenance log and the Fault History all stay empty (Stage 5 QA,
     * 22/11/2026).  The subscription merges its entries into state.data
     * synchronously during set(), so they can be read straight back.
     */
    const commitAlarmedStateBeforeTransfer = (
      observed: DmePmdtData,
      targets: DmePmdtData[],
    ): void => {
      set({ data: observed });
      const recorded = get().data;
      for (const target of targets) {
        target.alarmLogs = recorded.alarmLogs;
        target.maintenanceLogs = recorded.maintenanceLogs;
      }
    };

    const applyScenarioDefinition = (
      definitionInput: Dme1119aScenarioDefinition,
      mode?: DmePmdtMode,
      context?: DmeReviewSessionContext,
    ) => {
      const state = get();
      const definition = cloneDme1119aScenarioDefinition(definitionInput);
      const issues = validateDme1119aScenarioDefinition(definition);
      if (issues.length > 0) {
        set({ lastCommand: `Scenario validation failed: ${issues[0]}` });
        return false;
      }
      const preview = previewDme1119aScenario(definition);
      const startingEvaluation = evaluateDme1119aScenario(
        { active: true, definition, startedAt: null },
        preview.data,
      );
      if (startingEvaluation.solved) {
        set({ lastCommand: "Scenario validation failed: starting state is already solved" });
        return false;
      }
      const baseline = configurationForDme1119aScenario(definition, state.data);
      let data = applyDme1119aScenarioFaults(baseline, definition.faultInjections, definition.diagnosis?.disposition);
      data.connected = state.data.connected;
      data.timestamp = formatDmeTimestamp(now());
      data.rmsStatus.logonLevel = state.securityLevel;
      data.rmsStatus.localControlMode = data.local;
      // Starting over creates a new grading boundary. A checkpoint is resumed
      // separately by restoreScenarioEvidence after the session identity check.
      const startedAt = new Date(Math.max(now().getTime(), state.scenario.startedAt
        ? Date.parse(state.scenario.startedAt) + 1 : 0)).toISOString();
      identTrippedTxs.clear();
      latchedAlarms.clear();
      lcuAlarmStarts.clear();
      lastGoodRows = {};
      lastClockMs = null;
      // Rev M §3.6.9.3: sample this station before injection, never the
      // preceding exercise. A scenario change is not a return to Normal.
      updateDmeLastGoodRows(lastGoodRows, baseline);
      const initial = deriveDmeRuntimeTransitions(baseline, data, lastGoodRows, latchedAlarms);
      data.alarmLogs = initial.alarmEntries;
      data.maintenanceLogs = initial.maintenanceEntries;
      updateDmeLastGoodRows(lastGoodRows, data);
      for (const handover of dmeScenarioHandoverSteps(data, definition)) {
        const protection = deriveDmeRuntimeTransitions(data, handover, lastGoodRows, latchedAlarms);
        handover.alarmLogs = prependDmeLogEntries(data.alarmLogs, protection.alarmEntries);
        handover.maintenanceLogs = prependDmeLogEntries(data.maintenanceLogs, protection.maintenanceEntries);
        initial.snapshots.unshift(...protection.snapshots);
        data = handover;
        updateDmeLastGoodRows(lastGoodRows, data);
      }
      set({
        faultHistory: initial.snapshots.map((snapshot) => ({ ...snapshot, id: generateId() })),
        commandActivityLogs: [], operationalSummary: createEmptyDmeOperationalSummary(), lcuSilencedKeys: [],
        ...(mode ? {
          mode,
          userId: context?.userId?.trim() ?? state.userId,
          sessionKey: context?.sessionKey?.trim() || state.sessionKey || definition.id,
          scenarioRevisionKey: context?.revisionKey?.trim() || state.scenarioRevisionKey || definition.id,
        } : {}),
        activeScreen: "home", activeView: "home", activeMenuPath: ["Home"],
        studentFieldStates: [], attemptEvents: [], actionHistory: [],
        evidenceStats: createScenarioEvidenceStats(), answer: { ...emptyAnswer },
        diagnosticsRunning: false, diagnosticsMode: null,
        specialTestRunning: false, specialTestRun: null,
        selfCalibrationRuns: {
          monitor1: { running: false, elapsedSeconds: 0 },
          monitor2: { running: false, elapsedSeconds: 0 },
        },
        calibrationParametersDisabled: { monitor1: false, monitor2: false },
        identShutdownLatched: false,
        data,
        configDraft: structuredClone(data),
        configDirty: false, draftPowerIntent: {},
        needBackup: false,
        configurationBackup: state.configurationBackup,
        scenario: { active: true, definition, startedAt },
        scenarioDraft: cloneDme1119aScenarioDefinition(definition),
        scenarioStage: "pmdt",
        scenarioHardwareSelection: [],
        scenarioHardwareInspected: [],
        scenarioHardwareReasoning: "",
        scenarioHardwareDispositionConfirmed: false,
        scenarioDiagnosticState: { run: null, completed: false, subsystem: null, result: null },
        scenarioParametersOpen: false,
        measuredDecoderResults: baselineMeasuredDecoderResults(data, formatDmeTimestamp(now())),
        diagnosticsRunState: null,
        diagnosticsOutcome: null,
        lastCommand: `${mode === "student" ? "Review scenario started" : "Scenario Apply"}: ${definition.name}`,
      });
      return true;
    };

    return {
      ...initialState(formatDmeTimestamp(now())),

      initializeSession: (initialization) => {
        identTrippedTxs.clear();
        latchedAlarms.clear();
        // The fresh summary starts accumulating from the next tick; drop
        // the clock baseline so the first post-init delta is not measured
        // from a tick of the previous session (same pattern as
        // resetOperationalSummary).
        lastClockMs = null;
        const fresh = initialState(formatDmeTimestamp(now()));
        set({
          ...fresh,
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

      replaceConfig: (persistedConfig, persistedBackup = persistedConfig, parameterChangeLogs) => {
        const state = get();
        // Scenario Parameters is a session-only overlay. A profile hydrate
        // must never replace an active examiner scenario or write it back to
        // the persistent simulator configuration.
        if (state.scenario.active) return;
        const data = hydrateDme1119aData(persistedConfig);
        const backupData = hydrateDme1119aData(persistedBackup);
        data.rmsStatus.logonLevel = state.securityLevel;
        data.rmsStatus.localControlMode = data.local;
        set({
          data,
          configDraft: structuredClone(data),
          configDirty: false, draftPowerIntent: {},
          needBackup: JSON.stringify(extractDme1119aConfig(data)) !== JSON.stringify(extractDme1119aConfig(backupData)),
          configurationBackup: backupData,
          parameterChangeLogs: parameterChangeLogs ? [...parameterChangeLogs] : state.parameterChangeLogs,
          savedConfiguration: structuredClone(data),
          measuredDecoderResults: baselineMeasuredDecoderResults(data, formatDmeTimestamp(now())),
          diagnosticsRunState: null,
          diagnosticsOutcome: null,
          lastCommand: "User configuration loaded",
        });
      },

      setMode: (mode) => set({ mode }),

      setConfigPanelOpen: (configPanelOpen) => set({ configPanelOpen }),

      setScenarioParametersOpen: (scenarioParametersOpen) => {
        const state = get();
        if (scenarioParametersOpen && !state.scenarioAuthoringEnabled) return;
        set({ scenarioParametersOpen });
      },

      setScenarioAuthoringEnabled: (scenarioAuthoringEnabled) => set({
        scenarioAuthoringEnabled,
        ...(scenarioAuthoringEnabled ? {} : { scenarioParametersOpen: false }),
      }),

      replaceScenarioDraft: (definition) => set({
        scenarioDraft: cloneDme1119aScenarioDefinition(definition),
      }),

      applyScenario: () => {
        const state = get();
        // Local mode is deliberately NOT a precondition: the scenario
        // definition carries its own start policy (startLocal) and applying
        // it is what sets the station's Local/Remote state.  Gating Apply on
        // the current Local state made a loaded preset silently do nothing
        // in Remote mode (Stage 5 QA, 22/11/2026).  Every remaining refusal
        // names its reason in lastCommand instead of returning in silence.
        if (!state.scenarioAuthoringEnabled) {
          set({ lastCommand: "Scenario Apply refused: scenario authoring is not enabled for this session." });
          return false;
        }
        if (state.loginDialogOpen) {
          set({ lastCommand: "Scenario Apply refused: complete PMDT logon first." });
          return false;
        }
        if (state.securityLevel < 3) {
          set({ lastCommand: "Scenario Apply refused: Security Level 3 or higher is required." });
          return false;
        }
        return applyScenarioDefinition(state.scenarioDraft);
      },

      startReviewScenario: (definition, context) => applyScenarioDefinition(definition, "student", context),

      setScenarioStage: (stage) => {
        const state = get();
        if (!state.scenario.active || !state.scenario.definition?.diagnosis) return;
        if (stage !== "pmdt" && !hasRequiredDmeDiagnostics(state.scenario.definition.diagnosis, dmeAcceptedActionControlIds(state.actionHistory))) return;
        const before = dmeEvidenceSnapshot(state);
        set({ scenarioStage: stage });
        recordAction({ kind: "control", controlId: `scenario-stage-${stage}`, label: stage === "hardware" ? "Continue to hardware identification" : `Scenario stage: ${stage}`, accepted: true, before });
      },

      toggleScenarioHardware: (occurrenceKey) => {
        const state = get();
        if (!state.scenario.active || !state.scenario.definition?.diagnosis) return;
        const before = dmeEvidenceSnapshot(state);
        const selected = state.scenarioHardwareSelection.includes(occurrenceKey);
        set({ scenarioHardwareSelection: selected ? state.scenarioHardwareSelection.filter((key) => key !== occurrenceKey) : [...state.scenarioHardwareSelection, occurrenceKey] });
        recordAction({ kind: "control", controlId: `hardware-occurrence-${occurrenceKey}`, label: selected ? "Unselect hardware occurrence" : "Select hardware occurrence", input: { occurrenceKey, selected: !selected }, accepted: true, before });
      },

      inspectScenarioHardware: (occurrenceKey) => {
        const state = get();
        if (!state.scenario.active || !state.scenario.definition?.diagnosis || state.scenarioHardwareInspected.includes(occurrenceKey)) return;
        set({ scenarioHardwareInspected: [...state.scenarioHardwareInspected, occurrenceKey] });
      },

      setScenarioHardwareReasoning: (reasoning) => set({ scenarioHardwareReasoning: reasoning }),

      confirmScenarioSoftwareResolution: () => {
        const state = get();
        if (state.scenario.definition?.diagnosis?.disposition !== "software-adjustment") return;
        const before = dmeEvidenceSnapshot(state);
        set({ scenarioHardwareDispositionConfirmed: true });
        recordAction({ kind: "control", controlId: "hardware-no-replacement", label: "Confirm no hardware replacement", accepted: true, before });
      },

      restoreScenario: () => {
        const state = get();
        if (!state.scenario.active || !state.scenario.definition) return false;
        if (!applyScenarioDefinition(state.scenario.definition)) return false;
        set({ lastCommand: `Scenario Restore: ${state.scenario.definition.name}` });
        return true;
      },

      endScenario: () => {
        const state = get();
        if (!state.scenario.active) return false;
        const data = defaultConfigForSession(state, "tx1");
        data.rmsStatus.logonLevel = state.securityLevel;
        set({
          data,
          configDraft: structuredClone(data),
          configDirty: false, draftPowerIntent: {},
          needBackup: false,
          diagnosticsRunning: false, diagnosticsMode: null, diagnosticsRunState: null,
          faultHistory: [],
          scenario: { active: false, definition: null, startedAt: null },
          scenarioDraft: createDefaultDme1119aScenarioDefinition(),
          scenarioStage: "pmdt",
          scenarioHardwareSelection: [],
          scenarioHardwareInspected: [],
          scenarioHardwareReasoning: "",
          scenarioHardwareDispositionConfirmed: false,
          scenarioDiagnosticState: { run: null, completed: false, subsystem: null, result: null },
          scenarioParametersOpen: false,
          measuredDecoderResults: baselineMeasuredDecoderResults(data, formatDmeTimestamp(now())),
          diagnosticsOutcome: null,
          lastCommand: "Scenario End - Restore TST",
        });
        return true;
      },

      setAboutDialogOpen: (aboutDialogOpen) => set({ aboutDialogOpen }),

      setPasswordDialogOpen: (passwordDialogOpen) => set({ passwordDialogOpen }),

      openLogin: () => set({
        loginDialogOpen: true,
        passwordDialogOpen: false,
        authenticatedUserId: null,
        securityLevel: 0,
        loginError: null,
      }),

      login: (userId, password) => {
        const currentTime = now().getTime();
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        if (state.loginBlockedUntil !== null && currentTime < state.loginBlockedUntil) {
          const remainingMinutes = Math.max(1, Math.ceil((state.loginBlockedUntil - currentTime) / 60000));
          set({ loginError: `Logon blocked. Try again in ${remainingMinutes} minute(s).` });
          recordAction({ kind: "authentication", controlId: "pmdt-login", label: "PMDT login", input: { userId: userId.trim() }, accepted: false, reason: "Logon is temporarily blocked.", before });
          return false;
        }
        const blockExpired = state.loginBlockedUntil !== null && currentTime >= state.loginBlockedUntil;
        const attemptsBeforeLogin = blockExpired ? 0 : state.failedLoginAttempts;
        if (blockExpired) {
          set({ failedLoginAttempts: attemptsBeforeLogin, loginBlockedUntil: null });
        }
        const identity = state.data.securityAccounts.find(
          (item) => item.userId === userId.trim() && item.password === password,
        );
        if (!identity) {
          const failedAttempts = attemptsBeforeLogin + 1;
          const blockedUntil = failedAttempts >= 3 ? currentTime + 5 * 60 * 1000 : null;
          set({
            loginError: blockedUntil === null
              ? "Invalid User ID or Password."
              : "Logon blocked for 5 minutes after 3 failed attempts.",
            failedLoginAttempts: failedAttempts,
            loginBlockedUntil: blockedUntil,
          });
          recordAction({ kind: "authentication", controlId: "pmdt-login", label: "PMDT login", input: { userId: userId.trim() }, accepted: false, reason: "Invalid User ID or Password.", before });
          return false;
        }
        const data = setLogonLevel(state.data, identity.securityLevel);
        const configDraft = setLogonLevel(state.configDraft, identity.securityLevel);
        const securityViewIsUnavailable = state.activeView === "rms-config-security-codes"
          && identity.securityLevel < 4;
        set({
          loginDialogOpen: false,
          authenticatedUserId: identity.userId,
          securityLevel: identity.securityLevel,
          loginError: null,
          failedLoginAttempts: 0,
          loginBlockedUntil: null,
          lastActivityAt: currentTime,
          data,
          configDraft,
          ...(securityViewIsUnavailable
            ? {
              activeView: "rms-config-general" as const,
              activeMenuPath: ["RMS", "Configuration", "General"],
            }
            : {}),
        });
        recordAction({ kind: "authentication", controlId: "pmdt-login", label: "PMDT login", input: { userId: identity.userId, securityLevel: identity.securityLevel }, accepted: true, before });
        return true;
      },

      logout: () => {
        const state = get();
        if (state.authenticatedUserId !== null) appendCommandActivity("RMS Logoff");
        const data = setLogonLevel(state.data, 0);
        set({
          loginDialogOpen: true,
          authenticatedUserId: null,
          securityLevel: 0,
          loginError: null,
          passwordDialogOpen: false,
          lastActivityAt: null,
          configPanelOpen: false,
          scenarioParametersOpen: false,
          scenarioAuthoringEnabled: false,
          scenarioDraft: createDefaultDme1119aScenarioDefinition(),
          calibrationParametersDisabled: { monitor1: false, monitor2: false },
          diagnosticsRunning: false, diagnosticsMode: null, diagnosticsRunState: null,
          faultHistory: [],
          scenario: { active: false, definition: null, startedAt: null },
          aboutDialogOpen: false,
          data,
          configDraft: structuredClone(data),
          configDirty: false, draftPowerIntent: {},
        });
      },

      changePassword: (currentPassword, nextPassword, confirmation) => {
        const state = get();
        if (state.loginDialogOpen || state.authenticatedUserId === null || state.securityLevel < 1 || !state.data.local) {
          return false;
        }
        if (currentPassword !== (state.data.securityAccounts.find((account) => account.userId === state.authenticatedUserId)?.password ?? "")) {
          set({ loginError: "Current password is invalid." });
          return false;
        }
        if (nextPassword.length < 4 || nextPassword.length > 32 || nextPassword !== confirmation) {
          set({ loginError: "New password must match and contain 4-32 characters." });
          return false;
        }
        const update = (source: DmePmdtData): DmePmdtData => {
          const next = structuredClone(source);
          const account = next.securityAccounts.find((item) => item.userId === state.authenticatedUserId);
          if (account) account.password = nextPassword;
          return next;
        };
        const data = update(state.data);
        const configDraft = update(state.configDraft);
        set({
          data,
          configDraft,
          configDirty: JSON.stringify(configDraft) !== JSON.stringify(data),
          needBackup: true,
          passwordDialogOpen: false,
          loginError: null,
          lastCommand: "Change Password",
        });
        return true;
      },

      updateSecurityAccount: (index, changes) => {
        const state = get();
        if (state.loginDialogOpen || state.securityLevel < 4 || !state.data.local) return false;
        const configDraft = structuredClone(state.configDraft);
        const account = configDraft.securityAccounts[index];
        if (!account) return false;
        const nextLevel = changes.securityLevel;
        if (nextLevel !== undefined && ![1, 2, 3, 4].includes(nextLevel)) return false;
        Object.assign(account, changes);
        configDraft.securityAccounts[index] = account;
        set({
          configDraft,
          configDirty: JSON.stringify(configDraft) !== JSON.stringify(state.data),
        });
        return true;
      },

      addSecurityAccount: () => {
        const state = get();
        if (state.loginDialogOpen || state.securityLevel < 4 || !state.data.local) return false;
        const configDraft = structuredClone(state.configDraft);
        configDraft.securityAccounts.push({ userId: "", password: "", securityLevel: 1 });
        set({ configDraft, configDirty: true });
        return true;
      },

      removeSecurityAccount: (index) => {
        const state = get();
        if (state.loginDialogOpen || state.securityLevel < 4 || !state.data.local) return false;
        const configDraft = structuredClone(state.configDraft);
        if (!configDraft.securityAccounts[index]) return false;
        configDraft.securityAccounts[index] = { userId: "", password: "", securityLevel: 1 };
        set({ configDraft, configDirty: JSON.stringify(configDraft) !== JSON.stringify(state.data) });
        return true;
      },

      recordActivity: () => {
        const state = get();
        if (state.loginDialogOpen || state.authenticatedUserId === null || state.data.local) return;
        const currentTime = now().getTime();
        if (state.lastActivityAt !== null && currentTime - state.lastActivityAt >= 15 * 60 * 1000) {
          get().logout();
          return;
        }
        set({ lastActivityAt: currentTime });
      },

      checkActivity: () => {
        const state = get();
        if (state.loginDialogOpen || state.authenticatedUserId === null || state.data.local || state.lastActivityAt === null) return;
        if (now().getTime() - state.lastActivityAt >= 15 * 60 * 1000) get().logout();
      },

      setLocalMode: (enabled) => {
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        if (state.securityLevel < 3 || state.loginDialogOpen) {
          recordAction({ kind: "control", controlId: enabled ? "local-on" : "local-off", label: enabled ? "Local Mode" : "Remote Mode", accepted: false, reason: "Security level or login state does not allow this command.", before });
          return false;
        }
        let data = structuredClone(state.data);
        data.local = enabled;
        data.rmsStatus.localControlMode = enabled;
        if (!enabled) {
          data.monitors.integral.bypass = false;
          data.monitors.standby.bypass = false;
        }
        data = recomputeDmeDerivedData(data);
        // Examiner scenarios intentionally let the trainee choose the
        // recovery sequence (for example, manual changeover before releasing
        // the standby bypass). Automatic transfer remains the normal PMDT
        // behavior outside a scenario, but must not immediately undo a
        // scenario's explicit TX selection because the injected fault is
        // still present on the standby path.
        const observedData = data;
        const automaticTransfer = !enabled && !state.scenario.active ? applyAutomaticDmeTransfer(data) : null;
        data = automaticTransfer?.data ?? data;
        let configDraft = structuredClone(state.configDraft);
        configDraft.local = enabled;
        configDraft.rmsStatus.localControlMode = enabled;
        if (!enabled) {
          configDraft.monitors.integral.bypass = false;
          configDraft.monitors.standby.bypass = false;
        }
        configDraft = recomputeDmeDerivedData(configDraft);
        if (automaticTransfer?.action) configDraft = copyDmeTransmitterRoute(data, configDraft);
        if (automaticTransfer?.action) commitAlarmedStateBeforeTransfer(observedData, [data, configDraft]);
        syncMaintenanceAlert(data);
        syncMaintenanceAlert(configDraft);
        set({
          data,
          configDraft,
          // Changing Local/Remote is an operational command. Do not hide a
          // separate configuration draft that was edited before Local was
          // toggled; it must remain available for Apply (F7) after Local is
          // enabled again.
          configDirty: JSON.stringify(configDraft) !== JSON.stringify(data),
          lastCommand: automaticTransfer?.action === "transfer" && automaticTransfer.target
            ? `Automatic monitor transfer to ${automaticTransfer.target.toUpperCase()}`
            : automaticTransfer?.action === "shutdown"
              ? "Automatic monitor shutdown: both transmitters off"
              : enabled ? "Local Mode" : "Remote Mode",
        });
        recordAction({ kind: "control", controlId: enabled ? "local-on" : "local-off", label: enabled ? "Local Mode" : "Remote Mode", accepted: true, before });
        if (automaticTransfer?.action) {
          recordAction({ actor: "system", kind: "system", controlId: "automatic-monitor-transfer", label: automaticTransfer.action === "transfer" && automaticTransfer.target ? `Automatic monitor transfer to ${automaticTransfer.target.toUpperCase()}` : "Automatic monitor shutdown", accepted: true, reason: "PMDT automatic protection response.", before });
        }
        return true;
      },

      setLcuPage: (page) => {
        const { data } = get();
        if (!data.connected || !Number.isFinite(page)) return;
        const { count } = dmeLcuScreen(data, 0);
        set({ lcuPage: ((Math.trunc(page) % count) + count) % count });
      },

      setLcuLampTest: (held) => {
        if (!held || get().data.connected) set({ lcuLampTest: held });
      },

      setLcuVolume: (percent) => {
        if (get().data.connected && Number.isFinite(percent)) {
          set({ lcuVolume: Math.max(0, Math.min(100, percent)) });
        }
      },

      lcuCommand: (command, tx) => {
        // The diagram timer may have been suspended. Check while still in
        // Remote, then read fresh state so switching Local cannot undo logoff.
        if (command === "local") get().checkActivity();
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        const isRouting = command === "main" || command === "antenna" || command === "load" || command === "off";
        const bypass = command === "integral-bypass" ? "integral" : command === "standby-bypass" ? "standby" : null;
        const enabled = !state.data.local;
        const label = `LCU ${command === "local" ? (enabled ? "Local" : "Remote") : command.toUpperCase()}${tx === undefined ? "" : ` TX${tx}`}`;
        const record = (accepted: boolean, reason?: string) => {
          recordAction({
            kind: "control",
            controlId: `lcu-${command}${tx === undefined ? "" : `-${tx}`}`,
            menuPath: ["Hardware", "LCU"],
            commandUserName: "Local User",
            label,
            input: { command, ...(tx === undefined ? {} : { tx }) },
            accepted,
            reason,
            before,
          });
          return accepted;
        };
        if (!state.data.connected) return record(false, "LCU power is off.");
        if ((isRouting || bypass) && !state.data.local) return record(false, "Local control is required.");
        if (bypass === "standby" && (state.data.rmsConfigStation.transmitterConfig !== "Dual Transmitters"
          || state.data.rmsConfigStation.monitorConfig === "Single Monitor"
          || !state.data.rmsConfigStation.hotStandby)) {
          return record(false, "The standby monitor path is unavailable.");
        }
        if (command === "silence") {
          set({ lcuSilencedKeys: dmeLcuAlarmKeys(state.data, state.lcuMonitors), lastCommand: label });
          return record(true);
        }

        const result = isRouting ? dmeLcuRoute(state.data, command, tx) : null;
        if (result && "reason" in result) return record(false, result.reason);
        const route = result?.route;
        if (route && command === "off") {
          const offTx = tx === 2 ? "tx2" : "tx1";
          if (identTrippedTxs.has(offTx)) identTrippedTxs.set(offTx, "operator-off");
        }
        const bypassEnabled = bypass ? !state.data.monitors[bypass].bypass : false;
        const releasingLocal = command === "local" && !enabled;
        const reset = command === "reset";
        const update = (source: DmePmdtData) => {
          const data = structuredClone(source);
          if (route) {
            const { transmitterOn, ...relays } = route;
            Object.assign(data.monitorTransmitterStatus, relays);
            Object.assign(data.monitorTransmitterStatus.transmitterOn, transmitterOn);
          }
          if (command === "local" || reset) {
            data.local = !reset && enabled;
            data.rmsStatus.localControlMode = data.local;
            if (!data.local) {
              data.monitors.integral.bypass = false;
              data.monitors.standby.bypass = false;
            }
          }
          if (bypass) data.monitors[bypass].bypass = bypassEnabled;
          if (reset) {
            // Boot volatile controls, not a saved configuration or a guessed RF state.
            data.monitorTrigger = { monitor1: "Integral Delay", monitor2: "Integral Delay" };
            data.identMode = "normal";
          }
          return recomputeDmeDerivedData(data);
        };

        const observed = update(state.data);
        let configDraft = update(state.configDraft);
        const automatic = (releasingLocal || (bypass && !bypassEnabled) || reset)
          && !state.scenario.active && !observed.rmsStatus.interlocked
          ? applyAutomaticDmeTransfer(observed)
          : null;
        // Apply protection to the recomputed live route, not the requested
        // power writes or the unapplied PMDT draft. Never publish an unsafe start.
        const routed = automatic?.data ?? observed;
        const data = enforceDmeIdentShutdown(routed, identTrippedTxs);
        const identShutdown = data !== routed;
        const protectionLabel = automatic?.action === "transfer" && automatic.target
          ? `Automatic monitor transfer to ${automatic.target.toUpperCase()}`
          : automatic?.action === "shutdown" ? "Automatic monitor shutdown" : null;
        if (identShutdown || protectionLabel) configDraft = copyDmeTransmitterRoute(data, configDraft);
        if (protectionLabel) {
          commitAlarmedStateBeforeTransfer(observed, [data, configDraft]);
        }
        if (route) explicitNonMonitorRoutes.add(data);
        if (reset) lcuAlarmStarts.clear();
        // Keep recorded calibration measurements and examiner diagnostic evidence.
        const resetRuntime: Partial<DmePmdtStoreState> = reset ? {
          lcuPage: 0,
          lcuLampTest: false,
          lcuSilencedKeys: [],
          selfCalibrationRuns: {
            monitor1: { running: false, elapsedSeconds: 0 },
            monitor2: { running: false, elapsedSeconds: 0 },
          },
          calibrationParametersDisabled: { monitor1: false, monitor2: false },
          specialTestRunning: false,
          specialTestRun: null,
          diagnosticsRunning: false,
          diagnosticsMode: null,
          diagnosticsRunState: null,
          diagnosticsOutcome: null,
        } : {};
        set({
          data, configDraft, ...resetRuntime,
          identShutdownLatched: identTrippedTxs.size > 0,
          lastCommand: identShutdown ? "Ident Shutdown on Loss" : protectionLabel ?? label,
        });
        record(true);
        if (protectionLabel) {
          recordAction({
            actor: "system", kind: "system", controlId: "automatic-monitor-transfer",
            label: protectionLabel, accepted: true, reason: "Automatic monitor protection response.", before,
          });
        }
        return true;
      },

      refreshClock: () => {
        const state = get();
        const currentMs = now().getTime();
        const deltaSeconds = lastClockMs === null
          ? 0
          : Math.min(Math.max((currentMs - lastClockMs) / 1000, 0), 3600);
        lastClockMs = currentMs;
        // Operational Summary (manual §3.6.7.3.1) accumulates from the same
        // 1 s clock tick, using the state that held during the interval.
        // The summary period must latch THIS tick's clock time, not
        // data.timestamp: a session init / config hydrate can swap in data
        // whose timestamp is still the seeded default ("08/09/26 09:10:05"),
        // which used to become the summary's Start Time verbatim.
        const timestamp = formatDmeTimestamp(now());
        const operationalSummary = deltaSeconds > 0
          ? accumulateDmeOperationalSummary(state.operationalSummary, { ...state.data, timestamp }, deltaSeconds)
          : state.operationalSummary;
        // Stage 2 maintenance lifecycles advance on the same tick.
        const lifecycle = advanceStage2Lifecycles(state, deltaSeconds, timestamp);
        let baseData = lifecycle?.data ?? state.data;
        let baseDraft = lifecycle?.configDraft ?? state.configDraft;
        const partial = lifecycle?.partial ?? {};
        const candidate = sampleProtection(baseData, currentMs) ? applyAutomaticDmeTransfer(baseData, false) : null;
        const automatic = candidate?.action && state.scenario.active
          && dmeTransferCompletesDrill(state.scenario.definition, baseData, candidate.data) ? null : candidate;
        if (automatic?.action) {
          baseData = automatic.data;
          baseDraft = copyDmeTransmitterRoute(baseData, baseDraft);
          partial.lastCommand = automatic.target ? `Automatic monitor transfer to ${automatic.target.toUpperCase()}` : "Automatic monitor shutdown";
        }
        const recordCompletion = () => {
          const outcome = partial.diagnosticsOutcome;
          if (outcome && state.scenario.active) {
            recordAction({ kind: "control", controlId: `diagnostics-run-${outcome.mode}`,
              label: `Completed ${outcome.mode} diagnostics`, accepted: true,
              input: { mode: outcome.mode, timedCompletion: true, durationSeconds: DME_DIAGNOSTIC_DURATIONS_SECONDS[outcome.mode] },
              before: dmeEvidenceSnapshot(state) });
          }
        };
        if (!automatic?.action && baseData.timestamp === timestamp && baseDraft.timestamp === timestamp) {
          if (operationalSummary !== state.operationalSummary) partial.operationalSummary = operationalSummary;
          if (lifecycle || operationalSummary !== state.operationalSummary) {
            set({
              ...partial,
              ...(lifecycle?.data ? { data: lifecycle.data, configDraft: lifecycle.configDraft } : {}),
            });
            recordCompletion();
          }
          return;
        }
        const data = structuredClone(baseData);
        const configDraft = structuredClone(baseDraft);
        data.timestamp = timestamp;
        configDraft.timestamp = timestamp;
        set({ data, configDraft, operationalSummary, ...partial });
        if (automatic?.action) recordAction({ actor: "system", kind: "system", controlId: "automatic-monitor-transfer",
          label: partial.lastCommand!, accepted: true, reason: "PMDT automatic protection response.", before: dmeEvidenceSnapshot(state) });
        recordCompletion();
      },

      setParameterValue: (fieldId, value) => {
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        if (state.securityLevel < 3 || state.loginDialogOpen || !state.data.local) {
          recordAction({ kind: "configuration", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: false, reason: "Local mode, login or security requirement is not satisfied.", before });
          return;
        }
        if (
          state.scenario.active
          && !isLiveDmeOperationalField(fieldId)
          && !isDme1119aScenarioStudentEditable(state.scenario.definition, fieldId)
        ) {
          recordAction({ kind: "configuration", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: false, reason: "Scenario recovery controls only.", before });
          return;
        }
        if (
          fieldId.startsWith("monitorTransmitterStatus.transmitterOn.")
          && value === false
          && state.configDraft.rmsConfigStation.transmitterConfig === "Dual Transmitters"
          && state.configDraft.rmsConfigStation.hotStandby
        ) {
          // The dual 1119A normal state keeps both RTCs powered. Use the
          // Transmitters >> Commands menu for an explicit maintenance Off.
          recordAction({ kind: "control", controlId: fieldId, label: `Set ${fieldId}`, input: { fieldId, value: String(value) }, accepted: false, reason: "Hot-standby transmitter power is controlled from the Commands menu.", before });
          return;
        }
        let nextDraft = setDmeParameterValue(state.configDraft, fieldId, value);
        const monitorRoutingMatch = fieldId.match(/^monitorConfigGeneral\.(\d+)\.(integralPrimary|integralSecondary|standbyPrimary|standbySecondary)$/);
        if (monitorRoutingMatch && value === true) {
          const row = nextDraft.monitorConfigGeneral[Number(monitorRoutingMatch[1])];
          if (row) {
            // Radio behaviour is per monitor path (Stage 4 G12): selecting
            // Primary on one path clears only that path's Secondary.
            const field = monitorRoutingMatch[2] as "integralPrimary" | "integralSecondary" | "standbyPrimary" | "standbySecondary";
            if (field === "integralPrimary") row.integralSecondary = false;
            else if (field === "integralSecondary") row.integralPrimary = false;
            else if (field === "standbyPrimary") row.standbySecondary = false;
            else row.standbyPrimary = false;
            row[field] = true;
          }
        }
        if (fieldId === "rmsConfigStation.transmitterConfig") {
          const selectedId: DmeTransmitterId = nextDraft.monitorTransmitterStatus.mainSelect === 2 ? "tx2" : "tx1";
          const otherId: DmeTransmitterId = selectedId === "tx1" ? "tx2" : "tx1";
          if (value === "Dual Transmitters") {
            // Returning to the normal 1119A dual installation restores the
            // selected Main/Antenna transmitter and keeps the other TX on
            // the dummy Load.
            nextDraft = routeTransmitter(nextDraft, selectedId, "antenna");
          } else if (value === "Single Transmitter") {
            // A single-transmitter configuration must not leave the second
            // RTC powered or shown as a second on-air path.
            setTransmitterState(nextDraft, selectedId, "antenna");
            setTransmitterState(nextDraft, otherId, "off");
            nextDraft.monitorTransmitterStatus.transmitterOn[selectedId] = true;
            nextDraft.monitorTransmitterStatus.transmitterOn[otherId] = false;
            nextDraft.monitorTransmitterStatus.mainSelect = selectedId === "tx1" ? 1 : 2;
            nextDraft.monitorTransmitterStatus.antennaSelect = nextDraft.monitorTransmitterStatus.mainSelect;
          }
        }
        if ((fieldId === "monitorTransmitterStatus.mainSelect" || fieldId === "monitorTransmitterStatus.antennaSelect") && (value === 1 || value === 2)) {
          nextDraft = routeTransmitter(nextDraft, value === 1 ? "tx1" : "tx2", "antenna");
        }
        nextDraft = recomputeDmeDerivedData(nextDraft);
        const powerTx = fieldId === "monitorTransmitterStatus.transmitterOn.tx1" ? "tx1"
          : fieldId === "monitorTransmitterStatus.transmitterOn.tx2" ? "tx2" : null;
        const selectsRoute = fieldId === "rmsConfigStation.transmitterConfig"
          || fieldId === "monitorTransmitterStatus.mainSelect" || fieldId === "monitorTransmitterStatus.antennaSelect";
        const draftPowerIntent = powerTx && typeof value === "boolean" ? { ...state.draftPowerIntent, [powerTx]: value }
          : selectsRoute ? {} : state.draftPowerIntent;
        set({
          draftPowerIntent,
          configDraft: nextDraft,
          configDirty: JSON.stringify(nextDraft) !== JSON.stringify(state.data),
        });
        const stagedFields = collectChangedConfigFields(
          extractDme1119aConfig(state.configDraft),
          extractDme1119aConfig(nextDraft),
        );
        recordAction({
          kind: "configuration",
          controlId: fieldId,
          label: `Stage ${fieldId}`,
          input: { fieldId, value: String(value) },
          accepted: true,
          before,
          parameterChanges: dmeParameterChanges(state.configDraft, nextDraft, stagedFields, "draft"),
        });
      },

      applyConfigChanges: () => {
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        if (!state.configDirty || state.securityLevel < 3 || state.loginDialogOpen || !state.data.local) {
          recordAction({ kind: "configuration", controlId: "config-apply", label: "Configuration Apply", accepted: false, reason: "PMDT is not ready to Apply the draft.", before });
          return false;
        }
        if (state.scenario.active) {
          const protectedChanges = getDme1119aScenarioProtectedFieldChanges(state.scenario.definition!, state.configDraft);
          if (protectedChanges.length > 0) {
            set({ lastCommand: `Scenario protected field blocked: ${protectedChanges[0].label}` });
            recordAction({ kind: "configuration", controlId: "config-apply", label: "Configuration Apply", accepted: false, reason: `Protected field: ${protectedChanges[0].label}.`, before });
            return false;
          }
        }
        const validationError = validateDmeConfiguration(state.configDraft);
        if (validationError) {
          set({ lastCommand: `Configuration validation failed: ${validationError}` });
          recordAction({ kind: "configuration", controlId: "config-apply", label: "Configuration Apply", accepted: false, reason: validationError, before });
          return false;
        }
        // §6.2.8: a primary monitor alarm requests one dual hot-standby
        // transfer. If the target is also in alarm, the helper takes both
        // transmitters Off and deliberately does not retry in reverse.
        const automaticTransfer = applyAutomaticDmeTransfer(state.configDraft);
        const data = automaticTransfer.data;
        data.rmsStatus.logonLevel = state.securityLevel;
        if (automaticTransfer.action) {
          const observed = recomputeDmeDerivedData(state.configDraft);
          observed.rmsStatus.logonLevel = state.securityLevel;
          commitAlarmedStateBeforeTransfer(observed, [data]);
        }
        set({
          data,
          configDraft: structuredClone(data),
          configDirty: false, draftPowerIntent: {},
          flashWriteAtMs: now().getTime(),
          needBackup: state.scenario.active ? false : true,
          lastCommand: automaticTransfer.action === "transfer" && automaticTransfer.target
            ? `Configuration Apply: Automatic monitor transfer to ${automaticTransfer.target.toUpperCase()}`
            : automaticTransfer.action === "shutdown"
              ? "Configuration Apply: Automatic monitor shutdown: both transmitters off"
              : "Configuration Apply",
        });
        const appliedFields = collectChangedConfigFields(
          extractDme1119aConfig(state.data),
          extractDme1119aConfig(data),
        );
        recordAction({
          kind: "configuration",
          controlId: "config-apply",
          label: "Configuration Apply",
          accepted: true,
          before,
          parameterChanges: dmeParameterChanges(state.data, data, appliedFields, "apply"),
        });
        // Parameter Change log (manual §3.6.7.3.5): an Apply records the
        // fields it actually changed, not just the later Config Backup.
        const parameterChangeEntries = createParameterChangeLogEntries({
          changedFields: appliedFields,
          timeTag: data.timestamp,
          userName: state.authenticatedUserId,
          file: "RMS",
          actionLabel: "Configuration Apply",
        });
        if (parameterChangeEntries.length > 0) {
          set({
            parameterChangeLogs: prependParameterChangeLogEntries(get().parameterChangeLogs, parameterChangeEntries),
          });
        }
        if (automaticTransfer.action) {
          recordAction({ actor: "system", kind: "system", controlId: "automatic-monitor-transfer", label: automaticTransfer.action === "transfer" && automaticTransfer.target ? `Automatic monitor transfer to ${automaticTransfer.target.toUpperCase()}` : "Automatic monitor shutdown", accepted: true, reason: "PMDT automatic protection response.", before });
        }
        return true;
      },

      discardConfigChanges: () => {
        const state = get();
        set({ configDraft: structuredClone(state.data), configDirty: false, draftPowerIntent: {}, lastCommand: "Configuration Reset" });
      },

      resetConfigDraft: () => {
        const state = get();
        if (state.securityLevel < 3 || state.loginDialogOpen || !state.data.local) return false;
        set({ configDraft: structuredClone(state.data), configDirty: false, draftPowerIntent: {}, lastCommand: "Configuration Reset" });
        return true;
      },

      restoreDefaultConfig: () => {
        const state = get();
        if (state.securityLevel < 3 || state.loginDialogOpen) return false;
        if (state.scenario.active) return state.restoreScenario();
        if (!state.data.local) return false;
        const data = defaultConfigForSession(state);
        data.rmsStatus.logonLevel = state.securityLevel;
        set({
          data,
          configDraft: structuredClone(data),
          configDirty: false, draftPowerIntent: {},
          needBackup: false,
          lastCommand: "Restore Default Configuration",
        });
        return true;
      },

      backupConfig: () => {
        const state = get();
        if (state.scenario.active) return false;
        if (state.securityLevel < 3 || state.loginDialogOpen || !state.data.local || !state.needBackup) return false;
        const previousBackup = state.configurationBackup ?? state.data;
        const changedFields = collectChangedConfigFields(
          extractDme1119aConfig(previousBackup),
          extractDme1119aConfig(state.data),
        );
        const nextLogs = createParameterChangeLogEntries({
          changedFields,
          timeTag: state.data.timestamp,
          userName: state.authenticatedUserId,
          file: "RMS",
          actionLabel: "RMS Configuration Backup",
        });
        set({
          configurationBackup: structuredClone(state.data),
          parameterChangeLogs: prependParameterChangeLogEntries(state.parameterChangeLogs, nextLogs),
          needBackup: false,
          flashWriteAtMs: now().getTime(),
          lastCommand: "RMS Config Backup",
        });
        return true;
      },

      saveConfig: () => {
        const state = get();
        if (state.scenario.active) return false;
        if (state.securityLevel < 1 || state.loginDialogOpen) return false;
        set({ savedConfiguration: structuredClone(state.data), flashWriteAtMs: now().getTime(), lastCommand: "System Configuration Save" });
        return true;
      },

      loadConfig: () => {
        const state = get();
        if (state.scenario.active) return false;
        if (state.securityLevel < 3 || state.loginDialogOpen || !state.data.local || !state.savedConfiguration) return false;
        const data = restoreConfigForSession(state.savedConfiguration, state);
        set({ data, configDraft: structuredClone(data), configDirty: false, draftPowerIntent: {}, needBackup: true, flashWriteAtMs: now().getTime(), lastCommand: "System Configuration Load" });
        return true;
      },

      restoreConfig: () => {
        const state = get();
        if (state.scenario.active) return false;
        if (state.securityLevel < 3 || state.loginDialogOpen || !state.data.local) return false;
        const source = state.configurationBackup ?? cloneDefaultDmePmdtData();
        const data = restoreConfigForSession(source, state);
        set({ data, configDraft: structuredClone(data), configDirty: false, draftPowerIntent: {}, needBackup: false, flashWriteAtMs: now().getTime(), lastCommand: "RMS Config Restore" });
        return true;
      },

      resetParameters: () => {
        const state = get();
        if (state.securityLevel >= 3 && state.data.local) {
          state.restoreDefaultConfig();
        }
      },

      setTransmitterMode: (transmitterId, mode) => {
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        const requiresLocal = mode !== "antenna";
        if (state.securityLevel < 2 || state.loginDialogOpen || (requiresLocal && !state.data.local)) {
          recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: `TX${transmitterId === "tx1" ? "1" : "2"} ${mode}`, accepted: false, reason: "Security level, login or Local requirement is not satisfied.", before });
          return false;
        }
        if (transmitterId === "tx2" && state.data.rmsConfigStation.transmitterConfig === "Single Transmitter") {
          recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: `TX2 ${mode}`, accepted: false, reason: "TX2 is unavailable in Single Transmitter mode.", before });
          return false;
        }
        const data = routeTransmitter(state.data, transmitterId, mode);
        const configDraft = routeTransmitter(state.configDraft, transmitterId, mode);
        set({
          data,
          configDraft,
          lastCommand: `TX${transmitterId === "tx1" ? "1" : "2"} ${mode}`,
        });
        recordAction({ kind: "control", controlId: `transmitter-${transmitterId}-${mode}`, label: `TX${transmitterId === "tx1" ? "1" : "2"} ${mode}`, input: { transmitterId, mode }, accepted: true, before });
        return true;
      },

      setMonitorBypass: (monitor, enabled) => {
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        if (state.securityLevel < 2 || state.loginDialogOpen || !state.data.local) {
          recordAction({ kind: "control", controlId: `${monitor}-monitor-bypass`, label: `${monitor === "integral" ? "Integral" : "Standby"} Monitor Bypass ${enabled ? "On" : "Off"}`, accepted: false, reason: "Security level, login or Local requirement is not satisfied.", before });
          return false;
        }
        let data = structuredClone(state.data);
        data.monitors[monitor].bypass = enabled;
        data = recomputeDmeDerivedData(data);
        const observedData = data;
        const automaticTransfer = !enabled && !state.scenario.active ? applyAutomaticDmeTransfer(data) : null;
        data = automaticTransfer?.data ?? data;
        let configDraft = structuredClone(state.configDraft);
        configDraft.monitors[monitor].bypass = enabled;
        configDraft = recomputeDmeDerivedData(configDraft);
        if (automaticTransfer?.action) configDraft = copyDmeTransmitterRoute(data, configDraft);
        if (automaticTransfer?.action) commitAlarmedStateBeforeTransfer(observedData, [data, configDraft]);
        set({
          data,
          configDraft,
          lastCommand: automaticTransfer?.action === "transfer" && automaticTransfer.target
            ? `Automatic monitor transfer to ${automaticTransfer.target.toUpperCase()}`
            : automaticTransfer?.action === "shutdown"
              ? "Automatic monitor shutdown: both transmitters off"
              : `${monitor === "integral" ? "Integral" : "Standby"} Monitor Bypass ${enabled ? "On" : "Off"}`,
        });
        recordAction({ kind: "control", controlId: `${monitor}-monitor-bypass`, label: `${monitor === "integral" ? "Integral" : "Standby"} Monitor Bypass ${enabled ? "On" : "Off"}`, input: { monitor, enabled }, accepted: true, before });
        if (automaticTransfer?.action) {
          recordAction({ actor: "system", kind: "system", controlId: "automatic-monitor-transfer", label: automaticTransfer.action === "transfer" && automaticTransfer.target ? `Automatic monitor transfer to ${automaticTransfer.target.toUpperCase()}` : "Automatic monitor shutdown", accepted: true, reason: "PMDT automatic protection response.", before });
        }
        return true;
      },

      setDelayMode: (transmitterId, mode) => {
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        if (state.securityLevel < 2 || state.loginDialogOpen || !state.data.local) {
          recordAction({ kind: "control", controlId: `delay-${transmitterId}`, label: `TX${transmitterId === "tx1" ? "1" : "2"} Delay ${mode}`, accepted: false, reason: "Security level, login or Local requirement is not satisfied.", before });
          return false;
        }
        const data = structuredClone(state.data);
        const rtcKey = transmitterId === "tx1" ? "rtc1" : "rtc2";
        data.delayControl[rtcKey].fixed = mode === "fixed";
        data.txStatus.maintenanceAlert[transmitterId] = mode === "fixed";
        const configDraft = structuredClone(state.configDraft);
        configDraft.delayControl[rtcKey].fixed = mode === "fixed";
        configDraft.txStatus.maintenanceAlert[transmitterId] = mode === "fixed";
        syncMaintenanceAlert(data);
        syncMaintenanceAlert(configDraft);
        set({ data, configDraft, lastCommand: `TX${transmitterId === "tx1" ? "1" : "2"} Delay ${mode}` });
        recordAction({ kind: "control", controlId: `delay-${transmitterId}`, label: `TX${transmitterId === "tx1" ? "1" : "2"} Delay ${mode}`, input: { transmitterId, mode }, accepted: true, before });
        return true;
      },

      executeRmsCommand: (commandId) => {
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        if (state.securityLevel < 2 || state.loginDialogOpen) {
          recordAction({ kind: "control", controlId: commandId, label: commandId, accepted: false, reason: "Security level or login state does not allow this command.", before });
          return false;
        }
        if (commandId === "rms-command-enable-mode") return state.setLocalMode(true);
        if (commandId === "rms-command-disable-mode") return state.setLocalMode(false);
        if (commandId === "tx-command-transfer") {
          if (state.data.rmsConfigStation.transmitterConfig === "Single Transmitter") {
            recordAction({ kind: "control", controlId: commandId, label: "TX Transfer", accepted: false, reason: "TX Transfer is unavailable in Single Transmitter mode.", before });
            return false;
          }
          const current = state.data.monitorTransmitterStatus.mainSelect;
          const target: DmeTransmitterId = current === 1 ? "tx2" : "tx1";
          const data = routeTransmitter(state.data, target, "antenna");
          const configDraft = routeTransmitter(state.configDraft, target, "antenna");
          set({
            data,
            configDraft,
            lastCommand: `TX Transfer -> TX${target === "tx1" ? "1" : "2"}`,
          });
          recordAction({ kind: "control", controlId: commandId, label: `TX Transfer -> TX${target === "tx1" ? "1" : "2"}`, accepted: true, before });
          return true;
        }
        if (!state.data.local) {
          recordAction({ kind: "control", controlId: commandId, label: commandId, accepted: false, reason: "Local mode is disabled.", before });
          return false;
        }

        const updateOperationalState = (mutate: (data: DmePmdtData) => void, lastCommand: string) => {
          const data = structuredClone(state.data);
          const configDraft = structuredClone(state.configDraft);
          mutate(data);
          mutate(configDraft);
          set({ data, configDraft, lastCommand });
          recordAction({ kind: "control", controlId: commandId, label: lastCommand, accepted: true, input: { commandId }, before });
          return true;
        };

        if (commandId === "rms-command-set-time") {
          const timestamp = formatDmeTimestamp(now());
          return updateOperationalState((data) => {
            data.timestamp = timestamp;
          }, "Set Time and Date");
        }

        if (commandId === "rms-command-select-audio-tx1" || commandId === "rms-command-select-audio-tx2") {
          const audioSelect = commandId.endsWith("tx1") ? "tx1" : "tx2";
          return updateOperationalState((data) => {
            data.rmsStatus.audioSelect = audioSelect;
          }, `Select Audio TX${audioSelect === "tx1" ? "1" : "2"}`);
        }

        if (commandId === "rms-command-fan-auto" || commandId === "rms-command-fan-on" || commandId === "rms-command-fan-off") {
          const fanControl: DmeFanControlMode = commandId.endsWith("auto")
            ? "Automatic"
            : commandId.endsWith("-on")
              ? "On"
              : "Off";
          return updateOperationalState((data) => {
            data.rmsStatus.fanControl = fanControl;
            const fanOutput = data.digitalOutputs.find((row) => row.name === "Fan Control");
            if (fanOutput) fanOutput.status = fanControl === "Automatic" ? "Automatic - Off" : fanControl;
          }, `System Fan ${fanControl}`);
        }

        const spareOutputMatch = commandId.match(/^rms-command-spare-output-(\d+)-(high|low)$/);
        if (spareOutputMatch) {
          const outputNumber = Number(spareOutputMatch[1]);
          const outputState = spareOutputMatch[2] === "high" ? "High" : "Low";
          if (!state.data.digitalOutputs.some((row) => row.name === `Spare Output ${outputNumber}`)) {
            recordAction({ kind: "control", controlId: commandId, label: commandId, accepted: false, reason: `Spare Output ${outputNumber} does not exist.`, before });
            return false;
          }
          return updateOperationalState((data) => {
            const output = data.digitalOutputs.find((row) => row.name === `Spare Output ${outputNumber}`);
            if (output) output.status = outputState;
          }, `Spare Output ${outputNumber} ${outputState}`);
        }

        const bcpsCommandMatch = commandId.match(/^rms-command-bcps-(1|2)-(enable|disable)$/);
        if (bcpsCommandMatch) {
          const bcpsKey = bcpsCommandMatch[1] === "1" ? "bcps1" : "bcps2";
          const enabled = bcpsCommandMatch[2] === "enable";
          return updateOperationalState((data) => {
            data.bcpsChargerEnabled[bcpsKey] = enabled;
            const batteryCharger = data.digitalOutputs.find((row) => row.name === "Battery Charger");
            if (batteryCharger) {
              batteryCharger.status = data.bcpsChargerEnabled.bcps1 || data.bcpsChargerEnabled.bcps2 ? "On" : "Off";
            }
          }, `BCPS ${bcpsCommandMatch[1]} Charger ${enabled ? "Enable" : "Disable"}`);
        }

        const triggerSelection = resolveMonitorTriggerCommand(commandId);
        if (triggerSelection) {
          return updateOperationalState((data) => {
            data.monitorTrigger[triggerSelection.monitor === 1 ? "monitor1" : "monitor2"] = triggerSelection.source;
          }, `Monitor ${triggerSelection.monitor} Trigger ${triggerSelection.source}`);
        }

        if (commandId === "tx-command-ident-normal" || commandId === "tx-command-ident-off" || commandId === "tx-command-ident-continuous") {
          const mode = commandId.endsWith("normal") ? "normal" : commandId.endsWith("off") ? "off" : "continuous";
          const data = setIdentMode(state.data, mode);
          const configDraft = setIdentMode(state.configDraft, mode);
          set({ data, configDraft, lastCommand: `Transmitter Ident ${mode}` });
          recordAction({ kind: "control", controlId: commandId, label: `Transmitter Ident ${mode}`, input: { mode }, accepted: true, before });
          return true;
        }
        if (commandId === "rms-command-bcps-1-reset" || commandId === "rms-command-bcps-2-reset") {
          const data = structuredClone(state.data);
          if (commandId.endsWith("1-reset")) data.bcpsCommFaults.bcps1 = false;
          else data.bcpsCommFaults.bcps2 = false;
          set({ data, configDraft: structuredClone(data), lastCommand: commandId });
          recordAction({ kind: "control", controlId: commandId, label: commandId, accepted: true, before });
          return true;
        }
        if (commandId === "rms-command-reset-intrusion" || commandId === "rms-command-reset-smoke") {
          // Stage 4 G22: route through the store action so the reset clears
          // the source latch and the derived alert/logs follow.
          return state.resetFacilityDetector(commandId === "rms-command-reset-intrusion" ? "intrusion" : "smoke");
        }
        if (commandId === "rms-command-reset-rms"
          || commandId === "rms-command-reset-rms-cpu"
          || commandId === "rms-command-reset-station-hardware") {
          // A hardware reset returns operational state to the last backed-up
          // configuration.  It does not manufacture a new backup and always
          // leaves the station in the documented normal state.
          const persisted = state.configurationBackup ?? state.data;
          let data = restoreConfigForSession(persisted, state);
          data.local = false;
          data.rmsStatus.localControlMode = false;
          data.monitors.integral.bypass = false;
          data.monitors.standby.bypass = false;
          data.monitorTrigger = { monitor1: "Integral Delay", monitor2: "Integral Delay" };
          data.identMode = "normal";
          const selectedId: DmeTransmitterId = data.monitorTransmitterStatus.mainSelect === 2 ? "tx2" : "tx1";
          data = routeTransmitter(data, selectedId, "antenna");
          data.rmsStatus.localControlMode = false;
          data.rmsStatus.logonLevel = state.securityLevel;
          set({
            data,
            configDraft: structuredClone(data),
            configDirty: false, draftPowerIntent: {},
            needBackup: false,
            specialTestRunning: false,
            diagnosticsRunning: false,
            diagnosticsMode: null,
            diagnosticsRunState: null,
            diagnosticsOutcome: null,
            lastCommand: commandId === "rms-command-reset-rms-cpu"
              ? "Reset RMS CPU"
              : commandId === "rms-command-reset-station-hardware"
                ? "Reset Station Hardware"
                : "Reset RMS Hardware",
          });
          recordAction({ kind: "control", controlId: commandId, label: commandId === "rms-command-reset-rms-cpu" ? "Reset RMS CPU" : commandId === "rms-command-reset-station-hardware" ? "Reset Station Hardware" : "Reset RMS Hardware", accepted: true, before });
          return true;
        }
        // Stage 4 G15: an unrecognised command id is rejected, never
        // recorded as executed (Stage 1 logs it as "(rejected)").
        recordAction({ kind: "control", controlId: commandId, label: commandId, accepted: false, reason: `Unknown RMS command: ${commandId}.`, before });
        return false;
      },

      resetFacilityDetector: (kind) => {
        const state = get();
        const before = dmeEvidenceSnapshot(state);
        const label = kind === "intrusion" ? "Reset Intrusion Detector" : "Reset Smoke Detector";
        if (state.securityLevel < 2 || state.loginDialogOpen || !state.data.local) {
          recordAction({ kind: "control", controlId: `rms-command-reset-${kind}`, label, accepted: false, reason: "Security level, login or Local requirement is not satisfied.", before });
          return false;
        }
        // Clear the source latch on the live data and on the draft
        // independently (the previous implementation overwrote data.alert
        // directly and cloned data over the draft, discarding unrelated
        // draft edits). The derived alert is then recomputed, so the
        // sidebar, the digital inputs and the Stage 1 runtime-log
        // transition (which diffs manualAlertOverride) all agree.
        const clearLatch = (data: DmePmdtData) => {
          data.manualAlertOverride = false;
          return recomputeDmeDerivedData(data);
        };
        set({
          data: clearLatch(structuredClone(state.data)),
          configDraft: clearLatch(structuredClone(state.configDraft)),
          lastCommand: label,
        });
        recordAction({ kind: "control", controlId: `rms-command-reset-${kind}`, label, accepted: true, before });
        return true;
      },

      setPrintSetup: (setup) => set({ printSetup: { ...setup } }),

      setPrintSetupDialogOpen: (open) => set({ printSetupDialogOpen: open }),

      refreshLogs: () => {
        const state = get();
        if (state.securityLevel < 1 || state.loginDialogOpen) return false;
        set({ lastCommand: "RMS Logs Update" });
        return true;
      },

      resetLog: (kind) => {
        const state = get();
        if (state.securityLevel < 2 || state.loginDialogOpen) return false;
        const data = structuredClone(state.data);
        if (kind === "alarms") data.alarmLogs = [];
        else data.maintenanceLogs = [];
        set({ data, configDraft: structuredClone(data), lastCommand: `RMS ${kind} log reset` });
        return true;
      },

      resetOperationalSummary: () => {
        lastClockMs = null;
        set({ operationalSummary: createEmptyDmeOperationalSummary(), lastCommand: "Operational Summary Reset" });
      },

      setSpecialTestRunning: (running) => {
        // Compatibility shim for the monitor Maintenance Alerts tab: the
        // boolean now mirrors the timed Special Test lifecycle (G04).
        if (running) return get().startSpecialTests();
        get().stopSpecialTests();
        return true;
      },

      startSelfCalibration: (monitor) => {
        const state = get();
        if (state.securityLevel < 3 || state.loginDialogOpen || !state.data.local) return false;
        const key = monitor === 1 ? "monitor1" : "monitor2";
        if (state.selfCalibrationRuns[key].running) return false;
        set({
          selfCalibrationRuns: {
            ...state.selfCalibrationRuns,
            [key]: { running: true, elapsedSeconds: 0 },
          },
          lastCommand: `Monitor ${monitor} Run Self Calibration`,
        });
        return true;
      },

      stopSelfCalibration: (monitor) => {
        const state = get();
        const key = monitor === 1 ? "monitor1" : "monitor2";
        if (!state.selfCalibrationRuns[key].running) return;
        set({
          selfCalibrationRuns: {
            ...state.selfCalibrationRuns,
            [key]: { running: false, elapsedSeconds: 0 },
          },
          lastCommand: `Monitor ${monitor} Stop Self Calibration`,
        });
      },

      disableCalibrationParameters: (monitor) => {
        const state = get();
        if (state.securityLevel < 3 || state.loginDialogOpen || !state.data.local) return false;
        const key = monitor === 1 ? "monitor1" : "monitor2";
        set({
          calibrationParametersDisabled: { ...state.calibrationParametersDisabled, [key]: true },
          lastCommand: `Monitor ${monitor} Disable Calibration Parameters`,
        });
        return true;
      },

      saveCalibrationSnapshot: () => {
        const state = get();
        set({
          savedCalibrationSnapshot: structuredClone(state.data.monitorCalibrationSettings),
          flashWriteAtMs: now().getTime(),
          lastCommand: "Monitor Calibration Save",
        });
      },

      loadCalibrationSnapshot: () => {
        const state = get();
        if (!state.savedCalibrationSnapshot) return false;
        if (state.securityLevel < 3 || state.loginDialogOpen || !state.data.local) return false;
        const data = structuredClone(state.data);
        data.monitorCalibrationSettings = structuredClone(state.savedCalibrationSnapshot);
        const next = recomputeDmeDerivedData(data);
        set({
          data: next,
          configDraft: structuredClone(next),
          configDirty: false, draftPowerIntent: {},
          flashWriteAtMs: now().getTime(),
          lastCommand: "Monitor Calibration Load",
        });
        return true;
      },

      setSpecialTestSelection: (selection) => set({ specialTestSelection: selection }),

      setSpecialTestParameter: (monitor, key, value) => {
        const state = get();
        if (state.specialTestRun) return;
        const monitorKey = monitor === 1 ? "monitor1" : "monitor2";
        set({
          specialTestParameters: {
            ...state.specialTestParameters,
            [monitorKey]: { ...state.specialTestParameters[monitorKey], [key]: value },
          },
        });
      },

      resetSpecialTestParameters: () => {
        const state = get();
        if (state.specialTestRun) return;
        set({
          specialTestParameters: {
            monitor1: createDefaultDmeSpecialTestParameters(),
            monitor2: createDefaultDmeSpecialTestParameters(),
          },
          lastCommand: "Monitor Special Tests Restore Defaults",
        });
      },

      startSpecialTests: () => {
        const state = get();
        if (state.securityLevel < 3 || state.loginDialogOpen || !state.data.local) return false;
        if (state.specialTestRun) return false;
        const targets: readonly (1 | 2)[] = state.specialTestSelection === "both"
          ? [1, 2]
          : state.specialTestSelection === "monitor2"
            ? [2]
            : [1];
        set({
          specialTestRun: { targets, elapsedSeconds: 0 },
          specialTestRunning: true,
          lastCommand: "Monitor Special Tests Start",
        });
        return true;
      },

      stopSpecialTests: () => {
        const state = get();
        if (!state.specialTestRun && !state.specialTestRunning) return;
        set({ specialTestRun: null, specialTestRunning: false, lastCommand: "Monitor Special Tests Stop" });
      },

      runDiagnostics: (mode) => {
        const state = get();
        if (state.loginDialogOpen || (mode === "full" ? state.securityLevel < 3 || !state.data.local : state.securityLevel < 2)) return false;
        if (state.diagnosticsRunning) return false;
        const startedAtMs = now().getTime();
        lastClockMs ??= startedAtMs;
        set({
          diagnosticsRunning: true,
          diagnosticsMode: mode,
          diagnosticsRunState: { mode, elapsedSeconds: 0, startedAtMs },
          scenarioDiagnosticState: { run: null, completed: false, subsystem: null, result: null },
          diagnosticsOutcome: null,
          lastCommand: mode === "full" ? "Run Full Diagnostics" : "Run On Air Diagnostics",
        });
        return true;
      },

      cancelDiagnostics: () => {
        if (!get().diagnosticsRunState) return;
        set({ diagnosticsRunning: false, diagnosticsMode: null, diagnosticsRunState: null, lastCommand: "Cancel Diagnostics" });
      },

      nextView: () => {
        const state = get();
        const views = screenViewGroups[state.activeScreen]?.filter((viewId) => (
          viewId !== "rms-config-security-codes" || state.securityLevel >= 4
        ));
        if (!views || views.length < 2) return;
        const currentIndex = views.indexOf(state.activeView);
        const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % views.length;
        const nextView = views[nextIndex];
        const menuPath = state.activeMenuPath.length > 1
          ? [...state.activeMenuPath.slice(0, -1), nextView]
          : [nextView];
        const before = dmeEvidenceSnapshot(state);
        set({
          activeView: nextView,
          activeMenuPath: menuPath,
          attemptEvents: recordVisit(state.activeScreen, nextView, menuPath, nextView),
        });
        recordAction({ kind: "view", controlId: nextView, menuPath, label: nextView, accepted: true, before });
      },

      closeScreen: () => {
        const before = dmeEvidenceSnapshot(get());
        set({
          activeScreen: "home",
          activeView: "home",
          activeMenuPath: ["Home"],
          attemptEvents: recordVisit("home", "home", ["Home"], "Home"),
        });
        recordAction({ kind: "view", controlId: "home", menuPath: ["Home"], label: "Home", accepted: true, before });
      },

      openScreen: (screenId, menuPath, title) => {
        const viewId = defaultViews[screenId];
        const before = dmeEvidenceSnapshot(get());
        set({
          activeScreen: screenId,
          activeView: viewId,
          activeMenuPath: [...menuPath],
          attemptEvents: recordVisit(screenId, viewId, menuPath, title),
        });
        recordAction({ kind: "view", controlId: viewId, menuPath, label: title, accepted: true, before });
      },

      openView: (screenId, viewId, menuPath, title) => {
        const before = dmeEvidenceSnapshot(get());
        set({
          activeScreen: screenId,
          activeView: viewId,
          activeMenuPath: [...menuPath],
          attemptEvents: recordVisit(screenId, viewId, menuPath, title),
        });
        recordAction({ kind: "view", controlId: viewId, menuPath, label: title, accepted: true, before });
      },

      setOverride: (fieldId, value, status) => {
        const override: DmeFieldOverride = { fieldId, value, ...(status ? { status } : {}) };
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
        const checkpoint: DmeExpectedCheckpoint = {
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
        const before = dmeEvidenceSnapshot(state);
        const event: DmeAttemptEvent = {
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
        if (!state.scenario.active || !state.scenario.definition) return;
        const checkpoint = evidence.checkpoint;
        const restoreData = checkpoint
          ? recoverDme1119aScenarioData(state.scenario.definition, checkpoint.data)
          : null;
        const restoreDraft = checkpoint
          ? recoverDme1119aScenarioData(state.scenario.definition, checkpoint.configDraft)
          : null;
        const restoreBackup = checkpoint?.configurationBackup
          ? structuredClone(checkpoint.configurationBackup)
          : checkpoint?.configurationBackup ?? null;
        const restoreSaved = checkpoint?.savedConfiguration
          ? structuredClone(checkpoint.savedConfiguration)
          : checkpoint?.savedConfiguration ?? null;
        const actionHistory = evidence.actionHistory.slice(0, 500);
        const acceptedIds = dmeAcceptedActionControlIds(actionHistory);
        const diagnostic = checkpoint?.scenarioDiagnosticState;
        const memory = diagnostic?.instrumentMemory;
        if (memory && memory.scope !== memoryScope(state)) return;
        const resume = memory && Number.isFinite(Date.parse(memory.startedAt)) && Array.isArray(memory.history)
          && memory.history.every(f => f?.lcu?.integral && f.lcu.standby && f.lcu.transmitterOn
            && Array.isArray(f.parameters) && Array.isArray(f.preAlarmRows) && Array.isArray(f.alarmRows));
        if (restoreData) {
          lastGoodRows = {};
          latchedAlarms.clear();
          updateDmeLastGoodRows(lastGoodRows, configurationForDme1119aScenario(state.scenario.definition));
          updateDmeLastGoodRows(lastGoodRows, restoreData);
        }
        const validDiagnostic = diagnostic?.completed === true && diagnostic.run
          && acceptedIds.includes(`diagnostics-run-${diagnostic.run}`);
        const diagnosticsReady = hasRequiredDmeDiagnostics(state.scenario.definition.diagnosis, acceptedIds);
        if (restoreData) restoreData.securityAccounts = structuredClone(state.data.securityAccounts);
        if (restoreDraft) restoreDraft.securityAccounts = structuredClone(state.configDraft.securityAccounts);
        if (restoreBackup) restoreBackup.securityAccounts = structuredClone(state.configurationBackup?.securityAccounts ?? state.data.securityAccounts);
        if (restoreSaved) restoreSaved.securityAccounts = structuredClone(state.savedConfiguration?.securityAccounts ?? state.data.securityAccounts);
        set({
          actionHistory,
          scenarioStage: diagnosticsReady ? checkpoint?.scenarioStage ?? "pmdt" : "pmdt",
          diagnosticsRunning: false, diagnosticsMode: null, diagnosticsRunState: null, diagnosticsOutcome: null,
          scenarioDiagnosticState: validDiagnostic ? structuredClone(diagnostic)
            : { run: null, completed: false, subsystem: null, result: null,
              ...(resume ? { instrumentMemory: structuredClone(memory) } : {}) },
          evidenceStats: evidence.evidenceStats ?? createScenarioEvidenceStats(evidence.actionHistory),
          attemptEvents: [...evidence.attemptEvents],
          ...(evidence.answer ? { answer: { ...state.answer, ...evidence.answer } } : {}),
          ...(evidence.scenarioHardwareSelection ? { scenarioHardwareSelection: [...evidence.scenarioHardwareSelection] } : {}),
          ...(evidence.scenarioHardwareInspected ? { scenarioHardwareInspected: [...evidence.scenarioHardwareInspected] } : {}),
          ...(evidence.scenarioHardwareReasoning !== undefined ? { scenarioHardwareReasoning: evidence.scenarioHardwareReasoning } : {}),
          ...(evidence.scenarioHardwareDispositionConfirmed !== undefined
            ? { scenarioHardwareDispositionConfirmed: evidence.scenarioHardwareDispositionConfirmed }
            : {}),
          ...(checkpoint && restoreData && restoreDraft ? {
            // Replacing the runtime also fences the transition subscriber:
            // a checkpoint is not a second occurrence of the original fault.
            scenario: { ...state.scenario, startedAt: resume ? memory.startedAt : state.scenario.startedAt },
            faultHistory: resume ? capDmeFaultHistory(structuredClone(memory.history)) : state.faultHistory,
            data: restoreData,
            configDraft: restoreDraft,
            configurationBackup: restoreBackup,
            savedConfiguration: restoreSaved,
            configDirty: checkpoint.configDirty,
            needBackup: checkpoint.needBackup,
          } : {}),
        });
      },

      updateAnswer: (changes) =>
        set((state) => ({ answer: { ...state.answer, ...changes } })),

      reset: () => {
        identTrippedTxs.clear();
        latchedAlarms.clear();
        lcuAlarmStarts.clear();
        lastClockMs = null;
        set(initialState(formatDmeTimestamp(now())));
      },
    };
  });

  // Runtime log engine (Stage 1 G01/G02): every action that replaces
  // `data` passes through here exactly once, so alarm/maintenance log
  // entries and Fault History snapshots are derived from real transitions
  // instead of being instrumented (or forgotten) per action.
  store.subscribe((state, prevState) => {
    if (applyingRuntimeTransitions || state.data === prevState.data) return;
    if (state.scenario !== prevState.scenario) {
      if (!state.scenario.active) {
        lastGoodRows = {};
        latchedAlarms.clear();
        lcuAlarmStarts.clear();
      }
      return;
    }
    updateDmeLastGoodRows(lastGoodRows, prevState.data);
    const transitions = deriveDmeRuntimeTransitions(prevState.data, state.data, lastGoodRows, latchedAlarms);
    // The legacy transition heuristic can't distinguish physical switching or
    // Ident protection from a monitor-driven relay change. Keep actual alarm
    // and maintenance transitions but don't claim an automatic monitor action.
    if (explicitNonMonitorRoutes.delete(state.data)) {
      transitions.maintenanceEntries = transitions.maintenanceEntries.filter((entry) => (
        entry.alert !== "Automatic Monitor Shutdown" && !entry.alert.startsWith("Automatic Transfer to TX")
      ));
    }
    updateDmeLastGoodRows(lastGoodRows, state.data);
    if (transitions.alarmEntries.length === 0
      && transitions.maintenanceEntries.length === 0
      && transitions.snapshots.length === 0) return;
    applyingRuntimeTransitions = true;
    try {
      store.setState({
        data: {
          ...state.data,
          alarmLogs: prependDmeLogEntries(state.data.alarmLogs, transitions.alarmEntries),
          maintenanceLogs: prependDmeLogEntries(state.data.maintenanceLogs, transitions.maintenanceEntries),
        },
        ...(transitions.snapshots.length > 0
          ? {
            faultHistory: capDmeFaultHistory([
              ...transitions.snapshots.map((snapshot) => ({ ...snapshot, id: generateId() })),
              ...state.faultHistory,
            ]),
          }
          : {}),
      });
    } finally {
      applyingRuntimeTransitions = false;
    }
  });

  // Ident Shutdown on Loss (Stage 2 G17, manual Table 3-11): while the
  // keyed signal is missing, a configured Shutdown on Loss takes the on-air
  // transmitter off air. Self-Key on Loss supersedes the shutdown (the
  // internal keyer keeps ident radiating), and Restart when Signal Resumes
  // restores the transmitter when the signal returns; without Restart the
  // transmitter stays off until the operator turns it on again.
  store.subscribe((state) => {
    if (applyingIdentLatch) return;
    const data = state.data;
    const ident = data.txConfigNominal.ident;
    const missing = data.simulationFaults?.identSignal === "missing";
    let applied = enforceDmeIdentShutdown(data, identTrippedTxs);
    let lastCommand = "Ident Shutdown on Loss";
    if (applied === data && identTrippedTxs.size && !data.rmsStatus.interlocked) {
      const restart = missing ? ident.selfKeyOnLoss : ident.restartWhenSignalResumes;
      if (restart) {
        const next = structuredClone(data);
        for (const [tx, trip] of identTrippedTxs) {
          if (trip === "restart-eligible") next.monitorTransmitterStatus.transmitterOn[tx] = true;
        }
        const restored = recomputeDmeDerivedData(next);
        if ([...identTrippedTxs.keys()].some((tx) => restored.monitorTransmitterStatus.transmitterOn[tx]
          && !data.monitorTransmitterStatus.transmitterOn[tx])) {
          applied = restored;
          lastCommand = missing ? "Ident Restart with Self-Key" : "Ident Restart on Signal Resume";
        }
        identTrippedTxs.clear();
      } else if (!missing || !ident.shutdownOnLoss) {
        // Tripped TXs wait for manual power-up unless the operator already selected OFF.
        for (const [tx, trip] of identTrippedTxs) {
          if (trip === "operator-off" || data.monitorTransmitterStatus.transmitterOn[tx]) identTrippedTxs.delete(tx);
        }
      }
    }

    const identShutdownLatched = identTrippedTxs.size > 0;
    if (applied === data) {
      if (state.identShutdownLatched !== identShutdownLatched) store.setState({ identShutdownLatched });
      return;
    }
    applyingIdentLatch = true;
    try {
      explicitNonMonitorRoutes.add(applied);
      store.setState({
        data: applied,
        configDraft: copyDmeTransmitterRoute(applied, store.getState().configDraft),
        identShutdownLatched,
        lastCommand,
      });
    } finally {
      applyingIdentLatch = false;
    }
  });

  // Sample on data transitions as well as clock ticks. Use the final snapshot
  // after the existing log/protection listeners, never a stale outer set().
  store.subscribe((next, previous) => {
    if (next.data === previous.data) return;
    const live = store.getState();
    if (next.sessionKey !== previous.sessionKey || next.scenario.startedAt !== previous.scenario.startedAt) lcuAlarmStarts.clear();
    if (next.scenario !== previous.scenario) {
      voteStarts.clear();
      const memory = next.scenarioDiagnosticState.instrumentMemory;
      if (memory?.scope === memoryScope(next) && Array.isArray(memory.votes)) {
        for (const pair of memory.votes) {
          if (Array.isArray(pair) && typeof pair[0] === "string" && Number.isFinite(pair[1])) voteStarts.set(pair[0], pair[1]);
        }
      }
    }
    sampleProtection(live.data, now().getTime());
    const lcuMonitors = sampleDmeLcuMonitors(live.data, now().getTime(), lcuAlarmStarts);
    const active = live.lcuSilencedKeys.length ? new Set(dmeLcuAlarmKeys(live.data, lcuMonitors)) : null;
    const lcuSilencedKeys = active ? live.lcuSilencedKeys.filter(key => active.has(key)) : live.lcuSilencedKeys;
    if (JSON.stringify(lcuMonitors) !== JSON.stringify(live.lcuMonitors) || lcuSilencedKeys.length !== live.lcuSilencedKeys.length)
      store.setState({ lcuMonitors, lcuSilencedKeys });
  });
  store.subscribe((next, previous) => {
    if (next.data === previous.data && next.scenarioDiagnosticState === previous.scenarioDiagnosticState) return;
    const state = store.getState();
    const startedAt = state.scenario.startedAt;
    if (!startedAt || state.mode !== "student" || !state.scenario.active || !state.userId || !state.sessionKey) return;
    const diagnostic = state.scenarioDiagnosticState;
    const prior = diagnostic.instrumentMemory;
    const votes = [...voteStarts];
    if (prior?.history === state.faultHistory && prior.startedAt === startedAt
      && JSON.stringify(prior.votes) === JSON.stringify(votes)) return;
    store.setState({ scenarioDiagnosticState: { ...diagnostic, instrumentMemory: {
      startedAt, history: state.faultHistory, votes, scope: memoryScope(state),
    } } });
  });
  return store;
}

export const useDmePmdtStore = createDmePmdtStore();

