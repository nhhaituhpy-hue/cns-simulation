import { expect, it } from "vitest";
import { reduceDvor220Command } from "@/modules/operations/dvor-220/domain/commands";
import { advanceDvor220Time, deriveDvor220Snapshot } from "@/modules/operations/dvor-220/domain/engine";
import { createCarrierAnd9960DegradationScenario, createDefaultDvor220ScenarioDefinition,
  evaluateDvor220Scenario, previewDvor220Scenario } from "@/modules/operations/dvor-220/domain/scenario";
import { createAuthorizedDvor220State } from "./helpers";

function autoCarrier() {
  const scenario = createCarrierAnd9960DegradationScenario();
  scenario.runtime.startMonitorBypassed = false;
  return scenario;
}

it("opens and restarts at the protected RF path without attributing earlier events to a connected operator", () => {
  const scenario = autoCarrier();
  const initial = createAuthorizedDvor220State({ nowMs: 90_000 });
  const first = reduceDvor220Command(initial, { type: "apply-scenario", scenario }).state;
  const again = reduceDvor220Command(advanceDvor220Time(first, 4000), { type: "restart-scenario" }).state;
  for (const device of [first, again]) {
    const preview = previewDvor220Scenario(scenario, device.nowMs);
    expect(deriveDvor220Snapshot(device).activeTransmitterId).toBe("tx2");
    expect(device.transmitters).toEqual(preview.device.transmitters);
    expect(device.executive).toEqual(preview.device.executive);
    expect(device.transmitters.tx1).toMatchObject({ powerOn: false, path: "load", designation: "main" });
    expect(device.executive.changeoverFlag).toBe(true);
    expect(device.scenario.startedAtMs).toBe(device.nowMs);
    expect(device.parameterEvidence).toMatchObject({ lastSequence: 0, startedAtMs: device.nowMs });
    expect(device.session).toEqual(initial.session);
    expect(device.connection).toEqual(initial.connection);
    expect(device.history.pmdt).toHaveLength(0);
    expect(device.history.lmi.filter(row => /Automatic changeover/.test(row.message))).toHaveLength(1);
    expect(device.history.lmi.every(row => row.timestampMs <= device.nowMs && row.userId === "SYSTEM"
      && !row.message.includes(scenario.name) && !/Scenario/.test(row.message))).toBe(true);
    expect(evaluateDvor220Scenario(device).solved).toBe(false);
  }
  expect(first.nowMs).toBe(90_000);
  expect(again.nowMs).toBe(94_000);
  const clean = reduceDvor220Command(again, { type: "apply-scenario", scenario: createDefaultDvor220ScenarioDefinition() }).state;
  expect(clean.history.lmi).toHaveLength(0);
});

it("records parameter details only for actual MON alarms, before changeover", () => {
  const device = previewDvor220Scenario(autoCarrier(), 90_000).device;
  const rows = device.history.lmi;
  const change = rows.find(row => /Automatic changeover/.test(row.message));
  for (const monitor of ["MON1", "MON2"]) {
    const alarms = rows.filter(row => row.category === "alarm" && row.message.includes(monitor)
      && /CHA.*9960 Hz AM.*active/.test(row.message));
    expect(alarms).toHaveLength(1);
    expect(alarms[0].timestampMs).toBeLessThan(change!.timestampMs);
  }
  expect(rows.some(row => /Azimuth|standby/i.test(row.message))).toBe(false);
});

it("honours MAINT, Bypass and single-transmitter shutdown without bypassing the reset lock", () => {
  const initial = createAuthorizedDvor220State();
  const bypass = reduceDvor220Command(initial, { type: "apply-scenario", scenario: createCarrierAnd9960DegradationScenario() }).state;
  expect(bypass.executive.powerOnHoldoffUntilMs).toBe(15_000);
  const maint = createAuthorizedDvor220State({ keylock: "MAINT" });
  const state = reduceDvor220Command(maint, { type: "apply-scenario", scenario: autoCarrier() }).state;
  expect(deriveDvor220Snapshot(advanceDvor220Time(state, 60_000)).activeTransmitterId).toBe("tx1");
  const scenario = autoCarrier();
  scenario.configuration.station.equipmentVersion = "single";
  scenario.configuration.station.standbyMode = "cold";
  const off = reduceDvor220Command(initial, { type: "apply-scenario", scenario }).state;
  expect(off.executive.phase).toBe("shutdown-locked");
  expect(reduceDvor220Command(off, { type: "reset" }).ok).toBe(false);
});

it("retains the LMI incident, emits a measured clear and allows a real Reset after repair", () => {
  const scenario = autoCarrier();
  const initial = createAuthorizedDvor220State();
  let state = reduceDvor220Command(initial, { type: "apply-scenario", scenario }).state;
  const run = state.parameterEvidence?.runId;
  expect(state.history.lmi.filter(row => /MON1 CHA 9960 Hz AM alarm cleared/.test(row.message))).toHaveLength(1);
  state = reduceDvor220Command(state, { type: "set-monitor-bypass", bypass: true }).state;
  const nominal = createDefaultDvor220ScenarioDefinition().configuration.transmitters.tx1;
  state = reduceDvor220Command(state, { type: "apply-transmitter-helper", transmitterIds: ["tx1"],
    settings: { carrierScalePercent: 100, sidebandPowerW: nominal.sidebandPowerW, trackingEnabled: false } }).state;
  state = reduceDvor220Command(state, { type: "reset" }).state;
  expect(state.parameterEvidence?.runId).toBe(run);
  expect(state.history.lmi.filter(row => /Automatic changeover/.test(row.message))).toHaveLength(1);
  expect(state.history.pmdt.some(row => /Automatic changeover/.test(row.message))).toBe(false);
  expect(state.transmitters.tx1.path).toBe("antenna");
  state = reduceDvor220Command(state, { type: "set-monitor-bypass", bypass: false }).state;
  expect(evaluateDvor220Scenario(advanceDvor220Time(state, 30_000)).solved).toBe(true);
});

it("never exposes instructor fault identifiers or logs while unpowered", () => {
  const scenario = createDefaultDvor220ScenarioDefinition();
  const initial = createAuthorizedDvor220State();
  let state = reduceDvor220Command(initial, { type: "apply-scenario", scenario }).state;
  state = reduceDvor220Command(state, { type: "inject-fault", fault: {
    id: "answer-key", kind: "monitor-hardware", monitorId: "mon1", condition: "fault" } }).state;
  state = reduceDvor220Command(state, { type: "clear-fault", faultId: "answer-key" }).state;
  expect(state.history.lmi.some(row => row.message.includes("answer-key"))).toBe(false);
  scenario.runtime.acAvailable = false;
  scenario.runtime.batteryRemainingMinutes = 0;
  state = reduceDvor220Command(initial, { type: "apply-scenario", scenario }).state;
  expect(state.power.source).toBe("off");
  const count = state.history.lmi.length;
  expect(advanceDvor220Time(state, 10_000).history.lmi).toHaveLength(count);
});
