"use client";

import { CaretLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { FloppyDisk } from "@phosphor-icons/react/dist/csr/FloppyDisk";
import { NotePencil } from "@phosphor-icons/react/dist/csr/NotePencil";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { Trash } from "@phosphor-icons/react/dist/csr/Trash";
import { Printer } from "@phosphor-icons/react/dist/csr/Printer";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  deleteExamCandidateAction,
  saveExamCandidateAction,
  saveExamExaminersAction,
  getExamCandidatePrintDataAction,
  type CandidatePrintData,
} from "@/lib/exams/actions";
import { ActionFeedback } from "./action-feedback";
import { CandidateResultEditor } from "./candidate-result-editor";
import {
  Field,
  inputClassName,
  primaryButtonClassName,
  secondaryButtonClassName,
  selectClassName,
} from "./shared";

export interface ExamPaperOption {
  id: string;
  paperNumber: number;
  title: string;
}

export interface ExamSubjectPaperOption {
  id: string;
  name: string;
  papers: ExamPaperOption[];
}

export interface ExamExaminerView {
  id?: string;
  fullName: string;
  subjectId: string;
  position: number;
}

export type CandidateSubjectStatus = "assigned" | "in_progress" | "submitted" | "reviewed";

export interface ExamCandidateSubjectView {
  id: string;
  subjectId: string;
  subjectName: string;
  examPaperId: string;
  paperTitle: string;
  officialScore: number | null;
  examinerComment: string;
  status: CandidateSubjectStatus;
}

export interface ExamCandidateView {
  id: string;
  fullName: string;
  workUnit: string;
  email: string;
  subjects: ExamCandidateSubjectView[];
}

interface CandidateDraftSubject {
  key: string;
  id?: string;
  subjectId: string;
  examPaperId: string;
}

interface CandidateDraft {
  id?: string;
  fullName: string;
  workUnit: string;
  username: string;
  subjects: CandidateDraftSubject[];
}

