import { expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";
import { samples, gradeScenario, replayScenario } from "@/modules/operations/vhf/scenario";
import { VhfReview } from "@/modules/operations/vhf/Training";
import { useScenarioStore } from "@/stores/scenario-store";

it("uses the real MDT workspace and the same evidence for guide, submission and server feedback", async () => {
  const d = { ...samples[2], allowedPanels: ["mdt"] as const };
  const membershipId = crypto.randomUUID();
  const assigned = {
    id: crypto.randomUUID(),
    moduleId: "vhf",
    membershipId,
    scenarioId: d.id,
    definition: d,
  };
  const submissionId = crypto.randomUUID();
  let result: ReturnType<typeof gradeScenario> | undefined;
  vi.stubGlobal("fetch", async (url: string, opts: RequestInit = {}) => {
    if (url === "/api/review-scenarios?moduleId=vhf") return Response.json({ assigned: [assigned] });
    if (url === "/api/ai/practice-submissions") {
      const { payload, libraryMembershipId } = JSON.parse(String(opts.body));
      expect(libraryMembershipId).toBe(membershipId);
      const received = replayScenario(d, payload, new Headers(opts.headers).get("Idempotency-Key") ?? "");
      if (!received) throw new Error("replay failed");
      expect(received.events.at(-1)?.command).toMatchObject({
        type: "set",
        source: "mdt",
        unit: "rx",
        value: 10,
        key: "rssiThreshold",
      });
      result = gradeScenario(d, received);
      return Response.json({ submissionId }, { status: 202 });
    }
    if (url === `/api/ai/attempt-feedback?practiceSubmissionId=${submissionId}`)
      return Response.json({
        status: "completed",
        feedback: { ...result, moduleId: "vhf", scenarioId: d.id },
      });
    throw new Error(url);
  });
  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  const original = useScenarioStore.getState().sessionIdentity;
  try {
    useScenarioStore.setState({ sessionIdentity: "vhf-unit-test" });
    render(<VhfReview />);
    await screen.findByText(d.title);
    click("EN");
    click(d.titleEn);
    click("Step guide");
    expect(screen.queryByText("SOLVED")).toBeNull();
    expect(screen.getByText("Allowed workstations: MDT")).toBeVisible();
    expect(screen.getByText(/^MDT › .*Control › Squelch › RSSI SQ level/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Front panel" })).toBeNull();
    click("MDT");
    click(/^RX · RA-7203/);
    const input = screen.getByLabelText("RSSI SQ level (dBµV)");
    fireEvent.change(input, { target: { value: "10" } });
    click("Save");
    expect(await screen.findByText("SOLVED")).toBeVisible();
    await act(async () => {
      click("Submit practice");
    });
    await waitFor(() => expect(result?.score).toBe(100));
    expect(await screen.findByText("100/100")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Step guide" })).toBeNull();
  } finally {
    cleanup();
    useScenarioStore.setState({ sessionIdentity: original });
    vi.unstubAllGlobals();
  }
});
