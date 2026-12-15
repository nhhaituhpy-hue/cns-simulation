"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useScenarioStore } from "@/stores/scenario-store";
import styles from "./practice-workspace.module.css";

export interface PracticeGuideStep { id: string; text: string; solved?: boolean }
export type PracticeGuideReader = () => PracticeGuideStep | null;
interface Guide { step: PracticeGuideStep | null; toggle: () => void }
const GuideContext = createContext<Guide | null>(null);
const waiting: PracticeGuideStep = { id: "awaiting-state", text: "Chưa đủ dữ liệu để xác định bước tiếp theo." };
function read(reader: PracticeGuideReader) {
  try { return reader() ?? waiting; }
  catch { return waiting; } // A partial snapshot must not break or advance a practice attempt.
}

/** The native surface must stay mounted during loading, new attempts and submission. */
export function PracticeGuideProvider({ scope, reader, children }: {
  scope: string; reader?: PracticeGuideReader; children: ReactNode;
}) {
  const owner = useScenarioStore(s => s.sessionIdentity);
  const key = JSON.stringify([owner, scope]);
  const [active, setActive] = useState<{ key: string; step: PracticeGuideStep } | null>(null);
  const enabled = Boolean(reader && owner);
  const step = enabled && active?.key === key ? active.step : null;
  const current = useRef(reader);
  useLayoutEffect(() => { current.current = reader; }, [reader]);
  useEffect(() => {
    if (!step) { setActive(null); return; }
    // Read only while requested. Never serialize the submission, send a request,
    // or write to a native store. Corrections after SOLVED may reopen a check.
    const timer = window.setInterval(() => {
      if (document.hidden || !current.current) return;
      const next = read(current.current);
      if (step.id !== next.id || step.text !== next.text || step.solved !== next.solved) {
        setActive(previous => previous?.key === key ? { key, step: next } : previous);
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [step, key]);
  const toggle = () => { if (reader && owner) setActive(step ? null : { key, step: read(reader) }); };
  return <GuideContext.Provider value={enabled ? { step, toggle } : null}>{children}</GuideContext.Provider>;
}

export function PracticeGuideMirror() {
  const guide = useContext(GuideContext);
  if (!guide?.step) return null;
  const { step } = guide;
  return <div role="status" aria-live="polite" aria-atomic="true" data-solved={Boolean(step.solved)} className={styles.step}>
    <strong>{step.solved ? "Đã đạt · SOLVED" : "Bước tiếp theo"}</strong>
    <span>{step.text}</span>
  </div>;
}

export function PracticeGuide() {
  const guide = useContext(GuideContext);
  const id = useId();
  if (!guide) return null;
  return <section className={styles.guide} aria-label="Hướng dẫn giải">
    <button type="button" aria-pressed={Boolean(guide.step)} aria-controls={id} onClick={guide.toggle}>
      <span>Hướng dẫn giải</span><span aria-hidden="true" />
    </button>
    <div id={id}><PracticeGuideMirror /></div>
  </section>;
}

export function usePracticeGuide() { return useContext(GuideContext); }
