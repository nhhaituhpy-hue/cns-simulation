import { createElement } from "react";
import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DmeScenarioSessionPersistence } from "@/components/scenario/scenario-session-persistence";
import { evaluateDme1119aScenario, previewDme1119aScenario, createDelayDriftDme1119aScenario, createHpaChangeoverDme1119aScenario } from "@/lib/dme1119a/scenario";
import { createDmePmdtStore, useDmePmdtStore } from "@/stores/dme-pmdt-store";

function simulator() {
  let time = 0;
  const store = createDmePmdtStore({ now: () => new Date(time) });
  return { get: store.getState, advance(ms: number) { time += ms; store.getState().refreshClock(); } };
}

it("starts Delay with its own history and no spurious HPA recovery", () => {
  const { get } = simulator();
  expect(get().startReviewScenario(createHpaChangeoverDme1119aScenario())).toBe(true);
  expect(get().faultHistory).toHaveLength(2);
  expect(get().startReviewScenario(createDelayDriftDme1119aScenario())).toBe(true);
  const fresh = simulator().get;
  expect(fresh().startReviewScenario(createDelayDriftDme1119aScenario())).toBe(true);
  expect(get().faultHistory.map(row => ({ ...row, id: null }))).toEqual(
    fresh().faultHistory.map(row => ({ ...row, id: null })),
  );
  expect(get().data.alarmLogs).toEqual(fresh().data.alarmLogs);
  expect(get().data.maintenanceLogs).toEqual(fresh().data.maintenanceLogs);
});

function hpa(local: boolean) {
  const scenario = createHpaChangeoverDme1119aScenario();
  Object.assign(scenario.startPolicy, { startLocal: local, integralMonitorBypassed: false, standbyMonitorBypassed: false });
  return scenario;
}

it.each([false, true])("keeps a legacy changeover available to the learner (Local=%s)", (local) => {
  const scenario = hpa(local);
  delete scenario.diagnosis;
  scenario.successCriteria = [{ id: "changeover", kind: "active-transmitter", expected: "tx2" }];
  const { get, advance } = simulator();
  const solved = () => evaluateDme1119aScenario(get().scenario, get().data).solved;
  expect(get().startReviewScenario(scenario)).toBe(true);
  expect(previewDme1119aScenario(scenario).data.monitorTransmitterStatus.antennaSelect).toBe(1);
  expect(solved()).toBe(false);
  advance(7000);
  expect(solved()).toBe(false);
  advance(90000);
  expect(solved()).toBe(false);
  expect(get().actionHistory).toEqual([]);
  expect(get().login("SEC3", "THREE")).toBe(true);
  expect(get().executeRmsCommand("tx-command-transfer")).toBe(true);
  expect(solved()).toBe(true);
});

it("keeps protection when a legacy task still needs a separate intervention", () => {
  const scenario = hpa(false);
  delete scenario.diagnosis;
  scenario.successCriteria.push({ id: "fan-on", kind: "fan-control", expected: "On" });
  const { get } = simulator();
  expect(get().startReviewScenario(scenario)).toBe(true);
  expect(get().data.monitorTransmitterStatus.antennaSelect).toBe(2);
  expect(evaluateDme1119aScenario(get().scenario, get().data).solved).toBe(false);
  expect(get().login("SEC3", "THREE")).toBe(true);
  expect(get().setLocalMode(true)).toBe(true);
  expect(get().executeRmsCommand("rms-command-fan-on")).toBe(true);
  expect(evaluateDme1119aScenario(get().scenario, get().data).solved).toBe(true);
});

