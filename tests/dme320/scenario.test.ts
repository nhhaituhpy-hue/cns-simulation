import { evaluateScenarioExamResult } from "@/lib/scenario-exams/evaluation";
import { sanitizeScenarioExamPayload } from "@/lib/scenario-exams/results";
import { getDme320GuideStep } from "@/lib/scenarios/guide-mopiens-dme320";
import { describe, expect, it } from "vitest";
import {
  advanceDme320Simulation,
  createDme320SimulationState,
  executeDme320Command,
  previewDme320Scenario,
  rebaseChannelDependentMonitorLimits,
} from "@/modules/operations/dme-320/domain/engine";
import {
  DME320_BUILT_IN_SCENARIOS,
  createDefaultDme320ScenarioDefinition,
  createHardwareDme320Scenario,
  createLowPowerDme320Scenario,
  createPulseSpacingDme320Scenario,
  evaluateDme320Scenario,
  parseDme320ScenarioDefinition,
  setDme320ScenarioFault,
  setDme320ScenarioOverride,
  validateDme320ScenarioDefinition,
} from "@/modules/operations/dme-320/domain/scenario";
import type {
  Dme320Command,
  Dme320ScenarioDefinition,
  Dme320SimulationState,
} from "@/modules/operations/dme-320/domain/types";
import { DEFAULT_DME320_ACCOUNTS } from "@/modules/operations/dme-320/domain/defaults";

function run(state: Dme320SimulationState, command: Dme320Command) {
  const result = executeDme320Command(state, command);
  expect(result.accepted, result.message).toBe(true);
  return result.state;
}

function operator(level = 2) {
  const account = DEFAULT_DME320_ACCOUNTS.find((item) => item.level === level)!;
  return run(createDme320SimulationState(), {
    type: "login",
    userId: account.userId,
    password: account.password,
    origin: "local",
  });
}

