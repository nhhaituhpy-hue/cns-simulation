"use client";

import { BackControl } from "@/components/ui/back-control";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePracticeSubmission } from "@/components/scenario/attempt-feedback-client";
import { useScenarioStore } from "@/stores/scenario-store";
import {
  defaults,
  guidance,
  evidenceLimit,
  replayScenario,
  gradeScenario,
  makePayload,
  parseVsatScenarioDefinition,
  record,
  startScenario,
  type VsatScenarioDefinition as Definition,
} from "./scenario";
import { reasonText, snapshot, type State } from "./engine";
import { VsatSimulator } from "./VsatSimulator";
import { Wizard, difficultyNames, taskOf, titleOf, type Lang } from "./TrainingWizard";
import styles from "../vhf/Training.module.css";

type Row = { id: string; definition: Definition; membershipId?: string; revision?: number };
type Library = {
  rows: Row[];
  practice: string[];
  exam: string[];
  revisions: { practice: number; exam: number };
};
type Grade = ReturnType<typeof gradeScenario>;
const sources = "/api/scenario-parameters";
const library = "/api/scenario-libraries";
const kinds = ["practice", "exam"] as const;
const columns = {
  vi: { practice: "Ôn tập", exam: "Kiểm tra" },
  en: { practice: "Practice", exam: "Exam" },
};
function blank(): Definition {
  return {
    moduleId: "vsat",
    schemaVersion: 1,
    id: `vsat-${crypto.randomUUID()}`,
    title: "",
    name: "",
    titleEn: "",
    description: "",
    descriptionEn: "",
    reference: "",
    chain: "scpc",
    timeLimitSeconds: 600,
    targets: { ...defaults },
    difficulty: "basic",
    values: {},
    faults: {},
    connections: {},
    steps: [],
    allowed: [],
  };
}
async function request(url: string, options: RequestInit = {}) {
  const response = await fetch(url, { cache: "no-store", ...options });
  if (!response.ok) throw new Error(String(response.status));
  const data: unknown = await response.json();
  if (!record(data)) throw new Error("shape");
  return data;
}
function rows(raw: unknown, assigned: boolean): Row[] {
  if (!Array.isArray(raw)) throw new Error("rows");
  return raw.map((item: unknown) => {
    if (!record(item) || item.moduleId !== "vsat" || typeof item.id !== "string" || !item.id)
      throw new Error("row");
    const definition = parseVsatScenarioDefinition(item.definition);
    if (!definition || definition.id !== item.scenarioId) throw new Error("definition");
    if (assigned) {
      if (typeof item.membershipId !== "string" || !item.membershipId) throw new Error("membership");
      return { id: item.id, definition, membershipId: item.membershipId };
    }
    if (typeof item.revision !== "number" || !Number.isSafeInteger(item.revision) || item.revision < 1)
      throw new Error("revision");
    return { id: item.id, definition, revision: item.revision };
  });
}
// The native library returns JSONB: key order can differ while ordered steps must match exactly.
function sameDefinition(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a))
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameDefinition(v, b[i]));
  return (
    record(a) &&
    record(b) &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => Object.hasOwn(b, k) && sameDefinition(a[k], b[k]))
  );
}
function membershipIds(raw: unknown) {
  if (!Array.isArray(raw)) throw new Error("library");
  return raw.map((x: unknown) => {
    if (!record(x) || typeof x.id !== "string") throw new Error("id");
    return x.id;
  });
}
async function readLibrary(author: boolean, signal: AbortSignal): Promise<Library> {
  if (!author) {
    const data = await request("/api/review-scenarios?moduleId=vsat", { signal });
    return {
      rows: rows(data.assigned, true),
      practice: [],
      exam: [],
      revisions: { practice: 0, exam: 0 },
    };
  }
  const data = await request(`${library}?moduleId=vsat`, { signal });
  const r = data.libraryRevisions;
  if (
    !record(r) ||
    typeof r.practice !== "number" ||
    typeof r.exam !== "number" ||
    !Number.isSafeInteger(r.practice) ||
    !Number.isSafeInteger(r.exam)
  )
    throw new Error("revision");
  return {
    rows: rows(data.available, false),
    practice: membershipIds(data.practice),
    exam: membershipIds(data.exam),
    revisions: { practice: r.practice, exam: r.exam },
  };
}
function useLibrary(author: boolean) {
  const [data, show] = useState<Library | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, fail] = useState("");
  const flight = useRef<AbortController | null>(null);
  const run = useCallback(
    async (write?: {
      url: string;
      method: string;
      body?: unknown;
      verify: (next: Library) => boolean;
    }) => {
      if (flight.current) return false;
      const controller = new AbortController();
      flight.current = controller;
      const { signal } = controller;
      setBusy(true);
      fail("");
      try {
        if (write) {
          const response = await request(write.url, {
            method: write.method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(write.body),
            signal,
          });
          if (response.success !== true) throw new Error("write");
        }
        const next = await readLibrary(author, signal);
        if (signal.aborted) return false;
        show(next);
        if (write && !write.verify(next)) throw new Error("verify");
        return true;
      } catch (e) {
        if (!signal.aborted) {
          if (!author) show(null);
          fail(e instanceof Error ? e.message : "error");
        }
        return false;
      } finally {
        if (flight.current === controller) {
          flight.current = null;
          setBusy(false);
        }
      }
    },
    [author],
  );
  useEffect(() => {
    void run();
    return () => {
      flight.current?.abort();
      flight.current = null;
    };
  }, [run]);
  return { data, busy, error, run };
}
function resultFor(data: Record<string, unknown>, scenarioId: string): Grade {
  const x = data.feedback;
  if (
    data.status !== "completed" ||
    !record(x) ||
    x.moduleId !== "vsat" ||
    x.scenarioId !== scenarioId ||
    typeof x.solved !== "boolean" ||
    typeof x.score !== "number" ||
    x.score < 0 ||
    x.score > 100 ||
    !Array.isArray(x.checks)
  )
    throw new Error("feedback");
  const checks = x.checks.map((c: unknown) => {
    if (
      !record(c) ||
      typeof c.id !== "string" ||
      typeof c.label !== "string" ||
      typeof c.labelEn !== "string" ||
      typeof c.passed !== "boolean"
    )
      throw new Error("check");
    return { id: c.id, label: c.label, labelEn: c.labelEn, passed: c.passed };
  });
  return { solved: x.solved, score: x.score, checks };
}
function Report({ id, d, lang }: { id: string; d: Definition; lang: Lang }) {
  const vi = lang === "vi";
  const [result, set] = useState<Grade | null | "error">(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void request(`/api/ai/attempt-feedback?practiceSubmissionId=${encodeURIComponent(id)}`, { signal })
      .then((data) => {
        if (!signal.aborted) set(resultFor(data, d.id));
      })
      .catch(() => {
        if (!signal.aborted) set("error");
      });
    return () => controller.abort();
  }, [id, d.id, attempt]);
  if (result === "error")
    return (
      <div role="alert">
        {vi ? "Đã nộp bài, chưa đọc được kết quả." : "Submitted. Results unavailable."}{" "}
        <button
          onClick={() => {
            set(null);
            retry(attempt + 1);
          }}
        >
          {vi ? "Tải lại" : "Reload"}
        </button>
      </div>
    );
  if (!result) return <p role="status">{vi ? "Đang tải kết quả…" : "Loading results…"}</p>;
  return (
    <div>
      <h3>
        {vi ? "Kết quả" : "Results"} · <strong>{result.score}/100</strong>
        {result.solved ? " · SOLVED" : ""}
      </h3>
      <ol className={styles.list}>
        {result.checks.map((c) => (
          <li key={c.id}>
            <b>{c.passed ? (vi ? "Đạt" : "Passed") : vi ? "Chưa đạt" : "Not met"}</b> —{" "}
            {vi ? c.label : c.labelEn}
          </li>
        ))}
      </ol>
    </div>
  );
}
function Evidence({ d, state, lang }: { d: Definition; state: State; lang: Lang }) {
  const [index, seek] = useState(0);
  const vi = lang === "vi";
  const events = state.events;
  const current = events[index - 1];
  const frame = replayScenario(
    d,
    {
      ...makePayload(state),
      events: events.slice(0, index),
      now: index === events.length ? state.now : (current?.at ?? 0),
    },
    state.runId,
  );
  if (!frame) return <p role="alert">{vi ? "Minh chứng không hợp lệ." : "Invalid evidence."}</p>;
  const v = snapshot(frame);
  return (
    <fieldset>
      <legend>{vi ? "Nhật ký thao tác" : "Action log"}</legend>
      <div className={styles.line}>
        <button disabled={!index} onClick={() => seek(index - 1)}>
          {vi ? "Sự kiện trước" : "Previous event"}
        </button>
        <label>
          {vi ? "Vị trí phát lại" : "Replay position"}
          <input
            type="range"
            value={index}
            min={0}
            max={events.length}
            onChange={(e) => seek(e.target.valueAsNumber)}
          />
        </label>
        <button disabled={index === events.length} onClick={() => seek(index + 1)}>
          {vi ? "Sự kiện sau" : "Next event"}
        </button>
      </div>
      <div aria-live="polite">
        <b>
          {index} / {events.length} · {frame.now} ms
        </b>
        {current ? (
          <p>
            #{current.seq} · {current.at} ms · {current.command.source} · {current.command.type} ·{" "}
            {current.command.key} {String(current.command.value ?? "")} · {String(current.before ?? "—")}{" "}
            → {String(current.after ?? "—")} · {reasonText(current.reason, lang)}
          </p>
        ) : (
          <p>{vi ? "Trạng thái ban đầu" : "Initial state"}</p>
        )}
        <p>
          TX {v.tx ? "ON" : "OFF"} · RX {v.rx ? "ON" : "OFF"} · {v.lock ? "LOCK" : "UNLOCK"} · Eb/No{" "}
          {v.ebNo} dB · C/N {v.cn} dB · {v.throughput} kb/s · {vi ? "Mất gói" : "Loss"} {v.loss}%
        </p>
        <p>
          {vi ? "Cảnh báo" : "Alarms"}: {v.alarms.map((a) => (vi ? a.vi : a.title)).join(" · ") || "—"}
        </p>
      </div>
    </fieldset>
  );
}
function Exercise({
  row,
  lang,
  exit,
  preview = false,
}: {
  row: Row;
  lang: Lang;
  exit?: () => void;
  preview?: boolean;
}) {
  const d = row.definition;
  const vi = lang === "vi";
  const [first, reset] = useState(() => startScenario(d, crypto.randomUUID()));
  const [state, observe] = useState(first);
  const [guide, toggle] = useState(false);
  const [frozen, freeze] = useState(false);
  const submission = usePracticeSubmission({
    moduleId: "vsat",
    scenarioId: d.id,
    attemptKey: first.runId,
    libraryMembershipId: row.membershipId,
    enabled: !preview && !!row.membershipId,
    explicitRestart: true,
    getPayload: () => makePayload(state),
  });
  const locked = !!submission.submissionId || submission.pending || frozen;
  const grade = guide || preview ? gradeScenario(d, state) : null;
  const full = state.events.length >= evidenceLimit;
  const [reviewing, review] = useState(false);
  function restart() {
    if (submission.pending) return;
    submission.reset();
    review(false);
    const next = startScenario(d, crypto.randomUUID());
    reset(next);
    observe(next);
    toggle(false);
    freeze(false);
  }
  return (
    <section>
      <div className={`${styles.sheet} ${styles.body}`}>
        <h2>{titleOf(d, lang)}</h2>
        <p>{taskOf(d, lang)}</p>
        <small>
          {d.chain.toUpperCase()} · {d.reference}
        </small>
        {!submission.submissionId && (
          <p>
            {vi ? "Thời gian mô phỏng" : "Simulation time"}: {Math.floor(state.now / 1000)} /{" "}
            {d.timeLimitSeconds} s · {vi ? "Sự kiện" : "Events"}: {state.events.length}/{evidenceLimit}
          </p>
        )}
        {full && !submission.submissionId && (
          <p role="alert">
            {vi ? "Đã đầy nhật ký. Nộp bài hoặc làm lại." : "Evidence log full. Submit or restart."}
          </p>
        )}
        <div className={styles.line}>
          {exit && <BackControl disabled={submission.pending} onBack={exit} />}
          {!locked && (
            <button aria-pressed={guide} onClick={() => toggle(!guide)}>
              {vi ? "Hướng dẫn giải" : "Step guide"}
            </button>
          )}
          {!preview && !submission.submissionId && (
            <button
              className={styles.primary}
              disabled={submission.pending}
              onClick={() => {
                freeze(true);
                void submission.submit();
              }}
            >
              {submission.pending
                ? vi
                  ? "Đang nộp…"
                  : "Submitting…"
                : submission.error
                  ? vi
                    ? "Thử lại"
                    : "Retry"
                  : vi
                    ? "Nộp bài ôn tập"
                    : "Submit practice"}
            </button>
          )}
          <button
            disabled={submission.pending}
            onClick={() => {
              if (
                submission.submissionId ||
                preview ||
                window.confirm(
                  vi
                    ? "Bắt đầu lượt mới và bỏ thao tác hiện tại?"
                    : "Discard this attempt and start again?",
                )
              )
                restart();
            }}
          >
            {vi ? "Làm lại" : "Restart"}
          </button>
          {preview && grade && <strong>{grade.score}/100</strong>}
        </div>
        {submission.error && (
          <p role="alert">
            {vi
              ? "Chưa xác nhận được bài nộp. Thử lại với cùng minh chứng."
              : "Submission not confirmed. Retry with the same evidence."}
          </p>
        )}
        {guide && !locked && (
          <aside className={styles.guide} aria-live="polite">
            {grade && guidance(d, state, lang, grade)}
          </aside>
        )}
        {(preview || submission.submissionId) && state.events.length > 0 && (
          <div className={styles.line}>
            <button aria-expanded={reviewing} onClick={() => review(!reviewing)}>
              {vi ? "Phát lại minh chứng" : "Replay evidence"}
            </button>
          </div>
        )}
        {reviewing && <Evidence state={state} d={d} lang={lang} />}
        {submission.submissionId && (
          <Report key={submission.submissionId} id={submission.submissionId} d={d} lang={lang} />
        )}
      </div>
      {!submission.submissionId && (
        <VsatSimulator
          key={first.runId}
          training
          initialState={first}
          onState={observe}
          disabled={locked || full}
          initialPanel="diagram"
          lang={lang}
        />
      )}
    </section>
  );
}
function Workspace({ author }: { author: boolean }) {
  const [lang, change] = useState<Lang>("vi");
  const vi = lang === "vi";
  const [edit, open] = useState<Row | null>(null);
  const [play, start] = useState<Row | null>(null);
  const { data, busy, error, run } = useLibrary(author);
  const [notice, notify] = useState(false);
  async function save(d: Definition) {
    if (!edit) return;
    const ok = await run({
      url: sources,
      method: "POST",
      body: {
        moduleId: "vsat",
        definition: d,
        sourceFileName: `${d.id}.json`,
        ...(edit.id ? { expectedRowId: edit.id, expectedRevision: edit.revision } : {}),
      },
      verify: (next) =>
        next.rows.some(
          (r) =>
            sameDefinition(r.definition, d) &&
            (!edit.id || (r.id === edit.id && r.revision !== edit.revision)),
        ),
    });
    if (ok) {
      open(null);
      notify(true);
    }
  }
  function remove(row: Row) {
    const title = titleOf(row.definition, lang);
    if (
      !window.confirm(
        vi
          ? `Xóa bản nguồn “${title}”? Bản đã công bố vẫn được giữ.`
          : `Archive source “${title}”? Published copies are retained.`,
      )
    )
      return;
    notify(false);
    void run({
      url: `${sources}?id=${encodeURIComponent(row.id)}`,
      method: "DELETE",
      verify: (next) => !next.rows.some((x) => x.id === row.id),
    });
  }
  return (
    <div className={play ? "" : "cns-grid-canvas"}>
      <div lang={lang} className={styles.workspace}>
        {!play && !edit && <div className="mb-5"><BackControl href={author ? "/authoring" : "/review"} /></div>}
        <header className={styles.heading}>
          <div>
            <h1>{author ? (vi ? "Kịch bản" : "Scenarios") : vi ? "Ôn tập" : "Practice"} · VSAT TST</h1>
            <small>TST · Mô phỏng / Simulation</small>
          </div>
          <button onClick={() => change(vi ? "en" : "vi")}>{vi ? "EN" : "VI"}</button>
        </header>
        {error && (
          <div role="alert" className={styles.error}>
            {error === "409"
              ? vi
                ? "Phiên bản đã thay đổi. Tải lại trước khi sửa tiếp."
                : "Revision changed. Reload before editing."
              : vi
                ? "Không xác minh được dữ liệu. Tải lại để kiểm tra."
                : "Could not verify data. Reload to check."}
            <button disabled={busy} onClick={() => void run()}>
              {vi ? "Tải lại" : "Reload"}
            </button>
          </div>
        )}
        {busy && <p role="status">{vi ? "Đang đồng bộ…" : "Syncing…"}</p>}
        {play ? (
          <Exercise
            row={play}
            preview={author}
            lang={lang}
            exit={() => {
              start(null);
              void run();
            }}
          />
        ) : edit ? (
          <Wizard
            initial={edit.definition}
            lang={lang}
            creating={!edit.id}
            busy={busy}
            cancel={() => open(null)}
            save={save}
            preview={(definition) => (
              <Exercise row={{ id: "preview", definition }} preview lang={lang} />
            )}
          />
        ) : (
          data && (
            <>
              {author && (
                <div className={styles.line}>
                  <button
                    disabled={busy}
                    className={styles.primary}
                    onClick={() => {
                      notify(false);
                      open({ id: "", definition: blank() });
                    }}
                  >
                    {vi ? "Tạo kịch bản theo từng bước" : "Create scenario step by step"}
                  </button>
                  {notice && (
                    <p role="status">
                      {vi
                        ? "Đã lưu bản nguồn. Chọn từng thư viện để công bố."
                        : "Source saved. Choose a library to publish."}
                    </p>
                  )}
                </div>
              )}
              {data.rows.length === 0 ? (
                <p className={`${styles.sheet} ${styles.body}`}>
                  {author
                    ? vi
                      ? "Chưa có kịch bản."
                      : "No scenarios."
                    : vi
                      ? "Chưa có bài ôn tập được giao."
                      : "No assigned practice."}
                </p>
              ) : (
                <div className={styles.sheet}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>{vi ? "Tên bài" : "Scenario"}</th>
                        {author && (
                          <>
                            {kinds.map((k) => (
                              <th key={k}>{columns[lang][k]}</th>
                            ))}
                            <th>{vi ? "Thao tác" : "Actions"}</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.map((row) => {
                        const title = titleOf(row.definition, lang);
                        return (
                          <tr key={row.id}>
                            <td>
                              <button
                                className={styles.title}
                                disabled={busy}
                                onClick={() => {
                                  notify(false);
                                  if (author) open(row);
                                  else start(row);
                                }}
                              >
                                {title}
                              </button>
                              <small>
                                {row.definition.chain.toUpperCase()} ·{" "}
                                {difficultyNames[lang][row.definition.difficulty]} ·{" "}
                                {row.definition.reference}
                              </small>
                            </td>
                            {author && (
                              <>
                                {kinds.map((kind) => (
                                  <td key={kind}>
                                    <label>
                                      <input
                                        type="checkbox"
                                        checked={data[kind].includes(row.id)}
                                        disabled={busy}
                                        aria-label={`${columns[lang][kind]}: ${title}`}
                                        onChange={(e) => {
                                          const selected = e.target.checked;
                                          notify(false);
                                          void run({
                                            url: library,
                                            method: "PATCH",
                                            body: {
                                              moduleId: "vsat",
                                              libraryKind: kind,
                                              scenarioIds: [row.id],
                                              selected,
                                              expectedRevision: data.revisions[kind],
                                            },
                                            verify: (next) => next[kind].includes(row.id) === selected,
                                          });
                                        }}
                                      />
                                    </label>
                                  </td>
                                ))}
                                <td>
                                  <div className={styles.tools}>
                                    <button
                                      title={vi ? "Xem trước" : "Preview"}
                                      aria-label={`${vi ? "Xem trước" : "Preview"}: ${title}`}
                                      disabled={busy}
                                      onClick={() => start(row)}
                                    >
                                      <svg viewBox="0 0 24 24" aria-hidden="true">
                                        <path d="M6 4v16l13-8z" />
                                      </svg>
                                    </button>
                                    <button
                                      title={vi ? "Xóa" : "Delete"}
                                      aria-label={`${vi ? "Xóa" : "Delete"}: ${title}`}
                                      disabled={
                                        busy ||
                                        data.exam.includes(row.id) ||
                                        data.practice.includes(row.id)
                                      }
                                      onClick={() => remove(row)}
                                    >
                                      <svg viewBox="0 0 24 24" aria-hidden="true">
                                        <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
                                      </svg>
                                    </button>
                                  </div>
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )
        )}
      </div>
    </div>
  );
}
export function VsatAuthoring() {
  const owner = useScenarioStore((s) => JSON.stringify([s.sessionIdentity, s.sessionScope]));
  return <Workspace key={owner} author />;
}
export function VsatReview() {
  const owner = useScenarioStore((s) => JSON.stringify([s.sessionIdentity, s.sessionScope]));
  return <Workspace key={owner} author={false} />;
}
