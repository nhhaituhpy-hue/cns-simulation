import { isTeacherScenarioAuthoringEnabled, scenarioOwnerPredicate } from "@/lib/scenario-authorization";
import type { AppRole } from "@/lib/auth/profile";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { replayScenario as replayVsat, parseVsatScenarioDefinition } from "@/modules/operations/vsat/scenario";
import { replayScenario, parseVhfScenarioDefinition } from "@/modules/operations/vhf/scenario";
import { isScenarioParametersModuleId, type ScenarioParametersModuleId } from "@/lib/scenario-parameters";
import { readFrozenTechnicalSummary } from "@/lib/scenario-exams/frozen-technical-summary";
import { isJournalModule, isRecord, journalReplayPayload, sanitizeScenarioExamPayload } from "@/lib/scenario-exams/results";
import { assertSafeJson } from "../scenario-authoring/forms/helpers";
import type { ScenarioRubric } from "../scenario-blueprint/types";
import { analyzeAttemptEvidence, analyzeLegacyPmdtEvidence, type AttemptFeedbackReport } from "./attempt-feedback";

interface FrozenEvidence {
  module_id: string;
  result_summary_json?: unknown;
  run_id?: string;
  definition_json: unknown;
  assessment_rubric_json: ScenarioRubric | null;
  payload_json: Record<string, unknown> | null;
}

