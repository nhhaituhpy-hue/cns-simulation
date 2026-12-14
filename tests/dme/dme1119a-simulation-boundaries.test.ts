import { describe, expect, it } from "vitest";
import { createDmePmdtStore } from "@/stores/dme-pmdt-store";
import {
  createMonitor1LruFaultDme1119aScenario, createCalibrationErrorDme1119aScenario,
  previewDme1119aScenario, deriveDmeDiagnosticOutcome, recomputeDmeDerivedData,
  getDme1119aScenarioProtectedFieldChanges,
} from "@/lib/dme1119a";
import { extractDme1119aConfig } from "@/lib/simulator-config/dme-1119a";
import { evaluateScenarioExamResult } from "@/lib/scenario-exams/evaluation";
import { sanitizeScenarioExamPayload } from "@/lib/scenario-exams/results";
import { dme1119aHardwareOccurrenceKey } from "@/modules/devices/dme-1119a/block-diagram-data";

const hardware = createMonitor1LruFaultDme1119aScenario;
const software = createCalibrationErrorDme1119aScenario;

describe("DME 1119A: equipment state versus student configuration", () => {
  it("injects a monitor defect only into its measurement path, independently of AND voting", () => {
    const definition = hardware();
    const { data } = previewDme1119aScenario(definition);
    const healthy = previewDme1119aScenario({ ...definition, faultInjections: [] }).data;
    expect(extractDme1119aConfig(data).monitorOffsets).toEqual(extractDme1119aConfig(healthy).monitorOffsets);
    const delay = data.integralData.find(row => row.label === "Delay")!;
    expect(delay.mon1Status).toBe("alarm");
    expect(delay.mon2Status).toBe("normal");
    expect(data.monitors.integral.priAlarm).toBe(false);
    expect(deriveDmeDiagnosticOutcome(data).faultedSubsystems).toContain("Monitor");
    expect(recomputeDmeDerivedData(data).integralData).toEqual(data.integralData);
    expect(getDme1119aScenarioProtectedFieldChanges(definition, data)).toEqual([]);
    expect(deriveDmeDiagnosticOutcome(healthy).faultedSubsystems).toEqual([]);
    expect(previewDme1119aScenario(software()).data.monitorOffsets.monitor1[0].integral).toBe(0.6);
  });
});

function begin(definition = hardware()) {
  let now = Date.parse("2026-12-14T00:00:00Z");
  const store = createDmePmdtStore({ now: () => new Date(now) });
  const read = store.getState;
  const tick = (seconds: number) => { now += seconds * 1000; read().refreshClock(); };
  expect(read().startReviewScenario(definition)).toBe(true);
  const user = read().data.securityAccounts.find(account => account.securityLevel === 3)!;
  expect(read().login(user.userId, user.password)).toBe(true);
  tick(1);
  const grade = () => evaluateScenarioExamResult("dme-1119a", definition, sanitizeScenarioExamPayload({
    actionHistory: read().actionHistory, attemptEvents: read().attemptEvents,
    scenarioHardwareSelection: read().scenarioHardwareSelection,
    checkpoint: { data: read().data, scenarioDiagnosticState: read().scenarioDiagnosticState },
  }) as Record<string, unknown>);
  const visit = () => {
    for (const c of definition.diagnosis!.pmdtCheckpoints) {
      read().openView(c.viewId.startsWith("diagnostics") ? "diagnostics" : "monitor-data", c.viewId, [c.label], c.label);
    }
  };
  return { store, read, tick, grade, visit };
}

it("credits only a completed test and derives the result from the device, not the answer text", () => {
  const definition = hardware();
  definition.diagnosis!.diagnosticResult = "Incorrect preset text 1A11";
  const { read, tick, grade, visit } = begin(definition);
  visit();
  expect(read().runDiagnostics("full")).toBe(true);
  expect(read().diagnosticsRunning).toBe(true);
  tick(59);
  expect(grade().pmdtComplete).toBe(false);
  read().cancelDiagnostics();
  tick(2);
  expect(grade().pmdtComplete).toBe(false);
  expect(read().runDiagnostics("full")).toBe(true);
  tick(59);
  expect(read().scenarioDiagnosticState.completed).toBe(false);
  tick(1);
  expect(read().diagnosticsOutcome?.result).toBe("Fault isolated: Monitor 1");
  expect(read().scenarioDiagnosticState.result).toBe(read().diagnosticsOutcome?.result);
  expect(grade().pmdtComplete).toBe(true);
  expect(grade().solved).toBe(false);
  read().toggleScenarioHardware(dme1119aHardwareOccurrenceKey(definition.diagnosis!.expectedHardware[0]));
  expect(grade().solved).toBe(true);
});

