import type { PoolClient } from "pg";
import { evaluateScenarioExamResult } from "./evaluation";
import { isRecord, parseCandidateScenarioExamResult } from "./results";
import type { ScenarioExamTechnicalSummary } from "./types";

/** Only use the separately stored server verdict for closed items. Never read
 * a candidate's technicalSummary, nor return arbitrary JSON to the examiner. */
export function readFrozenTechnicalSummary(value: unknown, moduleId?: string): ScenarioExamTechnicalSummary | null {
  if (!isRecord(value)) return null;
  const { status, solved, checks, blockers, pmdtComplete, hardwareComplete } = value;
  if (!(status === "SOLVED" && solved === true || status === "IN_PROGRESS" && solved === false
    || status === "UNVERIFIED" && (solved === null || solved === false))) return null;
  if (!Array.isArray(blockers) || !blockers.every(item => typeof item === "string") || !Array.isArray(checks)) return null;
  const rows: ScenarioExamTechnicalSummary["checks"] = [];
  for (const check of checks) {
    if (!isRecord(check)) return null;
    const { id, label, passed, detail } = check;
    if (typeof id !== "string" || typeof label !== "string" || typeof passed !== "boolean" || typeof detail !== "string") return null;
    rows.push({ id, label, passed, detail, ...(typeof check.labelEn === "string" ? { labelEn: check.labelEn } : {}) });
  }
  if (moduleId === "vsat" && (status === "UNVERIFIED" || !Number.isInteger(value.score)
    || typeof value.score !== "number" || value.score < 0 || value.score > 100 || !rows.length
    || rows.some(row => !row.labelEn) || solved !== rows.every(row => row.passed))) return null;
  return { status, solved, checks: rows, blockers,
    ...(typeof value.score === "number" && value.score >= 0 && value.score <= 100 ? { score: value.score } : {}),
    ...(typeof pmdtComplete === "boolean" ? { pmdtComplete } : {}),
    ...(typeof hardwareComplete === "boolean" ? { hardwareComplete } : {}) };
}

/** Session-wide submit/expiry may encounter a draft saved by an earlier version.
 * Re-evaluate saved evidence under the session lock, before it becomes terminal.
 * Never change terminal rows, deadlines, answers or examiner scores. */
export async function freezeActivePmdtDrafts(client: PoolClient, sessionId: string) {
  const drafts = await client.query(`select id, module_id, scenario_id, library_revision_number, definition_snapshot_json, result_json
    from public.scenario_exam_session_items where session_id=$1 and status='in_progress'
      and module_id in ('dme-1119a','dme-320','dvor-220','vhf','vsat') and result_json is not null order by id for update`, [sessionId]);
  for (const row of drafts.rows) {
    const result = parseCandidateScenarioExamResult(row.result_json);
    if (!result || result.sessionItemId !== row.id || result.moduleId !== row.module_id
      || result.scenarioId !== row.scenario_id || result.revision !== Number(row.library_revision_number)) continue;
    const summary = evaluateScenarioExamResult(result.moduleId, row.definition_snapshot_json, result.payload);
    await client.query(`update public.scenario_exam_session_items set result_summary_json=$2
      where id=$1 and status='in_progress'`, [row.id, { ...summary, savedAt: new Date().toISOString() }]);
  }
}
