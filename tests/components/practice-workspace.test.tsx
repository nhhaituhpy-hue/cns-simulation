import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as workspace from "@/components/scenario/practice-workspace";
import { useScenarioStore } from "@/stores/scenario-store";
const report = { moduleId: "dme-320", scenarioId: "native-one", scenarioName: "Công suất TX1", status: "IN_PROGRESS", solved: false, sourceMode: "deterministic-only", summary: "Đã đối chiếu barem đã xuất bản", whatToAchieve: [], correctActions: [], redundantOrWrongAdjustments: [], nextSteps: [], suggestedExaminerComment: "", references: [], notice: "Không thay điểm thi" };
const scenario = { id: "source-one", name: "Công suất TX1", description: "Đài DME báo công suất thấp. Hãy kiểm tra và xử lý.", difficulty: "basic" };
const base = { moduleId: "dme-320" as const, scenario, getPayload: () => ({ simulation: { checkpoint: 1 } }) };
const json = (data: unknown) => new Response(JSON.stringify(data));
beforeEach(() => { useScenarioStore.setState({ sessionIdentity: "workspace-student", sessionScope: "practice" }); sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe("practice three column workspace", () => {
  it.each(["dvor-1150", "dvor-1150a", "dme-1119a"] as const)("presents a PMDT-only %s task without an unavailable hardware step", moduleId => {
    render(<workspace.PracticeWorkspace {...base} moduleId={moduleId}><button>PMDT</button></workspace.PracticeWorkspace>);
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", `/review/${moduleId}`);
    expect(screen.queryByRole("button", { name: /Bước 2/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/chưa hỗ trợ/)).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Mô tả tình huống" })).toHaveTextContent("Chỉ xử lý trên PMDT");
    expect(screen.getByRole("button", { name: "Nộp bài ôn tập" })).toBeEnabled();
  });
  it("keeps the native center inert until the requested published scenario is loaded", () => {
    render(<workspace.PracticeWorkspace {...base} scenario={null}><button>Old native control</button></workspace.PracticeWorkspace>);
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/review/dme-320");
    expect(screen.getByRole("button", { name: "Old native control", hidden: true }).closest("[data-practice-center]")).toHaveAttribute("inert");
    expect(screen.queryByRole("button", { name: /Nộp bài/ })).not.toBeInTheDocument();
  });
  it("prevents document-level simulator hotkeys after submission starts", () => {
    const nativeApply = vi.fn();
    document.addEventListener("keydown", nativeApply);
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    try {
      render(<workspace.PracticeWorkspace {...base}><button>Native control</button></workspace.PracticeWorkspace>);
      fireEvent.click(screen.getByRole("button", { name: "Nộp bài ôn tập" }));
      fireEvent.keyDown(document, { key: "F7" });
      expect(nativeApply).not.toHaveBeenCalled();
    } finally { document.removeEventListener("keydown", nativeApply); }
  });
  it("keeps native simulator mounted while entering practice and places one submit beside hardware without a tutor", async () => {
    const Workspace = workspace.PracticeWorkspace;
    let mounts = 0;
    function Native() { const [value, setValue] = useState(0); return <button onClick={() => { mounts += 1; setValue(value + 1); }}>Native operation</button>; }
    const onHardware = vi.fn();
    const view = render(<Workspace {...base} enabled={false}><Native /></Workspace>);
    const native = screen.getByRole("button", { name: "Native operation" });
    view.rerender(<Workspace {...base} hardware={{ available: true, onOpen: onHardware }}><Native /></Workspace>);
    expect(screen.getByRole("button", { name: "Native operation" })).toBe(native);
    expect(screen.getByRole("region", { name: "Mô tả tình huống" })).toHaveTextContent(scenario.description);
    const assistant = screen.getByRole("complementary", { name: "Trợ giúp và nộp bài" });
    expect(within(assistant).queryByRole("region", { name: "Tra cứu kiến thức" })).toBeNull();
    expect(within(assistant).queryByRole("textbox")).toBeNull();
    expect(within(assistant).queryByRole("button", { name: "Hỏi AI" })).toBeNull();
    expect(assistant).not.toHaveTextContent(/\bAI\b/);
    fireEvent.click(within(assistant).getByRole("button", { name: /Bước 2.*Xác định phần cứng/ }));
    expect(onHardware).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("button", { name: /Nộp bài/ })).toHaveLength(1);
    fireEvent.click(native); expect(mounts).toBe(1);
  });
  it("freezes one submission, blocks native editing while saving, and renders feedback without a second AI action", async () => {
    const Workspace = workspace.PracticeWorkspace;
    let acknowledge!: (r: Response) => void;
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => new Promise(r => { acknowledge = r; })).mockResolvedValueOnce(json({ status: "completed", feedback: report }));
    render(<Workspace {...base}><button>Native control</button></Workspace>);
    fireEvent.click(screen.getByRole("button", { name: "Nộp bài ôn tập" }));
    expect(screen.getByRole("region", { name: "Simulator thao tác" })).toHaveAttribute("inert");
    expect(fetcher).toHaveBeenCalledOnce();
    await act(async () => acknowledge(json({ submissionId: "frozen-one" })));
    expect(await screen.findByText(report.summary)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AI nhận xét bài làm" })).not.toBeInTheDocument();
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes("practice-submissions"))).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Bước 2/ })).toBeDisabled();
    expect(screen.getByRole("complementary")).not.toHaveTextContent(/\bAI\b|tự cập nhật/);
  });
});

