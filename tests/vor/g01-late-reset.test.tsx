import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PmdtLayout } from "@/components/vor/pmdt-layout";
import { createDefaultDvor1150aConfig, createDefaultDvor1150aScenarioDefinition } from "@/lib/dvor1150a";
import { readDvorTransmitterRfPower } from "@/lib/dvor1150a/engine";
import { useVorPmdtStore } from "@/stores/vor-pmdt-store";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }) }));

const s = useVorPmdtStore.getState;
const powerField = "transmitters.tx1.offsets.outputPowerScale";
const referenceField = "transmitters.tx1.offsets.referenceModulationScale";
const power = () => s().config.transmitters.tx1.offsets.outputPowerScale;

function local() {
  expect(s().login("SEC3", "THREE")).toBe(true);
  if (!s().config.simulation.local) expect(s().lcuCommand("local")).toBe(true);
}

function edit(value: number) {
  local();
  s().setConfigValue(powerField, value);
  fireEvent.keyDown(document, { key: "F7" });
  expect(power()).toBe(value);
}

function pendingProfile(customize?: (original: ReturnType<typeof createDefaultDvor1150aConfig>) => void) {
  const original = createDefaultDvor1150aConfig();
  original.transmitters.tx1.offsets.outputPowerScale = 95;
  customize?.(original);
  const backup = structuredClone(original);
  backup.transmitters.tx1.offsets.outputPowerScale = 90;
  let release!: (value: Response) => void;
  const pending = new Promise<Response>(resolve => { release = resolve; });
  const fetch = vi.fn(() => pending);
  vi.stubGlobal("fetch", fetch);
  render(<PmdtLayout mode="preview" simulatorId="dvor-1150a" />);
  return async () => {
    await act(async () => release(Response.json({ simulatorId: "dvor-1150a", schemaVersion: 1, initialConfig: original,
      appliedConfig: original, backupConfig: backup, preferences: { dvor1150aHasBackup: true }, persisted: true, revision: 4, history: [] })));
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/simulator-config/dvor-1150a", expect.objectContaining({ method: "GET" }));
  };
}

function resetFor(seconds: number) {
  expect(s().lcuCommand("reset")).toBe(true);
  s().advanceMonitorTime(seconds);
}

beforeEach(() => s().reset());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("reconciles an elapsed RESET to initialConfig without running a second countdown", async () => {
  const release = pendingProfile();
  act(() => { edit(88); resetFor(1.5); });
  expect(s().lcu.initialization).toBeNull();
  expect(power()).toBe(84);
  await release();
  expect(s().lcu.initialization).toBeNull();
  expect(power()).toBe(95);
  expect(s().configDraft.transmitters.tx1.offsets.outputPowerScale).toBe(95);
  expect(s().configurationBackup.transmitters.tx1.offsets.outputPowerScale).toBe(90);
});

it("a GET during RESET updates the baseline without completing the processor early", async () => {
  const release = pendingProfile();
  act(() => { edit(88); resetFor(0.5); });
  await release();
  expect(power()).toBe(88);
  expect(s().lcu.initialization?.remaining).toBeCloseTo(1);
  act(() => s().advanceMonitorTime(1));
  expect(s().lcu.initialization).toBeNull();
  expect(power()).toBe(95);
});

it("rebases newer Apply, pending draft and routing separately onto the fetched baseline", async () => {
  const release = pendingProfile(original => { original.transmitters.tx2.offsets.outputPowerScale = 96; });
  act(() => {
    resetFor(1.5);
    edit(88);
    edit(84); // An accepted new value, even though it equals the provisional baseline.
    expect(s().selectMainTransmitter("tx2")).toBe(true);
    s().setConfigValue(referenceField, 98);
  });
  await release();
  expect(s().config.transmitters.tx1.offsets).toMatchObject({ outputPowerScale: 84, referenceModulationScale: 99 });
  expect(s().config.transmitters.tx2.offsets.outputPowerScale).toBe(96);
  expect(s().configDraft.transmitters.tx1.offsets).toMatchObject({ outputPowerScale: 84, referenceModulationScale: 98 });
  expect(s().configDraft.transmitters.tx2.offsets.outputPowerScale).toBe(96);
  expect(s().derived.mainTransmitter).toBe("tx2");
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
  expect(s().configDirty).toBe(true);
  expect(s().needBackup).toBe(true);
});

