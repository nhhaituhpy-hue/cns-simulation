import { expect, it } from "vitest";
import { createAuthorizedDvor220State } from "../dvor220/helpers";
import { reduceDvor220Command } from "@/modules/operations/dvor-220/domain/commands";
import { advanceDvor220Time } from "@/modules/operations/dvor-220/domain/engine";
import { createDefaultDvor220ScenarioDefinition, evaluateDvor220Scenario, startDvor220Scenario } from "@/modules/operations/dvor-220/domain/scenario";
import type { Dvor220Command, Dvor220DeviceState } from "@/modules/operations/dvor-220/domain/types";
import { getDvor220GuideStep } from "@/lib/scenarios/guide-mopiens-dvor220";

function vor(state: Dvor220DeviceState, command: Dvor220Command) {
  const result = reduceDvor220Command(state, command);
  expect(result.ok, result.error).toBe(true);
  return result.state;
}

it("follows effective station, pending Apply, averaging and verified Auto without editing live state", () => {
  const scenario = createDefaultDvor220ScenarioDefinition();
  scenario.configuration.station.azimuthOffsetDeg = -7;
  scenario.configuration.transmitters.tx1.azimuthOffsetDeg = 9; // ignored while inherited
  let state = advanceDvor220Time(startDvor220Scenario(createAuthorizedDvor220State(), scenario), 2000);
  const before = structuredClone(state);
  expect(getDvor220GuideStep(state)?.text).toMatch(/Station Setup.*Azimuth Offset.*0 °/);
  expect(state).toEqual(before);
  state = vor(state, { type: "patch-draft", patch: { station: { azimuthOffsetDeg: 0 } } });
  expect(getDvor220GuideStep(state)?.text).toContain("Edit → Apply");
  state = vor(state, { type: "apply-draft" });
  expect(getDvor220GuideStep(state)?.text).toMatch(/Chờ/);
  state = advanceDvor220Time(state, 2000);
  expect(getDvor220GuideStep(state)?.text).toContain("Set Both Auto");
  state = vor(state, { type: "set-monitor-bypass", bypass: false });
  expect(evaluateDvor220Scenario(state).solved).toBe(true);
  expect(getDvor220GuideStep(state)?.solved).toBe(true);
});

it("uses individual TX2 controls even with a conflicting station setting", () => {
  const scenario = createDefaultDvor220ScenarioDefinition();
  scenario.runtime.mainTransmitterId = "tx2";
  scenario.configuration.transmitters.tx2.useStationModulation = false;
  scenario.configuration.transmitters.tx2.am30HzPercent = 22;
  scenario.configuration.station.am30HzPercent = 29;
  const state = advanceDvor220Time(startDvor220Scenario(createAuthorizedDvor220State(), scenario), 1500);
  expect(getDvor220GuideStep(state)?.text).toMatch(/Transmitter Setup.*TX2.*30Hz.*30 %/);
  expect(getDvor220GuideStep(vor(state, { type: "logout" }))?.text).toContain("Login");
  expect(getDvor220GuideStep(vor(state, { type: "disconnect" }))?.text).toContain("Local Ethernet");
  expect(getDvor220GuideStep(vor(state, { type: "set-keylock", mode: "REM" }))?.text).toContain("SETUP → Keylock Control → LOCAL");
});

it("does not suggest a hidden fault tool or an irreversible Auto when readings are forced", () => {
  const scenario = createDefaultDvor220ScenarioDefinition();
  scenario.runtime.measurementOverrides = [{ monitorId: "mon1", channelId: "cha", parameter: "bearingError", value: 7 }];
  const state = startDvor220Scenario(createAuthorizedDvor220State(), scenario);
  expect(getDvor220GuideStep(state)?.id).toBe("blocked");
  expect(getDvor220GuideStep(createAuthorizedDvor220State())).toBeNull();
});

it("restores the assigned dual equipment if the learner switched to single", () => {
  let state = startDvor220Scenario(createAuthorizedDvor220State(), createDefaultDvor220ScenarioDefinition());
  state = vor(state, { type: "patch-draft", patch: { station: { equipmentVersion: "single" } } });
  state = advanceDvor220Time(vor(state, { type: "apply-draft" }), 1500);
  expect(getDvor220GuideStep(state)?.text).toMatch(/Station Setup.*Equipment Version.*Dual Equipment/);
});

it("selects one calibrated output at a time, rejects an invalid draft and keeps the other TX unchanged", () => {
  const scenario = createDefaultDvor220ScenarioDefinition();
  scenario.runtime.mainTransmitterId = "tx2";
  const tx = scenario.configuration.transmitters.tx2;
  tx.carrierScalePercent = 40;
  tx.sidebandPowerW.usbCos = 0.1;
  tx.sidebandPowerW.lsbSin = 0.1;
  let state = advanceDvor220Time(startDvor220Scenario(createAuthorizedDvor220State(), scenario), 1500);
  state.calibration.transmitterSetpointFactors.tx2.carrier = 1.25;
  expect(getDvor220GuideStep(state)?.text).toMatch(/TX2.*Carrier.*80 %/);
  const invalid = vor(state, { type: "patch-draft", patch: { station: { carrierPowerW: 999 } } });
  expect(getDvor220GuideStep(invalid)?.text).toMatch(/Reset Draft/);
  state = vor(state, { type: "patch-draft", patch: { transmitters: { tx2: { carrierScalePercent: 100 } } } });
  expect(getDvor220GuideStep(state)?.text).toMatch(/TX2.*USB COS.*1 W/);
  state = vor(state, { type: "patch-draft", patch: { transmitters: { tx2: { sidebandPowerW: { usbCos: 1 } } } } });
  expect(getDvor220GuideStep(state)?.text).toMatch(/TX2.*LSB SIN.*1 W/);
  state = vor(state, { type: "patch-draft", patch: { transmitters: { tx2: { sidebandPowerW: { lsbSin: 1 } } } } });
  expect(getDvor220GuideStep(state)?.id).toBe("apply");
  expect(state.configuration.draft.transmitters.tx1).toEqual(scenario.configuration.transmitters.tx1);
});
