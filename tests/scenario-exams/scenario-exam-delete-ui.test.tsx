import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScenarioExamList } from "@/components/scenario-exams/scenario-exam-list";
import type { ScenarioExamSummary } from "@/lib/scenario-exams/types";

const { remove } = vi.hoisted(() => ({ remove: vi.fn() }));
vi.mock("@/lib/scenario-exams/actions", () => ({ deleteScenarioExamAction: remove }));
const original = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
const exam: ScenarioExamSummary = {
  id: "11111111-1111-4111-8111-111111111111", name: "Kiểm tra DVOR 1150A", opensAt: null, closesAt: null,
  durationMinutes: 60, status: "open", availability: "available", codeCount: 3, terminalCodeCount: 2,
};
const other: ScenarioExamSummary = { ...exam, id: "22222222-2222-4222-8222-222222222222", name: "Kiểm tra DME" };

beforeEach(() => {
  remove.mockReset();
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value(this: HTMLDialogElement) { this.open = true; this.querySelector<HTMLElement>("[autofocus]")?.focus(); } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value(this: HTMLDialogElement) { this.open = false; } });
});
afterEach(() => {
  cleanup();
  for (const [name, desc] of [["showModal", original], ["close", originalClose]] as const) {
    if (desc) Object.defineProperty(HTMLDialogElement.prototype, name, desc);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
});

function renderList() {
  return render(<StrictMode><ScenarioExamList items={[exam, other]} /></StrictMode>);
}

describe("Permanently deleting a Scenario Exam", () => {
  it("warns about losing codes, results and active sessions without deleting on cancel", async () => {
    renderList();
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: `Xóa kỳ thi ${exam.name}` });
    await user.click(trigger);
    const dialog = screen.getByRole("alertdialog", { name: "Xóa vĩnh viễn kỳ thi?" });
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining(exam.name));
    expect(dialog).toHaveTextContent(/mã dự thi.*bài làm.*điểm.*kết quả/iu);
    expect(dialog).toHaveTextContent(/đang thi.*gián đoạn/iu);
    expect(dialog).toHaveTextContent(/không thể hoàn tác/iu);
    expect(remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Hủy" }));
    expect(dialog).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(remove).not.toHaveBeenCalled();
  });

  it("allows one confirmation at a time and removes only the confirmed row after success", async () => {
    let resolve!: (value: { ok: boolean; message: string }) => void;
    remove.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    renderList();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: `Xóa kỳ thi ${exam.name}` }));
    const dialog = screen.getByRole("alertdialog");
    await user.dblClick(within(dialog).getByRole("button", { name: "Xóa vĩnh viễn" }));
    expect(remove).toHaveBeenCalledExactlyOnceWith(exam.id);
    expect(within(dialog).getByRole("button", { name: "Hủy" })).toHaveAttribute("aria-disabled", "true");
    expect(within(dialog).getByRole("button", { name: "Đang xóa…" })).toHaveFocus();
    expect(within(dialog).getByRole("status")).toHaveTextContent("Đang xóa kỳ thi");
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(dialog).toBeInTheDocument();
    await act(async () => resolve({ ok: true, message: "Đã xóa vĩnh viễn kỳ thi." }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.queryByRole("link", { name: exam.name })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: other.name })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Đã xóa vĩnh viễn kỳ thi.");
  });

  it("keeps the row and warning open when the server refuses deletion", async () => {
    remove.mockResolvedValueOnce({ ok: false, message: "Kỳ thi đang có thao tác khác." });
    renderList();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: `Xóa kỳ thi ${exam.name}` }));
    const dialog = screen.getByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Xóa vĩnh viễn" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Kỳ thi đang có thao tác khác.");
    expect(within(dialog).getByRole("button", { name: "Xóa vĩnh viễn" })).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: "Hủy" })).toHaveFocus();
    expect(screen.getByRole("link", { name: exam.name })).toBeInTheDocument();
  });
});
