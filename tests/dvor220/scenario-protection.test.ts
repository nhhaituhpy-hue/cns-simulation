import { expect, it } from "vitest";
import { evaluateScenarioExamResult } from "@/lib/scenario-exams/evaluation";
import { sanitizeScenarioExamPayload } from "@/lib/scenario-exams/results";
import { reduceDvor220Command } from "@/modules/operations/dvor-220/domain/commands";
import { advanceDvor220Time, deriveDvor220Snapshot } from "@/modules/operations/dvor-220/domain/engine";
import { createDefaultDvor220ScenarioDefinition, evaluateDvor220Scenario } from "@/modules/operations/dvor-220/domain/scenario";
import { DVOR220_MONITOR_CHANNEL_IDS, DVOR220_MONITOR_IDS, type Dvor220Command } from "@/modules/operations/dvor-220/domain/types";
import { createAuthorizedDvor220State } from "./helpers";

function attempt(scenario = createDefaultDvor220ScenarioDefinition()) {
  let device = createAuthorizedDvor220State();
  function run(command: Dvor220Command) {
    const result = reduceDvor220Command(device, command);
    expect(result.ok, result.error).toBe(true);
    device = result.state;
  }
  run({ type: "apply-scenario", scenario });
  return {
    run,
    tick(ms = 1000) { device = advanceDvor220Time(device, ms); },
    live: () => deriveDvor220Snapshot(device),
    grade: () => evaluateDvor220Scenario(device),
    saved() {
      // The submitted scenario, flash and client result are not grading authorities.
      const submitted = structuredClone(device);
      submitted.scenario.definition!.configuration = submitted.configuration.running;
      submitted.configuration.flash = submitted.configuration.running;
      const payload = sanitizeScenarioExamPayload({ device: submitted, solved: true });
      return evaluateScenarioExamResult("dvor-220", scenario, payload as Record<string, unknown>);
    },
  };
}

it.each(["disable one", "disable all", "switch type", "enable extra", "mute action"])(
  "requires the assigned monitor coverage: %s", (change) => {
    const definition = createDefaultDvor220ScenarioDefinition();
    if (change === "enable extra") definition.configuration.monitor.channels.chb1.type = "disabled";
    const a = attempt(definition);
    const configuration = structuredClone(definition.configuration);
    const channels = configuration.monitor.channels;
    if (change === "disable one") channels.chb1.type = "disabled";
    if (change === "disable all") Object.values(channels).forEach(channel => { channel.type = "disabled"; });
    if (change === "switch type") channels.cha.type = "NFM";
    if (change === "enable extra") channels.chb1.type = "FFM";
    if (change === "mute action") channels.cha.executiveAction = false;
    a.run({ type: "replace-draft", configuration });
    a.run({ type: "apply-draft" });
    a.run({ type: "set-monitor-bypass", bypass: false });
    a.tick();
    expect(a.live().serviceStatus).toBe("normal");
    expect(a.grade().solved).toBe(false);
    expect(a.saved()).toMatchObject({ status: "IN_PROGRESS", checks: expect.arrayContaining([
      expect.objectContaining({ id: "monitor-coverage", passed: false, detail: expect.stringContaining("Monitor Setup") }),
    ]) });
  },
);

it("does not treat an empty assigned set as a successful monitor test", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  Object.values(definition.configuration.monitor.channels).forEach(channel => { channel.type = "disabled"; });
  definition.runtime.startMonitorBypassed = false;
  const a = attempt(definition);
  a.tick();
  expect(a.saved().solved).toBe(false);
});

it.each(["bearing limits", "30 Hz limits", "warning range", "calibration", "power limits"])(
  "rechecks the signal against the assignment after masking with %s", (mask) => {
    const definition = createDefaultDvor220ScenarioDefinition();
    const station = definition.configuration.station;
    if (mask === "30 Hz limits") station.am30HzPercent = 20;
    else if (mask === "power limits") definition.configuration.transmitterLimits.carrierPower.lowerWarning = 90;
    else station.azimuthOffsetDeg = mask === "warning range" ? 0.9 : 5;
    if (mask === "power limits") {
      const tx = definition.configuration.transmitters.tx1;
      tx.carrierScalePercent = 85;
      tx.sidebandPowerW = { usbCos: 0.85, usbSin: 0.85, lsbCos: 0.85, lsbSin: 0.85 };
    }
    const a = attempt(definition);
    a.tick();
    expect(a.grade().checks.some(c => c.id !== "monitor-auto" && !c.passed)).toBe(true);
    const configuration = structuredClone(definition.configuration);
    if (mask === "power limits") configuration.transmitterLimits.carrierPower.lowerWarning = 15;
    if (mask === "warning range") configuration.monitor.warningRangePercent = 100;
    for (const channelId of DVOR220_MONITOR_CHANNEL_IDS) {
      const channel = configuration.monitor.channels[channelId];
      if (channel.type === "disabled") continue;
      if (mask === "bearing limits") Object.assign(channel.limits.bearingError, { upperWarning: 6, upperAlarm: 7 });
      if (mask === "30 Hz limits") Object.assign(channel.limits.am30Hz, { lowerWarning: 19, lowerAlarm: 17 });
      if (mask === "calibration") {
        for (const monitorId of DVOR220_MONITOR_IDS) {
          a.run({ type: "calibrate", calibration: { kind: "monitor", parameter: "bearingError", monitorId,
            channelId, indicatedValue: 5, referenceValue: 0 } });
        }
      }
    }
    a.run({ type: "replace-draft", configuration });
    a.run({ type: "apply-draft" });
    a.run({ type: "set-monitor-bypass", bypass: false });
    a.tick();
    expect(a.live().serviceStatus).toBe("normal");
    expect(a.grade().solved).toBe(false);
    expect(a.saved()).toMatchObject({ status: "IN_PROGRESS", checks: expect.arrayContaining([
      expect.objectContaining({ passed: false, detail: expect.stringContaining("assigned") }),
    ]) });
  },
);

