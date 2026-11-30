import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dme1119aRouteSession } from "@/app/simulator/dme-1119a/route-session";
import { PmdtLayout } from "@/components/dme/pmdt-layout";
import { createLowOutputDme1119aScenario } from "@/lib/dme1119a";
import { getDefaultDme1119aConfig } from "@/lib/simulator-config/dme-1119a";
import { useDmePmdtStore } from "@/stores/dme-pmdt-store";

const route = vi.hoisted(() => ({ pathname: "/simulator/dme-1119a", query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const pmdtPath = "/simulator/dme-1119a";
const diagramPath = `${pmdtPath}/block-diagram`;
const diagramLabel = "Sơ đồ khối DME 1119A";
const sourceUrl = "/api/scenario-parameters?id=source-fixture";
const definition = createLowOutputDme1119aScenario();

function currentPage() {
  return <Dme1119aRouteSession expectedOwner="fixture-author">
    {route.pathname === diagramPath ? <h1>Diagram route</h1> : (
      <PmdtLayout sessionUserId="fixture-author" scenarioAuthoringEnabled
        diagramLink={<a href={diagramPath}>{diagramLabel}</a>} />
    )}
  </Dme1119aRouteSession>;
}

function login() {
  const state = useDmePmdtStore.getState();
  const account = state.data.securityAccounts.find(({ securityLevel }) => securityLevel === 3);
  if (!account) throw new Error("Missing native DME fixture account");
  act(() => { expect(state.login(account.userId, account.password)).toBe(true); });
}

function draftName() {
  return within(screen.getByRole("complementary", { name: "DME 1119A scenario parameters" }))
    .getByRole("textbox", { name: "Name" });
}

beforeEach(() => {
  route.pathname = pmdtPath;
  route.query = "";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockFetch() {
  const requests = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === "/api/simulator-config/dme-1119a" && options?.method === "GET") {
      return Response.json({ appliedConfig: getDefaultDme1119aConfig(), persisted: true, revision: 1, history: [] });
    }
    if (url === sourceUrl) return Response.json([{ moduleId: "dme-1119a", definition, revision: 1 }]);
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", requests);
  return requests;
}

describe("DME 1119A diagram navigation with a scenario draft", () => {
  it("loads the source draft and keeps the diagram link out of the source-authoring URL", async () => {
    route.query = "scenarioId=source-fixture";
    const requests = mockFetch();
    render(currentPage());
    await screen.findByText(/Đã nạp Scenario Parameters từ kho quản lý/);
    expect(requests).toHaveBeenCalledWith(sourceUrl, { cache: "no-store" });
    login();
    fireEvent.click(screen.getByRole("button", { name: "Scenario Parameters" }));
    expect(draftName()).toHaveValue(definition.name);
    fireEvent.change(draftName(), { target: { value: "Unsaved source draft" } });
    expect(draftName()).toHaveValue("Unsaved source draft");
    expect(screen.queryByRole("link", { name: diagramLabel })).not.toBeInTheDocument();
  });

  it("keeps an unsaved PMDT draft when Back remounts plain preview from the diagram", async () => {
    const requests = mockFetch();
    const view = render(currentPage());
    expect(await screen.findByRole("link", { name: diagramLabel })).toHaveAttribute("href", diagramPath);
    login();
    fireEvent.click(screen.getByRole("button", { name: "Scenario Parameters" }));
    fireEvent.change(draftName(), { target: { value: "Unsaved local draft" } });

    // Swap the pages as the App Router does while keeping their shared DME layout.
    route.pathname = diagramPath;
    view.rerender(currentPage());
    expect(screen.getByRole("heading", { name: "Diagram route" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Name" })).not.toBeInTheDocument();

    route.pathname = pmdtPath;
    view.rerender(currentPage());
    expect(draftName()).toHaveValue("Unsaved local draft");
    expect(requests.mock.calls.map(([url]) => url)).toEqual(["/api/simulator-config/dme-1119a"]);
  });
});
