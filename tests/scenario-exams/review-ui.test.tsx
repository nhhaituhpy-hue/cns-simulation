import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScenarioExamDetailManager } from "@/components/scenario-exams/scenario-exam-detail-manager";
import { ScenarioExamSubmissionReviewView } from "@/components/scenario-exams/scenario-exam-submission-review";
import type { ScenarioExamDetail, ScenarioExamSubmissionReview } from "@/lib/scenario-exams/types";
import { createMonitor1CalibrationScenario, createDefaultDvor1150aScenarioDefinition, createLvpsTx1PowerScenario } from "@/lib/dvor1150a/scenario";

const mocks = vi.hoisted(() => ({ save: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/scenario-exams/actions", () => ({ saveScenarioExamReviewAction: mocks.save, issueScenarioExamCodeAction: vi.fn(), setScenarioExamStatusAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: mocks.refresh, prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

const examId = "11111111-1111-4111-8111-111111111111";
const codeId = "22222222-2222-4222-8222-222222222222";
const itemId = "55555555-5555-4555-8555-555555555555";
const timestamp = "2026-10-01T00:00:00.000Z";
const definition = createDefaultDvor1150aScenarioDefinition();
function review(): ScenarioExamSubmissionReview {
  return { examId, examName: "Kỳ thi Scenario", codeId, codeHint: "7EGD", candidateName: "Thí sinh A", candidateUnit: "Đơn vị A", codeStatus: "submitted", sessionStatus: "submitted", startedAt: timestamp, deadlineAt: timestamp, submittedAt: timestamp,
    subjects: [{ subjectId: "subject-1", moduleId: "dvor-1150a", status: "submitted", itemId, scenarioName: "Scenario đã cấp", revision: 7,
      startedAt: timestamp, submittedAt: timestamp, definition, resultInvalid: false, examinerScore: null, examinerComment: "", reviewedAt: null, reviewedByName: null,
      result: { version: 1, sessionItemId: itemId, moduleId: "dvor-1150a", scenarioId: definition.id, revision: 7, capturedAt: timestamp,
        payload: { answer: { suspectedFault: "Lệch Reference", reasoning: "Đã đo Monitor", remediation: "Căn chỉnh lại Reference" }, checkpoint: { config: { reference: 100 } }, scenarioHardwareSelection: ["card-1"] } } }] };
}

beforeEach(() => { vi.clearAllMocks(); vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({status:"withheld"}),{headers:{"Content-Type":"application/json"}})); mocks.save.mockResolvedValue({ ok: true, message: "Đã lưu điểm và nhận xét của giám khảo." }); });
afterEach(async()=>{await act(async()=>{});cleanup();vi.restoreAllMocks();});

describe("examiner submission UI", () => {
  it("replays the frozen VSAT journal at an event boundary without changing the examiner mark", async () => {
    const { samples, makePayload, solveSample } = await import("@/modules/operations/vsat/scenario");
    const def = samples[0];
    const payload = makePayload(solveSample(def, itemId));
    const data = review();
    const subject = data.subjects[0];
    subject.moduleId = "vsat";
    subject.definition = def;
    subject.result = { ...subject.result!, moduleId: "vsat", scenarioId: def.id, payload };
    subject.examinerScore = 73;
    render(<ScenarioExamSubmissionReviewView review={data} />);
    expect(screen.getByText(def.reference)).toBeTruthy();
    expect(screen.getByText("targets")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /Replay VSAT/ }));
    const slider = screen.getByRole("slider", { name: /Event position/ });
    const status = screen.getByLabelText(/Replay state/);
    expect(status).toHaveTextContent("TX OFF");
    fireEvent.change(slider, { target: { value: String(payload.events.length) } });
    expect(status).toHaveTextContent("TX ON");
    expect(status).toHaveTextContent("service");
    fireEvent.click(screen.getByRole("button", { name: /Previous event/ }));
    expect(slider).toHaveValue(String(payload.events.length - 1));
    fireEvent.click(screen.getByRole("button", { name: /Next event/ }));
    expect(status).toHaveTextContent("service");
    expect(screen.getByText("Điểm: 73/100")).toBeTruthy();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("colors only submitted text green and opens the correct code's review from the roster", () => {
    const detail: ScenarioExamDetail = { id: examId, name: "Exam", description: "", opensAt: null, closesAt: null, durationMinutes: 60, status: "open", availability: "available", codeCount: 1, terminalCodeCount: 1,
      codes: [{ id: codeId, examId, candidateName: "Thí sinh A", candidateUnit: "Đơn vị A", codeHint: "7EGD", status: "submitted", issuedAt: timestamp, redeemedAt: timestamp, terminalAt: timestamp, moduleIds: ["dvor-1150a"], completedModules: 1, subjects: [] }] };
    render(<ScenarioExamDetailManager detail={detail} poolCounts={[]} />);
    const row = screen.getByRole("row", { name: /Thí sinh A/ });
    expect(row.className).not.toMatch(/bg-|opacity/);
    expect(within(row).getByText("submitted")).toHaveClass("text-[var(--color-success)]");
    expect(within(row).getByRole("link", { name: "Thí sinh A" })).toHaveAttribute("href", `/admin/scenario-exams/${examId}/results/${codeId}`);
    expect(within(row).getByRole("link", { name: /Xem bài và chấm điểm/ })).toHaveAttribute("href", `/admin/scenario-exams/${examId}/results/${codeId}`);
  });

  it("shows the saved answer, configuration, module and reference snapshot", async () => {
    render(<ScenarioExamSubmissionReviewView review={review()} />);
    await screen.findByText(/Nhận xét chưa được công bố/);
    expect(screen.getByRole("heading", { name: "DVOR 1150A" })).toBeInTheDocument();
    expect(screen.getAllByText("Lệch Reference").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Đã đo Monitor").length).toBeGreaterThan(0);
    expect(screen.getByText("reference")).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.getByText(/Scenario và đáp án tham chiếu đã cấp · revision 7/)).toBeInTheDocument();
  });

  it("shows SOLVED in green as the technical result separately from submitted", async () => {
    const data = review(); data.subjects[0].technicalSummary = { status: "SOLVED", solved: true, checks: [{ id: "hardware", label: "Hardware", passed: true, detail: "Correct" }], blockers: [] };
    render(<ScenarioExamSubmissionReviewView review={data} />);
    await screen.findByText(/Nhận xét chưa được công bố/);
    expect(screen.getByText("SOLVED")).toHaveClass("text-[var(--color-success)]");
    expect(screen.getByLabelText("Trạng thái kỹ thuật bài làm")).toHaveTextContent("SOLVED");
    expect(screen.getAllByText("submitted").length).toBeGreaterThan(0);
  });

  it("shows evaluated criteria and software functions while keeping raw data collapsed", async () => {
    const data = review();
    data.subjects[0].technicalSummary = { status: "IN_PROGRESS", solved: false, checks: [
      { id: "integral-monitor", label: "Integral Monitor", passed: true, detail: "Normal" },
      { id: "action-diagnostics-run-full", label: "PMDT action: diagnostics-run-full", passed: false, detail: "Chưa thực hiện" },
    ], blockers: [] };
    data.subjects[0].result!.payload.actionHistory = [
      { id: "login", sequence: 1, occurredAt: timestamp, actor: "student", kind: "authentication", controlId: "pmdt-login", label: "PMDT login", menuPath: ["Home"], input: { securityLevel: 3 }, accepted: true },
      { id: "tx", sequence: 6, occurredAt: timestamp, actor: "student", kind: "control", controlId: "transmitter-tx2-main", label: "TX TX2 main", menuPath: ["Commands"], input: { transmitterId: "tx2", mode: "main" }, accepted: true, before: { activeTransmitter: "tx1" }, after: { activeTransmitter: "tx2" } },
      { id: "local", sequence: 8, occurredAt: timestamp, actor: "student", kind: "control", controlId: "simulation.local", label: "Set simulation.local", menuPath: [], input: { fieldId: "simulation.local", value: "true" }, accepted: false, reason: "Security level is insufficient." },
    ];
    render(<ScenarioExamSubmissionReviewView review={data} />);
    await screen.findByText(/Nhận xét chưa được công bố/);
    const criteria = screen.getByRole("region", { name: /Tiêu chí đạt/ });
    expect(within(criteria).getByText("1/2 đạt")).toBeInTheDocument();
    expect(within(criteria).getByText("Đạt").closest("li")).toHaveClass("bg-[var(--color-success-muted)]");
    expect(within(criteria).getByText("Chưa đạt").closest("li")).toHaveClass("bg-[var(--color-danger-muted)]");
    expect(within(criteria).getByText("Chạy Diagnostics đầy đủ")).toBeInTheDocument();
    const journal = screen.getByRole("region", { name: "Nhật ký kỹ thuật đã nộp" });
    expect(within(journal).getByText("Chọn TX2 làm máy phát chính")).toBeInTheDocument();
    expect(within(journal).getByText("Main TX2")).toBeInTheDocument();
    expect(within(journal).getByText("Cấp 3")).toBeInTheDocument();
    expect(within(journal).getByText("Bị từ chối").closest("li")).toHaveClass("bg-[var(--color-danger-muted)]");
    expect(within(journal).queryByText(/^Input:/)).not.toBeInTheDocument();
    for (const detail of journal.querySelectorAll("details")) expect(detail).not.toHaveAttribute("open");
    expect(screen.getByText("Chi tiết kỹ thuật · Dữ liệu bài làm đã nộp").closest("details")).not.toHaveAttribute("open");
  });

  it("does not show unverified criteria or an absent journal as completed green steps", async () => {
    const data = review();
    data.subjects[0].technicalSummary = { status: "UNVERIFIED", solved: null, checks: [{ id: "old", label: "Old client claim", passed: true, detail: "SOLVED" }], blockers: [] };
    render(<ScenarioExamSubmissionReviewView review={data} />);
    await screen.findByText(/Nhận xét chưa được công bố/);
    const criteria = screen.getByRole("region", { name: /Tiêu chí đạt/ });
    expect(within(criteria).getByText("Chưa xác nhận").closest("li")).not.toHaveClass("bg-[var(--color-success-muted)]");
    expect(within(criteria).queryByText("Đạt")).not.toBeInTheDocument();
    expect(screen.getByText("Chưa có thao tác kỹ thuật được ghi nhận trong bài nộp.")).toBeInTheDocument();
  });

  it.each([createDefaultDvor1150aScenarioDefinition(), createMonitor1CalibrationScenario()])("omits irrelevant hardware evidence for PMDT-only $id", async definition => {
    const data = review();
    const subject = data.subjects[0];
    subject.definition = definition;
    subject.result!.payload.scenarioHardwareSelection = [];
    subject.technicalSummary = { status: "SOLVED", solved: true, pmdtComplete: true, hardwareComplete: true, checks: [
      { id: "integral-monitor", label: "Integral Monitor", passed: true, detail: "Normal" },
    ], blockers: [] };
    render(<ScenarioExamSubmissionReviewView review={data} />);
    await screen.findByText(/Nhận xét chưa được công bố/);
    expect(screen.queryByRole("region", { name: "Lựa chọn khối/card trong bài nộp" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Tiêu chí đạt/ })).toHaveTextContent("Chỉ PMDT · 1/1 đạt");
  });

  it("retains an old software confirmation as history, never a failed hardware task", async () => {
    const data = review();
    data.subjects[0].definition = createMonitor1CalibrationScenario();
    data.subjects[0].result!.payload = { scenarioHardwareSelection: [], scenarioHardwareDispositionConfirmed: true };
    data.subjects[0].technicalSummary = { status: "SOLVED", solved: true, pmdtComplete: true, checks: [], blockers: [] };
    render(<ScenarioExamSubmissionReviewView review={data} />);
    await screen.findByText(/Nhận xét chưa được công bố/);
    expect(screen.getByText("Đã xác nhận không thay phần cứng.")).toBeVisible();
    expect(screen.queryByText("Chưa đạt")).not.toBeInTheDocument();
  });

  it("shows missing hardware evidence in gray without inventing a selection from the reference answer", async () => {
    const data = review();
    data.subjects[0].definition = createLvpsTx1PowerScenario();
    delete data.subjects[0].result!.payload.scenarioHardwareSelection;
    data.subjects[0].technicalSummary = { status: "IN_PROGRESS", solved: false, checks: [{ id: "hardware-selection", label: "Hardware block selection", passed: true, detail: "Stale claim" }], blockers: [] };
    render(<ScenarioExamSubmissionReviewView review={data} />);
    await screen.findByText(/Nhận xét chưa được công bố/);
    const criteria = screen.getByRole("region", { name: /Tiêu chí đạt/ });
    expect(within(criteria).getByText("Chưa có minh chứng").closest("li")).toHaveClass("bg-[var(--surface)]");
    expect(within(criteria).getByText("0/1 đạt")).toBeInTheDocument();
    const hardware = screen.getByRole("region", { name: "Lựa chọn khối/card trong bài nộp" });
    expect(within(hardware).getByText("Chưa có lựa chọn khối/card được lưu trong bài nộp.")).toBeInTheDocument();
    expect(within(hardware).queryByText("Khớp đáp án")).not.toBeInTheDocument();
  });

  it.each([0, 85.25, 100])("saves %s points with the code/item identity and examiner comment", async (score) => {
    render(<ScenarioExamSubmissionReviewView review={review()} />);
    fireEvent.change(screen.getByLabelText("Điểm giám khảo (0–100)"), { target: { value: String(score) } });
    fireEvent.change(screen.getByLabelText("Nhận xét của giám khảo"), { target: { value: "Chẩn đoán đúng" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu điểm và nhận xét" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ examId, codeId, itemId, score, comment: "Chẩn đoán đúng" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce());
  });

  it("requires a score and does not send an empty score as zero", async () => {
    render(<ScenarioExamSubmissionReviewView review={review()} />);
    fireEvent.click(screen.getByRole("button", { name: "Lưu điểm và nhận xét" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Vui lòng nhập điểm");
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("shows the server error and keeps the entered score for retry", async () => {
    mocks.save.mockResolvedValue({ ok: false, message: "Không thể lưu điểm." });
    render(<ScenarioExamSubmissionReviewView review={review()} />);
    fireEvent.change(screen.getByLabelText("Điểm giám khảo (0–100)"), { target: { value: "80" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu điểm và nhận xét" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Không thể lưu điểm.");
    expect(screen.getByLabelText("Điểm giám khảo (0–100)" )).toHaveValue(80);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("disables grading for an in-progress subject or missing valid evidence", () => {
    const data = review(); data.subjects[0].status = "in_progress";
    render(<ScenarioExamSubmissionReviewView review={data} />);
    expect(screen.getByRole("button", { name: "Lưu điểm và nhận xét" })).toBeDisabled();
    expect(screen.getByLabelText("Điểm giám khảo (0–100)" )).toBeDisabled();
  });
});