describe("DME 320 scenario lifecycle and recovery", () => {
  it.each(DME320_BUILT_IN_SCENARIOS)(
    "round-trips and previews $label without mutating its definition",
    ({ create }) => {
      const definition = create();
      const copy = structuredClone(definition);
      expect(parseDme320ScenarioDefinition(JSON.parse(JSON.stringify(definition)))).toEqual(definition);
      const preview = previewDme320Scenario(definition);
      expect(preview.scenario.active).toBe(true);
      expect(definition).toEqual(copy);
    },
  );

  it("starts normally from the default preset and is not solved without an active scenario", () => {
    expect(evaluateDme320Scenario(createDme320SimulationState()).solved).toBe(false);
    expect(
      evaluateDme320Scenario(previewDme320Scenario(createDefaultDme320ScenarioDefinition())).solved,
    ).toBe(true);
  });

  it("recovers low power using ordinary PMDT setup and does not save scenario changes", () => {
    let state = run(operator(), { type: "apply-scenario", scenario: createLowPowerDme320Scenario() });
    const flash = structuredClone(state.config.flash);
    state = advanceDme320Simulation(state, 1000);
    const data = state.monitors.mon1.channels.executive;
    expect(data.readings.peakPowerWatts.value).toBe(400);
    expect(data.readings.erpDb.value).toBeCloseTo(10 * Math.log10(0.4));
    expect(state.serviceStatus).toBe("alarm");
    expect(evaluateDme320Scenario(state)).toMatchObject({ solved: false, correctable: true });
    const initialPower = state.config.running.transmitters.tx1.outputPowerPercent;
    const config = structuredClone(state.config.running);
    config.transmitters.tx1.outputPowerPercent = 100;
    state = run(state, { type: "set-draft-config", config });
    state = run(state, { type: "apply-draft" });
    expect(evaluateDme320Scenario(state).solved).toBe(false);
    state = auto(state);
    expect(evaluateDme320Scenario(state).solved).toBe(true);
    expect(state.config.flash).toEqual(flash);
    expect(executeDme320Command(state, { type: "save-running-to-flash" })).toMatchObject({
      accepted: false,
      message: expect.stringContaining("session-only"),
      state,
    });
    // Session-only evidence records effective Apply; flash remains unchanged.
    expect(state.parameterChangeLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ nativeFieldId: "transmitters.tx1.outputPowerPercent", before: initialPower,
        after: 100, phase: "apply", moduleId: "dme-320", scenarioId: state.scenario.definition!.id }),
    ]));
  });

  function apply(state: Dme320SimulationState, change: (c: Dme320SimulationState["config"]["running"]) => void) {
    const config = structuredClone(state.config.running);
    change(config);
    return run(run(state, { type: "set-draft-config", config }), { type: "apply-draft" });
  }

  function expectGrade(state: Dme320SimulationState, expected: boolean) {
    const payload = sanitizeScenarioExamPayload({ simulation: state }) as Record<string, unknown>;
    const grade = evaluateScenarioExamResult("dme-320", state.scenario.definition, payload);
    expect([evaluateDme320Scenario(state).solved, grade.status]).toEqual([expected, expected ? "SOLVED" : "IN_PROGRESS"]);
  }

  function auto(state: Dme320SimulationState) {
    for (const monitorId of ["mon1", "mon2"] as const) state = run(state, { type: "set-monitor-mode", monitorId, mode: "auto" });
    return state;
  }

  it("rejects widening Peak Power and ERP at 400 W on PMDT and server, even for a renamed copy", () => {
    const scenario = createLowPowerDme320Scenario();
    scenario.id = "renamed";
    scenario.name = "Ca trực";
    let state = run(operator(), { type: "apply-scenario", scenario });
    state = apply(state, c => {
      Object.assign(c.monitor.limits.peakPowerWatts, { alarmLow: 200, warningLow: 300 });
      Object.assign(c.monitor.limits.erpDb, { alarmLow: -6, warningLow: -5 });
    });
    expect(state.serviceStatus).toBe("normal");
    expect(state.monitors.mon1.channels.executive.readings.peakPowerWatts.value).toBe(400);
    expectGrade(state, false);
    expectGrade(auto(state), false);
    expect(getDme320GuideStep(state)?.text).toContain("Monitor Limit Setup");
    const full = apply(state, c => { c.transmitters.tx1.outputPowerPercent = 100; });
    expectGrade(auto(full), false);
    expectGrade(auto(apply(full, c => { c.monitor.limits = structuredClone(scenario.configuration.monitor.limits); })), true);
  });

  it("checks assigned power and actual readings, not only absence of alarm or the selected TX", () => {
    const scenario = createLowPowerDme320Scenario();
    let state = run(operator(), { type: "apply-scenario", scenario });
    state = apply(state, c => { c.transmitters.tx1.outputPowerPercent = 90; });
    expect(state.serviceStatus).toBe("normal");
    expectGrade(auto(state), false);
    expect(getDme320GuideStep(state)?.text).toContain("100 %");
    const full = apply(state, c => { c.transmitters.tx1.outputPowerPercent = 100; });
    expectGrade(full, false);
    expect(getDme320GuideStep(full)?.text).toContain("Set Both Auto");
    const one = run(full, { type: "set-monitor-mode", monitorId: "mon1", mode: "auto" });
    expectGrade(one, false);
    expect(getDme320GuideStep(one)?.text).toContain("Set Both Auto");
    const recovered = auto(full);
    expectGrade(recovered, true);
    expect(getDme320GuideStep(recovered)?.solved).toBe(true);
    expectGrade(run(recovered, { type: "changeover" }), false);
    const swapped = run(state, { type: "changeover" });
    expect(getDme320GuideStep(swapped)?.text).toContain("100 %");
    expect(swapped.transmitters.tx2.route).toBe("antenna");
    const repairedOnLoad = apply(swapped, c => { c.transmitters.tx1.outputPowerPercent = 100; });
    expect(getDme320GuideStep(repairedOnLoad)?.text).toContain("Change Over");
    const stale = structuredClone(recovered);
    stale.config.running.transmitters.tx1.outputPowerPercent = 40;
    expectGrade(stale, false);
    const changedBase = apply(state, c => { c.station.powerOutputWatts = 1100; c.transmitters.tx1.outputPowerPercent = 100; });
    expectGrade(auto(changedBase), false);
  });

  it("applies frozen limits to pre-existing definitions even without the new exercise targets", () => {
    const scenario = createDefaultDme320ScenarioDefinition();
    scenario.configuration.transmitters.tx2.outputPowerPercent = 40;
    const state = run(operator(), { type: "apply-scenario", scenario });
    const widened = apply(state, c => {
      Object.assign(c.monitor.limits.peakPowerWatts, { alarmLow: 200, warningLow: 300 });
      Object.assign(c.monitor.limits.erpDb, { alarmLow: -6, warningLow: -5 });
    });
    expectGrade(widened, false);
    expectGrade(apply(state, c => { c.station.standbyMode = "cold"; }), false);
    expectGrade(apply(state, c => { c.transmitters.tx2.outputPowerPercent = 100; }), true);
  });

  it("uses the assigned main TX2, rejects stale monitor values and protection edits", () => {
    const d = createLowPowerDme320Scenario();
    d.runtime.mainTransponder = "tx2";
    d.configuration.transmitters.tx1.outputPowerPercent = 100;
    d.configuration.transmitters.tx2.outputPowerPercent = 40;
    const state = run(operator(), { type: "apply-scenario", scenario: d });
    const fixed = apply(state, c => { c.transmitters.tx2.outputPowerPercent = 100; });
    expectGrade(auto(fixed), true);
    const mismatch = auto(fixed);
    mismatch.monitors.mon2.channels.executive.readings.peakPowerWatts.value = 400;
    expectGrade(mismatch, false);
    expectGrade(auto(apply(fixed, c => { c.monitor.monitorActionDelayMs += 100; })), false);
    expectGrade(auto(apply(fixed, c => { c.monitor.limits.erpDb.classification = "primary"; })), false);
  });

  it("preserves legacy criteria, rejecting invalid or unknown flags", () => {
    const invalidPower = createLowPowerDme320Scenario();
    invalidPower.configuration.station.powerOutputWatts = 0;
    expect(parseDme320ScenarioDefinition(invalidPower)).toBeNull();
    const d = createDefaultDme320ScenarioDefinition();
    delete d.successCriteria.requireMainPowerRecovery;
    expect(parseDme320ScenarioDefinition(d)).toStrictEqual(d);
    expectGrade(previewDme320Scenario(d), true);
    for (const patch of [{ requireMainPowerRecovery: "yes" }, { requireMainPowerRecovery: null }, { requireOther: false }]) {
      expect(parseDme320ScenarioDefinition({ ...d, successCriteria: { ...d.successCriteria, ...patch } })).toBeNull();
    }
  });

  it("does not turn a client claim of healthy readings into a successful server evaluation", () => {
    const d = createLowPowerDme320Scenario();
    const state = run(operator(), { type: "apply-scenario", scenario: d });
    const fixed = auto(apply(state, c => { c.transmitters.tx1.outputPowerPercent = 100; }));
    const payload = sanitizeScenarioExamPayload({ simulation: fixed }) as { simulation: Dme320SimulationState };
    payload.simulation.config.running.transmitters.tx1.outputPowerPercent = 90;
    payload.simulation.scenario.definition = createDefaultDme320ScenarioDefinition();
    expect(evaluateScenarioExamResult("dme-320", d, payload).solved).toBe(false);
  });

  it("keeps an assigned primary warning visible even when all live warning bands are widened", () => {
    const d = createDefaultDme320ScenarioDefinition();
    d.successCriteria = { requireServiceNormal: false, requireMonitorChannelsNormal: false,
      requireNoPrimaryAlarm: true, requireNoActiveFaults: false };
    d.configuration.station.delayOffsetUs = 0.3;
    const state = run(operator(), { type: "apply-scenario", scenario: d });
    const relaxed = apply(state, c => { c.monitor.limits.timeDelayUs.warningHigh = 50.35; });
    expect(relaxed.monitors.mon1.channels.executive.alarms.timeDelayUs.phase).toBe("normal");
    expectGrade(relaxed, false);
    expectGrade(apply(state, c => { c.station.delayOffsetUs = 0; }), true);
  });

  it("requires real correction rather than Bypass or switching to a healthy standby", () => {
    let state = run(operator(), { type: "apply-scenario", scenario: createLowPowerDme320Scenario() });
    expect(evaluateDme320Scenario(state).solved).toBe(false);
    state = run(state, { type: "changeover" });
    expect(state.serviceStatus).toBe("normal");
    expect(state.monitors.mon1.channels.standby.readings.peakPowerWatts.value).toBe(400);
    expect(evaluateDme320Scenario(state).solved).toBe(false);
  });

  it("repairs pulse spacing with level-3 maintenance then returns to LOCAL", () => {
    let state = run(operator(3), { type: "apply-scenario", scenario: createPulseSpacingDme320Scenario() });
    expect(state.monitors.mon1.channels.executive.readings.pulseSpacingUs.value).toBe(13);
    expect(evaluateDme320Scenario(state).solved).toBe(false);
    state = run(state, { type: "set-keylock", mode: "MAINT" });
    state = run(state, { type: "set-transponder-spacing-offset", transponderId: "tx1", offsetUs: 0 });
    expect(evaluateDme320Scenario(state).solved).toBe(false);
    state = run(state, { type: "set-keylock", mode: "LOCAL" });
    expect(evaluateDme320Scenario(state).solved).toBe(true);
  });

  it("keeps authored monitor limits fixed when a student corrects the delay offset", () => {
    const scenario = createDefaultDme320ScenarioDefinition();
    scenario.configuration.station.delayOffsetUs = 1;
    let state = run(operator(), { type: "apply-scenario", scenario });
    expect(evaluateDme320Scenario(state).solved).toBe(false);
    const referenceLimits = structuredClone(state.config.running.monitor.limits.timeDelayUs);
    const config = structuredClone(state.config.running);
    config.station.delayOffsetUs = 0;
    state = run(state, { type: "set-draft-config", config });
    state = run(state, { type: "apply-draft" });
    expect(state.config.running.monitor.limits.timeDelayUs).toEqual(referenceLimits);
    expect(state.monitors.mon1.channels.executive.readings.timeDelayUs.value).toBe(50);
    expect(evaluateDme320Scenario(state).solved).toBe(true);
  });

  it("clears a typed hardware fault and refuses success while a raw override is active", () => {
    let state = run(operator(), { type: "apply-scenario", scenario: createHardwareDme320Scenario() });
    expect(evaluateDme320Scenario(state).solved).toBe(false);
    state = run(state, { type: "clear-fault", faultId: state.faults[0].id });
    expect(evaluateDme320Scenario(state).solved).toBe(true);
    const key = { monitorId: "mon1", channel: "executive", parameter: "erpDb" } as const;
    state = run(state, { type: "inject-measurement", override: { ...key, value: 0 } });
    expect(evaluateDme320Scenario(state)).toMatchObject({ correctable: false, solved: false });
    state = run(state, { type: "clear-measurement", ...key });
    expect(evaluateDme320Scenario(state).solved).toBe(true);
  });

  it.each(["restart-scenario", "reset-system", "reboot"] as const)(
    "%s restores stimuli without losing the original profiles",
    (type) => {
      let state = operator();
      const original = structuredClone(state.config);
      state = run(state, { type: "apply-scenario", scenario: createLowPowerDme320Scenario() });
      const config = structuredClone(state.config.running);
      config.transmitters.tx1.outputPowerPercent = 100;
      state = run(state, { type: "load-running-config", config });
      const revision = state.equipmentResetRevision;
      state = run(state, { type });
      expect(state.config.running.transmitters.tx1.outputPowerPercent).toBe(40);
      expect(state.config.flash).toEqual(original.flash);
      expect(state.equipmentResetRevision).toBeGreaterThan(revision);
      expect(state.scenario.active).toBe(true);
      if (type === "reboot") expect(state.session.level).toBe(0);
      state = run(state, { type: "end-scenario" });
      expect(state.config).toEqual(original);
      expect(state.scenario.active).toBe(false);
    },
  );

  it("preserves unsaved Draft/Running/Flash and restores the initial profiles after replacing a scenario", () => {
    let state = operator();
    state.config.running.station.stationName = "Personal running";
    state.config.draft.station.stationName = "Unsaved draft";
    state.config.draftDirty = true;
    state.config.flashDirty = true;
    const original = structuredClone(state.config);
    const account = state.session.userId;
    state = run(state, { type: "apply-scenario", scenario: createLowPowerDme320Scenario() });
    state = run(state, { type: "apply-scenario", scenario: createHardwareDme320Scenario() });
    state = run(state, { type: "end-scenario" });
    expect(state.config).toEqual(original);
    expect(state.session.userId).toBe(account);
    expect(state.faults).toEqual([]);
    expect(state.measurementOverrides).toEqual([]);
    expect(state.logs.at(-1)?.message).toContain("previous");
  });

  it("routes TX2 to antenna, treats cold standby as intentional, and never skips a failed monitor", () => {
    const scenario = createDefaultDme320ScenarioDefinition();
    scenario.runtime.mainTransponder = "tx2";
    scenario.configuration.station.standbyMode = "cold";
    let state = run(operator(), { type: "apply-scenario", scenario });
    expect(state.transmitters.tx2.route).toBe("antenna");
    expect(state.transmitters.tx1.dcPower).toBe("off");
    expect(state.monitors.mon2.channels.executive.sourceTransponder).toBe("tx2");
    expect(evaluateDme320Scenario(state).solved).toBe(true);
    state = run(state, {
      type: "inject-fault",
      fault: { id: "bad-monitor", kind: "monitor-failure", target: "mon2" },
    });
    expect(evaluateDme320Scenario(state).solved).toBe(false);
  });

  it("applies power and thermal stimuli through the existing engine", () => {
    const scenario = createDefaultDme320ScenarioDefinition();
    scenario.runtime.acAvailable = false;
    scenario.runtime.batteries.battery1.connected = false;
    scenario.runtime.batteries.battery2.connected = false;
    let state = run(operator(), { type: "apply-scenario", scenario });
    expect(state.power.source).toBe("off");
    expect(state.serviceStatus).toBe("shutdown");
    scenario.runtime.acAvailable = true;
    scenario.runtime.temperaturesC.tx1 = 100;
    state = run(state, { type: "apply-scenario", scenario });
    expect(state.transmitters.tx1.shutdownCause).toBe("thermal");
    expect(evaluateDme320Scenario(state).solved).toBe(false);
  });

  it("rebases channel-dependent limits for a normal Y-channel authoring baseline", () => {
    const scenario = createDefaultDme320ScenarioDefinition();
    const previous = structuredClone(scenario.configuration);
    scenario.configuration.station.channel = { number: 45, suffix: "Y" };
    rebaseChannelDependentMonitorLimits(previous, scenario.configuration);
    const state = previewDme320Scenario(scenario);
    expect(state.monitors.mon1.channels.executive.readings.timeDelayUs.value).toBe(56);
    expect(state.monitors.mon1.channels.executive.readings.pulseSpacingUs.value).toBe(30);
    expect(evaluateDme320Scenario(state).solved).toBe(true);
  });

  it("isolates editor definitions from the running exercise and preserves equipment permissions", () => {
    const definition = createLowPowerDme320Scenario();
    const state = run(createDme320SimulationState(), { type: "apply-scenario", scenario: definition });
    definition.configuration.transmitters.tx1.outputPowerPercent = 99;
    expect(state.config.running.transmitters.tx1.outputPowerPercent).toBe(40);
    expect(executeDme320Command(state, { type: "apply-draft" }).accepted).toBe(false);
    expect(executeDme320Command(state, { type: "reset-system" }).accepted).toBe(false);
  });
});

