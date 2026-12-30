"use client";

import { BackControl } from "@/components/ui/back-control";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { selexScenarioTask } from "@/lib/selex-scenario-task";
import type { ScenarioParametersModuleId } from "@/lib/scenario-parameters";
import { usePracticeSubmission } from "./attempt-feedback-client";
import { PracticeFeedbackButton } from "./practice-feedback-button";
import { PracticeGuide, PracticeGuideProvider, type PracticeGuideReader } from "./practice-guide";
import styles from "./practice-workspace.module.css";

export interface PracticeWorkspaceProps {
  enabled?: boolean;
  moduleId: ScenarioParametersModuleId;
  scenario: { id: string; name: string; description: string; difficulty?: string; membershipId?: string } | null;
  attemptKey?: string | number | null;
  getPayload: () => Record<string, unknown> | null;
  guideRunId?: string;
  getGuideStep?: PracticeGuideReader;
  onRestart?: () => boolean | void;
  hardware?: { label?: string; available: boolean; reason?: string; onOpen?: () => void };
  children: ReactNode;
}
const LockedContext = createContext(false);
export function usePracticeLocked() { return useContext(LockedContext); }

/** Children keep the same position when the async scenario becomes ready. */
export function PracticeWorkspace({ enabled = true, ...props }: PracticeWorkspaceProps) {
  const active = enabled && Boolean(props.scenario);
  const submission = usePracticeSubmission({ moduleId: props.moduleId, scenarioId: props.scenario?.id ?? "", libraryMembershipId: props.scenario?.membershipId, attemptKey: props.attemptKey, getPayload: props.getPayload, explicitRestart: Boolean(props.onRestart), enabled: active });
  const locked = enabled && (!active || submission.pending || Boolean(submission.submissionId));
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!enabled) return;
    const stopNativeHotkey = (event: KeyboardEvent) => {
      if (!/^F[5-8]$/.test(event.key)) return;
      const target = event.target;
      if (locked || (target instanceof Element && (target.closest("[data-practice-assistant]") || !rootRef.current?.contains(target)))) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
    };
    document.addEventListener("keydown", stopNativeHotkey, true);
    return () => document.removeEventListener("keydown", stopNativeHotkey, true);
  }, [enabled, locked]);
  const scenario = props.scenario;
  const task = selexScenarioTask(props.moduleId, Boolean(props.hardware));
  return <LockedContext.Provider value={locked}>
    <PracticeGuideProvider reader={active && !locked ? props.getGuideStep : undefined}
      scope={JSON.stringify([props.moduleId, scenario?.id, scenario?.membershipId, props.attemptKey, props.guideRunId])}>
    <div ref={rootRef} className={active ? styles.workspace : styles.inactive} data-practice-workspace={active ? props.moduleId : undefined} data-locked={locked ? "true" : undefined}
      onKeyDownCapture={event => {
        // Native simulators listen at document level: side-panel controls and a
        // submitted attempt must not trigger F5/F7/F8 outside the center.
        if (active && (locked || (event.target instanceof Element && event.target.closest("[data-practice-assistant]")))) event.stopPropagation();
      }}>
      {enabled && !active && <div className="p-3"><BackControl href={`/review/${props.moduleId}`} /></div>}
      {active && scenario ? <section aria-label="Mô tả tình huống" className={styles.description}>
        <BackControl href={`/review/${props.moduleId}`} />
        <p className={styles.eyebrow}>Tình huống thực hành</p>
        <h1>{scenario.name}</h1>
        {scenario.difficulty ? <span className={styles.badge}>{({ basic: "Cơ bản", intermediate: "Trung bình", advanced: "Nâng cao", easy: "Cơ bản", medium: "Trung bình", hard: "Nâng cao" } as Record<string, string>)[scenario.difficulty] ?? scenario.difficulty}</span> : null}
        <h2>Mô tả tình huống</h2>
        <p className={styles.situation}>{scenario.description || "Thực hiện kiểm tra và xử lý tình huống trên simulator."}</p>
        {!props.hardware?.label && <div className={styles.note}>{task ?? "Thao tác trên thiết bị ở giữa. Khi hoàn tất, nộp bài một lần để hệ thống đối chiếu barem và tự hiển thị đánh giá."}</div>}
      </section> : null}
      <div className={active ? styles.center : styles.inactive} data-practice-center={enabled ? "true" : undefined} role={active ? "region" : undefined} aria-label={active ? "Simulator thao tác" : undefined} inert={locked || undefined}>
        <div className={active ? styles.nativeSurface : styles.inactive}>{props.children}</div>
      </div>
      {active && scenario ? <aside aria-label="Trợ giúp và nộp bài" data-practice-assistant className={styles.assistant}>
        <PracticeGuide />
        <div className={styles.actions}>
          {!task || props.hardware ? <>
            <button type="button" onClick={props.hardware?.onOpen} disabled={locked || !props.hardware?.available || !props.hardware.onOpen} className={styles.hardware}>{props.hardware?.label ?? "Bước 2 · Xác định phần cứng"}</button>
            {props.hardware?.reason ? <p className={styles.help}>{props.hardware.reason}</p> : !props.hardware ? <p className={styles.help}>Kịch bản này chưa hỗ trợ bước xác định phần cứng.</p> : null}
          </> : null}
          {submission.submissionId ? <p className={styles.help}>Bài đã được lưu.</p> : null}
          <PracticeFeedbackButton moduleId={props.moduleId} scenarioId={scenario.id} scenarioName={scenario.name} attemptKey={props.attemptKey} getPayload={props.getPayload} onRestart={props.onRestart} submission={submission} buttonClassName={styles.submit} />
        </div>
      </aside> : null}
    </div>
    </PracticeGuideProvider>
  </LockedContext.Provider>;
}
