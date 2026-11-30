import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST, PUT } from "@/app/api/simulator-config/[simulatorId]/route";
import { ScenarioSessionBoundary } from "@/components/auth/scenario-session-boundary";
import { SimulatorConfigPersistence } from "@/components/simulator/simulator-config-persistence";
import type { AuthProfile } from "@/lib/auth/profile";
import { dvor1150aConfigAdapter } from "@/lib/simulator-config/dvor-1150a";
import { useScenarioStore } from "@/stores/scenario-store";
import { useVorPmdtStore } from "@/stores/vor-pmdt-store";

const http = vi.hoisted(() => ({ auth: vi.fn(), query: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/auth/profile", () => ({ getCurrentProfile: http.auth }));
vi.mock("@/lib/db", () => ({ queryDatabase: http.query, withDatabaseTransaction: http.transaction }));

const ownerA: AuthProfile = {
  id: "fixture-owner-a", email: "a@example.test", fullName: "Account A", workUnit: "", role: "student", mustChangePassword: false,
};
const ownerB = { ...ownerA, id: "fixture-owner-b", email: "b@example.test" };
const simulatorId = "dvor-1150a";
const path = `/api/simulator-config/${simulatorId}`;
const context = { params: Promise.resolve({ simulatorId }) };
const ownerHeader = "X-CNS-Simulator-Config-Expected-Owner";
const dtoHeader = { "X-CNS-Simulator-Config-DTO": "dvor-1150a-extensions-v4" };
const handlers = { GET, POST, PUT };
type Method = keyof typeof handlers;
const state = useVorPmdtStore.getState;
const scale = (config: ReturnType<typeof snapshot>) => config.transmitters.tx1.offsets.outputPowerScale;

function snapshot(value: number) {
  const config = dvor1150aConfigAdapter.getDefaultConfig();
  config.transmitters.tx1.offsets.outputPowerScale = value;
  return config;
}

function row(owner: string, initial: number, applied: number, backup: number, revision = 4) {
  return { user_id: owner, simulator_id: simulatorId, schema_version: 1, initial_config: snapshot(initial),
    applied_config: snapshot(applied), backup_config: snapshot(backup), revision, preferences: {}, has_configuration_backup: true };
}

const records = new Map<string, ReturnType<typeof row>>();
const effects: string[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  state().reset();
  records.clear();
  effects.length = 0;
  http.auth.mockResolvedValue(ownerA);
  http.query.mockImplementation(async (sql: string, args: unknown[]) => {
    const [owner, id] = args;
    if (typeof owner !== "string" || id !== simulatorId) throw Error("Unexpected config lookup");
    const stored = records.get(owner);
    if (sql.includes("select id, action")) return { rows: [] };
    if (sql.includes("from public.user_simulator_configs")) return { rows: stored ? [structuredClone(stored)] : [] };
    if (sql.includes("initialize_user_simulator_config")) {
      if (stored) return { rows: [structuredClone(stored)] };
      const defaults = scale(args[3] as ReturnType<typeof snapshot>);
      const initialized = { ...row(owner, defaults, defaults, defaults, 1), has_configuration_backup: false };
      records.set(owner, initialized);
      effects.push(`initialize:${owner}`);
      return { rows: [structuredClone(initialized)] };
    }
    if (sql.includes("save_user_simulator_config")) {
      if (!stored || stored.revision !== args[4] || args[5] !== "backup") throw Error("Unexpected fixture save");
      stored.applied_config = structuredClone(args[3] as ReturnType<typeof snapshot>);
      stored.backup_config = structuredClone(args[9] as ReturnType<typeof snapshot>);
      stored.has_configuration_backup = true;
      stored.revision++;
      effects.push(`backup:${owner}`);
      return { rows: [structuredClone(stored)] };
    }
    throw Error("Unexpected fixture query");
  });
  http.transaction.mockImplementation((work) => work({ query: http.query }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useScenarioStore.getState().bindSession(null, null);
});

function mountTab() {
  return render(<ScenarioSessionBoundary currentUser={ownerA}>
    <SimulatorConfigPersistence simulatorId={simulatorId} />
  </ScenarioSessionBoundary>);
}

function useRouteTransport(hold?: Method) {
  const calls: Array<{ method: Method; expectedOwner: string | null; status: number }> = [];
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const method = init.method as Method;
    if (url !== path || !handlers[method]) throw Error("Unexpected request");
    const request = new Request(`http://localhost${url}`, init);
    const response = await handlers[method](request, context);
    calls.push({ method, expectedOwner: request.headers.get(ownerHeader), status: response.status });
    if (method === hold) await pending;
    return response;
  }));
  return { calls, release };
}

function applyEdit(value: number) {
  act(() => {
    expect(state().login("SEC3", "THREE")).toBe(true);
    if (!state().config.simulation.local) expect(state().lcuCommand("local")).toBe(true);
    state().setConfigValue("transmitters.tx1.offsets.outputPowerScale", value);
    expect(state().applyConfigChanges()).toBe(true);
  });
}

function queueBackup(value: number) {
  applyEdit(value);
  act(() => expect(state().backupConfig()).toBe(true));
}

it.each([
  { auth: ownerB, status: 409, condition: "account switch" },
  { auth: null, status: 401, condition: "logout" },
])("refuses a stale tab GET without reading config or history after $condition", async ({ auth, status }) => {
  records.set(ownerB.id, row(ownerB.id, 98, 97, 96));
  http.auth.mockResolvedValue(auth);
  const { calls } = useRouteTransport();
  const mounted = mountTab();
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/reload/i));
  expect(calls).toEqual([{ method: "GET", expectedOwner: ownerA.id, status }]);
  expect(http.query).not.toHaveBeenCalled();
  expect(state().hasConfigurationBackup).toBe(false);
  expect(scale(state().originalConfig)).not.toBe(98);
  // Even if the original owner logs in again, the stale tab needs a reload.
  http.auth.mockResolvedValue(ownerA);
  mounted.unmount();
  mountTab();
  applyEdit(88);
  act(() => expect(state().backupConfig()).toBe(false));
  expect(screen.getByRole("status")).toHaveTextContent(/reload/i);
  expect(calls).toHaveLength(1);
});