describe("DME 320 scenario authoring validation", () => {
  const malformed: Array<[string, (scenario: Dme320ScenarioDefinition) => void]> = [
    [
      "blank ID",
      (s) => {
        s.id = " ";
      },
    ],
    [
      "invalid main TX",
      (s) => {
        s.runtime.mainTransponder = "tx9" as "tx1";
      },
    ],
    [
      "NaN runtime",
      (s) => {
        s.runtime.temperaturesC.tx1 = NaN;
      },
    ],
    [
      "invalid classification",
      (s) => {
        s.configuration.monitor.limits.erpDb.classification = "bad" as "primary";
      },
    ],
    [
      "invalid voting",
      (s) => {
        s.configuration.monitor.votingLogic = "bad" as "AND";
      },
    ],
    [
      "empty criteria",
      (s) => {
        for (const key of Object.keys(s.successCriteria) as Array<keyof typeof s.successCriteria>)
          s.successCriteria[key] = false;
      },
    ],
    [
      "incorrect fault target",
      (s) => {
        s.runtime.faults = [{ id: "bad", kind: "hpa-low-output", target: "mon1" }];
      },
    ],
    [
      "duplicate fault",
      (s) => {
        s.runtime.faults = [
          { id: "same", kind: "txu-failure", target: "tx1" },
          { id: "same", kind: "txu-failure", target: "tx2" },
        ];
      },
    ],
    [
      "wrong numeric override type",
      (s) => {
        s.runtime.measurementOverrides = [
          { monitorId: "mon1", channel: "executive", parameter: "erpDb", value: "12" },
        ];
      },
    ],
    [
      "wrong IDENT type",
      (s) => {
        s.runtime.measurementOverrides = [
          { monitorId: "mon1", channel: "executive", parameter: "identCode", value: 12 },
        ];
      },
    ],
    [
      "invalid IDENT nominal",
      (s) => {
        s.configuration.monitor.limits.identCode.nominal = "12345";
      },
    ],
  ];
  it.each(malformed)("rejects %s without changing live state", (_, mutate) => {
    const scenario = createDefaultDme320ScenarioDefinition();
    mutate(scenario);
    expect(parseDme320ScenarioDefinition(scenario)).toBeNull();
    const state = createDme320SimulationState();
    const result = executeDme320Command(state, { type: "apply-scenario", scenario });
    expect(result.accepted).toBe(false);
    expect(result.state).toBe(state);
  });

  it.each([null, [], {}, { runtime: {} }, "not JSON"])(
    "rejects incomplete definitions without throwing",
    (value) => {
      expect(parseDme320ScenarioDefinition(value)).toBeNull();
    },
  );

  it("accepts nullable bounds and trims metadata consistently", () => {
    const scenario = createDefaultDme320ScenarioDefinition();
    scenario.configuration.monitor.limits.erpDb.alarmLow = null;
    scenario.configuration.monitor.limits.peakPowerWatts.alarmHigh = 1500;
    scenario.id = "  test-id  ";
    scenario.description = "";
    expect(parseDme320ScenarioDefinition(scenario)).toMatchObject({ id: "test-id", description: "" });
    expect(validateDme320ScenarioDefinition(scenario)).toEqual([]);
  });

  it("updates/removes imported fault IDs and individual overrides without duplicating other channels", () => {
    const scenario = createHardwareDme320Scenario();
    setDme320ScenarioFault(scenario, "hpa-low-output", "tx1", false);
    expect(scenario.runtime.faults).toEqual([]);
    setDme320ScenarioFault(scenario, "hpa-low-output", "tx1", true);
    setDme320ScenarioFault(scenario, "hpa-low-output", "tx1", true);
    expect(scenario.runtime.faults).toHaveLength(1);
    const key = { monitorId: "mon1", channel: "executive", parameter: "erpDb" } as const;
    setDme320ScenarioOverride(scenario, { ...key, monitorId: "mon2" }, { value: -4 });
    setDme320ScenarioOverride(scenario, key, { value: -5 });
    setDme320ScenarioOverride(scenario, key, { value: -6 });
    expect(scenario.runtime.measurementOverrides).toHaveLength(2);
    setDme320ScenarioOverride(scenario, key, null);
    expect(scenario.runtime.measurementOverrides).toEqual([{ ...key, monitorId: "mon2", value: -4 }]);
    expect(parseDme320ScenarioDefinition(scenario)).not.toBeNull();
  });
});
