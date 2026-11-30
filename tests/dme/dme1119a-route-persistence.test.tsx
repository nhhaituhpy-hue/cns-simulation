import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST, PUT } from "@/app/api/simulator-config/[simulatorId]/route";
import { Dme1119aRouteSession } from "@/app/simulator/dme-1119a/route-session";
import { PmdtLayout } from "@/components/dme/pmdt-layout";
import { ScenarioExamSnapshotProvider } from "@/components/scenario-exams/scenario-exam-snapshot-context";
import { createLowOutputDme1119aScenario } from "@/lib/dme1119a";
import { getDefaultDme1119aConfig } from "@/lib/simulator-config/dme-1119a";
import type { Dme1119aPersistedConfig, SimulatorConfigRecord, SimulatorConfigResponse } from "@/lib/simulator-config/types";
import { DVOR1150A_EXPECTED_OWNER_HEADER } from "@/lib/simulator-config/wire";
import { useDmePmdtStore as store } from "@/stores/dme-pmdt-store";
import { useScenarioStore } from "@/stores/scenario-store";

const route = vi.hoisted(() => ({ pathname: "/simulator/dme-1119a", query: "" }));
const repo = vi.hoisted(() => ({ owner: "fixture-owner", query: vi.fn() }));
vi.mock("@/lib/auth/profile", () => ({ getCurrentProfile: async () => ({ id: repo.owner }) }));
vi.mock("@/lib/db", () => ({
  queryDatabase: repo.query,
  withDatabaseTransaction: async (work: (client: { query: typeof repo.query }) => unknown) => work({ query: repo.query }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

function profileResponse(revision: number, appliedConfig = getDefaultDme1119aConfig()) {
  return Response.json({
    simulatorId: "dme-1119a", schemaVersion: 1, initialConfig: getDefaultDme1119aConfig(), appliedConfig,
    backupConfig: getDefaultDme1119aConfig(), preferences: {}, persisted: revision > 0, revision, history: [],
  } satisfies SimulatorConfigResponse);
}

function profileFetch(load: Promise<Response> = Promise.resolve(profileResponse(0))) {
  let revision = 1;
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url !== "/api/simulator-config/dme-1119a") return Response.json({}, { status: 404 });
    if (options?.method === "GET") return load;
    if (options?.method === "POST") return profileResponse(revision);
    if (options?.method === "PUT") return profileResponse(++revision);
    throw new Error("Unexpected persistence request");
  });
  vi.stubGlobal("fetch", fetchMock);
  return () => fetchMock.mock.calls.filter(([url]) => url === "/api/simulator-config/dme-1119a").map(([, options]) => ({
    method: options?.method,
    ...(options?.body ? { body: JSON.parse(String(options.body)) } : {}),
  }));
}

function backedProfile() {
  const initial = getDefaultDme1119aConfig();
  const rows = new Map<string, SimulatorConfigRecord>();
  const requests: { method: string; owner: string | null; status?: number }[] = [];
  const puts: { action: string; config: Dme1119aPersistedConfig; backupConfig: Dme1119aPersistedConfig | null; changedFields: string[]; expectedRevision: number; operatorUserId: string; sessionId: string }[] = [];
  const post = Promise.withResolvers<void>();
  let holdPost = false;
  let failAction: string | null = null;

  repo.query.mockImplementation(async (sql: string, params: unknown[]) => {
    const owner = String(params[0]);
    const row = rows.get(owner);
    if (sql.includes("initialize_user_simulator_config")) {
      if (holdPost) await post.promise;
      if (failAction === "initialize") throw new Error("Fixture initialization failed");
      if (row) return { rows: [row] };
      const created = {
        id: `row-${owner}`, user_id: owner, simulator_id: "dme-1119a", schema_version: 1,
        initial_config: initial, applied_config: initial, backup_config: initial,
        revision: 1, preferences: {}, created_at: "", updated_at: "",
      } satisfies SimulatorConfigRecord;
      rows.set(owner, created);
      return { rows: [created] };
    }
    if (sql.includes("save_user_simulator_config")) {
      if (!row || params[4] !== row.revision) throw new Error("CONFIG_REVISION_CONFLICT");
      const [, , , config, expectedRevision, action, fields, operatorUserId, sessionId, backupConfig] = params as [
        string, string, number, Dme1119aPersistedConfig, number, string, string, string, string, Dme1119aPersistedConfig | null,
      ];
      puts.push({ action, config, backupConfig, changedFields: JSON.parse(fields), expectedRevision, operatorUserId, sessionId });
      if (action === failAction) throw new Error("Fixture write failed");
      const saved = { ...row, applied_config: config, backup_config: backupConfig ?? row.backup_config, revision: row.revision + 1 };
      rows.set(owner, saved);
      return { rows: [saved] };
    }
    if (sql.includes("from public.user_simulator_config_history")) return { rows: [] };
    if (sql.includes("from public.user_simulator_configs")) return { rows: row ? [row] : [] };
    throw new Error(`Unexpected fixture query: ${sql}`);
  });
  vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
    const handlers = { GET, POST, PUT };
    const method = options.method as keyof typeof handlers;
    const request = new Request(`http://localhost${url}`, options);
    const entry = { method, owner: request.headers.get(DVOR1150A_EXPECTED_OWNER_HEADER), status: undefined as number | undefined };
    requests.push(entry);
    const response = await handlers[method](request, { params: Promise.resolve({ simulatorId: "dme-1119a" }) });
    entry.status = response.status;
    return response;
  });
  return { rows, requests, puts, pauseInitialization: () => { holdPost = true; return post.resolve; }, fail: (action: string) => { failAction = action; } };
}