it("does not resurrect an OFF issued after the provisional RESET, even if it was a no-op there", async () => {
  const release = pendingProfile(original => {
    original.transmitters.tx1.onAir = false;
    original.transmitters.tx2.onAir = true;
  });
  act(() => {
    resetFor(1.5);
    local();
    expect(s().lcuCommand("off", "tx2")).toBe(true);
  });
  await release();
  expect(power()).toBe(95);
  expect(s().derived.voting.activeTransmitter).toBe("tx1");
  expect(s().derived.effectiveTransmitters.tx2.onAir).toBe(false);
});

it("retains an explicit draft value that matched the provisional baseline", async () => {
  const release = pendingProfile();
  act(() => {
    resetFor(1.5);
    local();
    s().setConfigValue(powerField, 84);
  });
  await release();
  expect(power()).toBe(95);
  expect(s().configDraft.transmitters.tx1.offsets.outputPowerScale).toBe(84);
  expect(s().configDirty).toBe(true);
});

it("keeps a newer valid Apply when the fetched limit and the edit cannot be combined", async () => {
  const release = pendingProfile(original => { original.monitor.sidebandVswr.alarm = 2; });
  act(() => {
    resetFor(1.5);
    local();
    s().setConfigValue("monitor.sidebandVswr.preAlarm", 2.1);
    expect(s().applyConfigChanges()).toBe(true);
  });
  const running = s().config;
  await release();
  expect(s().originalConfig.monitor.sidebandVswr.alarm).toBe(2);
  expect(s().config).toBe(running);
  expect(s().lastCommand).toMatch(/conflicts with newer running configuration or draft/);
  act(() => resetFor(1.5));
  expect(power()).toBe(95);
});

it("applies an operator's deferred RESET only after the scenario releases the runtime", async () => {
  const release = pendingProfile();
  act(() => {
    resetFor(1.5);
    s().setScenarioAuthoringEnabled(true);
    const scenario = createDefaultDvor1150aScenarioDefinition();
    scenario.configuration.transmitters.tx1.offsets.outputPowerScale = 72;
    s().replaceScenarioDraft(scenario);
    expect(s().applyScenario()).toBe(true);
    resetFor(1.5);
  });
  await release();
  expect(s().scenario.active).toBe(true);
  expect(power()).toBe(72);
  act(() => { expect(s().endScenario()).toBe(true); });
  expect(power()).toBe(95);
  expect(s().lcu.initialization).toBeNull();
});

it("keeps the committed cold-transfer inhibit and recorded fault on late RESET reconciliation", async () => {
  const release = pendingProfile();
  act(() => {
    local();
    s().setConfigValue("monitor.votingLogic", "OR");
    s().setConfigValue(referenceField, 50);
    expect(s().applyConfigChanges()).toBe(true);
    s().advanceMonitorTime(4.9);
    resetFor(1.5);
  });
  expect(s().protectionState).toMatchObject({ phase: "cold-transfer", target: "tx2" });
  expect(s().protectionState.remaining).toBeCloseTo(18.6);
  const protection = s().protectionState;
  const faultHistory = s().faultHistory;
  await release();
  expect(power()).toBe(95);
  expect(s().protectionState).toEqual(protection);
  expect(s().faultHistory).toEqual(faultHistory);
  expect(s().derived.voting.activeTransmitter).toBeNull();
  expect(readDvorTransmitterRfPower(s().derived.effectiveTransmitters.tx1).carrier.forward).toBe(0);
  act(() => s().advanceMonitorTime(18.6));
  expect(s().derived.voting.activeTransmitter).toBe("tx2");
});
