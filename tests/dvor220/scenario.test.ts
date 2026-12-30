import { describe, expect, it } from "vitest";

import { reduceDvor220Command } from "@/modules/operations/dvor-220/domain/commands";
import {
  advanceDvor220Time,
  deriveDvor220Snapshot,
} from "@/modules/operations/dvor-220/domain/engine";
import {
  createCarrierAnd9960DegradationScenario,
  createDefaultDvor220ScenarioDefinition,
  evaluateDvor220Scenario,
  parseDvor220ScenarioDefinition,
} from "@/modules/operations/dvor-220/domain/scenario";
import { createAuthorizedDvor220State } from "./helpers";

const nominalTx1Settings = {
  carrierScalePercent: 100,
  sidebandPowerW: {
    usbCos: 1,
    usbSin: 1,
    lsbCos: 1,
    lsbSin: 1,
  },
  trackingEnabled: false,
};

describe("MOPIENS DVOR 220 training scenarios", () => {
  it("creates a correctable carrier and 9960 Hz degradation", () => {
    const scenario = createCarrierAnd9960DegradationScenario();
    let state = createAuthorizedDvor220State({ nowMs: 0 });

    const started = reduceDvor220Command(state, {
      type: "apply-scenario",
      scenario,
    });
    expect(started.ok).toBe(true);
    state = advanceDvor220Time(started.state, 200);

    let snapshot = deriveDvor220Snapshot(state);
    expect(snapshot.pdc.carrierPowerW).toBe(50);
    expect(snapshot.monitors.mon1.channels.cha.readings.am9960Hz.value).toBe(24);
    expect(snapshot.serviceStatus).toBe("alarm");
    expect(evaluateDvor220Scenario(state, snapshot)).toMatchObject({
      solved: false,
      correctable: true,
    });

    const corrected = reduceDvor220Command(state, {
      type: "apply-transmitter-helper",
      transmitterIds: ["tx1"],
      settings: nominalTx1Settings,
    });
    expect(corrected.ok).toBe(true);
    state = advanceDvor220Time(corrected.state, 200);
    snapshot = deriveDvor220Snapshot(state);

    expect(snapshot.pdc.carrierPowerW).toBe(100);
    expect(snapshot.monitors.mon1.channels.cha.readings.am9960Hz.value).toBe(30);
    expect(snapshot.serviceStatus).toBe("normal");
    expect(evaluateDvor220Scenario(state, snapshot).solved).toBe(false);
    state = reduceDvor220Command(state, { type: "set-monitor-bypass", bypass: false }).state;
    expect(evaluateDvor220Scenario(state).solved).toBe(true);
    state = reduceDvor220Command(state, { type: "restart-scenario" }).state;
    expect(state.monitors.mon1.bypassRequested).toBe(true);
    expect(evaluateDvor220Scenario(advanceDvor220Time(state, 200)).solved).toBe(false);
  });

  it("blocks every non-volatile transmitter save while a scenario is active", () => {
    let state = createAuthorizedDvor220State({ nowMs: 0 });
    state = reduceDvor220Command(state, {
      type: "apply-scenario",
      scenario: createCarrierAnd9960DegradationScenario(),
    }).state;
    state = reduceDvor220Command(state, {
      type: "apply-transmitter-helper",
      transmitterIds: ["tx1"],
      settings: nominalTx1Settings,
    }).state;
    const flashBeforeSave = structuredClone(state.configuration.flash);

    const helperSave = reduceDvor220Command(state, {
      type: "save-transmitter-helper",
      transmitterIds: ["tx1"],
    });
    const profileSave = reduceDvor220Command(state, { type: "save-profile" });

    expect(helperSave).toMatchObject({
      ok: false,
      error: expect.stringContaining("session-only training scenario"),
    });
    expect(profileSave).toMatchObject({
      ok: false,
      error: expect.stringContaining("session-only training scenario"),
    });
    expect(helperSave.state.configuration.flash).toEqual(flashBeforeSave);
    expect(profileSave.state.configuration.flash).toEqual(flashBeforeSave);
  });

  it("restores the scenario baseline and ends at the TST defaults", () => {
    let state = createAuthorizedDvor220State({ nowMs: 0 });
    state = reduceDvor220Command(state, {
      type: "apply-scenario",
      scenario: createCarrierAnd9960DegradationScenario(),
    }).state;
    state = reduceDvor220Command(state, {
      type: "apply-transmitter-helper",
      transmitterIds: ["tx1"],
      settings: nominalTx1Settings,
    }).state;

    const restored = reduceDvor220Command(state, { type: "restart-scenario" });
    expect(restored.ok).toBe(true);
    expect(restored.state.configuration.running.transmitters.tx1).toMatchObject({
      carrierScalePercent: 50,
      sidebandPowerW: {
        usbCos: 0.32,
        usbSin: 0.32,
        lsbCos: 0.32,
        lsbSin: 0.32,
      },
    });

    const ended = reduceDvor220Command(restored.state, { type: "end-scenario" });
    expect(ended.ok).toBe(true);
    expect(ended.state.scenario.active).toBe(false);
    expect(ended.state.configuration.running.station).toMatchObject({
      stationName: "Đài TEST",
      identCode: "TST",
      carrierPowerW: 100,
    });
  });

  it("round-trips valid JSON and marks raw monitor overrides as non-correctable", () => {
    const scenario = createDefaultDvor220ScenarioDefinition();
    scenario.runtime.measurementOverrides.push({
      monitorId: "mon1",
      channelId: "cha",
      parameter: "am9960Hz",
      value: 12,
    });

    const parsed = parseDvor220ScenarioDefinition(
      JSON.parse(JSON.stringify(scenario)) as unknown,
    );
    expect(parsed).toEqual(scenario);

    const started = reduceDvor220Command(createAuthorizedDvor220State(), {
      type: "apply-scenario",
      scenario: parsed!,
    });
    const evaluation = evaluateDvor220Scenario(started.state);

    expect(evaluation.correctable).toBe(false);
    expect(evaluation.solved).toBe(false);
    expect(evaluation.blockers).toEqual([
      "Forced Monitor overrides are active and can hide PMDT corrections.",
    ]);
  });
});

