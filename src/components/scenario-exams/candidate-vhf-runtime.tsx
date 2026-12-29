"use client";

import { useCallback, useRef, useState } from "react";
import type { CandidateScenarioExamItem } from "@/lib/scenario-exams/types";
import { journalReplayPayload } from "@/lib/scenario-exams/results";
import { makePayload, parseVhfBrief, replayScenario, startScenario } from "@/modules/operations/vhf/scenario";
import type { State } from "@/modules/operations/vhf/engine";
import { VhfSimulator } from "@/modules/operations/vhf/VhfSimulator";
import { useScenarioExamResultReader } from "./scenario-exam-snapshot-context";

function restore(item: CandidateScenarioExamItem) {
  const brief = parseVhfBrief(item.definition);
  if (item.moduleId !== "vhf" || !brief) return null;
  const draft = item.vhfDraft;
  if (!draft) return startScenario(brief, item.id);
  if (draft.sessionItemId !== item.id || draft.moduleId !== "vhf" || draft.revision !== item.revision
    || draft.scenarioId !== brief.id) return null;
  return replayScenario(brief, journalReplayPayload(draft.payload), item.id);
}

/** Mounted under a session/item/revision key. Never register a fresh initial
 * state over an invalid saved run: that would let autosave erase the draft. */
export function CandidateVhfRuntime({ item }: { item: CandidateScenarioExamItem }) {
  const [initialState] = useState(() => restore(item));
  const current = useRef(initialState);
  const onState = useCallback((state: State) => {
    if (state.runId === item.id && state.scenarioId === item.definition.id) current.current = state;
  }, [item.id, item.definition.id]);
  useScenarioExamResultReader(useCallback(() => current.current && makePayload(current.current), []));
  if (!initialState) return <p role="alert">Không thể mở bài VHF. / Unable to load VHF exercise.</p>;
  return <VhfSimulator training initialState={initialState} onState={onState} />;
}