export type FeedbackTarget = { practiceSubmissionId: string } | { examItemId: string } | { legacyAttemptItemId: string };
export async function readAttemptFeedback(pool: Pool, actorId: string, target: FeedbackTarget): Promise<{ status: "completed" | "failed" | "withheld"; feedback?: AttemptFeedbackReport }> {
  const entries = Object.entries(target);
  if (!isFeedbackId(actorId) || entries.length !== 1 || !["practiceSubmissionId","examItemId","legacyAttemptItemId"].includes(entries[0][0]) || !isFeedbackId(entries[0][1])) throw new FeedbackError("INVALID_INPUT");
  return transaction(pool, async client => {
    const actor = await requireActor(client, actorId);
    let column: "practice_submission_id" | "exam_item_id" | "legacy_attempt_item_id";
    let snapshot: FrozenEvidence;
    if ("practiceSubmissionId" in target) {
      const submission = (await client.query(`select actor_id,module_id,definition_json,assessment_rubric_json,payload_json,idempotency_key run_id
        from public.practice_submissions where id=$1 for share`, [target.practiceSubmissionId])).rows[0];
      if (!submission || submission.actor_id !== actor.id) throw new FeedbackError("NOT_FOUND");
      snapshot = submission;
      column = "practice_submission_id";
    } else if ("examItemId" in target) {
      const row = (await client.query(`select i.module_id,i.definition_snapshot_json definition_json,i.result_summary_json,i.id run_id,
        i.assessment_rubric_snapshot_json assessment_rubric_json,i.result_json->'payload' payload_json,
        i.status item_status,s.status session_status,c.status code_status,s.candidate_user_id,c.redeem_user_id,c.revoked_at,
        u.role owner_role,u.is_active,u.must_change_password
        from public.scenario_exam_session_items i join public.scenario_exam_sessions s on s.id=i.session_id
        join public.scenario_exam_codes c on c.id=s.code_id join public.users u on u.id=s.candidate_user_id
        where i.id=$1 for share of s,c,i,u`, [target.examItemId])).rows[0];
      if (!row || !row.is_active || row.must_change_password || row.owner_role !== "student" || (row.redeem_user_id !== null && row.candidate_user_id !== row.redeem_user_id)
        || row.session_status === "revoked" || row.code_status === "revoked" || row.revoked_at || (actor.role !== "admin" && (actor.role !== "student" || row.candidate_user_id !== actor.id))) throw new FeedbackError("NOT_FOUND");
      if (!["submitted","timed_out"].includes(row.item_status) || (actor.role !== "admin" && (!["submitted","timed_out"].includes(row.session_status) || !["submitted","timed_out"].includes(row.code_status)))) return { status: "withheld" };
      snapshot = row;
      column = "exam_item_id";
    } else {
      const row = (await client.query(`select i.module_code module_id,i.definition_snapshot_json definition_json,
        i.assessment_rubric_snapshot_json assessment_rubric_json,i.result_json payload_json,
        i.status item_status,a.status attempt_status,a.revoked_at,a.user_id,cs.status subject_status,
        c.email candidate_email,u.email owner_email,u.role owner_role,u.is_active,u.must_change_password
        from public.exam_attempt_items i join public.exam_attempts a on a.id=i.attempt_id
        join public.exam_candidate_subjects cs on cs.id=a.candidate_subject_id join public.exam_candidates c on c.id=cs.candidate_id
        join public.users u on u.id=a.user_id where i.id=$1 for share of i,a,cs,c,u`, [target.legacyAttemptItemId])).rows[0];
      if (!row || row.revoked_at || !row.is_active || row.must_change_password || row.owner_role !== "student"
        || row.candidate_email.toLowerCase() !== row.owner_email.toLowerCase()
        || (actor.role !== "admin" && (actor.role !== "student" || row.user_id !== actor.id))) throw new FeedbackError("NOT_FOUND");
      if (row.item_status !== "submitted" || (actor.role !== "admin" && (row.attempt_status !== "submitted" || !["submitted","reviewed"].includes(row.subject_status)))) return { status: "withheld" };
      snapshot = row;
      column = "legacy_attempt_item_id";
    }
    // A VSAT publication is always native. It has no historical worker results.
    if (snapshot.module_id === "vsat") {
      const { payload_json: payload, definition_json: definition, run_id: runId } = snapshot;
      if (!payload || !runId || payload.runId !== runId || !isRecord(definition)
        || payload.scenarioId !== definition.id || !journalReplayPayload(payload)) return { status: "failed" };
    } else {
      // Only after the current owner and release checks: a completed historical
      // report is authoritative. Never claim, update or wait for unfinished jobs.
      const historical = (await client.query<{ feedback_json: AttemptFeedbackReport }>(
        `select feedback_json from public.ai_attempt_feedback_jobs where ${column}=$1
          and feedback_version=1 and status='completed' and feedback_json is not null`, [entries[0][1]],
      )).rows[0];
      if (historical) return { status: "completed", feedback: historical.feedback_json };
    }

    const { module_id, definition_json, assessment_rubric_json, payload_json } = snapshot;
    try {
      if (column === "legacy_attempt_item_id" && (module_id === "vor" || module_id === "dme")) {
        return { status: "completed", feedback: analyzeLegacyPmdtEvidence(module_id, definition_json, payload_json) };
      }
      if (!isScenarioParametersModuleId(module_id)) return { status: "failed" };
      if (isJournalModule(module_id) && payload_json && (!snapshot.run_id || payload_json.runId !== snapshot.run_id)) return { status: "failed" };
      if (module_id === "dme-320" && column === "exam_item_id") {
        const frozen = readFrozenTechnicalSummary(snapshot.result_summary_json, module_id);
        // Without a valid saved verdict, avoid grading a closed item under new limits.
        return { status: "completed", feedback: analyzeAttemptEvidence(module_id, definition_json,
          frozen ? payload_json : null, frozen ? assessment_rubric_json : null, frozen ?? undefined) };
      }
      if (isJournalModule(module_id) && column === "exam_item_id" && payload_json) {
        const frozen = readFrozenTechnicalSummary(snapshot.result_summary_json, module_id);
        if (!frozen) return { status: "failed" };
        return { status: "completed", feedback: analyzeAttemptEvidence(module_id, definition_json, payload_json, null, frozen) };
      }
      return { status: "completed", feedback: analyzeAttemptEvidence(module_id, definition_json, payload_json, assessment_rubric_json) };
    } catch {
      // Missing or incompatible snapshots must not fall back to a live source.
      return { status: "failed" };
    }
  });
}

