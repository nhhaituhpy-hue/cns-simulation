import "server-only";

import { scenarioBrief as vsatBrief } from "@/modules/operations/vsat/scenario";
import { scenarioBrief } from "@/modules/operations/vhf/scenario";
import { getCurrentProfile } from "@/lib/auth/profile";
import { queryDatabase, withDatabaseTransaction } from "@/lib/db";
import { finalizeExpiredScenarioExamSession, lockOwnedScenarioExamSession } from "./expiration";
import { isScenarioParametersModuleId, parseScenarioParameters, SCENARIO_PARAMETERS_MODULES, type ScenarioParametersModuleId } from "@/lib/scenario-parameters";
import type {
  CandidateOpenScenarioExam,
  CandidateScenarioExamItem,
  CandidateScenarioExamSession,
  CandidateSessionSubject,
  ScenarioExamAvailability,
  ScenarioExamCodeDetail,
  ScenarioExamDetail,
  ScenarioExamPoolCount,
  ScenarioExamStatus,
  ScenarioExamSubjectStatus,
  ScenarioExamSummary,
  ScenarioExamSubmissionReview,
  ScenarioExamReviewSubject,
} from "./types";
import { getScenarioExamSessionToken, hashScenarioExamSessionToken } from "./session";
import { validateScenarioExamUuid } from "./validation";
import { isJournalModule, parseCandidateScenarioExamResult } from "./results";
import { readFrozenTechnicalSummary } from "./frozen-technical-summary";
import { evaluateScenarioExamResult } from "./evaluation";

type Row = Record<string, unknown>;

// All exam projections use database time, with lifecycle restrictions taking
// precedence over the schedule. Each query aliases scenario_exams as e.
const EXAM_AVAILABILITY_SQL = `case
  when e.status <> 'open' then e.status
  when e.closes_at <= now() then 'ended'
  when e.opens_at > now() then 'upcoming'
  else 'available'
end`;

function string(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function number(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter((item): item is Row => typeof item === "object" && item !== null && !Array.isArray(item)) : [];
}

async function requireAdmin() {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "admin") throw new Error("Bạn không có quyền xem kỳ thi Scenario.");
  return profile;
}

function mapSummary(row: Row): ScenarioExamSummary {
  return {
    id: string(row.id),
    name: string(row.name),
    opensAt: nullableString(row.opens_at),
    closesAt: nullableString(row.closes_at),
    durationMinutes: number(row.duration_minutes),
    status: string(row.status) as ScenarioExamStatus,
    availability: string(row.availability) as ScenarioExamAvailability,
    codeCount: number(row.code_count),
    terminalCodeCount: number(row.terminal_code_count),
  };
}

export async function listScenarioExams(): Promise<ScenarioExamSummary[]> {
  await requireAdmin();
  const result = await queryDatabase(
    `select e.id, e.name, e.opens_at, e.closes_at, e.duration_minutes, e.status,
            ${EXAM_AVAILABILITY_SQL} as availability,
            count(c.id)::int as code_count,
            count(c.id) filter (where c.status in ('submitted', 'timed_out'))::int as terminal_code_count
       from public.scenario_exams e
       left join public.scenario_exam_codes c on c.exam_id = e.id
      group by e.id
      order by e.created_at desc`,
  );
  return result.rows.map((row) => mapSummary(row as Row));
}

