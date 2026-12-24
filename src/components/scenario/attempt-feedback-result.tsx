"use client";

import { useEffect, useState } from "react";
import type { AttemptFeedbackReport } from "@/lib/ai/feedback/attempt-feedback";
import { AttemptFeedbackCard } from "./attempt-feedback-card";

export type AttemptFeedbackTarget = { practiceSubmissionId: string } | { examItemId: string } | { legacyAttemptItemId: string };
type FeedbackState =
  | { status: "loading" | "withheld" | "failed" }
  | { status: "completed"; feedback: AttemptFeedbackReport }
  | { status: "error"; message: string };

export function AttemptFeedbackResult(props: { target: AttemptFeedbackTarget; onInsertComment?: (text: string) => void }) {
  const query = new URLSearchParams(props.target).toString();
  return <FeedbackRead key={query} query={query} onInsertComment={props.onInsertComment} />;
}

function FeedbackRead({ query, onInsertComment }: { query: string; onInsertComment?: (text: string) => void }) {
  const [result, setResult] = useState<FeedbackState>({ status: "loading" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = setTimeout(() => {
      controller.abort();
      setResult({ status: "error", message: "Tải nhận xét quá thời gian. Bài đã nộp vẫn được lưu." });
    }, 15000);
    async function read() {
      // Skip a discarded Strict Mode effect before dispatching the single GET.
      await Promise.resolve();
      if (signal.aborted) return;
      try {
        const response = await fetch(`/api/ai/attempt-feedback?${query}`, { signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const data = await response.json() as { status?: string; feedback?: AttemptFeedbackReport } | null;
        if (signal.aborted) return;
        if (data?.status === "completed" && data.feedback) {
          setResult({ status: "completed", feedback: data.feedback });
        } else if (data?.status === "withheld" || data?.status === "failed") {
          setResult({ status: data.status });
        } else {
          setResult({ status: "error", message: "Dữ liệu nhận xét không hợp lệ. Hãy tải lại sau." });
        }
      } catch {
        if (!signal.aborted) setResult({ status: "error", message: "Không thể tải nhận xét. Hãy thử lại sau." });
      } finally {
        clearTimeout(timeout);
      }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [query, retry]);
  return <section aria-label="Nhận xét sau nộp" className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-left text-sm text-[var(--text-primary)]">
    <h3 className="mb-3 font-bold">Nhận xét sau nộp</h3>
    {result.status === "completed" ? <AttemptFeedbackCard report={result.feedback} onInsertComment={onInsertComment} />
      : result.status === "error" ? <p role="alert">{result.message}</p>
      : <p role="status">{
        result.status === "withheld" ? "Nhận xét chưa được công bố."
          : result.status === "failed" ? "Không thể tải nhận xét. Bài đã nộp vẫn được lưu; điểm chính thức không thay đổi."
          : "Đang tải nhận xét…"
      }</p>}
    {result.status !== "loading" && result.status !== "completed" ? <button
      type="button"
      className="mt-3 min-h-9 rounded border border-[var(--border-strong)] px-3 text-xs font-semibold hover:bg-[var(--surface-muted)]"
      onClick={() => { setResult({ status: "loading" }); setRetry(value => value + 1); }}
    >Tải lại nhận xét</button> : null}
  </section>;
}
