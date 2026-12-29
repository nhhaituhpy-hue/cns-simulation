import "server-only";
import { isDeepStrictEqual } from "node:util";
import { isRecord, parseCandidateScenarioExamResult } from "./results";

/** Compare only the already accepted prefix. JSONB changes object key order;
 * equality of serialized strings cannot establish continuity. */
export function isJournalDraftContinuation(
  saved: unknown, payload: Record<string, unknown>, answerBase: unknown,
  moduleId: "vhf" | "vsat", revision: number,
) {
  if (saved == null) return true;
  const prior = parseCandidateScenarioExamResult(saved);
  if (!prior || prior.moduleId !== moduleId || prior.revision !== revision || prior.sessionItemId !== payload.runId || prior.scenarioId !== payload.scenarioId) return false;
  // Simulator time and commands do not order text edits across tabs. Allow
  // retries, but compare changed text against the last answer this tab saw.
  const savedAnswer = prior.payload.answer ?? {};
  if (!isDeepStrictEqual(savedAnswer, payload.answer ?? {}) && !isDeepStrictEqual(savedAnswer, answerBase)) return false;
  const { events, now } = prior.payload;
  if (!Array.isArray(events) || !Array.isArray(payload.events) || typeof now !== "number" || typeof payload.now !== "number"
    || now > payload.now || !isDeepStrictEqual(events, payload.events.slice(0, events.length))) return false;
  const firstNew: unknown = payload.events[events.length];
  return payload.events.length === events.length || (isRecord(firstNew) && typeof firstNew.at === "number" && firstNew.at >= now);
}
