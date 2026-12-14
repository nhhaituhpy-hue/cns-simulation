import { describe, expect, it } from "vitest";
import { createDmePmdtStore } from "@/stores/dme-pmdt-store";
import { evaluateScenarioExamResult } from "@/lib/scenario-exams/evaluation";
import { createMonitor1CalibrationScenario, createLvpsTx1PowerScenario, createDefaultDvor1150aScenarioDefinition } from "@/lib/dvor1150a/scenario";
import { dvorHardwareOccurrenceKey } from "@/modules/devices/dvor-1150a/block-diagram-data";
import { createHpaChangeoverDme1119aScenario, previewDme1119aScenario } from "@/lib/dme1119a/scenario";
import { dme1119aHardwareOccurrenceKey } from "@/modules/devices/dme-1119a/block-diagram-data";
import { createDefaultDvor220ScenarioDefinition, previewDvor220Scenario } from "@/modules/operations/dvor-220/domain/scenario";
import { createDefaultDme320ScenarioDefinition } from "@/modules/operations/dme-320/domain/scenario";
import { previewDme320Scenario } from "@/modules/operations/dme-320/domain/engine";
import { createReferenceModulationScenario, createTx1FaultScenario, previewDvor1150Scenario } from "@/lib/dvor1150/scenario";
import { dvor1150HardwareOccurrenceKey } from "@/modules/devices/dvor-1150/block-diagram-data";

