import { expect, it } from "vitest";
import { dme320PmdtHistory, advanceDme320Simulation, createDme320SimulationState, executeDme320Command,
  previewDme320Scenario } from "@/modules/operations/dme-320/domain/engine";
import { createDefaultDme320ScenarioDefinition, createPulseSpacingDme320Scenario,
  evaluateDme320Scenario } from "@/modules/operations/dme-320/domain/scenario";
import type { Dme320Command, Dme320SimulationState } from "@/modules/operations/dme-320/domain/types";

function run(state: Dme320SimulationState, command: Dme320Command) {
  const result = executeDme320Command(state, command);
  expect(result.accepted, result.message).toBe(true);
  return result.state;
}

function autoSpacing() {
  const scenario = createPulseSpacingDme320Scenario();
  scenario.runtime.startMonitorBypassed = false;
  return scenario;
}

it("hands over actual Auto protection on apply and restart, without advancing student time", () => {
  const scenario = autoSpacing();
  const preview = previewDme320Scenario(scenario);
  const initial = createDme320SimulationState({ nowMs: 90_000 });
  const first = run(initial, { type: "apply-scenario", scenario });
  const again = run(advanceDme320Simulation(first, 95_000), { type: "restart-scenario" });
  for (const state of [first, again]) {
    expect(state.transmitters).toEqual(preview.transmitters);
    expect(state.transmitters.tx1).toMatchObject({ route: "load", shutdownCause: "monitor", spacingOffsetUs: 1 });
    expect(state.transmitters.tx2.route).toBe("antenna");
    expect(state.monitorAction.automaticChangeovers).toBe(1);
    expect(state.monitors.mon1.channels.executive.sourceTransponder).toBe("tx2");
    expect(state.scenario.startedAtMs).toBe(state.nowMs);
    expect(state.parameterEvidence).toMatchObject({ startedAtMs: state.nowMs, lastSequence: 0 });
    expect(state.logs.filter(row => row.message.includes("Automatic changeover"))).toHaveLength(1);
    expect(state.logs.some(row => row.category === "alarm" && /pulse.*spacing.*active/i.test(row.message)
      && row.timestampMs < state.nowMs)).toBe(true);
    expect(state.logs.every(row => row.timestampMs <= state.nowMs && !/scenario/i.test(row.message)
      && !row.message.includes(scenario.name))).toBe(true);
    expect(evaluateDme320Scenario(state).solved).toBe(false);
  }
  expect(first.nowMs).toBe(90_000);
  expect(again.nowMs).toBe(95_000);
  expect(again.parameterEvidence?.runId).not.toBe(first.parameterEvidence?.runId);
  const clean = run(again, { type: "apply-scenario", scenario: createDefaultDme320ScenarioDefinition() });
  expect(clean.logs).toHaveLength(0);
});

it("keeps Bypass and MAINT live and lets the engine choose shutdown if standby is unavailable", () => {
  const initial = createDme320SimulationState();
  const bypass = run(initial, { type: "apply-scenario", scenario: createPulseSpacingDme320Scenario() });
  expect(bypass.monitors.mon1.channels.executive.alarms.pulseSpacingUs.phase).toBe("pending");
  const maintenance = run(run(initial, { type: "set-keylock", mode: "MAINT" }), { type: "apply-scenario", scenario: autoSpacing() });
  expect(advanceDme320Simulation(maintenance, 60_000).monitorAction.automaticChangeovers).toBe(0);
  const scenario = autoSpacing();
  scenario.runtime.faults.push({ id: "hidden", kind: "txu-failure", target: "tx2" });
  const off = run(initial, { type: "apply-scenario", scenario });
  expect(off.monitorAction.automaticShutdowns).toBe(1);
  expect(off.systemShutdown).toBe(true);
});

it("permits equipment Reset after repair without undoing the repair or restarting the attempt", () => {
  const initial = createDme320SimulationState();
  initial.session = { ...initial.session, userId: "operator", level: 3 };
  const first = run(initial, { type: "apply-scenario", scenario: autoSpacing() });
  let state = run(first, { type: "set-keylock", mode: "MAINT" });
  state = run(state, { type: "set-transponder-spacing-offset", transponderId: "tx1", offsetUs: 0 });
  state = run(state, { type: "set-keylock", mode: "LOCAL" });
  state = run(state, { type: "reset-system" });
  expect(state.parameterEvidence?.runId).toBe(first.parameterEvidence?.runId);
  expect(state.transmitters.tx1).toMatchObject({ route: "antenna", shutdown: false, spacingOffsetUs: 0 });
  expect(evaluateDme320Scenario(state).solved).toBe(true);
});

it("uses connection intervals, not login, and never exposes instructor fault identifiers", () => {
  const initial = createDme320SimulationState();
  initial.pmdtConnected = true;
  let state = run(initial, { type: "apply-scenario", scenario: autoSpacing() });
  expect(dme320PmdtHistory(state)).toHaveLength(0);
  state = run(state, { type: "set-keylock", mode: "MAINT" });
  state.pmdtConnected = false;
  state = run(state, { type: "set-keylock", mode: "LOCAL" });
  state.pmdtConnected = true;
  expect(dme320PmdtHistory(state).map(row => row.message)).toEqual(["Keylock changed to MAINT."]);
  expect(state.logs.at(-1)?.message).toContain("LOCAL");
  state = run(state, { type: "inject-fault", fault: { id: "answer-key", kind: "hpa-low-output", target: "tx1" } });
  state = run(state, { type: "clear-fault", faultId: "answer-key" });
  expect(state.logs.some(row => row.message.includes("answer-key"))).toBe(false);
});

it("reset cannot silently repair spacing, even if the monitor holdoff was configured by the author", () => {
  const scenario = autoSpacing();
  scenario.configuration.monitor.powerOnHoldoffMs = 5000;
  scenario.configuration.monitor.monitorActionDelayMs = 2000;
  scenario.configuration.monitor.limits.pulseSpacingUs.alarmDelayMs = 3000;
  const initial = createDme320SimulationState({ nowMs: 20_000 });
  initial.session = { ...initial.session, userId: "operator", level: 3 };
  const first = run(initial, { type: "apply-scenario", scenario });
  expect(first.logs.find(row => row.message.includes("Pulse Spacing alarm active"))?.timestampMs).toBe(16_000);
  const reset = run(first, { type: "reset-system" });
  expect(reset.transmitters.tx1.spacingOffsetUs).toBe(1);
  expect(evaluateDme320Scenario(reset).solved).toBe(false);
});
