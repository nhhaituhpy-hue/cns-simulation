"use client";

import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { ArrowRight } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { Warning } from "@phosphor-icons/react/dist/csr/Warning";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { deleteScenarioExamAction } from "@/lib/scenario-exams/actions";
import type { ScenarioExamSummary } from "@/lib/scenario-exams/types";
import { formatScenarioExamDate } from "@/lib/scenario-exams/presentation";
import { inputClassName, primaryButtonClassName } from "@/components/exams/shared";
import { ScenarioExamAvailabilityBadge } from "./scenario-exam-availability-badge";

export function ScenarioExamList({ items }: { items: ScenarioExamSummary[] }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ScenarioExamSummary | null>(null);
  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const inFlight = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const warningId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (selected && dialog && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    }
  }, [selected]);

  useEffect(() => {
    if (selected && !pending && error) cancelRef.current?.focus();
  }, [selected, pending, error]);

  const remaining = useMemo(() => items.filter((item) => !deletedIds.has(item.id)), [items, deletedIds]);
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("vi-VN");
    return normalized ? remaining.filter((item) => item.name.toLocaleLowerCase("vi-VN").includes(normalized)) : remaining;
  }, [remaining, query]);

  function closeWarning(deleted = false) {
    dialogRef.current?.close();
    setSelected(null);
    if (deleted) searchRef.current?.focus();
    else triggerRef.current?.focus();
  }

  async function confirmDelete() {
    if (!selected || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const result = await deleteScenarioExamAction(selected.id);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setDeletedIds((current) => new Set([...current, selected.id]));
      setNotice(result.message);
      closeWarning(true);
    } catch {
      setError("Không nhận được phản hồi. Hãy tải lại danh sách để kiểm tra kỳ thi còn tồn tại hay không.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <section className="mt-6 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)] p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <label className="relative block w-full sm:max-w-md">
          <span className="sr-only">Tìm kỳ thi Scenario</span>
          <MagnifyingGlass aria-hidden size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} placeholder="Tìm tên kỳ thi..." className={`${inputClassName} pl-9`} />
        </label>
        <span className="text-xs tabular-nums text-[var(--text-secondary)]">{visible.length}/{remaining.length} kỳ thi</span>
      </div>
      <div role="status" className={notice ? "border-b border-[var(--border)] px-4 py-2.5 text-sm font-medium text-slate-700" : "sr-only"}>{notice}</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left">
          <caption className="sr-only">Danh sách kỳ thi bằng mã code</caption>
          <thead className="bg-[var(--surface-muted)] text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
            <tr>
              <th className="w-16 border-b border-[var(--border)] px-4 py-3">STT</th>
              <th className="border-b border-[var(--border)] px-4 py-3">Kỳ thi</th>
              <th className="w-56 border-b border-[var(--border)] px-4 py-3">Lịch thi (giờ Việt Nam)</th>
              <th className="w-32 border-b border-[var(--border)] px-4 py-3">Thời lượng</th>
              <th className="w-36 border-b border-[var(--border)] px-4 py-3">Mã / hoàn tất</th>
              <th className="w-44 border-b border-[var(--border)] px-4 py-3">Trạng thái</th>
              <th className="w-28 border-b border-[var(--border)] px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {visible.map((item, index) => (
              <tr key={item.id} className={`${index % 2 === 0 ? "bg-[#f9fafb]" : "bg-[#d1d5db]"} hover:bg-[#d1d5db]`}>
                <td className={`px-4 py-4 font-mono text-xs text-slate-600 ${index % 2 === 0 ? "bg-[#f9fafb]" : "bg-[#d1d5db]"}`}>{index + 1}</td>
                <td className={`px-4 py-4 ${index % 2 === 0 ? "bg-[#f9fafb]" : "bg-[#d1d5db]"}`}>
                  <Link href={`/admin/scenario-exams/${item.id}`} className="font-semibold text-slate-900 hover:text-sky-800 hover:underline">{item.name}</Link>
                </td>
                <td className={`px-4 py-4 text-xs text-slate-700 ${index % 2 === 0 ? "bg-[#f9fafb]" : "bg-[#d1d5db]"}`}><p>Mở: {formatScenarioExamDate(item.opensAt, "Khi mở kỳ thi")}</p><p className="mt-1">Đóng: {formatScenarioExamDate(item.closesAt)}</p></td>
                <td className={`px-4 py-4 font-mono text-xs text-slate-700 ${index % 2 === 0 ? "bg-[#f9fafb]" : "bg-[#d1d5db]"}`}>{item.durationMinutes} phút</td>
                <td className={`px-4 py-4 text-sm text-slate-700 ${index % 2 === 0 ? "bg-[#f9fafb]" : "bg-[#d1d5db]"}`}>{item.codeCount} / {item.terminalCodeCount}</td>
                <td className={`px-4 py-4 ${index % 2 === 0 ? "bg-[#f9fafb]" : "bg-[#d1d5db]"}`}><ScenarioExamAvailabilityBadge availability={item.availability} /></td>
                <td className={`px-4 py-4 text-right ${index % 2 === 0 ? "bg-[#f9fafb]" : "bg-[#d1d5db]"}`}>
                  <div className="inline-flex items-center gap-2">
                    <Link href={`/admin/scenario-exams/${item.id}`} className="inline-flex size-9 items-center justify-center rounded-md border border-slate-300 text-slate-700 bg-white hover:bg-slate-100" aria-label={`Mở ${item.name}`}><ArrowRight aria-hidden size={18} /></Link>
                    <Button variant="danger" className="size-9 shrink-0 !px-0" aria-label={`Xóa kỳ thi ${item.name}`} title="Xóa kỳ thi" onClick={(event) => {
                      triggerRef.current = event.currentTarget;
                      setNotice("");
                      setError("");
                      setSelected(item);
                    }}><Trash aria-hidden size={18} /></Button>
                  </div>
                </td>
              </tr>
            ))}
            {visible.length === 0 ? <tr><td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-600 bg-[#e5e7eb]">Chưa có kỳ thi phù hợp.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end border-t border-[var(--border)] p-3">
        <Link href="/admin/scenario-exams/new" className={`${primaryButtonClassName} !bg-orange-700 hover:!bg-orange-800`}><Plus aria-hidden size={18} /> Tạo kỳ thi</Link>
      </div>
      {selected ? (
        <dialog ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={warningId}
          onCancel={(event) => { event.preventDefault(); if (!inFlight.current) closeWarning(); }}
          className="m-auto max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-0 text-[var(--text-primary)] shadow-2xl backdrop:bg-slate-950/65">
          <div className="p-5 sm:p-6">
            <span className="inline-flex size-10 items-center justify-center rounded-lg bg-red-50 text-red-700"><Warning size={23} aria-hidden /></span>
            <h2 id={titleId} className="mt-3 text-xl font-semibold">Xóa vĩnh viễn kỳ thi?</h2>
            <div id={warningId} className="mt-2 space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              <p className="break-words text-base font-semibold text-[var(--text-primary)]">{selected.name}</p>
              <p>Toàn bộ mã dự thi, bài làm, điểm và kết quả của kỳ thi này sẽ bị xóa. Thí sinh đang thi sẽ bị gián đoạn.</p>
              <p className="font-semibold text-red-700">Hành động này không thể hoàn tác.</p>
            </div>
            <p role="status" className="sr-only">{pending ? "Đang xóa kỳ thi…" : ""}</p>
            {error ? <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface-subtle)] p-4">
            <Button ref={cancelRef} aria-disabled={pending} onClick={() => { if (!inFlight.current) closeWarning(); }}>Hủy</Button>
            <Button variant="danger" aria-disabled={pending} onClick={confirmDelete}>{pending ? "Đang xóa…" : "Xóa vĩnh viễn"}</Button>
          </div>
        </dialog>
      ) : null}
    </section>
  );
}