it.each(["restore", "retry"])("clears stale PMDT evidence, answers and selections on %s", mode => {
  const definition = hardware();
  const { read, tick, grade, visit } = begin(definition);
  visit();
  read().runDiagnostics("full");
  tick(60);
  const key = dme1119aHardwareOccurrenceKey(definition.diagnosis!.expectedHardware[0]);
  read().setScenarioStage("hardware");
  read().inspectScenarioHardware(key);
  read().toggleScenarioHardware(key);
  read().updateAnswer({ reasoning: "Previous response" });
  expect(grade().solved).toBe(true);
  const old = read().scenario.startedAt;
  expect(mode === "restore" ? read().restoreScenario() : read().startReviewScenario(definition)).toBe(true);
  expect(read().scenario.startedAt).not.toBe(old);
  expect(read().scenarioStage).toBe("pmdt");
  expect(read().scenarioHardwareSelection).toEqual([]);
  expect(read().scenarioHardwareInspected).toEqual([]);
  expect(read().attemptEvents).toEqual([]);
  expect(read().actionHistory).toEqual([]);
  expect(read().evidenceStats.totalEventCount).toBe(0);
  expect(read().answer.reasoning).toBe("");
  read().toggleScenarioHardware(key);
  expect(grade()).toMatchObject({ pmdtComplete: false, solved: false });
  read().runDiagnostics("full");
  tick(50);
  expect(read().startReviewScenario(definition)).toBe(true);
  tick(15);
  expect(read().diagnosticsRunning).toBe(false);
  expect(read().diagnosticsOutcome).toBeNull();
  expect(read().scenarioDiagnosticState.completed).toBe(false);
});

it("keeps calibration repairable and hardware protected across Apply", () => {
  const field = "monitorOffsets.monitor1.0.integral";
  const a = begin(software());
  a.read().setParameterValue(field, 0);
  expect(a.read().data.monitorOffsets.monitor1[0].integral).toBe(0.6);
  expect(a.read().applyConfigChanges()).toBe(true);
  expect(a.read().data.monitorOffsets.monitor1[0].integral).toBe(0);
  expect(a.read().data.integralData.find(row => row.label === "Delay")!.mon1Status).toBe("normal");
  const b = begin();
  const configDraft = structuredClone(b.read().configDraft);
  configDraft.monitorOffsets.monitor1[0].integral = 1.2;
  b.store.setState({ configDirty: true, configDraft });
  expect(b.read().applyConfigChanges()).toBe(false);
  expect(b.read().lastCommand).toContain("protected field");
});

it("keeps AND and OR station voting separate from a local fault and other monitor paths", () => {
  const definition = hardware();
  const { data } = previewDme1119aScenario(definition);
  data.rmsConfigGeneral.votingLogic = "OR";
  const or = recomputeDmeDerivedData(data);
  expect(or.monitors.integral.priAlarm).toBe(true);
  expect(or.monitors.standby.priAlarm).toBe(false);
  expect(deriveDmeDiagnosticOutcome(or)).toEqual(deriveDmeDiagnosticOutcome(data));
  const second = structuredClone(definition.faultInjections[0]);
  if (second.kind !== "monitor-offset") throw Error("Unexpected fixture");
  second.id = "second";
  second.monitor = 2;
  second.measurement = "standby";
  definition.faultInjections.push(second);
  const split = previewDme1119aScenario(definition).data;
  expect(split.monitors.integral.priAlarm).toBe(false);
  expect(split.monitors.standby.priAlarm).toBe(false);
  second.measurement = "integral";
  expect(previewDme1119aScenario(definition).data.monitors.integral.priAlarm).toBe(true);
});

it("does not credit the wrong mode, ignore cancellation, or use author-provided component names", () => {
  const { read, tick, visit, grade } = begin();
  visit();
  expect(read().runDiagnostics("on-air")).toBe(true);
  tick(30);
  expect(read().diagnosticsOutcome?.mode).toBe("on-air");
  expect(grade().pmdtComplete).toBe(false);
  expect(read().runDiagnostics("full")).toBe(true);
  tick(10);
  read().setLocalMode(false);
  tick(51);
  expect(read().diagnosticsOutcome).toBeNull();
  expect(grade().pmdtComplete).toBe(false);
});

