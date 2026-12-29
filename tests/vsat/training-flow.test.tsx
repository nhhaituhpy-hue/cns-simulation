import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { VsatReview } from "@/modules/operations/vsat/Training";
import { samples, gradeScenario, replayScenario, stepLabel } from "@/modules/operations/vsat/scenario";
import { params } from "@/modules/operations/vsat/engine";
import { portBanks } from "@/modules/operations/vsat/rack-ports";
import { useScenarioStore } from "@/stores/scenario-store";
const identity = useScenarioStore.getState().sessionIdentity;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  useScenarioStore.setState({ sessionIdentity: identity });
});

// The only boundary double is HTTP. Every inspection, Apply and save uses the station UI.
it.each(samples)(
  "submits $id using station controls and replays that exact attempt",
  async (d) => {
    const membershipId = crypto.randomUUID();
    const submissionId = crypto.randomUUID();
    const row = {
      id: crypto.randomUUID(),
      scenarioId: d.id,
      moduleId: "vsat",
      membershipId,
      definition: d,
    };
    let result: ReturnType<typeof gradeScenario> | undefined;
    vi.stubGlobal("fetch", async (url: string, opts: RequestInit = {}) => {
      if (url === "/api/review-scenarios?moduleId=vsat") return Response.json({ assigned: [row] });
      if (url === "/api/ai/practice-submissions") {
        const { payload, libraryMembershipId } = JSON.parse(String(opts.body));
        expect(libraryMembershipId).toBe(membershipId);
        const s = replayScenario(d, payload, new Headers(opts.headers).get("Idempotency-Key") ?? "");
        if (!s) throw Error("Invalid evidence");
        result = gradeScenario(d, s);
        return Response.json({ submissionId }, { status: 202 });
      }
      if (url === `/api/ai/attempt-feedback?practiceSubmissionId=${submissionId}`)
        return Response.json({
          status: "completed",
          feedback: { ...result, moduleId: "vsat", scenarioId: d.id },
        });
      throw Error(url);
    });
    useScenarioStore.setState({ sessionIdentity: "training-flow" });
    render(<VsatReview />);
    const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    await screen.findByText(d.title);
    click("EN");
    click(d.titleEn);
    expect(screen.queryByText(stepLabel(d.steps[0], "en"))).toBeNull();
    click("Step guide");
    const station = within(screen.getByRole("region", { name: "VSAT TST" }));
    function stationClick(name: string) {
      fireEvent.click(station.getByRole("button", { name }));
    }
    for (const step of d.steps) {
      const { kind, key, value } = step;
      expect(screen.getByText(stepLabel(step, "en"))).toBeVisible();
      if (kind === "inspect") {
        stationClick("Block diagram");
        fireEvent.change(station.getByLabelText("Object"), { target: { value: key } });
      } else if (kind === "set") {
        stationClick("Link");
        const p = params.find((p) => p.key === key)!;
        const input = station.getByLabelText(p.label + (p.suffix ? ` (${p.suffix})` : ""));
        fireEvent.change(input, { target: { value: String(value) } });
        stationClick("Apply");
        if (key === "aupc")
          await act(async () => {
            await new Promise<void>((resolve) => setTimeout(resolve, 4500));
          });
      } else if (kind === "connect") {
        stationClick("Rear panel");
        const port = portBanks(d.chain)
          .flatMap((bank) => bank.ports)
          .find((p) => p.key === key)!;
        stationClick(`Connect ${port.name} · ${port.route}`);
        if (key === "celPower")
          await act(async () => {
            await new Promise<void>((resolve) => setTimeout(resolve, 3400));
          });
      } else if (kind === "save" || kind === "switch") {
        stationClick(key === "cel" ? "CEL / UHP" : "CDM Web");
        stationClick("Control");
        stationClick("Maintenance");
        stationClick(kind === "save" ? "Save" : "Switch path");
        stationClick("Confirm");
      } else throw Error(kind);
    }
    expect(screen.getByText("SOLVED")).toBeVisible();
    click("Submit practice");
    expect(await screen.findByText("100/100")).toBeVisible();
    expect(result?.solved).toBe(true);
    expect(screen.queryByRole("button", { name: "Step guide" })).toBeNull();
  },
  15000,
);
