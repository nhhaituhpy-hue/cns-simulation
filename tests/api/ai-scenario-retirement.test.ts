// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { getCurrentProfile } from "@/lib/auth/profile";
import * as sessions from "@/app/api/ai/scenario-authoring/route";
import * as session from "@/app/api/ai/scenario-authoring/[sessionId]/route";
import * as analysis from "@/app/api/ai/scenario-authoring/[sessionId]/analysis/route";
import * as download from "@/app/api/ai/scenario-authoring/[sessionId]/download/route";
import * as finalize from "@/app/api/ai/scenario-authoring/[sessionId]/finalize/route";
import * as jobs from "@/app/api/ai/scenario-jobs/route";
import * as job from "@/app/api/ai/scenario-jobs/[jobId]/route";

vi.mock("@/lib/auth/profile", () => ({ getCurrentProfile: vi.fn(async () => null) }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

const origin = "http://localhost";
const id = "11111111-1111-4111-8111-111111111111";
const context = { params: Promise.resolve({ jobId: id, sessionId: id }) };
type Handler = (request: Request, routeContext: typeof context) => Response | Promise<Response>;

async function expectRetired(handler: Handler, request: Request) {
  const response = await handler(request, context);
  expect(response.status).toBe(410);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ code: "AI_SCENARIO_RETIRED", error: expect.any(String) });
  expect(request.bodyUsed).toBe(false);
  expect(getCurrentProfile).not.toHaveBeenCalled();
}

it("rejects creation and replay from an old authoring tab before reading the upload or session", async () => {
  vi.stubEnv("CNS_AI_ENABLED", "true");
  const body = new FormData();
  body.set("moduleId", "dvor-1150a");
  body.set("mode", "documents");
  body.set("files", new File(["training document"], "manual.txt", { type: "text/plain" }));
  const request = new Request(`${origin}/api/ai/scenario-authoring`, {
    method: "POST", headers: { origin, "Idempotency-Key": "old-tab" }, body,
  });
  const retry = request.clone();
  await expectRetired(sessions.POST, request);
  await expectRetired(sessions.POST, retry);
});

it.each([
  ["GET", "?moduleId=dvor-1150a", sessions.GET],
  ["GET", `/${id}`, session.GET],
  ["PATCH", `/${id}`, session.PATCH],
  ["DELETE", `/${id}`, session.DELETE],
  ["POST", `/${id}/analysis`, analysis.POST],
  ["GET", `/${id}/download`, download.GET],
  ["POST", `/${id}/finalize`, finalize.POST],
] as const)("retires %s /scenario-authoring%s without accessing existing drafts", async (method, path, handler) => {
  const request = new Request(`${origin}/api/ai/scenario-authoring${path}`, {
    method, headers: { origin }, body: method === "POST" || method === "PATCH" ? "{}" : undefined,
  });
  await expectRetired(handler, request);
});

it.each([
  ["POST", "", jobs.POST],
  ["GET", "?moduleId=dvor-1150a", jobs.GET],
  ["GET", `/${id}`, job.GET],
  ["DELETE", `/${id}`, job.DELETE],
] as const)("retires %s /scenario-jobs%s without accessing stored jobs", async (method, path, handler) => {
  vi.stubEnv("CNS_AI_ENABLED", "true");
  const body = new FormData();
  body.set("moduleId", "dvor-1150a");
  body.set("name", "Draft");
  body.set("description", "Examiner review");
  body.set("difficulty", "basic");
  const request = new Request(`${origin}/api/ai/scenario-jobs${path}`, {
    method, headers: { origin, "Idempotency-Key": "old-tab" }, body: method === "POST" ? body : undefined,
  });
  await expectRetired(handler, request);
});
