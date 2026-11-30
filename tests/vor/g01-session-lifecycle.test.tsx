import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SimulatorConfigPersistence } from "@/components/simulator/simulator-config-persistence";
import { createDefaultDvor1150aConfig, createDefaultDvor1150aScenarioDefinition } from "@/lib/dvor1150a";
import { DvorBlockDiagram } from "@/modules/devices/dvor-1150a/dvor-block-diagram";
import { PmdtLayout } from "@/components/vor/pmdt-layout";
import { PmdtMenuBar } from "@/components/vor/pmdt-menu-bar";
import { createVorPmdtStore, useVorPmdtStore } from "@/stores/vor-pmdt-store";
import { useScenarioStore } from "@/stores/scenario-store";

const client = vi.hoisted(() => ({ load: vi.fn(), initialize: vi.fn(), apply: vi.fn() }));
vi.mock("@/lib/simulator-config/client", () => ({
  loadSimulatorConfig: client.load,
  initializeSimulatorConfig: client.initialize,
  applySimulatorConfig: client.apply,
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }) }));
const fixture = () => {
  const original = createDefaultDvor1150aConfig();
  original.transmitters.tx1.offsets.outputPowerScale = 95;
  const backup = structuredClone(original);
  backup.transmitters.tx1.offsets.outputPowerScale = 90;
  return { initialConfig: original, appliedConfig: original, backupConfig: backup,
    preferences: { dvor1150aHasBackup: true }, persisted: true, revision: 4, history: [] };
};
const state = useVorPmdtStore.getState;
const powerScale = () => state().config.transmitters.tx1.offsets.outputPowerScale;
function localEdit(value: number) {
  expect(state().login("SEC3", "THREE")).toBe(true);
  if (!state().config.simulation.local) expect(state().lcuCommand("local")).toBe(true);
  state().setConfigValue("transmitters.tx1.offsets.outputPowerScale", value);
  expect(state().applyConfigChanges()).toBe(true);
}
const persistence = () => <SimulatorConfigPersistence simulatorId="dvor-1150a" />;
beforeEach(() => { client.load.mockReset(); client.apply.mockReset(); client.initialize.mockReset(); state().reset(); });
afterEach(() => { cleanup(); useScenarioStore.getState().bindSession(null, null); vi.restoreAllMocks(); });

it("late GET preserves the local edit, but RESET must use the fetched original and explicit backup", async () => {
  const profile = fixture();
  let release!: (value: typeof profile) => void;
  client.load.mockReturnValue(new Promise(resolve => { release = resolve; }));
  render(persistence());
  await act(async () => { localEdit(88); release(profile); });
  expect(powerScale()).toBe(88);
  act(() => { expect(state().lcuCommand("reset")).toBe(true); state().advanceMonitorTime(1.5); });
  expect({ running: powerScale(), backup: state().configurationBackup.transmitters.tx1.offsets.outputPowerScale,
    hasBackup: state().hasConfigurationBackup }).toEqual({ running: 95, backup: 90, hasBackup: true });
});

it("an explicit backup before GET completes is not silently discarded", async () => {
  const profile = fixture();
  let release!: (value: typeof profile) => void;
  client.load.mockReturnValue(new Promise(resolve => { release = resolve; }));
  client.apply.mockResolvedValue({ revision: 5 });
  render(persistence());
  await act(async () => { localEdit(88); expect(state().backupConfig()).toBe(true); release(profile); });
  expect(client.apply).toHaveBeenCalledWith(expect.objectContaining({ action: "backup", expectedRevision: 4,
    backupConfig: expect.objectContaining({ transmitters: expect.objectContaining({ tx1: expect.objectContaining({ offsets: expect.objectContaining({ outputPowerScale: 88 }) }) }) }) }));
});