it("hands over Remote HPA after protection, not as a student changeover", () => {
  const { get, advance } = simulator();
  const scenario = hpa(false);
  expect(get().startReviewScenario(scenario)).toBe(true);
  expect(get().data.monitorTransmitterStatus).toMatchObject({ mainSelect: 1, antennaSelect: 2, transmitterOn: { tx1: false, tx2: true } });
  expect(previewDme1119aScenario(scenario).data.monitorTransmitterStatus).toEqual(get().data.monitorTransmitterStatus);
  expect(get().actionHistory).toEqual([]);
  expect(get().faultHistory).toHaveLength(2);
  expect(get().faultHistory[0].lcu.antennaSelect).toBe(1);
  expect(get().faultHistory[0].parameters).toContain("Tx Power");
  expect(get().data.monitors.integral.priAlarm).toBe(false);
  advance(90000);
  expect(get().faultHistory).toHaveLength(2);
  expect(get().data.monitorTransmitterStatus.antennaSelect).toBe(2);
});

it("acts on a sustained vote without Apply, discards elapsed time across Bypass", () => {
  const { get, advance } = simulator();
  expect(get().startReviewScenario(hpa(true))).toBe(true);
  expect(get().login("SEC3", "THREE")).toBe(true);
  const delay = get().data.monitorTimers.integralShutdownDelay * 1000;
  advance(delay - 1);
  expect(get().data.monitorTransmitterStatus.antennaSelect).toBe(1);
  expect(get().setMonitorBypass("integral", true)).toBe(true);
  advance(90000);
  expect(get().data.monitorTransmitterStatus.antennaSelect).toBe(1);
  expect(get().setMonitorBypass("integral", false)).toBe(true);
  advance(delay - 1);
  expect(get().data.monitorTransmitterStatus.antennaSelect).toBe(1);
  advance(1);
  expect(get().data.monitorTransmitterStatus.antennaSelect).toBe(2);
  expect(get().configDraft.monitorTransmitterStatus.antennaSelect).toBe(2);
  expect(get().actionHistory.filter(e => e.actor === "system" && e.controlId === "automatic-monitor-transfer")).toHaveLength(1);
});

it("restores the same history and elapsed delay from the existing student checkpoint without replay", () => {
  const definition = hpa(true);
  const context = { userId: "u", sessionKey: "attempt", revisionKey: "r" };
  const first = simulator();
  expect(first.get().startReviewScenario(definition, context)).toBe(true);
  first.advance(6000);
  const { data, configDraft, scenarioStage, scenarioDiagnosticState, faultHistory, scenario } = first.get();
  const evidence = JSON.parse(JSON.stringify({ actionHistory: [], attemptEvents: [], checkpoint: {
    data, configDraft, scenarioStage, scenarioDiagnosticState, savedConfiguration: null, configurationBackup: null,
    needBackup: false, configDirty: false,
  } }));
  const { get, advance } = simulator();
  advance(6000);
  expect(get().startReviewScenario(definition, context)).toBe(true);
  get().restoreScenarioEvidence(evidence);
  expect(get().scenario.startedAt).toBe(scenario.startedAt);
  expect(get().faultHistory).toEqual(faultHistory);
  expect(get().data.alarmLogs).toEqual(data.alarmLogs);
  advance(1000);
  expect(get().data.monitorTransmitterStatus.antennaSelect).toBe(2);
  expect(get().faultHistory).toEqual(faultHistory);
  expect(get().startReviewScenario(definition)).toBe(true);
  expect(get().faultHistory[0].id).not.toBe(faultHistory[0].id);
});