const session = (owner = "fixture-owner") => <Dme1119aRouteSession expectedOwner={owner}><div>Simulator controls</div></Dme1119aRouteSession>;

function loginAndEdit() {
  const state = store.getState();
  expect(state.login("SEC3", "THREE")).toBe(true);
  if (!state.data.local) expect(state.setLocalMode(true)).toBe(true);
  state.setParameterValue("rmsConfigStation.stationDescription", "Edited fixture station");
  expect(state.applyConfigChanges()).toBe(true);
}

beforeEach(() => {
  repo.owner = "fixture-owner";
  route.pathname = "/simulator/dme-1119a";
  route.query = "";
  store.getState().reset();
});

afterEach(() => {
  cleanup();
  useScenarioStore.getState().bindSession(null, null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("DME 1119A scoped persistence", () => {
  it("hydrates a fresh diagram read-only, then initializes and serializes only explicit PMDT saves", async () => {
    route.pathname += "/block-diagram";
    const requests = profileFetch();
    const view = render(session());
    await screen.findByText("Simulator controls");
    await act(async () => {
      expect(store.getState().lcuCommand("local")).toBe(true);
      expect(store.getState().lcuCommand("antenna", 2)).toBe(true);
      expect(store.getState().lcuCommand("off", 1)).toBe(true);
      // Even a valid store-level PMDT command cannot write from this route.
      loginAndEdit();
    });
    expect(requests()).toEqual([{ method: "GET" }]);

    route.pathname = "/simulator/dme-1119a";
    view.rerender(session());
    expect(store.getState().data.local).toBe(true);
    expect(store.getState().data.monitorTransmitterStatus).toMatchObject({ antennaSelect: 2, transmitterOn: { tx1: false } });
    expect(store.getState().authenticatedUserId).toBe("SEC3");
    expect(requests()).toEqual([{ method: "GET" }]);

    await act(async () => {
      const state = store.getState();
      state.setParameterValue("rmsConfigStation.stationDescription", "Explicit PMDT save");
      expect(state.applyConfigChanges()).toBe(true);
      expect(state.backupConfig()).toBe(true);
      state.setParameterValue("rmsConfigStation.stationDescription", "Follow-up save");
      expect(state.applyConfigChanges()).toBe(true);
      expect(state.restoreConfig()).toBe(true);
      // The clock leaves the last command intact; it is not another Restore.
      state.refreshClock();
      expect(state.lcuCommand("main", 1)).toBe(true);
    });
    expect(requests().map(({ method }) => method)).toEqual(["GET", "POST", "PUT", "PUT", "PUT", "PUT"]);
    const bodies = requests().slice(2).map(({ body }) => body);
    expect(bodies).toMatchObject([
      { action: "apply", expectedRevision: 1, operatorUserId: "SEC3", config: { rmsConfigStation: { stationDescription: "Explicit PMDT save" } } },
      { action: "backup", expectedRevision: 2, operatorUserId: "SEC3", backupConfig: { rmsConfigStation: { stationDescription: "Explicit PMDT save" } } },
      { action: "apply", expectedRevision: 3, operatorUserId: "SEC3" },
      { action: "restore", expectedRevision: 4, operatorUserId: "SEC3", config: { rmsConfigStation: { stationDescription: "Explicit PMDT save" } } },
    ]);
    expect(bodies[0].sessionId).toEqual(expect.any(String));
    expect(bodies.every(({ sessionId }) => sessionId === bodies[0].sessionId)).toBe(true);
    expect(store.getState().data.monitorTransmitterStatus).toMatchObject({ mainSelect: 1, antennaSelect: 1 });
  });

  it("persists PMDT deltas and consistent backups without saving the LCU's relay and power state", async () => {
    route.pathname += "/block-diagram";
    const api = backedProfile();
    const routeView = render(session());
    await screen.findByText("Simulator controls");
    const initialRouting = getDefaultDme1119aConfig().monitorTransmitterStatus;
    act(() => {
      const state = store.getState();
      expect(state.securityLevel).toBe(0);
      expect(state.lcuCommand("local")).toBe(true);
      expect(state.lcuCommand("antenna", 2)).toBe(true);
      expect(state.lcuCommand("off", 1)).toBe(true);
    });
    expect(api.requests.map(({ method }) => method)).toEqual(["GET"]);

    route.pathname = "/simulator/dme-1119a";
    routeView.rerender(session());
    await act(async () => { loginAndEdit(); });
    expect(store.getState().data.monitorTransmitterStatus).toMatchObject({ antennaSelect: 2, transmitterOn: { tx1: false } });
    expect(api.puts[0]).toMatchObject({
      action: "apply", changedFields: ["rmsConfigStation.stationDescription"],
      config: { monitorTransmitterStatus: initialRouting, rmsConfigStation: { stationDescription: "Edited fixture station" } },
    });
    await act(async () => { expect(store.getState().backupConfig()).toBe(true); });
    expect(api.puts[1]).toMatchObject({ action: "backup", config: api.puts[0].config, backupConfig: api.puts[0].config });

    await act(async () => {
      const state = store.getState();
      // The antenna relay was already moved by LCU, but it belongs to this
      // authorized TX selection as well, together with the main relay.
      state.setParameterValue("monitorTransmitterStatus.mainSelect", 2);
      expect(state.applyConfigChanges()).toBe(true);
    });
    expect(api.puts[2]).toMatchObject({
      action: "apply", config: { monitorTransmitterStatus: { mainSelect: 2, antennaSelect: 2, transmitterOn: { tx1: true, tx2: true } } },
      changedFields: ["monitorTransmitterStatus.antennaSelect", "monitorTransmitterStatus.mainSelect"],
    });
    await act(async () => { expect(store.getState().restoreConfig()).toBe(true); });
    expect(store.getState().data.monitorTransmitterStatus).toEqual(initialRouting);
    expect(api.puts[3]).toMatchObject({ action: "restore", config: api.puts[0].config, backupConfig: api.puts[0].config });
    routeView.unmount();
    render(session());
    await screen.findByText("Simulator controls");
    expect(store.getState().data.monitorTransmitterStatus).toEqual(initialRouting);
    expect(store.getState().data.rmsConfigStation.stationDescription).toBe("Edited fixture station");
  });

  it.each([
    { switchLcu: false, explicitOff: true, tx1: false },
    { switchLcu: true, explicitOff: false, tx1: true },
    { switchLcu: true, explicitOff: true, tx1: false, cancel: false },
    { switchLcu: true, explicitOff: true, tx1: true, cancel: true },
  ])("keeps authorized TX power intent separate from cold-standby normalization: $switchLcu/$explicitOff/$cancel", async ({ switchLcu, explicitOff, tx1, cancel }) => {
    const api = backedProfile();
    const view = render(session());
    await screen.findByText("Simulator controls");
    await act(async () => {
      const s = store.getState();
      expect(s.lcuCommand("local")).toBe(true);
      if (switchLcu) expect(s.lcuCommand("antenna", 2)).toBe(true);
      expect(s.login("SEC3", "THREE")).toBe(true);
      s.setParameterValue("rmsConfigStation.hotStandby", false);
      if (explicitOff) s.setParameterValue("monitorTransmitterStatus.transmitterOn.tx1", false);
      if (cancel) {
        expect(s.resetConfigDraft()).toBe(true);
        s.setParameterValue("rmsConfigStation.hotStandby", false);
      }
      expect(s.applyConfigChanges()).toBe(true);
      expect(s.backupConfig()).toBe(true);
    });
    const route = { antennaSelect: 1, transmitterOn: { tx1, tx2: false } };
    expect(api.puts[0].config.monitorTransmitterStatus).toMatchObject(route);
    expect(api.puts[1].backupConfig?.monitorTransmitterStatus).toMatchObject(route);
    view.unmount();
    render(session()); await screen.findByText("Simulator controls");
    expect(store.getState().data.monitorTransmitterStatus).toMatchObject(route);
  });

  it("finishes the first explicit save and its queued successor after route unmount", async () => {
    const api = backedProfile();
    const finishPost = api.pauseInitialization();
    const view = render(session());
    await screen.findByText("Simulator controls");
    await act(async () => {
      loginAndEdit();
      expect(store.getState().backupConfig()).toBe(true);
    });
    expect(api.requests.map(({ method }) => method)).toEqual(["GET", "POST"]);
    view.unmount();
    act(() => { store.getState().reset(); });
    await act(async () => { finishPost(); });
    expect(api.requests.map(({ method, owner, status }) => [method, owner, status])).toEqual([
      ["GET", "fixture-owner", 200], ["POST", "fixture-owner", 201], ["PUT", "fixture-owner", 200], ["PUT", "fixture-owner", 200],
    ]);
    expect(api.puts).toMatchObject([
      { action: "apply", expectedRevision: 1, operatorUserId: "SEC3" },
      { action: "backup", expectedRevision: 2, operatorUserId: "SEC3", sessionId: api.puts[0].sessionId },
    ]);
    expect(api.rows.get("fixture-owner")).toMatchObject({ revision: 3,
      applied_config: { rmsConfigStation: { stationDescription: "Edited fixture station" } },
      backup_config: { rmsConfigStation: { stationDescription: "Edited fixture station" } },
    });
    expect(store.getState().data.rmsConfigStation.stationDescription).toBe(getDefaultDme1119aConfig().rmsConfigStation.stationDescription);
    expect(store.getState().authenticatedUserId).toBeNull();
  });

  it("reloads the same owner's completed first save on immediate route reentry", async () => {
    const api = backedProfile();
    const finishPost = api.pauseInitialization();
    const view = render(session());
    await screen.findByText("Simulator controls");
    await act(async () => { loginAndEdit(); });
    view.unmount();
    render(session());
    expect(screen.queryByText("Simulator controls")).not.toBeInTheDocument();
    expect(api.requests.map(({ method }) => method)).toEqual(["GET", "POST"]);
    await act(async () => { finishPost(); });
    await screen.findByText("Simulator controls");
    expect(api.requests.map(({ method }) => method)).toEqual(["GET", "POST", "PUT", "GET"]);
    expect(store.getState().data.rmsConfigStation.stationDescription).toBe("Edited fixture station");
    expect(store.getState().authenticatedUserId).toBeNull();
  });

  it("reports a write failure to the same owner on reentry after unmount", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const api = backedProfile();
    const finishPost = api.pauseInitialization();
    api.fail("apply");
    const view = render(session());
    await screen.findByText("Simulator controls");
    await act(async () => { loginAndEdit(); });
    view.unmount();
    await act(async () => { finishPost(); });
    expect(api.requests.map(({ status }) => status)).toEqual([200, 201, 500]);
    render(session());
    await screen.findByText("Simulator controls");
    expect(screen.getByRole("status")).toHaveTextContent("Không thể xác nhận đã lưu");
    expect(store.getState().data.rmsConfigStation.stationDescription).toBe(getDefaultDme1119aConfig().rmsConfigStation.stationDescription);
  });

  it("never rebinds an in-flight first save or its status to a new account", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const api = backedProfile();
    const finishPost = api.pauseInitialization();
    const view = render(session());
    await screen.findByText("Simulator controls");
    await act(async () => { loginAndEdit(); });
    expect(api.requests.map(({ method }) => method)).toEqual(["GET", "POST"]);
    repo.owner = "next-owner";
    view.rerender(session(repo.owner));
    await screen.findByText("Simulator controls");
    await act(async () => { finishPost(); });
    expect(api.requests.map(({ method, owner, status }) => [method, owner, status])).toEqual([
      ["GET", "fixture-owner", 200], ["POST", "fixture-owner", 201], ["GET", "next-owner", 200], ["PUT", "fixture-owner", 409],
    ]);
    expect(api.puts).toEqual([]);
    expect(api.rows.has("next-owner")).toBe(false);
    expect(store.getState().authenticatedUserId).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("saved");
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining("persistence failed"), expect.objectContaining({ status: 409 }));
  });

  it.each([
    ["initialize", [200, 500], undefined],
    ["apply", [200, 201, 500], 1],
    ["backup", [200, 201, 200, 500], 2],
  ] as const)("reports failed %s without writing dependent saves or claiming success", async (failure, statuses, revision) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const api = backedProfile();
    api.fail(failure);
    render(session());
    await screen.findByText("Simulator controls");
    await act(async () => {
      loginAndEdit();
      const state = store.getState();
      expect(state.backupConfig()).toBe(true);
      state.setParameterValue("rmsConfigStation.stationDescription", "Queued after backup");
      expect(state.applyConfigChanges()).toBe(true);
    });
    expect(api.requests.map(({ status }) => status)).toEqual(statuses);
    expect(screen.getByRole("status")).toHaveTextContent("Không thể xác nhận đã lưu");
    expect(api.rows.get("fixture-owner")?.revision).toBe(revision);
    if (revision !== undefined) expect(api.rows.get("fixture-owner")?.backup_config).toEqual(getDefaultDme1119aConfig());
    expect(store.getState().configurationBackup?.rmsConfigStation.stationDescription).toBe(getDefaultDme1119aConfig().rmsConfigStation.stationDescription);
    await act(async () => { expect(store.getState().restoreConfig()).toBe(true); });
    expect(store.getState().data.rmsConfigStation.stationDescription).toBe(getDefaultDme1119aConfig().rmsConfigStation.stationDescription);
    expect(api.requests.map(({ status }) => status)).toEqual(statuses);
  });

  it("does not send a cookie-only write when no website owner is available", async () => {
    const api = backedProfile();
    render(<Dme1119aRouteSession><div>Simulator controls</div></Dme1119aRouteSession>);
    await screen.findByText("Simulator controls");
    await act(async () => { loginAndEdit(); });
    expect(api.requests.map(({ method }) => method)).toEqual(["GET"]);
    expect(screen.getByRole("status")).toHaveTextContent("Không thể xác nhận đã lưu");
  });

  it("uses the website owner for the standalone fallback and omits null operator metadata", async () => {
    const api = backedProfile();
    useScenarioStore.getState().bindSession(repo.owner, "practice");
    render(<PmdtLayout simulatorId="dme-1119a" />);
    await screen.findByText("saved");
    await act(async () => {
      const state = store.getState();
      expect(state.login("SEC3", "THREE")).toBe(true);
      expect(state.setLocalMode(true)).toBe(true);
      state.setParameterValue("rmsConfigStation.stationDescription", "Standalone PMDT save");
      store.setState({ authenticatedUserId: null });
      expect(state.applyConfigChanges()).toBe(true);
    });
    expect(api.requests.map(({ owner, status }) => [owner, status])).toEqual([
      [repo.owner, 200], [repo.owner, 201], [repo.owner, 200],
    ]);
    expect(api.puts[0]).toMatchObject({ action: "apply", operatorUserId: null });
    expect(api.rows.get(repo.owner)?.applied_config).toMatchObject({ rmsConfigStation: { stationDescription: "Standalone PMDT save" } });
  });

  it("does not let a late profile overwrite an activated scenario or persist its commands", async () => {
    const pending = Promise.withResolvers<Response>();
    const requests = profileFetch(pending.promise);
    render(session());
    expect(screen.queryByText("Simulator controls")).not.toBeInTheDocument();
    const state = store.getState();
    const definition = createLowOutputDme1119aScenario();
    act(() => {
      expect(state.login("SEC3", "THREE")).toBe(true);
      state.setScenarioAuthoringEnabled(true);
      state.replaceScenarioDraft(definition);
      expect(state.applyScenario()).toBe(true);
    });
    pending.resolve(profileResponse(7));
    await screen.findByText("Simulator controls");
    expect(store.getState().scenario.active).toBe(true);
    expect(store.getState().data.local).toBe(true);
    await act(async () => {
      expect(state.lcuCommand("off", 1)).toBe(true);
      expect(state.restoreScenario()).toBe(true);
      expect(state.endScenario()).toBe(true);
    });
    expect(requests()).toEqual([{ method: "GET" }]);
  });

  it("does not apply a pending GET to the next route owner", async () => {
    const previous = Promise.withResolvers<Response>();
    const config = getDefaultDme1119aConfig();
    const nextConfig = { ...config, rmsConfigStation: { ...config.rmsConfigStation, stationDescription: "New profile" } };
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => previous.promise)
      .mockImplementationOnce(() => Promise.resolve(profileResponse(9, nextConfig)));
    vi.stubGlobal("fetch", fetchMock);
    const ownerSession = (id: string) => <Dme1119aRouteSession key={id} expectedOwner={id}><div>Simulator controls</div></Dme1119aRouteSession>;
    const view = render(ownerSession("previous-owner"));
    act(() => { expect(store.getState().login("SEC3", "THREE")).toBe(true); });
    view.rerender(ownerSession("next-owner"));
    await screen.findByText("Simulator controls");
    await act(async () => { previous.resolve(profileResponse(8)); });
    expect(store.getState().data.rmsConfigStation.stationDescription).toBe("New profile");
    expect(store.getState()).toMatchObject({ securityLevel: 0, authenticatedUserId: null, loginDialogOpen: true });
    expect(fetchMock.mock.calls.map(([, options]) => new Headers(options.headers).get("X-CNS-Simulator-Config-Expected-Owner")))
      .toEqual(["previous-owner", "next-owner"]);
  });

  it("does not hydrate or write during practice or an assigned exam, even with the standalone PMDT fallback", async () => {
    const requests = profileFetch();
    route.query = "review=1&scenarioId=practice-fixture";
    const practice = render(<Dme1119aRouteSession><PmdtLayout simulatorId="dme-1119a" /></Dme1119aRouteSession>);
    await act(async () => { loginAndEdit(); });
    expect(requests()).toEqual([]);
    practice.unmount();

    route.query = "";
    const definition = createLowOutputDme1119aScenario();
    await act(async () => {
      render(<ScenarioExamSnapshotProvider snapshot={{ moduleId: "dme-1119a", definition, sessionKey: "exam-fixture", revisionKey: "1" }}>
        <Dme1119aRouteSession><PmdtLayout simulatorId="dme-1119a" mode="student" /></Dme1119aRouteSession>
      </ScenarioExamSnapshotProvider>);
    });
    expect(store.getState().scenario.active).toBe(true);
    expect(requests()).toEqual([]);
  });
});