it("a rejected explicit backup is not marked usable or made impossible to retry", async () => {
  client.load.mockResolvedValue(fixture());
  client.apply.mockRejectedValueOnce(new Error("fixture network failure")).mockResolvedValueOnce({ revision: 5 });
  render(<>{persistence()}<PmdtMenuBar /></>);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  await act(async () => { localEdit(88); expect(state().backupConfig()).toBe(true); });
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("error"));
  fireEvent.click(screen.getByRole("button", { name: "RMS" }));
  const retryDisabled = screen.getByRole("menuitem", { name: "Config Backup" }).getAttribute("aria-disabled");
  expect({ backup: state().configurationBackup.transmitters.tx1.offsets.outputPowerScale, retryDisabled }).toEqual({ backup: 90, retryDisabled: null });
  fireEvent.click(screen.getByRole("menuitem", { name: "Config Backup" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  expect(client.apply.mock.calls.map(([record]) => record.expectedRevision)).toEqual([4, 4]);
  expect(state().configurationBackup.transmitters.tx1.offsets.outputPowerScale).toBe(88);
});

it("preserves running config, draft and pending backup across PMDT → diagram", async () => {
  client.load.mockResolvedValue(fixture());
  let acknowledge!: () => void;
  client.apply.mockImplementationOnce(() => new Promise(resolve => { acknowledge = () => resolve({ revision: 5 }); }));
  const mounted = render(<PmdtLayout mode="preview" simulatorId="dvor-1150a" />);
  await waitFor(() => expect(screen.getByText("saved", { exact: true })).toBeInTheDocument());
  act(() => {
    expect(state().login("SEC3", "THREE")).toBe(true);
    expect(state().lcuCommand("local")).toBe(true);
    state().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 88);
  });
  await act(async () => { fireEvent.keyDown(document, { key: "F7" }); });
  expect(powerScale()).toBe(88);
  expect(client.apply).not.toHaveBeenCalled();
  await act(async () => {
    expect(state().backupConfig()).toBe(true);
    state().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 76);
  });
  expect(state().configurationBackup.transmitters.tx1.offsets.outputPowerScale).toBe(90);
  mounted.rerender(<DvorBlockDiagram />);
  expect(screen.getByText("saving", { exact: true })).toBeInTheDocument();
  await act(async () => acknowledge());
  expect(screen.getByText("saved", { exact: true })).toBeInTheDocument();
  expect(client.load).toHaveBeenCalledOnce();
  expect(powerScale()).toBe(88);
  expect(state().configDraft.transmitters.tx1.offsets.outputPowerScale).toBe(76);
  expect(state().configurationBackup.transmitters.tx1.offsets.outputPowerScale).toBe(88);
});