export async function getScenarioExamDetail(examId: string): Promise<ScenarioExamDetail | null> {
  await requireAdmin();
  const [examResult, codeResult] = await Promise.all([
    queryDatabase(`select e.id, e.name, e.description, e.opens_at, e.closes_at, e.duration_minutes, e.status,
                          ${EXAM_AVAILABILITY_SQL} as availability,
                          count(c.id)::int as code_count,
                          count(c.id) filter (where c.status in ('submitted', 'timed_out'))::int as terminal_code_count
                     from public.scenario_exams e
                     left join public.scenario_exam_codes c on c.exam_id = e.id
                    where e.id = $1
                    group by e.id`, [examId]),
    queryDatabase(`select c.id, c.exam_id, c.code_hint, c.candidate_name, c.candidate_unit,
                          c.status, c.issued_at, c.redeemed_at, c.terminal_at,
                          coalesce(jsonb_agg(jsonb_build_object(
                            'id', cs.id,
                            'moduleId', cs.module_id,
                            'position', cs.position,
                            'status', cs.status,
                            'startedAt', cs.started_at,
                            'submittedAt', cs.submitted_at
                          ) order by cs.position) filter (where cs.id is not null), '[]'::jsonb) as subjects,
                          (count(cs.id) filter (where cs.status in ('submitted', 'timed_out')))::int as completed_modules
                     from public.scenario_exam_codes c
                     left join public.scenario_exam_code_subjects cs on cs.code_id = c.id
                    where c.exam_id = $1
                    group by c.id
                    order by c.created_at desc`, [examId]),
  ]);
  const examRow = examResult.rows[0] as Row | undefined;
  if (!examRow) return null;
  const summary = mapSummary(examRow);
  const codes: ScenarioExamCodeDetail[] = codeResult.rows.map((raw) => {
    const row = raw as Row;
    return {
      id: string(row.id),
      examId: string(row.exam_id),
      codeHint: string(row.code_hint),
      candidateName: string(row.candidate_name),
      candidateUnit: string(row.candidate_unit),
      status: string(row.status) as ScenarioExamCodeDetail["status"],
      issuedAt: string(row.issued_at),
      redeemedAt: nullableString(row.redeemed_at),
      terminalAt: nullableString(row.terminal_at),
      moduleIds: rows(row.subjects).map((subject) => string(subject.moduleId) as ScenarioParametersModuleId),
      completedModules: number(row.completed_modules),
      subjects: rows(row.subjects).map((subject) => ({
        id: string(subject.id),
        moduleId: string(subject.moduleId) as ScenarioParametersModuleId,
        position: number(subject.position),
        status: string(subject.status) as ScenarioExamSubjectStatus,
        startedAt: nullableString(subject.startedAt),
        submittedAt: nullableString(subject.submittedAt),
      })),
    };
  });
  return {
    ...summary,
    description: string(examRow.description),
    codes,
  };
}

export async function listScenarioExamPoolCounts(): Promise<ScenarioExamPoolCount[]> {
  await requireAdmin();
  const result = await queryDatabase(
    `select module_id, count(*)::int as count
       from public.simulator_scenario_library_memberships
      where library_kind = 'exam' and archived_at is null
      group by module_id`,
  );
  const counts = new Map(result.rows.map((row) => [string(row.module_id), number(row.count)]));
  return SCENARIO_PARAMETERS_MODULES.map((module) => ({
    moduleId: module.moduleId,
    count: counts.get(module.moduleId) ?? 0,
  }));
}

