import { expect, it } from "vitest";
import { getDme320GuideStep } from "@/lib/scenarios/guide-mopiens-dme320";
import { createDme320SimulationState, executeDme320Command } from "@/modules/operations/dme-320/domain/engine";
import { createDefaultDme320ScenarioDefinition, createHardwareDme320Scenario, evaluateDme320Scenario } from "@/modules/operations/dme-320/domain/scenario";
import type { Dme320Command, Dme320SimulationState } from "@/modules/operations/dme-320/domain/types";

function run(state: Dme320SimulationState, command: Dme320Command) {
  const result = executeDme320Command(state, command);
  expect(result.accepted, result.message).toBe(true);
  return result.state;
}

function operator() {
  const state = createDme320SimulationState();
  state.session = { ...state.session, userId: "student", level: 3, origin: "local" };
  return state;
}

it("guides a TX2 offset through MAINT and back to LOCAL without claiming an early solve", () => {
  const scenario = createDefaultDme320ScenarioDefinition();
  scenario.runtime.spacingOffsetsUs.tx2 = -1.2;
  let state = run(operator(), { type: "apply-scenario", scenario });
  expect(getDme320GuideStep(state)?.text).toContain("Keylock → MAINT");
  state = run(state, { type: "set-keylock", mode: "MAINT" });
  expect(getDme320GuideStep(state)?.text).toMatch(/TXP Advanced Control.*TX2 Spacing Offset.*0 µs.*Apply/);
  state = run(state, { type: "set-transponder-spacing-offset", transponderId: "tx2", offsetUs: 0 });
  expect(getDme320GuideStep(state)?.text).toContain("Keylock → LOCAL");
  expect(getDme320GuideStep(state)?.solved).not.toBe(true);
  state = run(state, { type: "set-keylock", mode: "LOCAL" });
  expect(evaluateDme320Scenario(state).solved).toBe(true);
  expect(getDme320GuideStep(state)?.solved).toBe(true);
});

it("requires bypass for a TX2 draft and never applies an unrelated field", () => {
  const scenario = createDefaultDme320ScenarioDefinition();
  scenario.runtime.startMonitorBypassed = false;
  scenario.configuration.transmitters.tx2.outputPowerPercent = 25;
  let state = run(operator(), { type: "apply-scenario", scenario });
  expect(getDme320GuideStep(state)?.text).toContain("Bypass Both");
  for (const monitorId of ["mon1", "mon2"] as const) state = run(state, { type: "set-monitor-mode", monitorId, mode: "bypass" });
  const before = structuredClone(state);
  expect(getDme320GuideStep(state)?.text).toMatch(/Transponder Setup.*TX2.*Output Power.*100 %/);
  expect(state).toEqual(before);
  const config = structuredClone(state.config.running);
  config.transmitters.tx2.outputPowerPercent = 100;
  state = run(state, { type: "set-draft-config", config });
  expect(getDme320GuideStep(state)?.text).toContain("Edit → Apply");
  config.station.stationName = "Unrelated";
  expect(getDme320GuideStep(run(state, { type: "set-draft-config", config }))?.text).toContain("Restore Draft");
  expect(getDme320GuideStep(run(state, { type: "apply-draft" }))?.solved).toBe(true);
});

it("requires maintenance access to clear an injected hardware fault", () => {
  const state = run(operator(), { type: "apply-scenario", scenario: createHardwareDme320Scenario() });
  expect(getDme320GuideStep({ ...state, session: { ...state.session, level: 2 } })?.text).toContain("Level 3");
  expect(getDme320GuideStep(run(state, { type: "set-keylock", mode: "MAINT" }))?.text).toMatch(/Fault Controls.*TX1.*Clear/);
});

it("uses channel-relative targets rather than assuming zero and never claims success on draft", () => {
  const scenario = createDefaultDme320ScenarioDefinition();
  const band = scenario.configuration.monitor.limits.timeDelayUs;
  Object.assign(band, { nominal: Number(band.nominal) + 2, warningLow: Number(band.warningLow) + 2,
    warningHigh: Number(band.warningHigh) + 2, alarmLow: Number(band.alarmLow) + 2, alarmHigh: Number(band.alarmHigh) + 2 });
  const state = run(operator(), { type: "apply-scenario", scenario });
  expect(getDme320GuideStep(state)?.text).toMatch(/Station Setup.*Reply Delay Offset.*2 µs/);
  const config = structuredClone(state.config.draft);
  config.station.delayOffsetUs = 2;
  const pending = run(state, { type: "set-draft-config", config });
  expect(getDme320GuideStep(pending)?.id).toBe("apply");
  expect(getDme320GuideStep(run(pending, { type: "apply-draft" }))?.solved).toBe(true);
});