it("an explicit backup remains available after a live route-only edit", async () => {
  client.load.mockResolvedValue(fixture());
  client.apply.mockResolvedValue({ revision: 5 });
  render(<>{persistence()}<PmdtMenuBar /></>);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  act(() => { expect(state().login("SEC3", "THREE")).toBe(true); expect(state().selectMainTransmitter("tx2")).toBe(true); });
  fireEvent.click(screen.getByRole("button", { name: "RMS" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Config Backup" }));
  await waitFor(() => expect(client.apply).toHaveBeenCalledWith(expect.objectContaining({ action: "backup",
    backupConfig: expect.objectContaining({ transmitters: expect.objectContaining({ tx2: expect.objectContaining({ onAir: true }) }) }) })), { timeout: 400 });
});

it("queues immutable backup snapshots, advances revisions and ignores a later draft", async () => {
  client.load.mockResolvedValue(fixture());
  let release!: (value: { revision: number }) => void;
  client.apply.mockReturnValueOnce(new Promise(resolve => { release = resolve; })).mockResolvedValueOnce({ revision: 6 });
  render(persistence());
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  await act(async () => {
    localEdit(88); expect(state().backupConfig()).toBe(true);
    localEdit(85); expect(state().backupConfig()).toBe(true);
    state().setConfigValue("transmitters.tx1.offsets.outputPowerScale", 76);
  });
  expect(client.apply).toHaveBeenCalledTimes(1);
  await act(async () => release({ revision: 5 }));
  expect(client.apply.mock.calls.map(([record]) => [record.expectedRevision, record.backupConfig.transmitters.tx1.offsets.outputPowerScale])).toEqual([[4, 88], [5, 85]]);
});

it("ordinary F7 keeps an accepted session edit off the wire", async () => {
  client.load.mockResolvedValue(fixture());
  client.apply.mockResolvedValue({ revision: 5 });
  render(persistence());
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  await act(async () => localEdit(88));
  expect({ running: powerScale(), calls: client.apply.mock.calls.length }).toEqual({ running: 88, calls: 0 });
});

it("still stores and restores an explicit Backup in a standalone store", () => {
  const { getState } = createVorPmdtStore();
  expect(getState().login("SEC3", "THREE")).toBe(true);
  expect(getState().lcuCommand("local")).toBe(true);
  const setPower = (power: number) => {
    getState().setConfigValue("transmitters.tx1.offsets.outputPowerScale", power);
    expect(getState().applyConfigChanges()).toBe(true);
  };
  setPower(88);
  expect(getState().backupConfig()).toBe(true);
  expect(getState().hasConfigurationBackup).toBe(true);
  setPower(85);
  expect(getState().restoreBackupConfig()).toBe(true);
  expect(getState().config.transmitters.tx1.offsets.outputPowerScale).toBe(88);
  expect(client.apply).not.toHaveBeenCalled();
});

it("quarantines a late profile read and operator Backup during an examiner scenario", async () => {
  const profile = fixture();
  let release!: (value: typeof profile) => void;
  client.load.mockReturnValue(new Promise(resolve => { release = resolve; }));
  client.apply.mockResolvedValue({ revision: 5 });
  render(persistence());
  await act(async () => {
    localEdit(88);
    expect(state().backupConfig()).toBe(true);
    state().setScenarioAuthoringEnabled(true);
    const scenario = createDefaultDvor1150aScenarioDefinition();
    scenario.configuration.transmitters.tx1.offsets.outputPowerScale = 72;
    state().replaceScenarioDraft(scenario);
    expect(state().applyScenario()).toBe(true);
    expect(state().backupConfig()).toBe(false);
    release(profile);
  });
  expect(state().scenario.active).toBe(true);
  expect(powerScale()).toBe(72);
  expect(state().originalConfig.transmitters.tx1.offsets.outputPowerScale).not.toBe(95);
  expect(state().hasConfigurationBackup).toBe(false);
  expect(client.apply).not.toHaveBeenCalled();
  await act(async () => { expect(state().endScenario()).toBe(true); });
  expect(powerScale()).toBe(88);
  expect(state().originalConfig.transmitters.tx1.offsets.outputPowerScale).toBe(95);
  expect(state().configurationBackup.transmitters.tx1.offsets.outputPowerScale).toBe(88);
  expect(client.apply.mock.calls.map(([record]) => [record.expectedRevision, record.backupConfig.transmitters.tx1.offsets.outputPowerScale])).toEqual([[4, 88]]);
});

it("does not reuse a prior profile or accept its late Backup acknowledgment after a web profile change", async () => {
  useScenarioStore.getState().bindSession("profile-a-fixture", "practice");
  client.load.mockResolvedValueOnce(fixture());
  let acknowledge!: () => void;
  client.apply.mockImplementationOnce(() => new Promise(resolve => { acknowledge = () => resolve({ revision: 5 }); }));
  const mounted = render(persistence());
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  await act(async () => { localEdit(88); expect(state().backupConfig()).toBe(true); });
  mounted.unmount();
  useScenarioStore.getState().bindSession("profile-b-fixture", "practice");
  const replacement = fixture();
  replacement.initialConfig.transmitters.tx1.offsets.outputPowerScale = 99;
  replacement.backupConfig.transmitters.tx1.offsets.outputPowerScale = 96;
  client.load.mockResolvedValueOnce(replacement);
  render(persistence());
  await waitFor(() => expect(powerScale()).toBe(99));
  await act(async () => acknowledge());
  expect(state().configurationBackup.transmitters.tx1.offsets.outputPowerScale).toBe(96);
  expect(state().authenticatedUserId).toBeNull();
});

it("resumes the operator layers when leaving a review and publishes only the server-confirmed snapshot", async () => {
  const profile = fixture();
  client.load.mockResolvedValue(profile);
  let acknowledge!: (response: typeof profile) => void;
  client.apply.mockReturnValue(new Promise(resolve => { acknowledge = resolve; }));
  const operator = render(persistence());
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  await act(async () => { localEdit(88); expect(state().backupConfig()).toBe(true); });
  operator.unmount();

  const review = createDefaultDvor1150aScenarioDefinition();
  review.configuration.transmitters.tx1.offsets.outputPowerScale = 72;
  expect(state().startReviewScenario(review, { sessionKey: "fixture-review" })).toBe(true);
  const confirmed = structuredClone(profile.backupConfig);
  confirmed.transmitters.tx1.offsets.outputPowerScale = 87;
  await act(async () => acknowledge({ ...profile, backupConfig: confirmed, revision: 5 }));
  expect(powerScale()).toBe(72);
  expect(state().hasConfigurationBackup).toBe(false);

  render(persistence());
  expect(state().scenario.active).toBe(false);
  expect(state().sessionKey).toBeNull();
  expect(powerScale()).toBe(88);
  expect(state().configurationBackup.transmitters.tx1.offsets.outputPowerScale).toBe(87);
  expect(client.load).toHaveBeenCalledOnce();
});

it("reports a revision conflict without retrying a queued write at a guessed revision", async () => {
  client.load.mockResolvedValue(fixture());
  client.apply.mockRejectedValue(Object.assign(new Error("fixture conflict"), { status: 409 }));
  render(persistence());
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  await act(async () => {
    localEdit(88); expect(state().backupConfig()).toBe(true);
    localEdit(85); expect(state().backupConfig()).toBe(true);
  });
  expect(screen.getByRole("status")).toHaveTextContent(/error.*reload/i);
  expect(client.apply.mock.calls.map(([record]) => record.expectedRevision)).toEqual([4]);
  expect(state().configurationBackup.transmitters.tx1.offsets.outputPowerScale).toBe(90);
});