/** Review reads only the assigned snapshots/results of the code in this exam. */
export async function getScenarioExamSubmissionReview(examIdValue: string, codeIdValue: string): Promise<ScenarioExamSubmissionReview | null> {
  await requireAdmin();
  let examId: string;
  let codeId: string;
  try {
    examId = validateScenarioExamUuid(examIdValue, "Mã kỳ thi");
    codeId = validateScenarioExamUuid(codeIdValue, "Mã thí sinh");
  } catch {
    return null;
  }
  const codeResult = await queryDatabase(
    `select c.id, c.exam_id, c.code_hint, c.candidate_name, c.candidate_unit,
            c.status as code_status, e.name as exam_name, s.id as session_id,
            s.status as session_status, s.started_at, s.deadline_at, s.submitted_at
       from public.scenario_exam_codes c
       join public.scenario_exams e on e.id = c.exam_id
       left join public.scenario_exam_sessions s on s.code_id = c.id
      where c.exam_id = $1 and c.id = $2`, [examId, codeId],
  );
  const code = codeResult.rows[0] as Row | undefined;
  if (!code) return null;
  const subjectResult = await queryDatabase(
    `select cs.id as subject_id, cs.module_id, cs.status, item.id as item_id,
            item.scenario_id, item.scenario_name, item.library_revision_number,
            item.started_at, item.submitted_at, item.definition_snapshot_json,
            item.result_json, item.result_summary_json, item.examiner_score, item.examiner_comment,
            item.reviewed_at, reviewer.full_name as reviewed_by_name
       from public.scenario_exam_code_subjects cs
       left join public.scenario_exam_session_items item
         on item.code_subject_id = cs.id and item.session_id = $2 and item.module_id = cs.module_id
       left join public.users reviewer on reviewer.id = item.reviewed_by
      where cs.code_id = $1 order by cs.position`, [codeId, nullableString(code.session_id)],
  );
  const subjects = subjectResult.rows.map((raw): ScenarioExamReviewSubject => {
    const row = raw as Row;
    const moduleId = string(row.module_id);
    if (!isScenarioParametersModuleId(moduleId)) throw new Error("Môn thi không được hỗ trợ.");
    const parsed = parseCandidateScenarioExamResult(row.result_json);
    const result = parsed && parsed.sessionItemId === row.item_id && parsed.moduleId === moduleId
      && parsed.scenarioId === row.scenario_id && parsed.revision === number(row.library_revision_number) ? parsed : null;
    const closed = row.status === "submitted" || row.status === "timed_out";
    const frozen = result && (moduleId === "dme-1119a" || moduleId === "dme-320" || moduleId === "dvor-220" || isJournalModule(moduleId))
      && row.submitted_at && closed
      ? readFrozenTechnicalSummary(row.result_summary_json, moduleId) : null;
    // A missing closed verdict is not permission to regrade with today's engine.
    const evidence = (moduleId === "vsat" || moduleId === "dme-320") && closed ? null : result?.payload ?? null;
    return { subjectId: string(row.subject_id), moduleId, status: string(row.status) as ScenarioExamReviewSubject["status"],
      itemId: nullableString(row.item_id), scenarioName: nullableString(row.scenario_name),
      revision: row.library_revision_number == null ? null : number(row.library_revision_number),
      startedAt: nullableString(row.started_at), submittedAt: nullableString(row.submitted_at),
      definition: row.definition_snapshot_json ? parseScenarioParameters(moduleId, row.definition_snapshot_json) : null,
      result, resultInvalid: row.result_json != null && result === null,
      examinerScore: row.examiner_score == null ? null : number(row.examiner_score), examinerComment: string(row.examiner_comment),
      reviewedAt: nullableString(row.reviewed_at), reviewedByName: nullableString(row.reviewed_by_name),
      technicalSummary: frozen ?? evaluateScenarioExamResult(moduleId, row.definition_snapshot_json, evidence) };
  });
  return { examId, examName: string(code.exam_name), codeId, codeHint: string(code.code_hint),
    candidateName: string(code.candidate_name), candidateUnit: string(code.candidate_unit),
    codeStatus: string(code.code_status) as ScenarioExamSubmissionReview["codeStatus"],
    sessionStatus: nullableString(code.session_status) as ScenarioExamSubmissionReview["sessionStatus"],
    startedAt: nullableString(code.started_at), deadlineAt: nullableString(code.deadline_at), submittedAt: nullableString(code.submitted_at), subjects };
}

