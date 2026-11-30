import { expect, it } from "vitest";
import { createDefaultDvor1150aConfig } from "@/lib/dvor1150a";
import { readDvorTransmitterRfPower } from "@/lib/dvor1150a/engine";
import { createVorPmdtStore } from "@/stores/vor-pmdt-store";

type State = ReturnType<typeof createVorPmdtStore>["getState"];

function local(s: State) {
  expect(s().login("SEC3", "THREE")).toBe(true);
  if (!s().config.simulation.local) expect(s().lcuCommand("local")).toBe(true);
}

function setEnabled(s: State, id: "tx1" | "tx2", enabled: boolean) {
  s().setConfigValue(`transmitters.${id}.enabled`, enabled);
  expect(s().applyConfigChanges()).toBe(true);
}

it.each(["LCU", "PMDT"] as const)("%s OFF vetoes a committed restart of a temporarily disabled TX", source => {
  const s = createVorPmdtStore().getState;
  const baseline = createDefaultDvor1150aConfig();
  baseline.monitor.votingLogic = "OR";
  baseline.transmitters.tx2.enabled = false;
  baseline.transmitters.tx1.offsets.referenceModulationScale = 50;
  baseline.station.automaticRestartsEnabled = true;
  s().replaceConfig(baseline);
  s().advanceMonitorTime(4.9);
  expect(s().lcuCommand("reset")).toBe(true);
  s().advanceMonitorTime(0.1);
  expect(s().protectionState).toMatchObject({ phase: "restart-wait", remaining: 50 });
  local(s);
  setEnabled(s, "tx1", false);
  expect(source === "LCU" ? s().lcuCommand("off", "tx1") : s().setTransmitterMode("tx1", "off")).toBe(true);
  s().advanceMonitorTime(1.4);
  expect(s().lcu.initialization).toBeNull();
  expect(s().config.transmitters.tx1.enabled).toBe(true);
  const forward = () => readDvorTransmitterRfPower(s().derived.effectiveTransmitters.tx1).carrier.forward;
  expect(forward()).toBe(0);
  s().advanceMonitorTime(48.5);
  expect(s().protectionState).toMatchObject({ phase: "lockout", restartAttempts: 0 });
  expect(s().protectionState.remaining).toBeCloseTo(0.1);
  s().advanceMonitorTime(0.1);
  expect(s().derived.voting.activeTransmitter).toBeNull();
  expect(forward()).toBe(0);
});

function scheduleFallback() {
  const s = createVorPmdtStore().getState;
  const baseline = createDefaultDvor1150aConfig();
  baseline.monitor.votingLogic = "OR";
  baseline.station.automaticRestartsEnabled = true;
  s().replaceConfig(baseline);
  local(s);
  expect(s().lcuCommand("antenna", "tx2")).toBe(true); // TX1 remains the designated main.
  expect(s().derived.mainTransmitter).toBe("tx1");
  setEnabled(s, "tx1", false);
  s().setConfigValue("transmitters.tx2.offsets.referenceModulationScale", 50);
  expect(s().applyConfigChanges()).toBe(true);
  s().advanceMonitorTime(5);
  expect(s().protectionState).toMatchObject({ phase: "restart-wait", remaining: 50 });
  return s;
}

it("restarts the scheduled fallback at the original deadline even if the main recovers", () => {
  const s = scheduleFallback();
  expect(s().lcuCommand("off", "tx1")).toBe(true); // Unrelated OFF must not veto the fallback.
  setEnabled(s, "tx1", true);
  s().advanceMonitorTime(49.9);
  expect(s().derived.voting.activeTransmitter).toBeNull();
  s().advanceMonitorTime(0.1);
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
});

it("does not retarget the restart when the committed fallback is unavailable at expiry", () => {
  const s = scheduleFallback();
  setEnabled(s, "tx1", true);
  setEnabled(s, "tx2", false);
  s().advanceMonitorTime(50);
  expect(s().derived.voting.activeTransmitter).toBeNull();
  expect(s().protectionState).toMatchObject({ phase: "lockout", remaining: 0, restartAttempts: 0 });
});

it.each(["LCU", "PMDT"] as const)("%s OFF can veto a committed TX2 restart while set to Single Transmitter", source => {
  const s = scheduleFallback();
  s().setConfigValue("station.transmitterConfig", "Single Transmitter");
  expect(s().applyConfigChanges()).toBe(true);
  expect(source === "LCU" ? s().lcuCommand("off", "tx2") : s().setTransmitterMode("tx2", "off")).toBe(true);
  expect(s().protectionState).toMatchObject({ phase: "lockout", remaining: 50 });
  s().setConfigValue("station.transmitterConfig", "Dual Transmitters");
  expect(s().applyConfigChanges()).toBe(true);
  s().advanceMonitorTime(50);
  expect(s().derived.voting.activeTransmitter).toBeNull();
});