export class FeedbackError extends Error {
  constructor(public readonly code: string) { super(code); this.name = "FeedbackError"; }
}
export const isFeedbackId = (id: string) => /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id);
export interface PracticeSubmissionInput { moduleId: ScenarioParametersModuleId; scenarioId: string; payload: Record<string, unknown> | null; libraryMembershipId?: string }
async function transaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try { await client.query("begin"); const result = await work(client); await client.query("commit"); return result; }
  catch (error) { await client.query("rollback"); throw error; }
  finally { client.release(); }
}
async function requireActor(client: PoolClient, id: string) {
  const actor = (await client.query("select id,role,email from public.users where id=$1 and is_active and not must_change_password for share", [id])).rows[0];
  if (!actor) throw new FeedbackError("ACTOR_FORBIDDEN");
  return actor as { id: string; role: AppRole; email: string };
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (isRecord(value)) return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}
export async function createPracticeSubmission(pool: Pool, actorId: string, idempotencyKey: string, input: PracticeSubmissionInput) {
  if (!isFeedbackId(actorId) || !/^[A-Za-z0-9._:-]{1,128}$/.test(idempotencyKey) || !isScenarioParametersModuleId(input.moduleId)
    || !input.scenarioId || input.scenarioId.length > 200 || (input.payload !== null && !isRecord(input.payload))
    || (input.libraryMembershipId !== undefined && (typeof input.libraryMembershipId !== "string" || !isFeedbackId(input.libraryMembershipId)))) throw new FeedbackError("INVALID_INPUT");
  if (isJournalModule(input.moduleId) && (!input.libraryMembershipId || !isFeedbackId(idempotencyKey)
    || input.payload?.runId !== idempotencyKey || input.payload.scenarioId !== input.scenarioId)) throw new FeedbackError("INVALID_INPUT");
  try { assertSafeJson(input); } catch { throw new FeedbackError("INVALID_INPUT"); }
  if (input.moduleId === "vsat" && (!input.payload || "answer" in input.payload || !journalReplayPayload(input.payload))) {
    throw new FeedbackError("INVALID_INPUT");
  }
  const payload = input.moduleId === "vsat" ? input.payload : sanitizeScenarioExamPayload(input.payload);
  const serialized = JSON.stringify(canonical({ ...input, payload }));
  if (Buffer.byteLength(serialized) > 500_000) throw new FeedbackError("INVALID_INPUT");
  const hash = createHash("sha256").update(serialized).digest("hex");
  return transaction(pool, async client => {
    const actor = await requireActor(client, actorId);
    if (input.moduleId === "vsat" && actor.role === "teacher" && !isTeacherScenarioAuthoringEnabled()) {
      throw new FeedbackError("ACTOR_FORBIDDEN");
    }
    await client.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [`practice-feedback:${actorId}`]);
    const prior = (await client.query(`select id,input_hash from public.practice_submissions
      where actor_id=$1 and idempotency_key=$2`, [actorId, idempotencyKey])).rows[0];
    if (prior) {
      if (prior.input_hash !== hash) throw new FeedbackError("IDEMPOTENCY_CONFLICT");
      return { submissionId: prior.id as string };
    }
    const quota = (await client.query(`select count(*)::int daily from public.practice_submissions
      where actor_id=$1 and submitted_at>=clock_timestamp()-interval '24 hours'`, [actorId])).rows[0];
    if (quota.daily >= 50) throw new FeedbackError("DAILY_QUOTA");
    const membership = (await client.query(`select * from public.simulator_scenario_library_memberships
      where module_id=$1 and library_kind='practice' and archived_at is null and (scenario_id=$2 or scenario_parameters_id::text=$2)
      order by published_at desc,id limit 1 for share`, [input.moduleId, input.scenarioId])).rows[0];
    if (!membership) throw new FeedbackError("NOT_FOUND");
    if (input.moduleId === "vsat" && actor.role === "teacher") {
      // Match the teacher's library view. Only check ownership here; never read mutable grading data.
      const owner = scenarioOwnerPredicate({ profile: actor, parameterStart: 3 });
      const access = await client.query(`select sp.id from public.simulator_scenario_parameters sp
        where sp.id=$1 and sp.module_id=$2 and ${owner.sql} for share`,
        [membership.scenario_parameters_id, input.moduleId, ...owner.values]);
      if (!access.rows.length) throw new FeedbackError("NOT_FOUND");
    }
    if (input.libraryMembershipId && membership.id !== input.libraryMembershipId) throw new FeedbackError("PUBLICATION_CHANGED");
    // Validate new journal runs against the locked publication, never the source.
    // A retry of a committed submission has already returned above.
    if (input.moduleId === "vsat") {
      const definition = parseVsatScenarioDefinition(membership.definition_json);
      if (!definition || definition.id !== membership.scenario_id || !replayVsat(definition, payload, idempotencyKey)) {
        throw new FeedbackError("INVALID_INPUT");
      }
    }
    if (input.moduleId === "vhf") {
      const definition = parseVhfScenarioDefinition(membership.definition_json);
      if (!definition || definition.id !== membership.scenario_id || !replayScenario(definition, payload, idempotencyKey)) {
        throw new FeedbackError("INVALID_INPUT");
      }
    }
    const submission = (await client.query(`insert into public.practice_submissions(actor_id,module_id,scenario_id,library_membership_id,library_revision_number,definition_json,assessment_rubric_json,payload_json,input_hash,idempotency_key)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, [actorId, input.moduleId, membership.scenario_id, membership.id, membership.revision_number, membership.definition_json, membership.assessment_rubric_json, payload, hash, idempotencyKey])).rows[0];
    return { submissionId: submission.id as string };
  });
}
