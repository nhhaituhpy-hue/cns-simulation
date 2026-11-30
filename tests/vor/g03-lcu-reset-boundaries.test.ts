import { expect, it } from "vitest";
import { createDefaultDvor1150aConfig, type DvorTransmitterId } from "@/lib/dvor1150a";
import { createVorPmdtStore } from "@/stores/vor-pmdt-store";

function local(store: ReturnType<typeof createVorPmdtStore>) {
  expect(store.getState().login("SEC3", "THREE")).toBe(true);
  if (!store.getState().config.simulation.local) expect(store.getState().lcuCommand("local")).toBe(true);
}

function off(s: ReturnType<typeof createVorPmdtStore>["getState"], source: "LCU" | "PMDT", tx: DvorTransmitterId) {
  expect(source === "LCU" ? s().lcuCommand("off", tx) : s().setTransmitterMode(tx, "off")).toBe(true);
}

function failingMain(standby: "Hot Standby" | "Cold Standby") {
  const store = createVorPmdtStore();
  const base = createDefaultDvor1150aConfig();
  base.station.standbyMode = standby;
  base.monitor.votingLogic = "OR";
  base.transmitters.tx1.offsets.referenceModulationScale = 50;
  base.transmitters.tx2.load = standby === "Hot Standby";
  store.getState().replaceConfig(base);
  return store;
}

it.each(["LCU", "PMDT"] as const)("%s OFF on the already stopped main does not undo a protected hot transfer on RESET", source => {
  const store = failingMain("Hot Standby");
  const s = store.getState;
  s().advanceMonitorTime(5);
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
  local(store);
  off(s, source, "tx1");
  expect(s().lcuCommand("reset")).toBe(true);
  s().advanceMonitorTime(1.5);
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
  expect(s().protectionState.automaticRoute).toBe(true);
});

it.each(["none", "LCU", "PMDT"] as const)("RESET distinguishes protected routing from explicit Main selection: %s", source => {
  const store = createVorPmdtStore();
  const s = store.getState;
  const base = createDefaultDvor1150aConfig();
  base.station.standbyMode = "Hot Standby";
  base.transmitters.tx2.load = true;
  base.monitor.votingLogic = "OR";
  s().replaceConfig(base);
  local(store);
  s().setConfigValue("transmitters.tx1.offsets.referenceModulationScale", 50);
  expect(s().applyConfigChanges()).toBe(true);
  s().advanceMonitorTime(5);
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
  expect(s().derived.mainTransmitter).toBe("tx1");
  if (source === "LCU") expect(s().lcuCommand("main", "tx2")).toBe(true);
  if (source === "PMDT") expect(s().selectMainTransmitter("tx2")).toBe(true);
  if (source !== "none") expect(s().derived.mainTransmitter).toBe("tx2");
  expect(s().lcuCommand("reset")).toBe(true);
  s().advanceMonitorTime(1.5);
  expect(s().lcu.initialization).toBeNull();
  expect(s().config.transmitters.tx1.offsets.referenceModulationScale).toBe(base.transmitters.tx1.offsets.referenceModulationScale);
  expect(s().derived.voting.activeTransmitter).toBe(source === "none" ? "tx2" : "tx1");
});

it.each(["LCU", "PMDT"] as const)("%s OFF leaves an unrelated cold target scheduled", source => {
  const store = failingMain("Cold Standby");
  const s = store.getState;
  local(store);
  s().advanceMonitorTime(5);
  off(s, source, "tx1");
  expect(s().protectionState).toMatchObject({ phase: "cold-transfer", target: "tx2", remaining: 20 });
  s().advanceMonitorTime(20);
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
});

it("an interlock pulse cancels a pending RF start without ending initialization or erasing the inhibit", () => {
  const s = failingMain("Cold Standby").getState;
  s().advanceMonitorTime(4.9);
  expect(s().lcuCommand("reset")).toBe(true);
  s().advanceMonitorTime(0.1);
  expect(s().protectionState).toMatchObject({ phase: "cold-transfer", target: "tx2", remaining: 20 });
  s().setLcuInterlockedOff(true);
  s().setLcuInterlockedOff(false);
  expect(s().lcuCommand("reset")).toBe(false);
  expect(s().lcu.initialization?.remaining).toBeCloseTo(1.4);
  s().advanceMonitorTime(1.4);
  expect(s().lcu.initialization).toBeNull();
  expect(s().protectionState).toMatchObject({ phase: "lockout", remaining: 18.6 });
  s().advanceMonitorTime(18.6);
  expect(s().derived.voting.activeTransmitter).toBeNull();
});

