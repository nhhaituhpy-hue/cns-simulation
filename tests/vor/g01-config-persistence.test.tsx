import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { SimulatorConfigPersistence } from "@/components/simulator/simulator-config-persistence";
import { createDefaultDvor1150aConfig } from "@/lib/dvor1150a";
import { useVorPmdtStore } from "@/stores/vor-pmdt-store";
import { serializeDvorConfiguration } from "@/lib/dvor1150a/configuration-file";

const client = vi.hoisted(() => ({ load: vi.fn(), initialize: vi.fn(), apply: vi.fn() }));
vi.mock("@/lib/simulator-config/client", () => ({
  loadSimulatorConfig: client.load,
  initializeSimulatorConfig: client.initialize,
  applySimulatorConfig: client.apply,
}));

beforeEach(() => {
  vi.clearAllMocks();
  useVorPmdtStore.getState().reset();
});

it.each(["tx1", "tx2"] as const)("uses the original %s startup on reload without saving F7 edits", async originalTx => {
  const other = originalTx === "tx1" ? "tx2" : "tx1";
  const original = createDefaultDvor1150aConfig();
  original.transmitters[originalTx].onAir = true;
  original.transmitters[other].onAir = false;
  original.transmitters.tx1.offsets.outputPowerScale = 95;
  const legacy = structuredClone(original);
  legacy.transmitters[originalTx].onAir = false;
  legacy.transmitters.tx1.offsets.outputPowerScale = 90;
  const backup = structuredClone(original);
  backup.transmitters.tx1.offsets.outputPowerScale = 85;
  client.load.mockResolvedValue({ initialConfig: original, appliedConfig: legacy, backupConfig: backup,
    preferences: { dvor1150aHasBackup: true }, persisted: true, revision: 1, history: [] });
  client.apply.mockResolvedValue({ revision: 2 });
  const mounted = render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  const state = useVorPmdtStore.getState;
  expect(state().derived.voting.activeTransmitter).toBe(originalTx);
  expect(state().config.transmitters.tx1.offsets.outputPowerScale).toBe(95);
  expect(state().configurationBackup).toEqual(backup);
  expect(state().needBackup).toBe(false);
  await act(async () => {
    state().login("SEC3", "THREE");
    state().lcuCommand("local");
    state().setConfigValue(`transmitters.${other}.onAir`, true);
    state().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 88);
    expect(state().applyConfigChanges()).toBe(true);
    expect(state().turnSidebandTrim("sideband-1a4a1", "R3", 360)).toBe(true);
  });
  expect(state().derived.voting.activeTransmitter).toBe(other);
  expect(state().config.transmitters.tx1.offsets.outputPowerScale).toBe(88);
  expect(client.apply).not.toHaveBeenCalled();
  mounted.unmount();
  state().reset();
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  expect(state().derived.voting.activeTransmitter).toBe(originalTx);
  expect(state().config.transmitters.tx1.offsets.outputPowerScale).toBe(95);
  expect(state().config.sidebandTrims).toEqual(original.sidebandTrims);
  expect(state().configurationBackup).toEqual(backup);
  expect(client.apply).not.toHaveBeenCalled();
});

it("persists an unchanged first explicit backup but never persists draft cancellation", async () => {
  const config = createDefaultDvor1150aConfig();
  client.load.mockResolvedValue({ initialConfig: config, appliedConfig: config, backupConfig: config, preferences: {}, persisted: true, revision: 1, history: [] });
  client.apply.mockResolvedValue({ revision: 2 });
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  act(() => {
    const store = useVorPmdtStore.getState();
    expect(store.hasConfigurationBackup).toBe(false);
    store.login("SEC3", "THREE");
    expect(useVorPmdtStore.getState().backupConfig()).toBe(true);
  });
  await waitFor(() => expect(client.apply).toHaveBeenCalledTimes(1));
  expect(client.apply.mock.calls[0][0]).toMatchObject({ action: "backup", simulatorId: "dvor-1150a" });
  act(() => {
    const store = useVorPmdtStore.getState();
    store.setConfigValue("simulation.local", true);
    store.setConfigValue("transmitters.tx1.nominal.outputPower", 80);
    store.discardConfigChanges();
  });
  expect(client.apply).toHaveBeenCalledTimes(1);
});

