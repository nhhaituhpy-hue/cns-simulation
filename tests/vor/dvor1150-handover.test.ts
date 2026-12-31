import { expect, it } from "vitest";
import { createDefaultDvor1150ScenarioDefinition, evaluateDvor1150Scenario, createTx1FaultScenario, previewDvor1150Scenario } from "@/lib/dvor1150";
import { createDvor1150PmdtStore } from "@/stores/dvor1150-pmdt-store";

function simulator() {
  let time = 0;
  const store = createDvor1150PmdtStore({ now: () => new Date(time) });
  return { get: store.getState, advance(ms: number) { time += ms; store.getState().refreshClock(); } };
}

it("derives Full Diagnostics from the carrier path, not the examiner's diagnosis", () => {
  function diagnose(power: number, control: boolean) {
    const scenario = createTx1FaultScenario();
    if (control) {
      scenario.diagnosis!.diagnosticResult = "CONTROL";
      scenario.diagnosis!.diagnosticSubsystem = "Control";
    }
    scenario.configuration.transmitters.tx1.nominal.outputPower = power;
    const { get, advance } = simulator();
    expect(get().initializeStudentScenario(scenario)).toBe(true);
    expect(get().login("SEC3", "THREE")).toBe(true);
    expect(get().runDiagnostics("full")).toBe(true);
    advance(8000);
    return get().diagnosticState;
  }
  const fault = diagnose(0, false);
  expect(diagnose(0, true)).toEqual(fault);
  expect(fault.result).toContain("TX1");
  expect(fault.result).not.toContain("1A3");
  expect(diagnose(100, false).result).not.toContain("CSB");
});

it.each(["tx1", "tx2"] as const)("§6.2.8: %s azimuth test transfers to the other antenna path and keeps this TX on Load", (tx) => {
  const { get, advance } = simulator();
  expect(get().login("SEC3", "THREE")).toBe(true);
  expect(get().setLocalMode(true)).toBe(true);
  if (tx === "tx2") expect(get().setTransmitterMode(tx, "main")).toBe(true);
  get().setConfigValue(`transmitters.${tx}.offsets.azimuthAngle`, 5);
  expect(get().applyConfigChanges()).toBe(true);
  expect(get().derived.transfer.phase).toBe("alarm-detected");
  advance(40000);
  expect(get().derived.activeTransmitter).toBe(tx === "tx1" ? "tx2" : "tx1");
  expect(get().derived.mainTransmitter).toBe(tx);
  expect(get().config.transmitters[tx]).toMatchObject({ enabled: true, load: true, onAir: false });
});

it.each([false, true])("does not finish a legacy drill by changing antenna automatically (Local=%s)", (local) => {
  const scenario = createDefaultDvor1150ScenarioDefinition();
  scenario.startPolicy.startLocal = local;
  scenario.configuration.transmitters.tx1.nominal.outputPower = 0;
  const { get, advance } = simulator();
  const solved = () => evaluateDvor1150Scenario(get().scenario, get().derived, get().config).solved;
  expect(get().initializeStudentScenario(scenario)).toBe(true);
  expect(solved()).toBe(false);
  expect(previewDvor1150Scenario(scenario).snapshot.activeTransmitter).toBe("tx1");
  advance(1000);
  advance(90000);
  expect(solved()).toBe(false);
  expect(get().derived.activeTransmitter).toBe("tx1");
  expect(get().derived.data.faultHistory).toEqual([]);
  expect(get().scenarioAcceptedActionControlIds).toEqual([]);
  expect(get().login("SEC3", "THREE")).toBe(true);
  expect(get().setTransmitterMode("tx2", "main")).toBe(true);
  expect(solved()).toBe(true);
});

it("still protects both failed paths when neither can solve a legacy drill", () => {
  const scenario = createDefaultDvor1150ScenarioDefinition();
  scenario.configuration.transmitters.tx1.nominal.outputPower = 0;
  scenario.configuration.transmitters.tx2.nominal.outputPower = 0;
  scenario.studentEditableFieldIds = ["transmitters.tx1.nominal.outputPower"];
  const { get } = simulator();
  expect(get().initializeStudentScenario(scenario)).toBe(true);
  expect(get().derived.activeTransmitter).toBeNull();
  expect(get().derived.data.faultHistory.map(row => row.alarm.antenna)).toEqual(["tx2", "tx1"]);
  expect(evaluateDvor1150Scenario(get().scenario, get().derived, get().config).solved).toBe(false);
});

it("hands over the protected station immediately without supplying student actions", () => {
  const scenario = createTx1FaultScenario();
  const { get, advance } = simulator();
  expect(get().initializeStudentScenario(scenario)).toBe(true);
  advance(90000);
  expect(get().derived.activeTransmitter).toBe("tx1");
  expect(get().derived.data.faultHistory).toEqual([]);
  scenario.startPolicy.startMonitorBypassed = scenario.startPolicy.startLocal = false;
  expect(get().initializeStudentScenario(scenario)).toBe(true);
  expect(get().derived.activeTransmitter).toBe("tx2");
  expect(get().derived.mainTransmitter).toBe("tx1");
  expect(get().derived.data.faultHistory[0].alarm.antenna).toBe("tx1");
  expect(get().derived.data.faultHistory[0].alarm.monitors.mon1.parameters.rfLevel.status).toBe("alarm");
  expect(get().scenarioAcceptedActionControlIds).toEqual([]);
  expect(previewDvor1150Scenario(scenario).snapshot.activeTransmitter).toBe("tx2");
  advance(90000);
  expect(get().derived.data.faultHistory).toHaveLength(1);
});

it("retains fault time on same-session reload but not across runs or owners", () => {
  const definition = createTx1FaultScenario();
  definition.startPolicy.startLocal = definition.startPolicy.startMonitorBypassed = false;
  const scope = { userId: "u", sessionKey: "one", revisionKey: "1" };
  const first = simulator();
  expect(first.get().initializeStudentScenario(definition, scope)).toBe(true);
  const at = first.get().derived.data.faultHistory[0].alarm.timestamp;
  const second = simulator();
  second.advance(60000);
  expect(second.get().initializeStudentScenario(definition, scope)).toBe(true);
  expect(second.get().derived.data.faultHistory[0].alarm.timestamp).toBe(at);
  expect(second.get().initializeStudentScenario(definition, { ...scope, userId: "other" })).toBe(true);
  expect(second.get().derived.data.faultHistory[0].alarm.timestamp).not.toBe(at);
  expect(second.get().initializeStudentScenario(definition, { ...scope, restart: true })).toBe(true);
  expect(second.get().derived.data.faultHistory[0].alarm.timestamp).not.toBe(at);
});

it("does not replay a completed Local protection trip on reload", () => {
  const definition = createTx1FaultScenario();
  definition.startPolicy.startMonitorBypassed = false;
  const scope = { userId: "u", sessionKey: "local-trip", revisionKey: "1" };
  const first = simulator();
  first.get().initializeStudentScenario(definition, scope);
  first.advance(1000);
  first.advance(40000);
  expect(first.get().derived.activeTransmitter).toBe("tx2");
  const second = simulator();
  second.advance(60000);
  second.get().initializeStudentScenario(definition, scope);
  expect(second.get().derived.activeTransmitter).toBe("tx2");
  second.advance(1000);
  second.advance(50000);
  expect(second.get().derived.data.faultHistory).toEqual(first.get().derived.data.faultHistory);
  expect(second.get().scenarioAcceptedActionControlIds).toEqual([]);
});