describe("snapshot-based exam technical evaluation", () => {
  it("scores DVOR 1150A software-only recovery from PMDT checkpoints and actions without confirmation", () => {
    const definition = createMonitor1CalibrationScenario();
    const config = structuredClone(definition.configuration);
    config.monitor.calibration.mon1.rfLevelOffset = 0;
    config.simulation.integralMonitorBypass = false;
    const payload = { checkpoint: { config },
      attemptEvents: definition.diagnosis!.pmdtCheckpoints.map(({ viewId }) => ({ viewId })),
      actionHistory: definition.diagnosis!.requiredActionControlIds.map(controlId => ({ controlId, accepted: true })),
    };
    const result = evaluateScenarioExamResult("dvor-1150a", definition, payload);
    expect(result.pmdtComplete).toBe(true);
    expect(result.solved).toBe(true);
    expect(result.checks.some(check => check.id === "hardware-selection")).toBe(false);
    expect(evaluateScenarioExamResult("dvor-1150a", definition, { ...payload, attemptEvents: [] }).solved).toBe(false);
    expect(evaluateScenarioExamResult("dvor-1150a", definition, { ...payload, actionHistory: [] }).solved).toBe(false);
  });

  it("requires PMDT evidence and the exact LVPS TX1 card for SOLVED", () => {
    const definition = createLvpsTx1PowerScenario();
    const payload = { checkpoint: { config: definition.configuration },
      attemptEvents: definition.diagnosis!.pmdtCheckpoints.map((checkpoint) => ({ viewId: checkpoint.viewId })),
      actionHistory: definition.diagnosis!.requiredActionControlIds.map((controlId) => ({ controlId, accepted: true })),
      scenarioHardwareSelection: [dvorHardwareOccurrenceKey(definition.diagnosis!.expectedHardware[0])] };
    expect(evaluateScenarioExamResult("dvor-1150a", definition, { ...payload, scenarioHardwareSelection: [] })).toMatchObject({ status: "IN_PROGRESS", pmdtComplete: true, hardwareComplete: false });
    expect(evaluateScenarioExamResult("dvor-1150a", definition, payload)).toMatchObject({ status: "SOLVED", solved: true, pmdtComplete: true, hardwareComplete: true });
    expect(evaluateScenarioExamResult("dvor-1150a", definition, { ...payload, attemptEvents: [] })).toMatchObject({ status: "IN_PROGRESS", solved: false });
  });

  it.each(["dvor-1150a", "dme-1119a"] as const)("never lets fallback arrays override missing or rejected native %s PMDT events", moduleId => {
    const vor = createLvpsTx1PowerScenario();
    const dme = createHpaChangeoverDme1119aScenario();
    const definition = moduleId === "dvor-1150a" ? vor : dme;
    const diagnosis = definition.diagnosis!;
    const legacy = {
      checkpoint: moduleId === "dvor-1150a" ? { config: vor.configuration } : { data: previewDme1119aScenario(dme).data },
      visitedViewIds: diagnosis.pmdtCheckpoints.map(check => check.viewId),
      acceptedActionControlIds: diagnosis.requiredActionControlIds,
      scenarioHardwareSelection: moduleId === "dvor-1150a" ? vor.diagnosis!.expectedHardware.map(dvorHardwareOccurrenceKey) : dme.diagnosis!.expectedHardware.map(dme1119aHardwareOccurrenceKey),
    };
    // Non-diagnostic actions may still use the ID-only fallback, including on DME.
    if (moduleId === "dme-1119a") {
      expect(evaluateScenarioExamResult(moduleId, definition, legacy).solved).toBe(false);
      diagnosis.requiredActionControlIds = ["tx-command-transfer"];
      diagnosis.diagnosticRun = "not-required";
    }
    expect(evaluateScenarioExamResult(moduleId, definition, legacy).solved).toBe(true);
    expect(evaluateScenarioExamResult(moduleId, definition, { ...legacy, attemptEvents: [] }).solved).toBe(false);
    const rejected = diagnosis.requiredActionControlIds.map(controlId => ({ controlId, accepted: false }));
    expect(evaluateScenarioExamResult(moduleId, definition, { ...legacy, actionHistory: rejected }).solved).toBe(false);
  });

  it("does not trust a client solved claim or a modified protection field", () => {
    const definition = createLvpsTx1PowerScenario();
    expect(evaluateScenarioExamResult("dvor-1150a", definition, { solved: true, technicalSummary: { status: "SOLVED" }, checkpoint: { config: definition.configuration } }).status).toBe("IN_PROGRESS");
    const changed = structuredClone(definition.configuration);
    // Omitting editPolicy explicitly uses the shipped legacy whitelist contract.
    delete definition.editPolicy;
    changed.transmitters.tx1.nominal.mainIdentCode = "XYZ";
    const evaluation = evaluateScenarioExamResult("dvor-1150a", definition, { checkpoint: { config: changed }, visitedViewIds: definition.diagnosis!.pmdtCheckpoints.map((entry) => entry.viewId), acceptedActionControlIds: definition.diagnosis!.requiredActionControlIds, scenarioHardwareSelection: [dvorHardwareOccurrenceKey(definition.diagnosis!.expectedHardware[0])] });
    expect(evaluation.status).toBe("IN_PROGRESS");
    expect(evaluation.blockers.length).toBeGreaterThan(0);
  });

  it("evaluates DME hardware diagnosis from saved PMDT data and exact card selection", () => {
    const definition = createHpaChangeoverDme1119aScenario();
    let now = Date.now();
    const read = createDmePmdtStore({ now: () => new Date(now) }).getState;
    expect(read().startReviewScenario(definition)).toBe(true);
    const user = read().data.securityAccounts.find(account => account.securityLevel === 3)!;
    expect(read().login(user.userId, user.password)).toBe(true);
    expect(read().runDiagnostics("full")).toBe(true);
    expect(read().executeRmsCommand("tx-command-transfer")).toBe(true);
    now += 60_000;
    read().refreshClock();
    const payload = { checkpoint: { data: read().data }, actionHistory: read().actionHistory,
      visitedViewIds: definition.diagnosis!.pmdtCheckpoints.map((entry) => entry.viewId),
      scenarioHardwareSelection: [dme1119aHardwareOccurrenceKey(definition.diagnosis!.expectedHardware[0])] };
    expect(evaluateScenarioExamResult("dme-1119a", definition, payload)).toMatchObject({ status: "SOLVED", solved: true });
    expect(evaluateScenarioExamResult("dme-1119a", definition, { ...payload, scenarioHardwareSelection: ["wrong-card"] }).status).toBe("IN_PROGRESS");
  });

  it("uses existing MOPIENS evaluators and the assigned definition", () => {
    const dvor = createDefaultDvor220ScenarioDefinition();
    const dme = createDefaultDme320ScenarioDefinition();
    const { device } = previewDvor220Scenario(dvor);
    expect(device.keylock).toBe("LOCAL");
    const grade = () => evaluateScenarioExamResult("dvor-220", dvor, { device });
    expect(grade()).toMatchObject({ status: "IN_PROGRESS", checks: expect.arrayContaining([
      expect.objectContaining({ id: "monitor-auto", passed: false, detail: expect.stringContaining("Set Both Auto") }),
    ]) });
    device.monitors.mon1.bypassRequested = false;
    expect(grade().status).toBe("IN_PROGRESS");
    device.monitors.mon2.bypassRequested = false;
    expect(grade().status).toBe("SOLVED");
    device.keylock = "MAINT";
    expect(grade()).toMatchObject({ status: "IN_PROGRESS", checks: expect.arrayContaining([
      expect.objectContaining({ id: "monitor-auto", passed: false, detail: expect.stringContaining("MAINT") }),
    ]) });
    expect(evaluateScenarioExamResult("dme-320", dme, { simulation: previewDme320Scenario(dme) }).status).toBe("SOLVED");
  });

  it("marks absent, mismatched or malformed state UNVERIFIED", () => {
    const definition = createDefaultDvor1150aScenarioDefinition();
    expect(evaluateScenarioExamResult("dvor-1150a", definition, null).status).toBe("UNVERIFIED");
    expect(evaluateScenarioExamResult("dvor-1150a", definition, { checkpoint: { config: {} } }).status).toBe("UNVERIFIED");
    expect(evaluateScenarioExamResult("dme-1119a", definition, { checkpoint: { data: {} } }).status).toBe("UNVERIFIED");
  });

  it("activates the strict non-A two-stage evidence checks", () => {
    const definition = createReferenceModulationScenario();
    const preview = previewDvor1150Scenario(definition);
    expect(evaluateScenarioExamResult("dvor-1150", definition, { checkpoint: { config: preview.config } }).status).toBe("IN_PROGRESS");
  });

  it("uses the non-A assigned policy for protection without weakening PMDT or exact hardware checks", () => {
    const assigned = createTx1FaultScenario();
    const changed = structuredClone(previewDvor1150Scenario(assigned).config);
    changed.station.stationDescription = "Candidate changed station label";
    const diagnosis = assigned.diagnosis!;
    const payload = {
      checkpoint: { config: changed },
      visitedViewIds: diagnosis.pmdtCheckpoints.map((checkpoint) => checkpoint.viewId),
      acceptedActionControlIds: diagnosis.requiredActionControlIds,
      scenarioHardwareSelection: diagnosis.expectedHardware.map(dvor1150HardwareOccurrenceKey),
    };
    expect(evaluateScenarioExamResult("dvor-1150", assigned, payload)).toMatchObject({ status: "IN_PROGRESS", solved: false });
    const open = { ...structuredClone(assigned), editPolicy: { mode: "open" as const } };
    expect(evaluateScenarioExamResult("dvor-1150", open, payload)).toMatchObject({ status: "SOLVED", solved: true });
    expect(evaluateScenarioExamResult("dvor-1150", open, { ...payload, scenarioHardwareSelection: ["wrong-occurrence"] }).solved).toBe(false);
    expect(evaluateScenarioExamResult("dvor-1150", open, { ...payload, visitedViewIds: [] }).solved).toBe(false);
    expect(evaluateScenarioExamResult("dvor-1150", assigned, payload).solved).toBe(false);
  });
});