export async function listCandidateOpenScenarioExams(): Promise<CandidateOpenScenarioExam[]> {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "student") throw new Error("Bạn cần đăng nhập tài khoản Thí sinh.");
  // Display upcoming exams too; redeemScenarioExamCodeAction independently
  // enforces the opening time before a code can be consumed.
  const result = await queryDatabase(
    `select e.id, e.name, e.opens_at, e.closes_at, e.duration_minutes,
            ${EXAM_AVAILABILITY_SQL} as availability
       from public.scenario_exams e
      where e.status = 'open'
        and (e.closes_at is null or e.closes_at > now())
      order by case when e.opens_at > now() then 1 else 0 end,
               e.opens_at nulls first, e.created_at desc, e.id`,
  );
  return result.rows.map((row) => ({
    id: string(row.id),
    name: string(row.name),
    opensAt: nullableString(row.opens_at),
    closesAt: nullableString(row.closes_at),
    durationMinutes: number(row.duration_minutes),
    availability: string(row.availability) as ScenarioExamAvailability,
  }));
}

export async function getCandidateScenarioExamSession(): Promise<CandidateScenarioExamSession | null> {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "student") throw new Error("Bạn cần đăng nhập tài khoản Thí sinh.");
  const token = await getScenarioExamSessionToken();
  if (!token) return null;
  const tokenHash = hashScenarioExamSessionToken(token);
  const authorized = await withDatabaseTransaction(async client => {
    const session = await lockOwnedScenarioExamSession(client, tokenHash, profile.id);
    if (!session) return false;
    await finalizeExpiredScenarioExamSession(client, session, profile.id);
    return true;
  });
  if (!authorized) return null;
  const result = await queryDatabase(
    `select s.id, c.exam_id, e.name as exam_name,
            c.candidate_name, c.candidate_unit, s.status, s.started_at,
            s.deadline_at, s.submitted_at,
            coalesce(jsonb_agg(jsonb_build_object(
              'id', cs.id,
              'moduleId', cs.module_id,
              'position', cs.position,
              'status', cs.status,
              'startedAt', cs.started_at,
              'submittedAt', cs.submitted_at,
              'sessionItemId', item.id,
              'scenarioName', item.scenario_name,
              'scenarioId', item.scenario_id,
              'revision', item.library_revision_number,
              'hasSavedResult', item.result_json is not null
            ) order by cs.position) filter (where cs.id is not null), '[]'::jsonb) as subjects
       from public.scenario_exam_sessions s
       join public.scenario_exam_codes c on c.id = s.code_id
       join public.scenario_exams e on e.id = c.exam_id
       left join public.scenario_exam_code_subjects cs on cs.code_id = c.id
       left join public.scenario_exam_session_items item on item.code_subject_id = cs.id and item.session_id = s.id
      where s.session_token_hash = $1 and s.candidate_user_id = $2
        and (c.redeem_user_id is null or c.redeem_user_id = s.candidate_user_id)
        and s.status <> 'revoked' and c.status <> 'revoked' and c.revoked_at is null
      group by s.id, c.exam_id, e.name, c.candidate_name, c.candidate_unit,
               s.status, s.started_at, s.deadline_at, s.submitted_at`,
    [tokenHash, profile.id],
  );
  const row = result.rows[0] as Row | undefined;
  if (!row) return null;
  const subjects: CandidateSessionSubject[] = rows(row.subjects).map((subject) => ({
    id: string(subject.id),
    moduleId: string(subject.moduleId) as ScenarioParametersModuleId,
    position: number(subject.position),
    status: string(subject.status) as CandidateSessionSubject["status"],
    startedAt: nullableString(subject.startedAt),
    submittedAt: nullableString(subject.submittedAt),
    sessionItemId: nullableString(subject.sessionItemId),
    scenarioName: nullableString(subject.scenarioName),
    scenarioId: nullableString(subject.scenarioId),
    revision: subject.revision == null ? null : number(subject.revision),
    hasSavedResult: subject.hasSavedResult === true,
  }));
  return {
    id: string(row.id),
    examId: string(row.exam_id),
    examName: string(row.exam_name),
    candidateName: string(row.candidate_name),
    candidateUnit: string(row.candidate_unit),
    status: string(row.status) as CandidateScenarioExamSession["status"],
    startedAt: string(row.started_at),
    deadlineAt: string(row.deadline_at),
    submittedAt: nullableString(row.submitted_at),
    subjects,
  };
}