describe('DVOR 220 v1 Environmental Setup compatibility', () => {
  it('fills only a missing configuration.environment and preserves runtime alarms and caller input', () => {
    const current = createCarrierAnd9960DegradationScenario();
    current.runtime.environment.smoke = true;
    const legacy = structuredClone(current);
    Reflect.deleteProperty(legacy.configuration, 'environment');
    const parsed = parseDvor220ScenarioDefinition(legacy);
    expect(parsed).not.toBeNull();
    expect(parsed).toEqual(current);
    expect(legacy.configuration).not.toHaveProperty('environment');
    parsed!.configuration.environment.analogInputs[0] = true;
    expect(parseDvor220ScenarioDefinition(legacy)).toEqual(current);
  });
  it('keeps explicit environmental settings; rejects null, partial and invalid IO, or other missing keys', () => {
    const d = createDefaultDvor220ScenarioDefinition();
    d.configuration.environment.analogInputs[1] = true;
    expect(parseDvor220ScenarioDefinition(d)).toEqual(d);
    for (const environment of [null, {}, {...d.configuration.environment, digitalInputs: [false]},
      {...d.configuration.environment, analogInputs: Array(8).fill('bad')}]) {
      expect(parseDvor220ScenarioDefinition({...d, configuration: {...d.configuration,environment}})).toBeNull();
    }
    Reflect.deleteProperty(d.configuration, 'environment');
    Reflect.deleteProperty(d.configuration, 'monitor');
    expect(parseDvor220ScenarioDefinition(d)).toBeNull();
  });
});
