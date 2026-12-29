import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VsatAuthoring, VsatReview } from "@/modules/operations/vsat/Training";
import {
  samples,
  solveSample,
  startScenario,
  gradeScenario,
  replayScenario,
} from "@/modules/operations/vsat/scenario";
import { type State } from "@/modules/operations/vsat/engine";

// Boundary double for operator controls only; replay, grading and submission hook are real.
vi.mock("@/modules/operations/vsat/VsatSimulator", () => ({
  VsatSimulator: ({
    initialState,
    onState,
    disabled,
    training,
  }: {
    initialState: State;
    onState: (s: State) => void;
    disabled: boolean;
    training: boolean;
  }) => (
    <button disabled={disabled || !training} onClick={() => onState(solveSample(d, initialState.runId))}>
      Walk TST
    </button>
  ),
}));
vi.mock("@/stores/scenario-store", () => ({ useScenarioStore: () => "user-vsat" }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
const d = samples[2];
const row = {
  moduleId: "vsat",
  id: "source-3",
  scenarioId: d.id,
  definition: d,
  revision: 2,
  membershipId: "member-3",
};
const json = (x: unknown) => new Response(JSON.stringify(x));
const click = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await act(async () => {
    fireEvent.click(button);
  });
};
it("edits both languages, previews a real definition and saves source before separate practice publication", async () => {
  let saved = row;
  let published = false;
  const api = vi.fn(async (url: string, opts: RequestInit = {}) => {
    if (url === "/api/scenario-libraries?moduleId=vsat")
      return json({
        available: [saved],
        practice: published ? [saved] : [],
        exam: [],
        libraryRevisions: { practice: 4, exam: 0 },
      });
    if (url === "/api/scenario-parameters" && opts.method === "POST") {
      const body = JSON.parse(String(opts.body));
      expect(body.expectedRevision).toBe(2);
      expect(body.expectedRowId).toBe(row.id);
      saved = { ...row, definition: body.definition, revision: 3 };
      return json({ success: true, scenario: saved });
    }
    if (url === "/api/scenario-libraries" && opts.method === "PATCH") {
      expect(JSON.parse(String(opts.body))).toEqual({
        moduleId: "vsat",
        libraryKind: "practice",
        scenarioIds: [row.id],
        selected: true,
        expectedRevision: 4,
      });
      published = true;
      return json({ success: true });
    }
    throw new Error(url);
  });
  vi.stubGlobal("fetch", api);
  render(<VsatAuthoring />);
  expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/authoring");
  await click(d.title);
  await click("EN");
  fireEvent.change(screen.getByLabelText("Title (EN)"), { target: { value: "My pointing" } });
  await click("Next");
  await click("Next");
  await click("Next");
  await click("Preview");
  expect(screen.getByRole("button", { name: "Walk TST" })).toBeEnabled();
  await click("Save scenario");
  expect(await screen.findByRole("button", { name: "My pointing" })).toBeVisible();
  expect(published).toBe(false);
  fireEvent.click(screen.getByRole("checkbox", { name: "Practice: My pointing" }));
  await waitFor(() =>
    expect(screen.getByRole("checkbox", { name: "Practice: My pointing" })).toBeChecked(),
  );
  expect(published).toBe(true);
});
it("shows only assigned practice, guides on demand, freezes retries, reads server checks and resets guide", async () => {
  const writes: RequestInit[] = [];
  let grade = gradeScenario(d, startScenario(d, "empty"));
  vi.stubGlobal("fetch", async (url: string, opts: RequestInit = {}) => {
    if (url === "/api/review-scenarios?moduleId=vsat")
      return json({ assigned: [row], available: [{ ...row, definition: samples[0] }] });
    if (url === "/api/ai/practice-submissions") {
      writes.push(opts);
      if (writes.length === 1) throw new Error("offline");
      const body = JSON.parse(String(opts.body));
      expect(body.libraryMembershipId).toBe(row.membershipId);
      expect(body.scenarioId).toBe(d.id);
      const state = replayScenario(
        d,
        body.payload,
        new Headers(opts.headers).get("Idempotency-Key") ?? "missing",
      );
      if (!state) throw new Error("Invalid proof");
      grade = gradeScenario(d, state);
      return json({ submissionId: "s3" });
    }
    if (url === "/api/ai/attempt-feedback?practiceSubmissionId=s3")
      return json({ status: "completed", feedback: { ...grade, moduleId: "vsat", scenarioId: d.id } });
    throw new Error(url);
  });
  render(<VsatReview />);
  expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/review");
  await click(d.title);
  expect(screen.queryByRole("link", { name: "Back" })).toBeNull();
  await click("Back");
  expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/review");
  await click(d.title);
  expect(screen.queryByText(samples[0].title)).toBeNull();
  expect(screen.queryByText(/Kiểm tra trên sơ đồ/)).toBeNull();
  await click("Hướng dẫn giải");
  expect(screen.getByText(/Kiểm tra trên sơ đồ/)).toBeVisible();
  await click("Walk TST");
  expect(screen.getByText("SOLVED")).toBeVisible();
  await click("Nộp bài ôn tập");
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Walk TST" })).toBeDisabled();
  await click("Thử lại");
  expect(await screen.findByText("100/100")).toBeVisible();
  expect(writes[0].body).toEqual(writes[1].body);
  expect(writes[0].headers).toEqual(writes[1].headers);
  await click("Phát lại minh chứng");
  expect(screen.getByText(/0 \/ 3/)).toBeVisible();
  await click("Sự kiện sau");
  expect(screen.getByText(/1 \/ 3/)).toBeVisible();
  await click("Làm lại");
  expect(screen.getByRole("button", { name: "Hướng dẫn giải" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});
