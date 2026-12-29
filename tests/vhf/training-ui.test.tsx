import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VhfAuthoring, VhfReview } from "@/modules/operations/vhf/Training";
import { samples, startScenario, gradeScenario, replayScenario } from "@/modules/operations/vhf/scenario";
import { transition, type State } from "@/modules/operations/vhf/engine";

// Boundary double for operator controls only; replay, grading and submission hook are real.
vi.mock("@/modules/operations/vhf/VhfSimulator", () => ({
  VhfSimulator: ({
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
    <button
      disabled={disabled || !training}
      onClick={() =>
        onState(transition(initialState, { type: "set", key: "rssiThreshold", value: 10, source: "front" }))
      }
    >
      Test SQ
    </button>
  ),
}));
vi.mock("@/stores/scenario-store", () => ({ useScenarioStore: () => "user-vhf" }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
const d = samples[2];
const row = {
  moduleId: "vhf",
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
    if (url === "/api/scenario-libraries?moduleId=vhf")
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
        moduleId: "vhf",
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
  render(<VhfAuthoring />);
  expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/authoring");
  await click(d.title);
  await click("EN");
  fireEvent.change(screen.getByLabelText("Title (EN)"), { target: { value: "My squelch" } });
  await click("Next");
  await click("Next");
  await click("Next");
  await click("Preview");
  expect(screen.getByRole("button", { name: "Test SQ" })).toBeEnabled();
  await click("Save scenario");
  expect(await screen.findByRole("button", { name: "My squelch" })).toBeVisible();
  expect(saved.definition).not.toHaveProperty("allowedPanels");
  expect(published).toBe(false);
  fireEvent.click(screen.getByRole("checkbox", { name: "Practice: My squelch" }));
  await waitFor(() => expect(screen.getByRole("checkbox", { name: "Practice: My squelch" })).toBeChecked());
  expect(published).toBe(true);
});
it("shows only assigned practice, guides on demand, freezes retries, reads server checks and resets guide", async () => {
  const writes: RequestInit[] = [];
  let grade = gradeScenario(d, startScenario(d, "empty"));
  vi.stubGlobal("fetch", async (url: string, opts: RequestInit = {}) => {
    if (url === "/api/review-scenarios?moduleId=vhf")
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
      return json({ status: "completed", feedback: { ...grade, moduleId: "vhf", scenarioId: d.id } });
    throw new Error(url);
  });
  render(<VhfReview />);
  expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/review");
  await click(d.title);
  expect(screen.queryByRole("link", { name: "Back" })).toBeNull();
  await click("Back");
  expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/review");
  await click(d.title);
  expect(screen.queryByText(samples[0].title)).toBeNull();
  expect(screen.queryByText(/RSSI SQ level/)).toBeNull();
  await click("Hướng dẫn giải");
  expect(screen.getByText(/RSSI SQ level/)).toBeVisible();
  await click("Test SQ");
  expect(screen.getByText("SOLVED")).toBeVisible();
  await click("Nộp bài ôn tập");
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Test SQ" })).toBeDisabled();
  await click("Thử lại");
  expect(await screen.findByText("100/100")).toBeVisible();
  expect(writes[0].body).toEqual(writes[1].body);
  expect(writes[0].headers).toEqual(writes[1].headers);
  await click("Làm lại");
  expect(screen.getByRole("button", { name: "Hướng dẫn giải" })).toHaveAttribute("aria-pressed", "false");
});
it("creates a new source from a template and moves focus to each step; blocks invalid initial values", async () => {
  const read = vi.fn(async () =>
    json({ available: [], practice: [], exam: [], libraryRevisions: { practice: 0, exam: 0 } }),
  );
  vi.stubGlobal("fetch", read);
  render(<VhfAuthoring />);
  await click("Tạo kịch bản theo từng bước");
  fireEvent.change(screen.getByLabelText(/Mẫu huấn luyện/), { target: { value: d.id } });
  await click("Tiếp theo");
  expect(screen.getByText("2. Trạng thái ban đầu")).toHaveFocus();
  const input = screen.getByLabelText(/RSSI SQ level/);
  fireEvent.change(input, { target: { value: "60" } });
  expect(input).toHaveAttribute("aria-invalid", "false");
  fireEvent.blur(input);
  expect(input).toHaveAttribute("aria-invalid", "true");
  await click("Tiếp theo");
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: "30" } });
  await click("Tiếp theo");
  expect(screen.getByText("3. Đáp án & chấm điểm")).toHaveFocus();
  expect(read).toHaveBeenCalledTimes(1);
});
it("uses Vietnamese fault and connection names and reloads a created source before claiming success", async () => {
  let created: typeof d | undefined;
  let stale = true;
  vi.stubGlobal("fetch", async (url: string, opts: RequestInit = {}) => {
    if (url === "/api/scenario-libraries?moduleId=vhf")
      return json({
        available: created
          ? [
              {
                ...row,
                definition: stale ? { ...created, values: { ...created.values, rssi: 11 } } : created,
                scenarioId: created.id,
              },
            ]
          : [],
        practice: [],
        exam: [],
        libraryRevisions: { practice: 0, exam: 0 },
      });
    if (url === "/api/scenario-parameters" && opts.method === "POST") {
      const body = JSON.parse(String(opts.body));
      expect(body).not.toHaveProperty("expectedRevision");
      created = body.definition;
      return json({ success: true });
    }
    throw new Error(url);
  });
  render(<VhfAuthoring />);
  await click("Tạo kịch bản theo từng bước");
  fireEvent.change(screen.getByLabelText(/Mẫu huấn luyện/), { target: { value: d.id } });
  await click("Tiếp theo");
  expect(screen.getByRole("checkbox", { name: /Khuếch đại công suất TX/ })).toBeVisible();
  expect(screen.getByRole("combobox", { name: /Nguồn AC của PSU/ })).toBeVisible();
  await click("Tiếp theo");
  await click("Tiếp theo");
  await click("Lưu kịch bản");
  expect(created?.id).not.toBe(d.id);
  expect(screen.getByRole("alert")).toBeVisible();
  expect(screen.queryByText(/Đã lưu bản nguồn/)).toBeNull();
  stale = false;
  await click("Tải lại");
  await click("Hủy");
  expect(await screen.findByRole("button", { name: d.title })).toBeVisible();
});
it("never falls back to templates or editor sources for an empty or invalid review list", async () => {
  const get = vi.fn(async () => json({ assigned: [], available: [row] }));
  vi.stubGlobal("fetch", get);
  const first = render(<VhfReview />);
  expect(await screen.findByText("Chưa có bài ôn tập được giao.")).toBeVisible();
  expect(screen.queryByText(d.title)).toBeNull();
  first.unmount();
  get.mockImplementation(async () => json({ assigned: [{ ...row, membershipId: null }] }));
  render(<VhfReview />);
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText(d.title)).toBeNull();
});
it("shows only the next action even when final checks are authored first", async () => {
  const definition = { ...d, steps: [...d.steps].reverse() };
  vi.stubGlobal("fetch", async () => json({ assigned: [{ ...row, definition }] }));
  render(<VhfReview />);
  await click(d.title);
  await click("Hướng dẫn giải");
  expect(screen.getByText(/RSSI SQ level/)).toBeVisible();
  expect(screen.queryByText(/Kiểm tra: Âm thanh thu/)).toBeNull();
});

