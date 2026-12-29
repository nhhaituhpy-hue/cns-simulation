import { isScenarioParametersModuleId } from "@/lib/scenario-parameters";
import type { CandidateScenarioExamResult } from "./types";

/** Native simulators whose evidence is a replayable, run-scoped journal. */
export function isJournalModule(moduleId: string): moduleId is "vhf" | "vsat" {
  return moduleId === "vhf" || moduleId === "vsat";
}

const sensitiveKey = /password|secret|token|privatekey|api.?key|encryption.?key|securityaccounts/i;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Only JSON data, with bounded nesting, may enter candidate evidence. */
function safeJson(value: unknown, depth = 0): boolean {
  if (depth > 30) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((entry) => safeJson(entry, depth + 1));
  return isRecord(value) && Object.entries(value).every(([key, entry]) => !sensitiveKey.test(key) && safeJson(entry, depth + 1));
}

export function sanitizeScenarioExamPayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeScenarioExamPayload);
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key, entry]) => !sensitiveKey.test(key) && key !== "definition" && entry !== undefined && typeof entry !== "function")
    .map(([key, entry]) => [key, sanitizeScenarioExamPayload(entry)]));
}

/** Separate free-text exam answers from the exact replay envelope. The engine
 * validates every command and recomputes its outcome before persistence. */
export function journalReplayPayload(payload: Record<string, unknown>) {
  const { answer, ...evidence } = payload;
  if (answer !== undefined && (!isRecord(answer) || Object.entries(answer).some(([key, text]) =>
    !["suspectedFault", "reasoning", "remediation"].includes(key) || typeof text !== "string" || text.length > 4000))) return null;
  if (Object.keys(evidence).some(key => !["scenarioId", "runId", "events", "now"].includes(key))
    || !Array.isArray(evidence.events) || !Number.isSafeInteger(evidence.now) || Number(evidence.now) < 0
    || evidence.events.some(event => !isRecord(event) || !isRecord(event.command) || "pin" in event.command)) return null;
  return evidence;
}

export function parseCandidateScenarioExamResult(value: unknown): CandidateScenarioExamResult | null {
  if (!isRecord(value) || value.version !== 1
    || typeof value.sessionItemId !== "string" || !value.sessionItemId
    || typeof value.moduleId !== "string" || !isScenarioParametersModuleId(value.moduleId)
    || typeof value.scenarioId !== "string" || !value.scenarioId
    || typeof value.revision !== "number" || !Number.isInteger(value.revision) || value.revision < 1
    || typeof value.capturedAt !== "string" || Number.isNaN(Date.parse(value.capturedAt))
    || !isRecord(value.payload) || !Object.keys(value.payload).length || !safeJson(value.payload)) return null;
  if (isJournalModule(value.moduleId) && (value.payload.runId !== value.sessionItemId
    || value.payload.scenarioId !== value.scenarioId || !journalReplayPayload(value.payload))) return null;
  const serialized = JSON.stringify({ version: 1, sessionItemId: value.sessionItemId,
    moduleId: value.moduleId, scenarioId: value.scenarioId, revision: value.revision,
    capturedAt: value.capturedAt, payload: value.payload });
  if (new TextEncoder().encode(serialized).length > 750_000) return null;
  return JSON.parse(serialized) as CandidateScenarioExamResult;
}