it.each(["fault permission", "output power"] as const)("Apply cannot start RF via %s during initialization without changing the route flags", field => {
  const store = createVorPmdtStore();
  const s = store.getState;
  const base = createDefaultDvor1150aConfig();
  if (field === "fault permission") base.transmitters.tx1.faults.disabled = true;
  else base.transmitters.tx1.offsets.outputPowerScale = 0;
  s().replaceConfig(base);
  expect(s().lcuCommand("reset")).toBe(true);
  local(store);
  if (field === "fault permission") s().setConfigValue("transmitters.tx1.faults.disabled", false);
  else s().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 84);
  expect(s().applyConfigChanges()).toBe(false);
  expect(s().config.transmitters.tx1).toEqual(base.transmitters.tx1);
});

it("a scheduled restart executes at its original deadline even when RESET restores a different policy", () => {
  const store = createVorPmdtStore();
  const s = store.getState;
  const base = createDefaultDvor1150aConfig();
  base.station.transmitterConfig = "Single Transmitter";
  base.monitor.votingLogic = "OR";
  base.transmitters.tx1.offsets.referenceModulationScale = 50;
  s().replaceConfig(base);
  local(store);
  s().setConfigValue("station.automaticRestartsEnabled", true);
  s().setConfigValue("station.firstRestartDelay", 55);
  expect(s().applyConfigChanges()).toBe(true);
  s().advanceMonitorTime(4.9);
  expect(s().lcuCommand("reset")).toBe(true);
  s().advanceMonitorTime(1.5);
  expect(s().lcu.initialization).toBeNull();
  expect(s().config.station).toMatchObject({ automaticRestartsEnabled: false, firstRestartDelay: 50 });
  s().advanceMonitorTime(53.5);
  expect(s().protectionState.phase).toBe("restart-wait");
  expect(s().protectionState.remaining).toBeCloseTo(0.1);
  expect(s().derived.voting.activeTransmitter).toBeNull();
  s().advanceMonitorTime(0.1);
  expect(s().derived.voting.activeTransmitter).toBe("tx1");
  expect(s().protectionState.restartAttempts).toBe(1);
});

it.each(["LCU", "PMDT"] as const)("%s OFF cancels a restart without shortening its scheduled inhibit", source => {
  const store = createVorPmdtStore();
  const s = store.getState;
  local(store);
  s().setConfigValue("station.transmitterConfig", "Single Transmitter");
  s().setConfigValue("station.automaticRestartsEnabled", true);
  s().setConfigValue("monitor.votingLogic", "OR");
  s().setConfigValue("transmitters.tx1.offsets.referenceModulationScale", 50);
  expect(s().applyConfigChanges()).toBe(true);
  s().advanceMonitorTime(5);
  expect(s().protectionState).toMatchObject({ phase: "restart-wait", remaining: 50 });
  off(s, source, "tx1");
  s().advanceMonitorTime(20);
  expect(s().protectionState).toMatchObject({ phase: "lockout", remaining: 30 });
  expect(s().selectMainTransmitter("tx1")).toBe(false);
  s().advanceMonitorTime(30);
  expect(s().derived.voting.activeTransmitter).toBeNull();
  expect(s().selectMainTransmitter("tx1")).toBe(true);
});

it("loss of LCU power at completion vetoes a latent RF start but not the ordinary baseline reload", () => {
  const store = createVorPmdtStore();
  const s = store.getState;
  local(store);
  s().setConfigValue("transmitters.tx1.enabled", false);
  s().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 88);
  expect(s().applyConfigChanges()).toBe(true);
  expect(s().config.transmitters.tx1.onAir).toBe(true);
  expect(s().lcuCommand("reset")).toBe(true);
  s().advanceMonitorTime(1);
  const index = s().data.rmsVoltageData.findIndex(row => row.parameter === "+5 VDC");
  expect(index).toBeGreaterThanOrEqual(0);
  s().setOverride(`rmsVoltageData.${index}.volts`, 0);
  s().advanceMonitorTime(0.5);
  expect(s().lcu.initialization).toBeNull();
  expect(s().config.transmitters.tx1).toMatchObject({ enabled: true, offsets: { outputPowerScale: 84 } });
  expect(s().derived.voting.activeTransmitter).toBeNull();
  expect(s().derived.effectiveTransmitters.tx1.load).toBe(false);
  expect(s().protectionState).toMatchObject({ phase: "monitoring", remaining: 0 });
});
