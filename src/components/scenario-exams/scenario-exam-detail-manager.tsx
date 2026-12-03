"use client";

import { Copy } from "@phosphor-icons/react/dist/csr/Copy";
import { FilePdf } from "@phosphor-icons/react/dist/csr/FilePdf";
import { Lock } from "@phosphor-icons/react/dist/csr/Lock";
import { LockOpen } from "@phosphor-icons/react/dist/csr/LockOpen";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useTransition } from "react";
import { issueScenarioExamCodeAction, setScenarioExamStatusAction } from "@/lib/scenario-exams/actions";
import type { ScenarioExamDetail, ScenarioExamPoolCount } from "@/lib/scenario-exams/types";
import { SCENARIO_PARAMETERS_MODULES, type ScenarioParametersModuleId } from "@/lib/scenario-parameters";
import { primaryButtonClassName, secondaryButtonClassName } from "@/components/exams/shared";
import { formatScenarioExamDate } from "@/lib/scenario-exams/presentation";
import { ScenarioExamAvailabilityBadge } from "./scenario-exam-availability-badge";

function moduleLabel(moduleId: ScenarioParametersModuleId) {
  return SCENARIO_PARAMETERS_MODULES.find((module) => module.moduleId === moduleId)?.label ?? moduleId;
}

export function ScenarioExamDetailManager({ detail, poolCounts }: { detail: ScenarioExamDetail; poolCounts: ScenarioExamPoolCount[] }) {
  const router = useRouter();
  const [candidateName, setCandidateName] = useState("");
  const [candidateUnit, setCandidateUnit] = useState("");
  const [moduleIds, setModuleIds] = useState<ScenarioParametersModuleId[]>([]);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggleModule(moduleId: ScenarioParametersModuleId) {
    setModuleIds((current) => current.includes(moduleId) ? current.filter((id) => id !== moduleId) : [...current, moduleId]);
  }

  function setStatus(status: "open" | "locked" | "closed") {
    startTransition(async () => {
      const result = await setScenarioExamStatusAction(detail.id, status);
      setFeedback(result.message);
      if (result.ok) router.refresh();
    });
  }

  function issueCode() {
    setIssuedCode(null);
    startTransition(async () => {
      const result = await issueScenarioExamCodeAction({ examId: detail.id, candidateName, candidateUnit, moduleIds });
      if (!result.ok || !result.data) {
        setFeedback(result.message);
        return;
      }
      setFeedback(result.message);
      setIssuedCode(result.data.code);
      setCandidateName("");
      setCandidateUnit("");
      setModuleIds([]);
      router.refresh();
    });
  }

  async function copyCode() {
    if (issuedCode) await navigator.clipboard?.writeText(issuedCode);
  }

  async function exportPdf() {
    setExportFeedback(null);
    setExportingPdf(true);
    try {
      const response = await fetch(`/api/scenario-exams/${detail.id}/codes.pdf`, { credentials: "same-origin" });
      if (!response.ok) {
        let message = "Không thể xuất danh sách mã PDF.";
        try {
          const payload = await response.json() as { error?: unknown };
          if (typeof payload.error === "string" && payload.error.trim()) message = payload.error;
        } catch {
          // Keep the safe fallback when an upstream error is not JSON.
        }
        throw new Error(message);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `scenario-exam-${detail.id}-codes.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setExportFeedback("Đã tải bảng danh sách mã PDF.");
    } catch (error) {
      setExportFeedback(error instanceof Error ? error.message : "Không thể xuất danh sách mã PDF.");
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div className="mt-6 grid gap-5">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-[var(--text-primary)]">{detail.name}</h2>
              <ScenarioExamAvailabilityBadge availability={detail.availability} />
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{detail.description || "Chưa có mô tả."}</p>
            <p className="mt-2 text-xs text-[var(--text-muted)]">{detail.durationMinutes} phút · {detail.codeCount} mã · {detail.terminalCodeCount} đã kết thúc</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {detail.status === "draft" ? <button type="button" className={`${primaryButtonClassName} !bg-slate-600 !text-white hover:!bg-slate-700`} onClick={() => setStatus("open")} disabled={pending}><LockOpen aria-hidden size={18} /> Mở kỳ thi</button> : null}
            {detail.status === "open" ? <button type="button" className={`${secondaryButtonClassName} !rounded-full !bg-green-700 !text-white hover:!bg-green-800`} onClick={() => setStatus("locked")} disabled={pending}><Lock aria-hidden size={18} /> Khóa kỳ thi</button> : null}
            {detail.status === "locked" ? <button type="button" className={`${secondaryButtonClassName} !rounded-full`} onClick={() => setStatus("open")} disabled={pending}><LockOpen aria-hidden size={18} /> Mở lại</button> : null}
          </div>
        </div>
        <div className="mt-4 grid gap-1 text-sm text-[var(--text-secondary)]">
          <p className="text-xs font-semibold">Lịch thi · Giờ Việt Nam (UTC+7)</p>
          <p>Mở: {formatScenarioExamDate(detail.opensAt, "Khi giám khảo mở kỳ thi")}</p>
          <p>Đóng: {formatScenarioExamDate(detail.closesAt)}</p>
        </div>
        {detail.availability === "upcoming" ? <p className="mt-3 rounded bg-[var(--color-warning-muted)] p-3 text-sm text-[var(--color-warning)]">Kỳ thi đã được mở nhưng chưa đến giờ bắt đầu. Thí sinh thấy lịch thi và chỉ được nhập mã từ {formatScenarioExamDate(detail.opensAt)} (giờ Việt Nam).</p> : null}
        {detail.availability === "ended" ? <p className="mt-3 text-sm text-[var(--text-secondary)]">Đã hết thời gian nhận thí sinh theo lịch. Trạng thái mở không bỏ qua giờ đóng kỳ thi.</p> : null}
        {detail.status === "open" || detail.status === "locked" ? <p className="mt-2 text-xs text-[var(--text-muted)]">Khóa kỳ thi sẽ dừng cấp mã và không cho tạo phiên thi mới; không kết thúc các phiên đã vào thi.</p> : null}
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-base font-bold text-[var(--text-primary)]">Tạo mã thí sinh</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">Mã không chứa thông tin cá nhân; thông tin được lưu an toàn ở server và mã chỉ hiển thị một lần.</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <label className="grid gap-2 text-sm font-semibold text-[var(--text-secondary)]">Tên thí sinh<input value={candidateName} onChange={(event) => setCandidateName(event.currentTarget.value)} className="h-10 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-normal text-[var(--text-primary)]" disabled={pending || detail.status !== "open"} /></label>
          <label className="grid gap-2 text-sm font-semibold text-[var(--text-secondary)]">Đơn vị<input value={candidateUnit} onChange={(event) => setCandidateUnit(event.currentTarget.value)} className="h-10 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-normal text-[var(--text-primary)]" disabled={pending || detail.status !== "open"} /></label>
        </div>
        <fieldset className="mt-5 grid gap-2"><legend className="text-sm font-semibold text-[var(--text-secondary)]">Môn thi</legend><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{poolCounts.map((pool) => <label key={pool.moduleId} className={`flex min-h-11 items-center justify-between gap-3 rounded border px-3 text-sm bg-[#e5e7eb] ${pool.count > 0 ? "border-[var(--border-strong)]" : "border-[var(--border)] opacity-50"}`}><span><span className="font-semibold text-slate-900">{moduleLabel(pool.moduleId)}</span><span className="ml-2 text-xs text-slate-600">{pool.count} scenario</span></span><input type="checkbox" checked={moduleIds.includes(pool.moduleId)} onChange={() => toggleModule(pool.moduleId)} disabled={pending || detail.status !== "open" || pool.count === 0} className="size-4 rounded-full accent-[var(--accent)]" /></label>)}</div></fieldset>
        <div className="mt-5 flex flex-wrap items-center gap-3"><button type="button" className={`${primaryButtonClassName} !bg-orange-700 hover:!bg-orange-800`} onClick={issueCode} disabled={pending || detail.status !== "open" || !candidateName.trim() || !candidateUnit.trim() || moduleIds.length === 0}><Plus aria-hidden size={18} /> {pending ? "Đang tạo…" : "Tạo mã code"}</button>{issuedCode ? <div className="flex items-center gap-2 rounded border border-[#86efac] bg-[#f0fdf4] px-3 py-2 font-mono text-sm font-bold text-[#166534]"><span>{issuedCode}</span><button type="button" className="inline-flex size-8 items-center justify-center rounded hover:bg-[#dcfce7]" onClick={() => void copyCode()} aria-label="Sao chép mã"><Copy aria-hidden size={16} /></button></div> : null}</div>
        {feedback ? <p role="status" className="mt-4 text-sm text-[var(--text-secondary)]">{feedback}</p> : null}
      </section>

      <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4"><div><h2 className="text-base font-bold text-[var(--text-primary)]">Danh sách mã</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">File PDF gồm thông tin kỳ thi, STT, thí sinh, đơn vị, mã đầy đủ, môn thi và tiến độ. Mã cũ không thể khôi phục sẽ được đánh dấu rõ.</p></div><button type="button" className={`${secondaryButtonClassName} !rounded-full !bg-[#e5e7eb] !text-slate-900 hover:!bg-[#d1d5db]`} onClick={() => void exportPdf()} disabled={exportingPdf}><FilePdf aria-hidden size={18} /> {exportingPdf ? "Đang tạo PDF…" : "Xuất danh sách PDF"}</button></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[1050px] border-collapse text-left text-sm">
          <thead className="bg-[var(--surface-muted)] text-[11px] font-semibold uppercase text-[var(--text-secondary)]"><tr><th className="px-4 py-3">Thí sinh</th><th className="px-4 py-3">Đơn vị</th><th className="px-4 py-3">Mã</th><th className="px-4 py-3">Môn</th><th className="px-4 py-3">Tiến độ</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Bài làm</th></tr></thead>
          <tbody className="divide-y divide-[var(--border)]">{detail.codes.map((code) => {
            const href = `/admin/scenario-exams/${detail.id}/results/${code.id}`;
            return <tr key={code.id}>
              <td className="px-4 py-3 font-semibold text-[var(--text-primary)]"><Link href={href} className="rounded underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">{code.candidateName}</Link></td>
              <td className="px-4 py-3 text-[var(--text-secondary)]">{code.candidateUnit}</td>
              <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]"><Link href={href} className="rounded underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">••••{code.codeHint}</Link></td>
              <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">{code.moduleIds.map(moduleLabel).join(", ")}</td>
              <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">{code.completedModules}/{code.moduleIds.length}</td>
              <td className={`px-4 py-3 text-xs font-semibold ${code.status === "submitted" ? "text-[var(--color-success)]" : "text-[var(--text-secondary)]"}`}>{code.status}</td>
              <td className="px-4 py-3"><Link href={href} aria-label={`Xem bài và chấm điểm ${code.candidateName}, mã ${code.codeHint}`} className="inline-flex min-h-9 items-center rounded px-2 text-xs font-semibold text-[var(--accent)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">Xem bài / Chấm điểm</Link></td>
            </tr>;
          })}{detail.codes.length === 0 ? <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-600 bg-[#e5e7eb]">Chưa có mã thí sinh.</td></tr> : null}</tbody>
        </table></div>
        {exportFeedback ? <p role="status" className="border-t border-[var(--border)] px-5 py-3 text-sm text-[var(--text-secondary)]">{exportFeedback}</p> : null}
      </section>
    </div>
  );
}