/** Read the assigned snapshot through the code session, never through the live library. */
export async function getCandidateScenarioExamItem(itemIdValue: string): Promise<CandidateScenarioExamItem | null> {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "student") throw new Error("Bạn cần đăng nhập tài khoản Thí sinh.");
  let itemId: string;
  try {
    itemId = validateScenarioExamUuid(itemIdValue, "Mã bài thi");
  } catch {
    return null;
  }
  const token = await getScenarioExamSessionToken();
  if (!token) return null;
  const authorized = await withDatabaseTransaction(async client => {
    const session = await lockOwnedScenarioExamSession(client, hashScenarioExamSessionToken(token), profile.id);
    if (!session) return false;
    await finalizeExpiredScenarioExamSession(client, session, profile.id);
    return session.status === "in_progress";
  });
  if (!authorized) return null;
  const result = await queryDatabase(
    `select item.id, item.session_id, item.code_subject_id, item.module_id,
            item.scenario_id, item.scenario_name, item.library_revision_number,
            item.definition_snapshot_json, item.result_json, item.started_at, s.deadline_at,
            e.name as exam_name, c.candidate_name, c.candidate_unit
       from public.scenario_exam_session_items item
       join public.scenario_exam_sessions s on s.id = item.session_id
       join public.scenario_exam_codes c on c.id = s.code_id
       join public.scenario_exams e on e.id = c.exam_id
       join public.scenario_exam_code_subjects cs
         on cs.id = item.code_subject_id and cs.code_id = s.code_id and cs.module_id = item.module_id
      where s.session_token_hash = $1 and item.id = $2 and s.candidate_user_id = $3
        and (c.redeem_user_id is null or c.redeem_user_id = s.candidate_user_id) and c.revoked_at is null
        and s.status = 'in_progress' and s.deadline_at > now()
        and c.status = 'in_progress' and cs.status = 'in_progress' and item.status = 'in_progress'`,
    [hashScenarioExamSessionToken(token), itemId, profile.id],
  );
  const row = result.rows[0] as Row | undefined;
  if (!row) return null;
  const moduleId = string(row.module_id);
  if (!isScenarioParametersModuleId(moduleId)) return null;
  const definition = candidateDefinition(moduleId, row.definition_snapshot_json);
  if (!definition || definition.id !== string(row.scenario_id)) return null;
  const resume = isJournalModule(moduleId) && row.result_json != null;
  const draft = resume ? parseCandidateScenarioExamResult(row.result_json) : null;
  if (resume && (!draft || draft.moduleId !== moduleId || draft.sessionItemId !== itemId
    || draft.scenarioId !== definition.id || draft.revision !== number(row.library_revision_number))) return null;
  return {
    id: string(row.id),
    sessionId: string(row.session_id),
    subjectId: string(row.code_subject_id),
    moduleId,
    examName: string(row.exam_name),
    candidateName: string(row.candidate_name),
    candidateUnit: string(row.candidate_unit),
    scenarioName: string(row.scenario_name),
    startedAt: string(row.started_at),
    deadlineAt: string(row.deadline_at),
    revision: number(row.library_revision_number),
    definition,
    ...(draft && moduleId === "vhf" ? { vhfDraft: draft } : {}),
    ...(draft && moduleId === "vsat" ? { vsatDraft: draft } : {}),
  };
}

/** Project just the initial conditions and task. Never send the grading key to an exam client. */
function candidateDefinition(moduleId: ScenarioParametersModuleId, snapshot: unknown) {
  if (moduleId === "vsat") {
    const definition = parseScenarioParameters(moduleId, snapshot);
    return definition && vsatBrief(definition);
  }
  if (moduleId === "vhf") {
    const definition = parseScenarioParameters(moduleId, snapshot);
    return definition && scenarioBrief(definition);
  }
  return parseScenarioParameters(moduleId, snapshot);
}