it("hands over both protection steps including the fresh TX2 Integral Delay alarm", () => {
  const scenario = hpa(true);
  scenario.faultInjections.push({ id: "tx2-delay", kind: "reply-delay-drift", transmitter: "tx2", driftUs: 0.6 });
  const live = simulator();
  expect(live.get().startReviewScenario(scenario)).toBe(true);
  const delay = live.get().data.monitorTimers.integralShutdownDelay * 1000;
  live.advance(delay);
  expect(live.get().data.monitorTransmitterStatus.antennaSelect).toBe(2);
  live.advance(delay);
  const history = (state: ReturnType<typeof live.get>) => state.faultHistory.map(row => ({
    antenna: row.lcu.antennaSelect, path: row.path, monitor: row.monitor, parameters: row.parameters, alarmRows: row.alarmRows,
  }));
  expect(history(live.get())).toContainEqual(expect.objectContaining({
    antenna: 2, path: "integral", parameters: expect.arrayContaining(["Delay"]),
  }));
  scenario.startPolicy.startLocal = false;
  const { get, advance } = simulator();
  expect(get().startReviewScenario(scenario)).toBe(true);
  expect(get().data.monitorTransmitterStatus.transmitterOn).toEqual({ tx1: false, tx2: false });
  expect(previewDme1119aScenario(scenario).data.monitorTransmitterStatus).toEqual(get().data.monitorTransmitterStatus);
  expect(get().data.maintenanceLogs.map(row => row.alert).filter(alert => alert.startsWith("Automatic")))
    .toEqual(["Automatic Monitor Shutdown", "Automatic Transfer to TX2"]);
  expect(history(get())).toEqual(history(live.get()));
  advance(90000);
  expect(history(get())).toEqual(history(live.get()));
  expect(get().actionHistory).toEqual([]);
});

it("qualifies a fresh vote on the non-main, then shuts down without ping-pong", () => {
  const definition = hpa(true);
  definition.faultInjections.push({ id: "second", kind: "hpa-fault", transmitter: "tx2", active: true });
  const { get, advance } = simulator();
  expect(get().startReviewScenario(definition)).toBe(true);
  const delay = get().data.monitorTimers.integralShutdownDelay * 1000;
  advance(delay);
  expect(get().data.monitorTransmitterStatus.antennaSelect).toBe(2);
  expect(get().data.monitorTransmitterStatus.transmitterOn.tx2).toBe(true);
  advance(delay);
  expect(get().data.monitorTransmitterStatus.transmitterOn).toEqual({ tx1: false, tx2: false });
  advance(90000);
  expect(get().data.monitorTransmitterStatus.transmitterOn).toEqual({ tx1: false, tx2: false });
});

it("does not combine dissimilar sources into an AND vote (Rev M §2.3.2.10.9)", () => {
  const definition = hpa(true);
  definition.faultInjections = [
    { id: "m1", kind: "monitor-offset", monitor: 1, measurement: "integral", parameter: "Delay Offset", value: 1.2 },
    { id: "m2", kind: "monitor-offset", monitor: 2, measurement: "integral", parameter: "Spacing Offset", value: 1.2 },
  ];
  const { get, advance } = simulator();
  expect(get().startReviewScenario(definition)).toBe(true);
  expect(get().data.integralData.find(r => r.label === "Delay")?.mon1Status).toBe("alarm");
  expect(get().data.integralData.find(r => r.label === "Spacing")?.mon2Status).toBe("alarm");
  expect(get().data.monitors.integral.priAlarm).toBe(false);
  advance(90000);
  expect(get().data.monitorTransmitterStatus.antennaSelect).toBe(1);
});

it("round trips the scoped student history through the actual persistence component", () => {
  vi.useFakeTimers();
  const get = useDmePmdtStore.getState;
  const context = { userId: "owner", sessionKey: "handover", revisionKey: "published:1" };
  try {
    vi.setSystemTime(new Date(0));
    get().reset();
    expect(get().startReviewScenario(hpa(false), context)).toBe(true);
    const first = render(createElement(DmeScenarioSessionPersistence));
    const original = get().faultHistory;
    first.unmount();
    vi.setSystemTime(new Date(90000));
    get().reset();
    expect(get().startReviewScenario(hpa(false), context)).toBe(true);
    const second = render(createElement(DmeScenarioSessionPersistence));
    expect(get().faultHistory).toEqual(original);
    act(() => { get().startReviewScenario(hpa(false)); });
    expect(get().faultHistory[0].id).not.toBe(original[0].id);
    second.unmount();
  } finally {
    get().reset();
    vi.useRealTimers();
  }
});