it("does not replace a custom band with factory defaults or trust cached normal samples", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.runtime.startMonitorBypassed = false;
  definition.configuration.station.azimuthOffsetDeg = 2;
  for (const channel of Object.values(definition.configuration.monitor.channels)) {
    Object.assign(channel.limits.bearingError, { upperWarning: 2.5, upperAlarm: 3 });
  }
  const a = attempt(definition);
  a.tick();
  expect(a.saved().status).toBe("SOLVED");
  a.run({ type: "set-rf-output", transmitterId: "tx1", output: "usbSin", on: false });
  expect(a.live().monitors.mon1.channels.cha.status).toBe("normal");
  expect(a.saved().status).toBe("IN_PROGRESS");
});

it.each(["service", "primary"])("waits for assigned averaging even with only %s selected", (criterion) => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.successCriteria = {
    requireEnabledMonitorChannelsNormal: false,
    requireServiceNormal: criterion === "service",
    requireNoPrimaryAlarm: criterion === "primary",
  };
  const a = attempt(definition);
  a.run({ type: "set-monitor-bypass", bypass: false });
  a.tick(900);
  expect(a.saved().status).toBe("IN_PROGRESS");
  a.tick(100);
  expect(a.saved().status).toBe("SOLVED");
});

it("does not accept a shortened sample window", () => {
  const a = attempt();
  a.run({ type: "patch-draft", patch: { monitor: { measurementAverageCount: 2 } } });
  a.run({ type: "apply-draft" });
  a.run({ type: "set-monitor-bypass", bypass: false });
  a.tick(200);
  expect(a.live().monitors.mon1.channels.cha.status).toBe("normal");
  expect(a.saved().status).toBe("IN_PROGRESS");
});

it("does not credit a changeover that leaves the assigned TX muted", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.configuration.transmitters.tx1.carrierScalePercent = 50;
  const a = attempt(definition);
  a.run({ type: "changeover" });
  a.run({ type: "set-transmitter-power", transmitterId: "tx1", on: false });
  a.run({ type: "set-monitor-bypass", bypass: false });
  a.tick();
  expect(a.live().serviceStatus).toBe("normal");
  expect(a.saved().status).toBe("IN_PROGRESS");
});

it("does not credit switching to a different TX while the assigned individual modulation is still faulty", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  Object.assign(definition.configuration.transmitters.tx1, { useStationModulation: false, am30HzPercent: 20 });
  const a = attempt(definition);
  a.run({ type: "changeover" });
  a.run({ type: "set-monitor-bypass", bypass: false });
  a.tick();
  expect(a.live().serviceStatus).toBe("normal");
  expect(a.saved().status).toBe("IN_PROGRESS");
});

it.each(["station", "individual"])("accepts real %s recovery only after Apply, averaging and Auto", (source) => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.configuration.station.azimuthOffsetDeg = 5;
  definition.configuration.station.am30HzPercent = 20;
  const a = attempt(definition);
  a.tick();
  const patch = source === "station"
    ? { station: { azimuthOffsetDeg: 0, am30HzPercent: 30 } }
    : { transmitters: { tx1: { useStationAzimuth: false, useStationModulation: false } } };
  a.run({ type: "patch-draft", patch });
  const readings = () => a.live().monitors.mon1.channels.cha.readings;
  expect(readings().bearingError.value).toBe(4.98);
  expect(readings().am30Hz.value).toBe(19.98);
  a.run({ type: "apply-draft" });
  a.tick(900);
  expect(readings().am30Hz.status).toBe("stabilizing");
  a.tick(100);
  expect(readings().bearingError.value).toBe(-0.02);
  expect(readings().am30Hz.value).toBe(29.98);
  expect(a.saved().status).toBe("IN_PROGRESS");
  a.run({ type: "set-monitor-bypass", bypass: false });
  expect(a.saved().status).toBe("SOLVED");
  a.run({ type: "restart-scenario" });
  a.tick();
  expect(readings().bearingError.value).toBe(4.98);
  expect(a.saved().status).toBe("IN_PROGRESS");
});