it("offers diagnostic IDs rather than injected inputs for both BITE and ACK", async () => {
  vi.stubGlobal("fetch", async () =>
    json({ available: [row], practice: [], exam: [], libraryRevisions: { practice: 0, exam: 0 } }),
  );
  render(<VhfAuthoring />);
  await click(d.title);
  await click("EN");
  await click("Next");
  await click("Next");
  for (const kind of ["inspect", "ack"]) {
    fireEvent.change(screen.getByRole("combobox", { name: "Action" }), { target: { value: kind } });
    const target = screen.getByRole("combobox", { name: "Target" }) as HTMLSelectElement;
    const ids = Array.from(target.options, (o) => o.value);
    expect(ids).toEqual(expect.arrayContaining(["txSipAlarm", "rxSipAlarm", "pa", "highSwr"]));
    for (const key of ["txPowerLoss", "rxPowerLoss"]) expect(ids.includes(key)).toBe(kind === "ack");
    for (const input of ["lowInput", "standbyTx", "standbyRx", "keepalive"]) expect(ids).not.toContain(input);
  }
});

it("opts a source into specific workstations, checks reachability and saves the selection", async () => {
  let saved = row;
  vi.stubGlobal("fetch", async (url: string, opts: RequestInit = {}) => {
    if (url === "/api/scenario-parameters" && opts.method === "POST") {
      saved = { ...row, definition: JSON.parse(String(opts.body)).definition, revision: 3 };
      return json({ success: true, scenario: saved });
    }
    return json({ available: [saved], practice: [], exam: [], libraryRevisions: { practice: 0, exam: 0 } });
  });
  render(<VhfAuthoring />);
  await click(d.title);
  await click("EN");
  await click("Next");
  await click("Next");
  const toggle = (name: string) => fireEvent.click(screen.getByRole("checkbox", { name }));
  toggle("Limit workstations");
  for (const label of ["Front panel", "Rear panel", "Block diagram", "RCMS", "MDT", "RRC"]) toggle(label);
  await click("Next");
  expect(screen.getByRole("alert")).toHaveTextContent(/workstation/i);
  toggle("MDT");
  toggle("VCS");
  await click("Next");
  expect(screen.getByText("Allowed workstations: MDT")).toBeVisible();
  await click("Save scenario");
  expect(saved.definition.allowedPanels).toEqual(["mdt"]);
  await click(d.titleEn);
  await click("Next");
  await click("Next");
  expect(screen.getByRole("checkbox", { name: "MDT" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Front panel" })).not.toBeChecked();
});