it.each([
  { hold: "GET", seedA: true, seedB: true, methods: [["GET", 200], ["PUT", 409]], expectedEffects: [] },
  { hold: "GET", seedA: false, seedB: false, methods: [["GET", 200], ["POST", 409]], expectedEffects: [] },
  { hold: "POST", seedA: false, seedB: true, methods: [["GET", 200], ["POST", 201], ["PUT", 409]], expectedEffects: [`initialize:${ownerA.id}`] },
] as const)("protects Backup across a cookie switch (hold $hold, existing profile: $seedA)", async ({ hold, seedA, seedB, methods, expectedEffects }) => {
  if (seedA) records.set(ownerA.id, row(ownerA.id, 95, 94, 90));
  if (seedB) records.set(ownerB.id, row(ownerB.id, 98, 97, 96, seedA ? 4 : 1));
  const priorB = structuredClone(records.get(ownerB.id));
  const { calls, release } = useRouteTransport(hold);
  const mounted = mountTab();
  if (hold === "POST") await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  queueBackup(88);
  queueBackup(85);
  await waitFor(() => expect(calls.some(({ method }) => method === hold)).toBe(true));
  expect(http.query).toHaveBeenCalledTimes(seedA || hold === "POST" ? 2 : 1);
  mounted.unmount(); // The tab-level lease persists across operator surfaces.
  http.auth.mockResolvedValue(ownerB);
  await act(async () => release());
  expect(useScenarioStore.getState().sessionIdentity).toBe(ownerA.id);
  expect(effects).toEqual(expectedEffects);
  expect(records.get(ownerB.id)).toEqual(priorB);
  expect(http.transaction).not.toHaveBeenCalled();
  expect(http.query).toHaveBeenCalledTimes(seedA || hold === "POST" ? 2 : 1);
  expect(calls.map(({ method, status }) => [method, status])).toEqual(methods);
  expect(calls.map(({ expectedOwner }) => expectedOwner)).toEqual(methods.map(() => ownerA.id));
  mountTab();
  expect(screen.getByRole("status")).toHaveTextContent(/reload/i);
  act(() => expect(state().backupConfig()).toBe(false));
  expect(state().hasConfigurationBackup).toBe(seedA);
  if (seedA) expect(scale(state().configurationBackup)).toBe(90);
  expect(calls).toHaveLength(methods.length);
});

it("allows same-account initialization and Backup", async () => {
  const { calls } = useRouteTransport();
  mountTab();
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("saved"));
  queueBackup(88);
  await waitFor(() => expect(scale(state().configurationBackup)).toBe(88));
  expect(calls).toEqual([
    { method: "GET", expectedOwner: ownerA.id, status: 200 },
    { method: "POST", expectedOwner: ownerA.id, status: 201 },
    { method: "PUT", expectedOwner: ownerA.id, status: 200 },
  ]);
  expect(effects).toEqual([`initialize:${ownerA.id}`, `backup:${ownerA.id}`]);
  expect(records.get(ownerA.id)).toMatchObject({ revision: 2, applied_config: dvor1150aConfigAdapter.getDefaultConfig(), backup_config: snapshot(88) });
});

it("updates only the backup snapshot for an owner-bound Backup, retaining legacy writes without the header", async () => {
  const stored = row(ownerA.id, 95, 94, 90);
  // Legacy snapshots need not contain the newer extension fields. Do not
  // silently rewrite the server baseline through parser defaults on Backup.
  delete stored.applied_config.hardwareCalibration;
  const before = structuredClone(stored);
  records.set(ownerA.id, stored);
  const boundHeaders = { ...dtoHeader, [ownerHeader]: ownerA.id };
  const send = (revision: number, headers: HeadersInit, backupConfig?: ReturnType<typeof snapshot>) => PUT(new Request(`http://localhost${path}`, {
    method: "PUT", headers,
    body: JSON.stringify({ action: "backup", config: snapshot(85), backupConfig, expectedRevision: revision }),
  }), context);
  expect((await send(4, boundHeaders)).status).toBe(400);
  expect(http.transaction).not.toHaveBeenCalled();
  expect((await send(4, boundHeaders, snapshot(88))).status).toBe(200);
  expect(stored.applied_config).toEqual(before.applied_config);
  expect(stored.initial_config).toEqual(before.initial_config);
  expect(stored.backup_config).toEqual(snapshot(88));
  expect((await send(5, {}, snapshot(88))).status).toBe(200);
  expect(stored.applied_config).toEqual(snapshot(85));
});