it("does not accept a fault hidden by disabling a previously hot standby TX", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.configuration.transmitters.tx2.sidebandPowerW.usbCos = 0.2;
  const a = attempt(definition);
  a.tick();
  expect(a.live().serviceStatus).toBe("alarm");
  a.run({ type: "set-transmitter-power", transmitterId: "tx2", on: false });
  a.run({ type: "set-monitor-bypass", bypass: false });
  a.tick();
  expect(a.live().serviceStatus).toBe("normal");
  expect(a.saved().status).toBe("IN_PROGRESS");
});

it("preserves legitimate cold standby and single-TX assignments", () => {
  for (const equipmentVersion of ["single", "dual"] as const) {
    const definition = createDefaultDvor220ScenarioDefinition();
    definition.configuration.station.equipmentVersion = equipmentVersion;
    definition.configuration.station.standbyMode = "cold";
    definition.runtime.startMonitorBypassed = false;
    const a = attempt(definition);
    a.tick();
    expect(a.saved().status).toBe("SOLVED");
  }
});

it("does not credit masking a real signal by injecting normal readings", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.configuration.station.azimuthOffsetDeg = 5;
  const a = attempt(definition);
  for (const monitorId of DVOR220_MONITOR_IDS) {
    for (const channelId of DVOR220_MONITOR_CHANNEL_IDS) {
      a.run({ type: "inject-fault", fault: { id: `${monitorId}-${channelId}`, kind: "monitor-parameter",
        monitorId, channelId, parameter: "bearingError", value: 0 } });
    }
  }
  a.run({ type: "set-monitor-bypass", bypass: false });
  a.tick();
  expect(a.live().serviceStatus).toBe("normal");
  expect(a.saved().status).toBe("IN_PROGRESS");
});

it("checks assigned monitor faults against their original band until actually cleared", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.runtime.faults = [{ id: "offset", kind: "monitor-parameter", monitorId: "mon1",
    channelId: "cha", parameter: "bearingError", value: 5 }];
  const a = attempt(definition);
  a.run({ type: "patch-draft", patch: { monitor: { channels: { cha: {
    limits: { bearingError: { upperWarning: 6, upperAlarm: 7 } },
  } } } } });
  a.run({ type: "apply-draft" });
  a.run({ type: "set-monitor-bypass", bypass: false });
  a.tick();
  expect(a.live().serviceStatus).toBe("normal");
  expect(a.saved().status).toBe("IN_PROGRESS");
  a.run({ type: "clear-fault", faultId: "offset" });
  a.tick();
  expect(a.saved().status).toBe("SOLVED");
});

it("does not let an unplugged or faulty monitor certify recovery", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.successCriteria.requireServiceNormal = false;
  definition.runtime.faults.push({ kind: "monitor-hardware", id: "hardware", monitorId: "mon2", condition: "fault" });
  definition.runtime.startMonitorBypassed = false;
  const a = attempt(definition);
  a.tick();
  expect(a.saved().status).toBe("IN_PROGRESS");
  a.run({ type: "clear-fault", faultId: "hardware" });
  a.tick();
  expect(a.saved().status).toBe("SOLVED");
});

it("keeps only the Auto prerequisite pending for a blank authoring preview", () => {
  const a = attempt();
  a.tick();
  expect(a.grade().checks.filter(c => !c.passed).map(c => c.id)).toEqual(["monitor-auto"]);
});

it("distinguishes a service-only monitor failure from a blank bypassed preview", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.successCriteria.requireEnabledMonitorChannelsNormal = false;
  definition.successCriteria.requireNoPrimaryAlarm = false;
  definition.configuration.station.azimuthOffsetDeg = 5;
  const a = attempt(definition);
  a.tick();
  expect(a.live().serviceStatus).toBe("normal");
  expect(a.grade().checks.find(c => c.id === "service")?.passed).toBe(false);
});

it("never credits protection prerequisites as the only selected success criteria", () => {
  const definition = createDefaultDvor220ScenarioDefinition();
  definition.successCriteria = { requireServiceNormal: false, requireEnabledMonitorChannelsNormal: false, requireNoPrimaryAlarm: false };
  definition.runtime.startMonitorBypassed = false;
  const a = attempt(definition);
  a.tick();
  expect(a.grade()).toMatchObject({ solved: false, checks: [] });
});
