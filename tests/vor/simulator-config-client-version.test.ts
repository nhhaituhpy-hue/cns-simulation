import { afterEach, expect, it, vi } from "vitest";
import { applySimulatorConfig, initializeSimulatorConfig, loadSimulatorConfig } from "@/lib/simulator-config/client";

afterEach(() => vi.unstubAllGlobals());

it.each(["GET", "POST", "PUT"])("new 1150A client opts in on %s without changing the write payload", async (method) => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ revision: 2 }), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  const config = { kept: "unchanged" };
  if (method === "GET") await loadSimulatorConfig("dvor-1150a");
  if (method === "POST") await initializeSimulatorConfig("dvor-1150a");
  if (method === "PUT") await applySimulatorConfig({ simulatorId: "dvor-1150a", config, expectedRevision: 1 });
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe("/api/simulator-config/dvor-1150a");
  const headers = new Headers(options.headers);
  expect(headers.get("X-CNS-Simulator-Config-DTO")).toBe("dvor-1150a-extensions-v4");
  expect(headers.has("X-CNS-Simulator-Config-Expected-Owner")).toBe(false);
  if (method !== "GET") expect(new Headers(options.headers).get("Content-Type")).toBe("application/json");
  if (method === "GET") expect(options.cache).toBe("no-store");
  if (method === "POST") expect(JSON.parse(options.body)).toEqual({});
  if (method === "PUT") expect(JSON.parse(options.body)).toEqual({ action: "apply", config, expectedRevision: 1 });
});

it.each(["GET", "POST", "PUT"])("does not negotiate a 1150A representation for other simulators (%s)", async (method) => {
  const fetch = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  if (method === "GET") await loadSimulatorConfig("dvor-1150", "fixture-owner");
  if (method === "POST") await initializeSimulatorConfig("dvor-1150", "fixture-owner");
  if (method === "PUT") await applySimulatorConfig({ simulatorId: "dvor-1150", config: {}, expectedRevision: 1, expectedOwner: "fixture-owner" });
  const headers = new Headers(fetch.mock.calls[0][1].headers);
  expect(headers.has("X-CNS-Simulator-Config-DTO")).toBe(false);
  expect(headers.has("X-CNS-Simulator-Config-Expected-Owner")).toBe(false);
});

it("preserves HTTP conflict status for the explicit Backup caller", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "fixture conflict" }, { status: 409 })));
  await expect(applySimulatorConfig({ simulatorId: "dvor-1150a", action: "backup", config: {}, expectedRevision: 4 }))
    .rejects.toMatchObject({ status: 409, message: "fixture conflict" });
});