it("normalizes a legacy monitor checkpoint without doubling the bias or replaying an old answer", () => {
  const { read } = begin();
  const data = structuredClone(read().data);
  delete data.simulationFaults.monitorBias;
  data.monitorOffsets.monitor1[0].integral = 1.2;
  const old = structuredClone(data);
  read().restoreScenarioEvidence({ actionHistory: [], attemptEvents: [], checkpoint: {
    data, configDraft: data, configurationBackup: null, savedConfiguration: null, needBackup: false,
    configDirty: false, scenarioStage: "pmdt", scenarioDiagnosticState: {
      run: "full", completed: true, subsystem: "Monitor", result: "Old text 1A11",
    },
  } });
  expect(data).toEqual(old);
  expect(read().data.monitorOffsets.monitor1[0].integral).toBe(0);
  expect(read().configDraft.monitorOffsets.monitor1[0].integral).toBe(0);
  expect(read().data.integralData.find(r => r.label === "Delay")!.mon1Value).toBe("51.19");
  expect(read().scenarioDiagnosticState).toEqual({ run: null, completed: false, subsystem: null, result: null });
});

it.each(["full", "on-air"] as const)("requires timed %s evidence after restoring an active hardware attempt", mode => {
  const definition = hardware();
  const diagnosis = definition.diagnosis!;
  diagnosis.diagnosticRun = mode;
  diagnosis.requiredActionControlIds = [`diagnostics-run-${mode}`];
  const { read, tick, visit, grade } = begin(definition);
  visit();
  expect(read().runDiagnostics(mode)).toBe(true);
  const durationSeconds = mode === "full" ? 60 : 30;
  tick(durationSeconds);
  read().setScenarioStage("hardware");
  read().toggleScenarioHardware(dme1119aHardwareOccurrenceKey(diagnosis.expectedHardware[0]));
  const state = read();
  const saved = structuredClone({
    attemptEvents: state.attemptEvents, actionHistory: state.actionHistory,
    scenarioHardwareSelection: state.scenarioHardwareSelection,
    checkpoint: { data: state.data, configDraft: state.configDraft, configurationBackup: null, savedConfiguration: null,
      needBackup: false, configDirty: false, scenarioStage: state.scenarioStage, scenarioDiagnosticState: state.scenarioDiagnosticState },
  });
  expect(grade().solved).toBe(true);
  const invalidInputs: Record<string, string | number | boolean>[] = [
    { mode }, { mode, timedCompletion: true, durationSeconds: durationSeconds - 1 },
    { mode, durationSeconds }, { mode: mode === "full" ? "on-air" : "full", timedCompletion: true, durationSeconds },
  ];
  for (const input of invalidInputs) {
    const legacy = structuredClone(saved);
    const event = legacy.actionHistory.find(e => e.controlId === `diagnostics-run-${mode}`)!;
    event.input = input;
    expect(event.after).toMatchObject({ diagnosticCompleted: true, diagnosticRun: mode });
    expect(evaluateScenarioExamResult("dme-1119a", definition, legacy)).toMatchObject({ status: "IN_PROGRESS", pmdtComplete: false });
    read().restoreScenarioEvidence(legacy);
    expect(read().scenarioDiagnosticState).toEqual({ run: null, completed: false, subsystem: null, result: null });
    expect(read().scenarioStage).toBe("pmdt");
    read().setScenarioStage("hardware");
    expect(read().scenarioStage).toBe("pmdt");
    expect(read().attemptEvents).toEqual(saved.attemptEvents);
    expect(read().scenarioHardwareSelection).toEqual(saved.scenarioHardwareSelection);
    expect(grade().solved).toBe(false);
  }
  expect(read().runDiagnostics(mode)).toBe(true);
  tick(durationSeconds - 1);
  expect(grade().solved).toBe(false);
  tick(1);
  expect(grade().solved).toBe(true);
  read().restoreScenarioEvidence(saved);
  expect(read().scenarioDiagnosticState).toEqual(saved.checkpoint.scenarioDiagnosticState);
  expect(read().scenarioStage).toBe("hardware");
  expect(grade().solved).toBe(true);
});