function key() {
  return typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function emptyCandidate(): CandidateDraft {
  return { fullName: "", workUnit: "", username: "", subjects: [] };
}

function candidateToDraft(candidate: ExamCandidateView): CandidateDraft {
  return {
    id: candidate.id,
    fullName: candidate.fullName,
    workUnit: candidate.workUnit,
    username: candidate.email.replace(/@attech\.com\.vn$/i, ""),
    subjects: candidate.subjects.map((subject) => ({
      key: key(),
      id: subject.id,
      subjectId: subject.subjectId,
      examPaperId: subject.examPaperId,
    })),
  };
}

function statusLabel(status: CandidateSubjectStatus) {
  return {
    assigned: "Chưa thi",
    in_progress: "Đang thi",
    submitted: "Đã nộp",
    reviewed: "Đã chấm",
  }[status];
}

function CandidateForm({
  examId,
  subjects,
  initial,
  onClose,
}: {
  examId: string;
  subjects: ExamSubjectPaperOption[];
  initial?: ExamCandidateView;
  onClose: () => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<CandidateDraft>(() => initial ? candidateToDraft(initial) : emptyCandidate());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function addSubject() {
    const firstAvailable = subjects.find((subject) => !draft.subjects.some((item) => item.subjectId === subject.id));
    if (!firstAvailable) return;
    setDraft((current) => ({
      ...current,
      subjects: [...current.subjects, { key: key(), subjectId: firstAvailable.id, examPaperId: firstAvailable.papers[0]?.id ?? "" }],
    }));
  }

  function save() {
    const username = draft.username.trim().toLowerCase().replace(/@attech\.com\.vn$/i, "");
    if (!draft.fullName.trim() || !draft.workUnit.trim() || !username) {
      setFeedback("Họ tên, đơn vị và email thí sinh là bắt buộc.");
      return;
    }
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(username)) {
      setFeedback("Tên email ATTECH không hợp lệ.");
      return;
    }
    if (draft.subjects.length === 0) {
      setFeedback("Thí sinh phải được phân ít nhất một môn thi.");
      return;
    }
    if (draft.subjects.some((item) => !item.subjectId || !item.examPaperId)) {
      setFeedback("Vui lòng chọn đề thi tương ứng cho từng môn.");
      return;
    }
    if (new Set(draft.subjects.map((item) => item.subjectId)).size !== draft.subjects.length) {
      setFeedback("Một thí sinh không thể có hai dòng cùng môn thi.");
      return;
    }

    startTransition(async () => {
      const result = await saveExamCandidateAction({
        id: draft.id,
        examId,
        fullName: draft.fullName.trim(),
        workUnit: draft.workUnit.trim(),
        email: `${username}@attech.com.vn`,
        subjects: draft.subjects.map((item) => ({
          id: item.id,
          subjectId: item.subjectId,
          examPaperId: item.examPaperId,
        })),
      });
      if (!result.ok) {
        setFeedback(result.message);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  return (
    <section aria-labelledby="candidate-form-title" className="rounded-xl border border-[var(--accent-border)] bg-[var(--surface-subtle)] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 id="candidate-form-title" className="text-base font-semibold text-[var(--text-primary)]">{initial ? "Sửa thí sinh" : "Thêm thí sinh"}</h3>
        <button type="button" onClick={onClose} className="text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Đóng</button>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Field label="Tên thí sinh" htmlFor="candidate-name" required>
          <input id="candidate-name" value={draft.fullName} onChange={(event) => setDraft((current) => ({ ...current, fullName: event.target.value }))} className={inputClassName} disabled={isPending} />
        </Field>
        <Field label="Đơn vị" htmlFor="candidate-unit" required>
          <input id="candidate-unit" value={draft.workUnit} onChange={(event) => setDraft((current) => ({ ...current, workUnit: event.target.value }))} className={inputClassName} disabled={isPending} />
        </Field>
        <Field label="Email công vụ" htmlFor="candidate-email" required>
          <span className="relative block">
            <input
              id="candidate-email"
              value={draft.username}
              onChange={(event) => setDraft((current) => ({ ...current, username: event.target.value.replace(/@attech\.com\.vn$/i, "") }))}
              className={`${inputClassName} pr-[8.75rem]`}
              autoComplete="off"
              disabled={isPending}
              required
              aria-required="true"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)]">@attech.com.vn</span>
          </span>
        </Field>
      </div>

      <div className="mt-5 overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full min-w-[620px] border-collapse text-left">
          <caption className="sr-only">Phân môn và đề thi cho thí sinh</caption>
          <thead className="bg-[var(--surface-muted)] text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
            <tr><th className="border-b border-[var(--border)] px-3 py-2.5">Môn thi</th><th className="border-b border-[var(--border)] px-3 py-2.5">Đề thi</th><th className="w-16 border-b border-[var(--border)] px-3 py-2.5"><span className="sr-only">Xóa</span></th></tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {draft.subjects.map((item) => {
              const selectedSubject = subjects.find((subject) => subject.id === item.subjectId);
              return (
                <tr key={item.key}>
                  <td className="px-3 py-2.5">
                    <select
                      aria-label="Môn thi"
                      value={item.subjectId}
                      onChange={(event) => {
                        const subjectId = event.target.value;
                        const subject = subjects.find((option) => option.id === subjectId);
                        setDraft((current) => ({
                          ...current,
                          subjects: current.subjects.map((row) => row.key === item.key ? { ...row, subjectId, examPaperId: subject?.papers[0]?.id ?? "" } : row),
                        }));
                      }}
                      className={selectClassName}
                      disabled={isPending}
                    >
                      {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-2.5">
                    <select
                      aria-label="Đề thi"
                      value={item.examPaperId}
                      onChange={(event) => setDraft((current) => ({ ...current, subjects: current.subjects.map((row) => row.key === item.key ? { ...row, examPaperId: event.target.value } : row) }))}
                      className={selectClassName}
                      disabled={isPending}
                    >
                      <option value="">Chọn đề thi</option>
                      {selectedSubject?.papers.map((paper) => <option key={paper.id} value={paper.id}>{paper.title || `Đề số ${paper.paperNumber}`}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button type="button" onClick={() => setDraft((current) => ({ ...current, subjects: current.subjects.filter((row) => row.key !== item.key) }))} title="Xóa môn thi" className="inline-flex size-8 items-center justify-center rounded-md text-[var(--danger)] hover:bg-[var(--danger-muted)]" aria-label="Xóa môn thi"><Trash aria-hidden size={16} /></button>
                  </td>
                </tr>
              );
            })}
            {draft.subjects.length === 0 ? <tr><td colSpan={3} className="px-4 py-7 text-center text-sm text-[var(--text-muted)]"><span>Chưa phân môn thi.</span></td></tr> : null}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={addSubject} disabled={isPending || draft.subjects.length >= subjects.length} className={`${secondaryButtonClassName} mt-3`}><Plus aria-hidden size={17} /> Thêm môn thi</button>

      {feedback ? <div className="mt-4"><ActionFeedback tone="error" message={feedback} /></div> : null}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondaryButtonClassName}>Hủy</button>
        <button type="button" onClick={save} disabled={isPending} className={primaryButtonClassName}><FloppyDisk aria-hidden size={17} /> {isPending ? "Đang lưu..." : "Lưu thí sinh"}</button>
      </div>
    </section>
  );
}

export function ExamDetailManager({
  examId,
  subjects,
  initialExaminers,
  candidates,
  currentPage,
  totalPages,
  totalCandidates,
  rosterReadOnly = false,
}: {
  examId: string;
  subjects: ExamSubjectPaperOption[];
  initialExaminers: ExamExaminerView[];
  candidates: ExamCandidateView[];
  currentPage: number;
  totalPages: number;
  totalCandidates: number;
  rosterReadOnly?: boolean;
}) {
  const router = useRouter();
  const [examiners, setExaminers] = useState<ExamExaminerView[]>(() => {
    const rowCount = Math.max(2, initialExaminers.length);
    return Array.from({ length: rowCount }, (_, index) => initialExaminers[index] ?? ({
      fullName: "",
      subjectId: subjects[0]?.id ?? "",
      position: index + 1,
    }));
  });
  const [examinerFeedback, setExaminerFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [candidateEditing, setCandidateEditing] = useState<ExamCandidateView | "new" | null>(null);
  const [expandedCandidateId, setExpandedCandidateId] = useState<string | null>(null);
  const [printData, setPrintData] = useState<CandidatePrintData | null>(null);
  const [isPrinting, setIsPrinting] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const locationLabels = { ha_noi: "Hà Nội", da_nang: "Đà Nẵng", tp_hcm: "TP. HCM" } as const;

  async function handlePrint(candidateId: string) {
    setIsPrinting(candidateId);
    try {
      const res = await getExamCandidatePrintDataAction(candidateId);
      if (res.ok && res.data) {
        setPrintData(res.data);
        setTimeout(() => {
          window.print();
        }, 200);
      } else {
        window.alert(res.message || "Không thể tải dữ liệu in.");
      }
    } catch (e) {
      console.error(e);
      window.alert("Đã xảy ra lỗi khi tải dữ liệu in.");
    } finally {
      setIsPrinting(null);
    }
  }

  function saveExaminers() {
    const populated = examiners.filter((examiner) => examiner.fullName.trim());
    if (populated.some((examiner) => !examiner.subjectId)) {
      setExaminerFeedback({ tone: "error", message: "Vui lòng chọn môn chấm thi cho từng giám khảo đã nhập." });
      return;
    }
    startTransition(async () => {
      const result = await saveExamExaminersAction(examId, populated.map((examiner, index) => ({ ...examiner, fullName: examiner.fullName.trim(), position: index + 1 })));
      setExaminerFeedback({ tone: result.ok ? "success" : "error", message: result.message });
      if (result.ok) router.refresh();
    });
  }

  function deleteCandidate(candidate: ExamCandidateView) {
    if (!window.confirm(`Xóa thí sinh “${candidate.fullName}” khỏi kỳ thi? Nếu đã bắt đầu thi, dữ liệu sẽ được giữ và thao tác bị từ chối.`)) return;
    startTransition(async () => {
      const result = await deleteExamCandidateAction(candidate.id);
      if (!result.ok) window.alert(result.message);
      else router.refresh();
    });
  }

  return (
    <>
      <div className="mt-6 grid grid-cols-1 gap-6 print:hidden">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Danh sách giám khảo</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{rosterReadOnly ? "Kỳ thi đã lưu trữ; danh sách hội đồng được giữ ở chế độ chỉ đọc." : "Hai dòng được tạo sẵn. Có thể bổ sung hoặc xóa theo thực tế hội đồng."}</p>
          </div>
          {!rosterReadOnly ? <button type="button" onClick={() => setExaminers((current) => [...current, { fullName: "", subjectId: subjects[0]?.id ?? "", position: current.length + 1 }])} className={secondaryButtonClassName}><Plus aria-hidden size={17} /> Thêm giám khảo</button> : null}
        </div>
        <div className="mt-4 overflow-x-auto rounded-md border border-[var(--border)]">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <caption className="sr-only">Danh sách giám khảo và môn chấm thi</caption>
            <thead className="bg-[var(--surface-muted)] text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]"><tr><th className="w-16 border-b border-[var(--border)] px-3 py-2.5">STT</th><th className="border-b border-[var(--border)] px-3 py-2.5">Tên giám khảo</th><th className="w-64 border-b border-[var(--border)] px-3 py-2.5">Bộ môn chấm thi</th><th className="w-16 border-b border-[var(--border)] px-3 py-2.5"><span className="sr-only">Xóa</span></th></tr></thead>
            <tbody className="divide-y divide-[var(--border)]">
              {examiners.map((examiner, index) => (
                <tr key={examiner.id ?? `examiner-${index}`}>
                  <td className="px-3 py-2.5 font-mono text-xs text-[var(--text-muted)]">{index + 1}</td>
                  <td className="px-3 py-2.5"><input aria-label={`Tên giám khảo ${index + 1}`} value={examiner.fullName} onChange={(event) => setExaminers((current) => current.map((item, rowIndex) => rowIndex === index ? { ...item, fullName: event.target.value } : item))} className={inputClassName} disabled={rosterReadOnly} /></td>
                  <td className="px-3 py-2.5"><select aria-label={`Môn chấm thi của giám khảo ${index + 1}`} value={examiner.subjectId} onChange={(event) => setExaminers((current) => current.map((item, rowIndex) => rowIndex === index ? { ...item, subjectId: event.target.value } : item))} className={selectClassName} disabled={rosterReadOnly}>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></td>
                  <td className="px-3 py-2.5 text-right">{!rosterReadOnly ? <button type="button" onClick={() => setExaminers((current) => current.filter((_, rowIndex) => rowIndex !== index))} title="Xóa giám khảo" className="inline-flex size-8 items-center justify-center rounded-md text-[var(--danger)] hover:bg-[var(--danger-muted)]" aria-label={`Xóa giám khảo ${index + 1}`}><Trash aria-hidden size={16} /></button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {examinerFeedback ? <div className="mt-4"><ActionFeedback tone={examinerFeedback.tone} message={examinerFeedback.message} /></div> : null}
        {!rosterReadOnly ? <div className="mt-4 flex justify-end"><button type="button" onClick={saveExaminers} disabled={isPending} className={primaryButtonClassName}><FloppyDisk aria-hidden size={17} /> {isPending ? "Đang lưu..." : "Lưu danh sách giám khảo"}</button></div> : null}
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="text-base font-semibold text-[var(--text-primary)]">Danh sách thí sinh</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">Phân môn, đề thi và nhập kết quả chính thức cho từng thí sinh.</p></div>
          {!rosterReadOnly ? <button type="button" onClick={() => setCandidateEditing("new")} className={primaryButtonClassName}><Plus aria-hidden size={17} /> Thêm thí sinh</button> : null}
        </div>

        {candidateEditing ? (
          <div className="mt-4"><CandidateForm examId={examId} subjects={subjects} initial={candidateEditing === "new" ? undefined : candidateEditing} onClose={() => setCandidateEditing(null)} /></div>
        ) : null}

        <div className="mt-4 overflow-x-auto rounded-md border border-[var(--border)]">
          <table className="w-full min-w-[1120px] border-collapse text-left">
            <caption className="sr-only">Danh sách thí sinh kỳ thi, phân trang 20 người</caption>
            <thead className="bg-[var(--surface-muted)] text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]"><tr><th className="w-16 border-b border-[var(--border)] px-3 py-3">STT</th><th className="border-b border-[var(--border)] px-3 py-3">Thí sinh</th><th className="w-48 border-b border-[var(--border)] px-3 py-3">Đơn vị</th><th className="w-56 border-b border-[var(--border)] px-3 py-3">Email</th><th className="w-72 border-b border-[var(--border)] px-3 py-3">Môn và đề thi</th><th className="w-24 border-b border-[var(--border)] px-3 py-3">Điểm</th><th className="w-24 border-b border-[var(--border)] px-3 py-3 text-right">Thao tác</th></tr></thead>
            <tbody className="divide-y divide-[var(--border)]">
              {candidates.map((candidate, index) => (
                <tr key={candidate.id} className="align-top hover:bg-[var(--surface-subtle)]">
                  <td className="px-3 py-3 text-sm leading-5 text-[var(--text-muted)]">{(currentPage - 1) * 20 + index + 1}</td>
                  <td className="px-3 py-3"><p className="text-sm font-semibold leading-5 text-[var(--text-primary)]">{candidate.fullName}</p></td>
                  <td className="px-3 py-3 text-sm leading-5 text-[var(--text-secondary)]">{candidate.workUnit}</td>
                  <td className="px-3 py-3 text-sm leading-5 text-[var(--text-secondary)]">{candidate.email}</td>
                  <td className="px-3 py-3"><div className="grid gap-1.5">{candidate.subjects.map((subject) => <p key={subject.id} className="text-sm leading-5 text-[var(--text-secondary)]">{subject.subjectName} - {subject.paperTitle}</p>)}</div></td>
                  <td className="px-3 py-3 text-sm leading-5"><div className="grid gap-1.5">{candidate.subjects.map((subject) => <button key={subject.id} type="button" onClick={() => setExpandedCandidateId((current) => current === candidate.id ? null : candidate.id)} aria-expanded={expandedCandidateId === candidate.id} aria-controls={`candidate-result-${candidate.id}`} aria-label={`Mở kết quả ${subject.subjectName} của ${candidate.fullName}`} className="candidate-result-trigger m-0 block w-fit appearance-none border-0 bg-transparent p-0 text-left">{subject.officialScore === null ? statusLabel(subject.status) : `${subject.officialScore}/100`}</button>)}</div></td>
                  <td className="px-3 py-3 text-right">
                    <div className="inline-flex align-top gap-1.5">
                      {!rosterReadOnly ? (
                        <>
                          <button type="button" onClick={() => setCandidateEditing(candidate)} title="Sửa thí sinh" className="inline-flex size-5 items-center justify-center rounded text-[var(--accent)] hover:bg-[var(--accent-muted)]" aria-label={`Sửa ${candidate.fullName}`}><NotePencil aria-hidden size={16} /></button>
                          <button type="button" onClick={() => deleteCandidate(candidate)} disabled={isPending} title="Xóa thí sinh" className="inline-flex size-5 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--danger-muted)]" aria-label={`Xóa ${candidate.fullName}`}><Trash aria-hidden size={16} /></button>
                        </>
                      ) : null}
                      {(() => {
                        const hasScore = candidate.subjects.some((subject) => subject.officialScore !== null);
                        return (
                          <button
                            type="button"
                            onClick={() => handlePrint(candidate.id)}
                            disabled={!hasScore || isPrinting === candidate.id}
                            title={hasScore ? "In kết quả thi" : "Chưa chốt điểm để in"}
                            className={`inline-flex size-5 items-center justify-center rounded text-[var(--accent)] hover:bg-[var(--accent-muted)] ${!hasScore ? "opacity-35 cursor-not-allowed" : ""}`}
                            aria-label={`In kết quả của ${candidate.fullName}`}
                          >
                            <Printer aria-hidden size={16} className={isPrinting === candidate.id ? "animate-pulse" : ""} />
                          </button>
                        );
                      })()}
                    </div>
                  </td>
                </tr>
              ))}
              {candidates.length === 0 ? <tr><td colSpan={7} className="px-5 py-12 text-center text-sm text-[var(--text-secondary)]"><span>Chưa có thí sinh trong kỳ thi.</span></td></tr> : null}
            </tbody>
          </table>
        </div>

        {expandedCandidateId ? (
          <div id={`candidate-result-${expandedCandidateId}`} className="mt-4 grid gap-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Kết quả chính thức do giám khảo nhập</h3>
            {candidates.find((candidate) => candidate.id === expandedCandidateId)?.subjects.map((subject) => (
              <div key={subject.id}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">{subject.subjectName} - {subject.paperTitle}</p>
                  {subject.status === "submitted" || subject.status === "reviewed" ? (
                    <Link href={`/admin/exams/${examId}/results/${subject.id}`} className="text-xs font-semibold text-[var(--accent)] hover:underline">Xem bài làm và bằng chứng</Link>
                  ) : null}
                </div>
                <CandidateResultEditor
                  candidateSubjectId={subject.id}
                  status={subject.status}
                  officialScore={subject.officialScore}
                  examinerComment={subject.examinerComment}
                />
              </div>
            ))}
          </div>
        ) : null}

        <div className="mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs tabular-nums text-[var(--text-secondary)]">Trang {currentPage}/{Math.max(1, totalPages)} - {totalCandidates} thí sinh - 20 người/trang</p>
          <nav aria-label="Phân trang danh sách thí sinh" className="flex items-center gap-1">
            {currentPage <= 1
              ? <span aria-hidden className="inline-flex size-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] opacity-40"><CaretLeft aria-hidden size={16} /></span>
              : <Link href={`/admin/exams/${examId}?page=${currentPage - 1}`} aria-label="Trang trước" title="Trang trước" className="inline-flex size-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"><CaretLeft aria-hidden size={16} /></Link>}
            {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => <Link key={page} href={`/admin/exams/${examId}?page=${page}`} aria-current={page === currentPage ? "page" : undefined} className={`inline-flex size-9 items-center justify-center rounded-md border font-mono text-xs font-semibold ${page === currentPage ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"}`}>{page}</Link>)}
            {currentPage >= totalPages
              ? <span aria-hidden className="inline-flex size-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] opacity-40"><CaretRight aria-hidden size={16} /></span>
              : <Link href={`/admin/exams/${examId}?page=${currentPage + 1}`} aria-label="Trang sau" title="Trang sau" className="inline-flex size-9 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]"><CaretRight aria-hidden size={16} /></Link>}
          </nav>
        </div>
      </section>
      </div>

      {printData ? (
        <div 
          className="hidden print:block print:bg-[var(--surface)] print:text-black print:leading-relaxed max-w-[190mm] mx-auto print:p-0"
          style={{ fontFamily: "'Times New Roman', Times, serif", fontSize: "12pt" }}
        >
          {/* Header */}
          <div className="grid grid-cols-2 gap-4 text-center font-semibold pb-4">
            <div>
              <p className="uppercase text-[11pt] font-bold whitespace-nowrap">CÔNG TY TNHH KỸ THUẬT QUẢN LÝ BAY</p>
              <p className="uppercase text-[11pt] font-bold mt-1 whitespace-nowrap">HỘI ĐỒNG THI ĐÁNH GIÁ NĂNG LỰC</p>
              {printData.decisionBasis && (
                <p className="text-[11pt] font-normal italic mt-1">(QĐ số {printData.decisionBasis})</p>
              )}
              <p className="mt-2 text-[12pt]">Số: ...../..............</p>
            </div>
            <div>
              <p className="uppercase text-[11.5pt] font-bold whitespace-nowrap">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
              <p className="text-[12pt] font-bold mt-0.5 whitespace-nowrap">Độc lập - Tự do - Hạnh phúc</p>
              <p className="border-t border-black w-24 mx-auto mt-[2px] mb-1.5"></p>
              <p className="italic text-[12pt] font-normal mt-2">
                {locationLabels[printData.location as keyof typeof locationLabels] || printData.location}, ngày ...... tháng ...... năm .........
              </p>
            </div>
          </div>

          {/* Title */}
          <div className="text-center mt-6">
            <h1 className="text-[13pt] font-bold uppercase tracking-wider">KẾT QUẢ THI ĐÁNH GIÁ NĂNG LỰC</h1>
            <p className="text-[12pt] font-semibold mt-1">Kỳ thi: {printData.examName}</p>
          </div>

          {/* Body content with 1cm indentation */}
          <div className="pl-[1cm]">
            {/* Candidate Info */}
            <div className="mt-6 grid grid-cols-2 gap-y-2 text-[12pt]">
              <p><strong>Họ và tên thí sinh:</strong> {printData.candidateName}</p>
              <p><strong>Mã số (Email):</strong> {printData.candidateEmail}</p>
              <p className="col-span-2"><strong>Đơn vị công tác:</strong> {printData.candidateUnit}</p>
            </div>

          {/* Results details */}
          <div className="mt-6 space-y-5">
            <h2 className="text-[12pt] font-bold uppercase pb-1">KẾT QUẢ CHI TIẾT CÁC PHẦN THI THỰC HÀNH:</h2>
            {printData.subjects.map((subject) => {
              const isVorDme = subject.subjectName.toLowerCase().includes("vor") || subject.subjectName.toLowerCase().includes("dme");
              const isAdsb = subject.subjectName.toLowerCase().includes("ads-b") || subject.subjectName.toLowerCase().includes("adsb");

              return (
                <div key={subject.id} className="space-y-4">
                  {/* VOR/DME */}
                  {isVorDme && (
                    <>
                      {/* VOR */}
                      {subject.details.filter(d => d.moduleCode === "vor").map((d, idx) => (
                        <div key={`vor-${idx}`}>
                          <h3 className="font-bold">I. THỰC HÀNH TÌNH HUỐNG VOR</h3>
                          <ul className="list-disc list-inside ml-2 mt-1 space-y-1 text-[12pt]">
                            <li>Kịch bản: {d.scenarioTitle}</li>
                            <li>Bằng chứng PMDT: Đã kiểm tra đúng kịch bản {d.checkpointsVisited !== undefined ? `${String(d.checkpointsVisited).padStart(2, "0")}/${String(d.checkpointsTotal).padStart(2, "0")}` : "00/00"} màn hình PMDT.</li>
                            {d.hardwareTotal !== undefined && d.hardwareTotal > 0 ? (
                              <li>Xác định lỗi: Đã xác định đúng {String(d.hardwareCorrect).padStart(2, "0")}/{String(d.hardwareTotal).padStart(2, "0")} khối phần cứng bị sự cố.</li>
                            ) : (
                              <li>Xác định lỗi: Kịch bản không yêu cầu chẩn đoán phần cứng.</li>
                            )}
                          </ul>
                          {d.studentAnswer && (
                            <div className="mt-2 ml-2 text-[12pt] space-y-0.5 border border-gray-300 p-2 rounded">
                              <p className="font-semibold underline">Câu trả lời của thí sinh:</p>
                              <p className="ml-2"><strong>- Vị trí / sự cố nghi ngờ:</strong> {d.studentAnswer.suspectedFault || "Không có"}</p>
                              <p className="ml-2"><strong>- Căn cứ chẩn đoán:</strong> {d.studentAnswer.reasoning || "Không có"}</p>
                              <p className="ml-2"><strong>- Hướng khắc phục:</strong> {d.studentAnswer.remediation || "Không có"}</p>
                            </div>
                          )}
                        </div>
                      ))}

                      {/* DME */}
                      {subject.details.filter(d => d.moduleCode === "dme").map((d, idx) => (
                        <div key={`dme-${idx}`}>
                          <h3 className="font-bold mt-3">II. THỰC HÀNH TÌNH HUỐNG DME</h3>
                          <ul className="list-disc list-inside ml-2 mt-1 space-y-1 text-[12pt]">
                            <li>Kịch bản: {d.scenarioTitle}</li>
                            <li>Bằng chứng PMDT: Đã kiểm tra đúng kịch bản {d.checkpointsVisited !== undefined ? `${String(d.checkpointsVisited).padStart(2, "0")}/${String(d.checkpointsTotal).padStart(2, "0")}` : "00/00"} màn hình PMDT.</li>
                            {d.hardwareTotal !== undefined && d.hardwareTotal > 0 ? (
                              <li>Xác định lỗi: Đã xác định đúng {String(d.hardwareCorrect).padStart(2, "0")}/{String(d.hardwareTotal).padStart(2, "0")} khối phần cứng bị sự cố.</li>
                            ) : (
                              <li>Xác định lỗi: Kịch bản không yêu cầu chẩn đoán phần cứng.</li>
                            )}
                          </ul>
                          {d.studentAnswer && (
                            <div className="mt-2 ml-2 text-[12pt] space-y-0.5 border border-gray-300 p-2 rounded">
                              <p className="font-semibold underline">Câu trả lời của thí sinh:</p>
                              <p className="ml-2"><strong>- Vị trí / sự cố nghi ngờ:</strong> {d.studentAnswer.suspectedFault || "Không có"}</p>
                              <p className="ml-2"><strong>- Căn cứ chẩn đoán:</strong> {d.studentAnswer.reasoning || "Không có"}</p>
                              <p className="ml-2"><strong>- Hướng khắc phục:</strong> {d.studentAnswer.remediation || "Không có"}</p>
                            </div>
                          )}
                        </div>
                      ))}

                      <div className="font-semibold text-[12pt] mt-2">
                        TỔNG KẾT ĐIỂM MÔN THỰC HÀNH VOR-DME: {subject.officialScore !== null ? `${subject.officialScore}/100` : "Chưa chấm"}
                      </div>
                    </>
                  )}

                  {/* ADS-B */}
                  {isAdsb && (
                    <>
                      {subject.details.filter(d => d.moduleCode === "ads-b").map((d, idx) => (
                        <div key={`adsb-${idx}`}>
                          <h3 className="font-bold">III. THỰC HÀNH TÌNH HUỐNG ADS-B</h3>
                          <ul className="list-disc list-inside ml-2 mt-1 space-y-1 text-[12pt]">
                            <li>Kịch bản: {d.scenarioTitle}</li>
                            <li>Bằng chứng SSH: Đã thực hiện đúng {d.terminalCorrect !== undefined ? `${String(d.terminalCorrect).padStart(2, "0")}/${String(d.terminalTotal).padStart(2, "0")}` : "00/00"} thao tác lệnh Terminal SSH.</li>
                            {d.hardwareTotal !== undefined && d.hardwareTotal > 0 ? (
                              <li>Xác định lỗi: Đã xác định đúng {String(d.hardwareCorrect).padStart(2, "0")}/{String(d.hardwareTotal).padStart(2, "0")} khối phần cứng bị sự cố.</li>
                            ) : (
                              <li>Xác định lỗi: Kịch bản không yêu cầu chẩn đoán phần cứng.</li>
                            )}
                          </ul>
                        </div>
                      ))}

                      <div className="font-semibold text-[12pt] mt-2">
                        TỔNG KẾT ĐIỂM MÔN THỰC HÀNH ADS-B: {subject.officialScore !== null ? `${subject.officialScore}/100` : "Chưa chấm"}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* End of pl-[1cm] */}
          </div>

          {/* Signatures */}
          <div 
            className="mt-12 grid grid-cols-3 gap-4 text-center font-semibold text-[12pt] pt-8"
            style={{ breakInside: "avoid", pageBreakInside: "avoid" }}
          >
            <div>
              <p className="uppercase">GIÁM KHẢO 1</p>
              <p className="font-normal italic text-[10pt] mt-0.5">(Ký và ghi rõ họ tên)</p>
              <div className="h-20"></div>
              <p className="font-bold text-[12pt]">{printData.examiners.find((ex) => ex.position === 1)?.fullName || "............................................"}</p>
            </div>
            <div>
              <p className="uppercase">GIÁM KHẢO 2</p>
              <p className="font-normal italic text-[10pt] mt-0.5">(Ký và ghi rõ họ tên)</p>
              <div className="h-20"></div>
              <p className="font-bold text-[12pt]">{printData.examiners.find((ex) => ex.position === 2)?.fullName || "............................................"}</p>
            </div>
            <div>
              <p className="uppercase">THÍ SINH</p>
              <p className="font-normal italic text-[10pt] mt-0.5">(Ký và ghi rõ họ tên)</p>
              <div className="h-20"></div>
              <p className="font-bold text-[12pt]">{printData.candidateName}</p>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