it("shows just the current local step on demand and follows real changes without a request", () => {
  vi.useFakeTimers();
  try {
    const fetcher = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network"));
    let step = { id: "apply", text: "Nhấn Apply", solved: false };
    const getGuideStep = vi.fn(() => step);
    const props = { ...base, getGuideStep };
    const view = render(<workspace.PracticeWorkspace {...props} attemptKey="one"><button>PMDT</button></workspace.PracticeWorkspace>);
    const button = screen.getByRole("button", { name: "Hướng dẫn giải" });
    expect(getGuideStep).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(screen.queryByRole("button", { name: "Hỏi AI" })).toBeNull();
    expect(screen.getByText("Nhấn Apply")).toBeVisible();
    step = { id: "wait", text: "Chờ số đo ổn định", solved: false };
    act(() => vi.advanceTimersByTime(700));
    expect(screen.getByText(step.text)).toBeVisible();
    expect(screen.queryByText("Nhấn Apply")).toBeNull();
    fireEvent.click(button);
    expect(screen.queryByText(step.text)).toBeNull();
    getGuideStep.mockClear();
    act(() => vi.advanceTimersByTime(1500));
    expect(getGuideStep).not.toHaveBeenCalled();
    fireEvent.click(button);
    step = { id: "done", text: "Đã giải đúng kịch bản.", solved: true };
    act(() => vi.advanceTimersByTime(700));
    expect(screen.getByText(step.text)).toBeVisible();
    view.rerender(<workspace.PracticeWorkspace {...props} attemptKey="two"><button>PMDT</button></workspace.PracticeWorkspace>);
    expect(screen.queryByText(step.text)).toBeNull();
    expect(screen.getByRole("button", { name: "Hướng dẫn giải" })).toHaveAttribute("aria-pressed", "false");
    expect(fetcher).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});

it("resets on publication and user changes, and hides steps in free mode and on submit", () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
  const getGuideStep = () => ({ id: "a", text: "Kiểm tra TX1" });
  const make = (id: string, enabled = true) => <workspace.PracticeWorkspace {...base} scenario={{ ...scenario, membershipId: id }} getGuideStep={getGuideStep} enabled={enabled}><span>PMDT</span></workspace.PracticeWorkspace>;
  const view = render(make("a", false));
  expect(screen.queryByRole("button", { name: "Hướng dẫn giải" })).toBeNull();
  const start = () => fireEvent.click(screen.getByRole("button", { name: "Hướng dẫn giải" }));
  view.rerender(make("a")); start();
  expect(screen.getByText("Kiểm tra TX1")).toBeVisible();
  view.rerender(make("b"));
  expect(screen.queryByText("Kiểm tra TX1")).toBeNull();
  start();
  act(() => useScenarioStore.setState({ sessionIdentity: "another" }));
  expect(screen.queryByText("Kiểm tra TX1")).toBeNull();
  start();
  fireEvent.click(screen.getByRole("button", { name: "Nộp bài ôn tập" }));
  expect(screen.queryByText("Kiểm tra TX1")).toBeNull();
  expect(screen.queryByRole("button", { name: "Hướng dẫn giải" })).toBeNull();
});

it('keeps the saved report locked when native hydration restores the run ID after publication load', async () => {
  const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ status: 'completed', feedback: report }));
  const saved = `cns:practice-feedback:${JSON.stringify(['workspace-student', 'dvor-1150a', scenario.id, 'publication'])}`;
  sessionStorage.setItem(saved, 'submitted');
  const onRestart = vi.fn();
  const workspaceFor = (attemptKey: string, membershipId = 'publication') => (
    <workspace.PracticeWorkspace {...base} moduleId="dvor-1150a" scenario={{ ...scenario, membershipId }} attemptKey={attemptKey} onRestart={onRestart}>
      <button>PMDT</button>
    </workspace.PracticeWorkspace>
  );
  const view = render(<workspace.PracticeWorkspace {...base} moduleId="dvor-1150a" scenario={null}><button>PMDT</button></workspace.PracticeWorkspace>);
  view.rerender(workspaceFor('temporary'));
  view.rerender(workspaceFor('restored'));
  expect(sessionStorage.getItem(saved)).toBe('submitted');
  expect(await screen.findByText(report.summary)).toBeVisible();
  expect(screen.getByRole('button', { name: 'PMDT', hidden: true }).closest('[data-practice-center]')).toHaveAttribute('inert');
  expect(fetcher).toHaveBeenCalledOnce();
  view.rerender(workspaceFor('restored', 'other'));
  expect(screen.queryByText(report.summary)).toBeNull();
  view.rerender(workspaceFor('restored'));
  await screen.findByText(report.summary);
  fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu lượt ôn tập mới' }));
  expect(onRestart).toHaveBeenCalledOnce();
  expect(sessionStorage.getItem(saved)).toBeNull();
  expect(screen.getByRole('button', { name: 'Nộp bài ôn tập' })).toBeEnabled();
});