it("loads a saved backup only through explicit Restore", async () => {
  const config = createDefaultDvor1150aConfig();
  config.transmitters.tx1.nominal.outputPower = 90;
  const backup = structuredClone(config);
  backup.transmitters.tx1.nominal.outputPower = 80;
  client.load.mockResolvedValue({ initialConfig: config, appliedConfig: config, backupConfig: backup,
    preferences: { dvor1150aHasBackup: true }, persisted: true, revision: 202, history: [] });
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  act(() => {
    const store = useVorPmdtStore.getState();
    store.login("SEC3", "THREE");
    store.setConfigValue("simulation.local", true);
    expect(store.restoreBackupConfig()).toBe(true);
  });
  expect(useVorPmdtStore.getState().config.transmitters.tx1.nominal.outputPower).toBe(80);
  expect(client.apply).not.toHaveBeenCalled();
});

it("initializes the backend profile only on an explicit first backup", async () => {
  const config = createDefaultDvor1150aConfig();
  const profile = { initialConfig: config, appliedConfig: config, backupConfig: config, preferences: {}, persisted: false, revision: 0, history: [] };
  client.load.mockResolvedValue(profile);
  client.initialize.mockResolvedValue({ ...profile, persisted: true, revision: 1 });
  client.apply.mockResolvedValue({ revision: 2 });
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  expect(client.initialize).not.toHaveBeenCalled();
  act(() => {
    const state = useVorPmdtStore.getState();
    state.login("SEC3", "THREE");
    expect(state.backupConfig()).toBe(true);
  });
  await waitFor(() => expect(client.apply).toHaveBeenCalledOnce());
  expect(client.initialize).toHaveBeenCalledExactlyOnceWith("dvor-1150a");
  expect(client.apply).toHaveBeenCalledWith(expect.objectContaining({ action: "backup", expectedRevision: 1 }));
});

it("only stores a separate backup, never promoting its settings or the running configuration to startup", async () => {
  const original = createDefaultDvor1150aConfig();
  const legacy = structuredClone(original);
  legacy.transmitters.tx1.onAir = false;
  client.load.mockResolvedValue({ initialConfig: original, appliedConfig: legacy, preferences: {}, persisted: true, revision: 1, history: [] });
  client.apply.mockResolvedValue({ revision: 2 });
  const mounted = render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  const state = useVorPmdtStore.getState;
  act(() => {
    state().login("SEC3", "THREE");
    state().lcuCommand("local");
    state().setConfigValue("transmitters.tx2.onAir", true);
    state().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 88);
    expect(state().applyConfigChanges()).toBe(true);
    expect(state().turnSidebandTrim("sideband-1a4a1", "R3", 360)).toBe(true);
    expect(state().backupConfig()).toBe(true);
  });
  await waitFor(() => expect(client.apply).toHaveBeenCalledOnce());
  const sent = client.apply.mock.calls[0][0];
  expect(sent).toMatchObject({ action: "backup", config: legacy, expectedRevision: 1 });
  expect(sent.backupConfig).toMatchObject({
    transmitters: { tx1: { offsets: { outputPowerScale: 88 } }, tx2: { onAir: true } },
    sidebandTrims: { "1a4a1": { R3: 360 } },
  });
  mounted.unmount();
  state().reset();
  client.load.mockResolvedValue({ initialConfig: original, appliedConfig: sent.config, backupConfig: sent.backupConfig,
    preferences: { dvor1150aHasBackup: true }, persisted: true, revision: 2, history: [] });
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  expect(state().config.transmitters).toEqual(original.transmitters);
  expect(state().config.sidebandTrims).toEqual(original.sidebandTrims);
  await act(async () => {
    state().login("SEC3", "THREE");
    state().lcuCommand("local");
    expect(state().restoreBackupConfig()).toBe(true);
  });
  expect(state().derived.voting.activeTransmitter).toBe("tx2");
  expect(state().config.transmitters.tx1.offsets.outputPowerScale).toBe(88);
  act(() => {
    expect(state().lcuCommand("reset")).toBe(true);
    state().advanceMonitorTime(1.5);
  });
  expect(state().config.transmitters).toEqual(original.transmitters);
  expect(state().configurationBackup).toEqual(sent.backupConfig);
  expect(client.apply).toHaveBeenCalledOnce();
});

it("leaves an explicitly all-OFF original alone instead of guessing a route from backup", async () => {
  const original = createDefaultDvor1150aConfig();
  const backup = structuredClone(original);
  original.transmitters.tx1.onAir = false;
  client.load.mockResolvedValue({ initialConfig: original, appliedConfig: backup, backupConfig: backup,
    preferences: { dvor1150aHasBackup: true }, persisted: true, revision: 3, history: [] });
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  expect(useVorPmdtStore.getState().derived.voting.activeTransmitter).toBeNull();
  expect(client.apply).not.toHaveBeenCalled();
});

