"use client";

import { useCallback, useRef, useState } from "react";
import type { CandidateScenarioExamItem } from "@/lib/scenario-exams/types";
import { journalReplayPayload } from "@/lib/scenario-exams/results";
import { evidenceLimit, makePayload, parseVsatBrief, replayScenario, startScenario } from "@/modules/operations/vsat/scenario";
import type { State } from "@/modules/operations/vsat/engine";
import { VsatSimulator } from "@/modules/operations/vsat/VsatSimulator";
import { useScenarioExamResultReader } from "./scenario-exam-snapshot-context";

function restore(item: CandidateScenarioExamItem) {
  const brief = parseVsatBrief(item.definition);
  if (item.moduleId !== "vsat" || !brief) return null;
  const draft = item.vsatDraft;
  if (!draft) return startScenario(brief, item.id);
  if (draft.sessionItemId !== item.id || draft.moduleId !== "vsat" || draft.revision !== item.revision
    || draft.scenarioId !== brief.id) return null;
  return replayScenario(brief, journalReplayPayload(draft.payload), item.id);
}

/** Mounted under a session/item/revision key. Never register a fresh initial
 * state over an invalid saved run: that would let autosave erase the draft. */
export function CandidateVsatRuntime({ item }: { item: CandidateScenarioExamItem }) {
  const [initialState] = useState(() => restore(item));
  const current = useRef(initialState);
  const [progress, setProgress] = useState(() => ({
    seconds: Math.floor((initialState?.now ?? 0) / 1000), count: initialState?.events.length ?? 0,
  }));
  const onState = useCallback((state: State) => {
    if (state.runId !== item.id || state.scenarioId !== item.definition.id) return;
    current.current = state;
    const seconds = Math.floor(state.now / 1000);
    const count = state.events.length;
    setProgress(previous => previous.seconds === seconds && previous.count === count ? previous : { seconds, count });
  }, [item.id, item.definition.id]);
  useScenarioExamResultReader(useCallback(() => current.current && makePayload(current.current), []));
  if (!initialState || !("timeLimitSeconds" in item.definition)) return <p role="alert">Không thể mở bài VSAT. / Unable to load VSAT exercise.</p>;
  const full = progress.count >= evidenceLimit;
  return <>
    <p className="px-4 text-sm tabular-nums">Thời gian mô phỏng / Simulation time: {progress.seconds} / {item.definition.timeLimitSeconds} s · Sự kiện / Events: {progress.count}/{evidenceLimit}</p>
    {full ? <p className="px-4" role="alert">Đã đầy nhật ký. Hãy lưu hoặc nộp môn. / Evidence log full. Save or submit the exercise.</p> : null}
    <VsatSimulator training disabled={full} initialState={initialState} onState={onState} />
  </>;
}