it("ignores late hydration over an already running local session", async () => {
  const original = createDefaultDvor1150aConfig();
  original.transmitters.tx1.offsets.outputPowerScale = 95;
  let resolve!: (response: unknown) => void;
  client.load.mockReturnValue(new Promise(done => { resolve = done; }));
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  const state = useVorPmdtStore.getState;
  await act(async () => {
    state().login("SEC3", "THREE");
    state().lcuCommand("local");
    state().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 88);
    expect(state().applyConfigChanges()).toBe(true);
    resolve({ initialConfig: original, appliedConfig: original, preferences: {}, persisted: true, revision: 1, history: [] });
  });
  expect(state().config.transmitters.tx1.offsets.outputPowerScale).toBe(88);
  expect(client.apply).not.toHaveBeenCalled();
});

it.each(["fault", "disabled"] as const)("preserves a genuine alarm on a %s on-air transmitter in a dual profile", async unavailable => {
  const config = createDefaultDvor1150aConfig();
  if (unavailable === "fault") config.transmitters.tx1.faults.disabled = true;
  else config.transmitters.tx1.enabled = false;
  client.load.mockResolvedValue({ initialConfig: config, appliedConfig: config, backupConfig: config, preferences: {}, persisted: true, revision: 1, history: [] });
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  const state = useVorPmdtStore.getState();
  expect(state.config.transmitters).toEqual(config.transmitters);
  expect(state.derived.voting.activeTransmitter).toBeNull();
  expect(state.data.rmsStatus.maintenanceAlert).toBe(true);
  expect(client.apply).not.toHaveBeenCalled();
});

it("loads a training file only into the current tab, without overwriting the backup", async () => {
  const config = createDefaultDvor1150aConfig();
  client.load.mockResolvedValue({ initialConfig: config, appliedConfig: config, backupConfig: config, preferences: {}, persisted: true, revision: 1, history: [] });
  client.apply.mockResolvedValue({ revision: 2 });
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  const fileConfig = structuredClone(config);
  fileConfig.transmitters.tx1.nominal.outputPower = 80;
  await act(async () => {
    const state = useVorPmdtStore.getState();
    state.login("SEC3", "THREE");
    state.setConfigValue("simulation.local", true);
    state.setConfigValue("simulation.integralMonitorBypass", true);
    state.setTransmitterMode("tx1", "off");
    state.setTransmitterMode("tx2", "off");
    expect(useVorPmdtStore.getState().loadConfigurationFile(serializeDvorConfiguration(fileConfig))).toBe(true);
  });
  expect(client.apply).not.toHaveBeenCalled();
  expect(useVorPmdtStore.getState().config.transmitters.tx1.nominal.outputPower).toBe(80);
  expect(useVorPmdtStore.getState().configurationBackup.transmitters.tx1.nominal.outputPower).toBe(70);
  expect(useVorPmdtStore.getState().hasConfigurationBackup).toBe(false);
});

it("does not persist G14 detector calibration until explicit backup", async () => {
  const config = createDefaultDvor1150aConfig();
  client.load.mockResolvedValue({ initialConfig: config, appliedConfig: config, backupConfig: config, preferences: {}, persisted: true, revision: 1, history: [] });
  client.apply.mockResolvedValue({ revision: 2 });
  render(<SimulatorConfigPersistence simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  await act(async () => {
    const store = useVorPmdtStore.getState();
    store.login("SEC3", "THREE");
    store.setConfigValue("simulation.local", true);
    store.setConfigValue("simulation.integralMonitorBypass", true);
    expect(store.turnHardwareTrim("bcps1", "R30", 15)).toBe(true);
  });
  expect(client.apply).not.toHaveBeenCalled();
  act(() => { expect(useVorPmdtStore.getState().backupConfig()).toBe(true); });
  await waitFor(() => expect(client.apply).toHaveBeenCalledOnce());
  expect(client.apply.mock.calls[0][0]).toMatchObject({ action: "backup", config, backupConfig: { hardwareCalibration: { bcps1: { R30: 15 } } } });
  await act(async () => {
    expect(useVorPmdtStore.getState().turnHardwareTrim("bcps1", "R30", 15)).toBe(true);
    expect(useVorPmdtStore.getState().restoreBackupConfig()).toBe(true);
  });
  expect(useVorPmdtStore.getState().config.hardwareCalibration?.bcps1.R30).toBe(15);
  expect(client.apply).toHaveBeenCalledOnce();
});
