// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/profile", () => ({ getCurrentProfile: vi.fn(async () => ({ id: "11111111-1111-4111-8111-111111111111", role: "admin", mustChangePassword: false })) }));
import { createDefaultDvor1150aScenarioDefinition } from "@/lib/dvor1150a/scenario";
import { fixture as evidenceFixture } from "../ai/step-assessment-fixtures";
const actorId = "11111111-1111-4111-8111-111111111111";
const studentId = "22222222-2222-4222-8222-222222222222";
const testUrl = process.env.SCENARIO_EXAM_TEST_DATABASE_URL;
describe.skipIf(!testUrl)("frozen automatic feedback in isolated PostgreSQL", () => {
  const name = `cns_feedback_test_${randomUUID().replaceAll("-", "")}`;
  let control: Client | undefined; let pool: Pool; let created = false;
  const historical: { id: string; key: string; scenarioId: string; status: string; job: unknown }[] = [];
  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (!/^(postgres|postgresql):$/.test(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.pathname !== "/cns_scenario_exams_test" || url.search || url.hash) throw new Error("Explicit isolated loopback endpoint required");
    control = new Client({ connectionString: url.href }); await control.connect();
    expect((await control.query("select current_database() name")).rows[0].name).toBe("cns_scenario_exams_test");
    await control.query(`create database "${name}"`); created = true; url.pathname = `/${name}`;
    pool = new Pool({ connectionString: url.href, max: 6 });
    for (const file of (await readdir(resolve("database/migrations"))).filter(f => /^\d+_.*\.sql$/.test(f)).sort()) {
      if (file.startsWith("0020_")) {
        const { definition, membership } = await published("practice", evidenceFixture().rubric);
        for (const status of ["queued", "running", "failed", "completed"]) {
          const key = randomUUID();
          // Pre-cutover client without a membership pin; preserve the canonical hash.
          const input = { moduleId: "dvor-1150a", payload: null, scenarioId: definition.id };
          const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
          const { id } = (await pool.query(`insert into public.practice_submissions
            (actor_id,module_id,scenario_id,library_membership_id,library_revision_number,definition_json,assessment_rubric_json,input_hash,idempotency_key)
            values($1,$2,$3,$4,1,$5,$6,$7,$8) returning id`, [studentId, input.moduleId, definition.id, membership.id, definition, membership.assessment_rubric_json, hash, key])).rows[0];
          const { rows } = await pool.query(`update public.ai_attempt_feedback_jobs set status=$2,feedback_json=$3
            where practice_submission_id=$1 returning *`, [id, status, { sourceMode: "ai-assisted", summary: "Historical result" }]);
          expect(rows).toHaveLength(1);
          historical.push({ id, key, status, scenarioId: definition.id, job: rows[0] });
        }
        await pool.query("update public.simulator_scenario_library_memberships set archived_at=now() where id=$1", [membership.id]);
      }
      await pool.query(await readFile(resolve("database/migrations", file), "utf8"));
      if (file.startsWith("0001_")) for (const [id, role] of [[actorId, "admin"], [studentId, "student"]]) await pool.query(`insert into public.users(id,username,email,password_hash,full_name,work_unit,role,must_change_password) values($1,$2,$3,'non-login-fixture','Test','Lab',$2,false)`, [id, role, `${role}@attech.com.vn`]);
    }
  }, 30000);
  afterAll(async () => { await pool?.end(); if (created) await control?.query(`drop database "${name}"`); await control?.end(); });
  const rubric = { version: 1, moduleId: "dvor-1150a", steps: [], parameterRelevance: [], citations: [] };
  async function published(kind = "practice", assessmentRubric: unknown = rubric) {
    const definition = { ...createDefaultDvor1150aScenarioDefinition(), id: `fixture-${randomUUID()}` };
    const source = (await pool.query(`insert into public.simulator_scenario_parameters(module_id,scenario_id,name,description,difficulty,schema_version,definition_json,assessment_rubric_json,created_by) values('dvor-1150a',$1,$2,'','basic',1,$3,$4,$5) returning *`, [definition.id, definition.name, definition, assessmentRubric, actorId])).rows[0];
    const membership = (await pool.query(`insert into public.simulator_scenario_library_memberships(module_id,scenario_parameters_id,library_kind,revision_number,scenario_id,name,description,difficulty,schema_version,definition_json,published_by,sort_order) values('dvor-1150a',$1,$2,1,$3,$4,'','basic',1,$5,$6,(select coalesce(max(sort_order),0)+1 from public.simulator_scenario_library_memberships where library_kind=$2)) returning *`, [source.id, kind, definition.id, definition.name, definition, actorId])).rows[0];
    return { definition, source, membership };
  }
  it("replays pre-migration submissions and preserves historical reports and unfinished jobs unchanged", async () => {
    const { createPracticeSubmission, readAttemptFeedback } = await import("@/lib/ai/feedback/jobs");
    expect(historical).toHaveLength(4);
    for (const { id, key, status, scenarioId, job } of historical) {
      const input = { moduleId: "dvor-1150a" as const, scenarioId, payload: null };
      expect(await createPracticeSubmission(pool, studentId, key, input)).toEqual({ submissionId: id });
      await expect(createPracticeSubmission(pool, studentId, key, { ...input, payload: {} })).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
      const target = { practiceSubmissionId: id };
      await expect(readAttemptFeedback(pool, actorId, target)).rejects.toMatchObject({ code: "NOT_FOUND" });
      const result = await readAttemptFeedback(pool, studentId, target);
      if (status === "completed") expect(result).toEqual({ status, feedback: { sourceMode: "ai-assisted", summary: "Historical result" } });
      else expect(result).toMatchObject({ status: "completed", feedback: { sourceMode: "deterministic-only", scenarioId } });
      expect((await pool.query("select * from public.ai_attempt_feedback_jobs where practice_submission_id=$1", [id])).rows).toEqual([job]);
      await expect(pool.query("update public.ai_attempt_feedback_jobs set payload_json='{}' where practice_submission_id=$1", [id])).rejects.toMatchObject({ code: "23514" });
    }
  });
  it("acknowledges practice HTTP retries and returns immediate technical feedback without leaking client prose", async () => {
    const previous = globalThis.cnsSimulatorDatabasePool;
    globalThis.cnsSimulatorDatabasePool = pool;
    try {
      const { POST } = await import("@/app/api/ai/practice-submissions/route");
      const { GET } = await import("@/app/api/ai/attempt-feedback/route");
      const { definition, membership } = await published("practice", null);
      const key = randomUUID();
      const origin = process.env.CNS_PUBLIC_ORIGIN || "https://labs.cnsvn.com";
      const body = JSON.stringify({ moduleId: "dvor-1150a", scenarioId: definition.id, libraryMembershipId: membership.id,
        payload: { visitedViewIds: ["monitor"], password: "drop", summary: "FORGED", explanations: [{ text: "FORGED" }] } });
      const post = () => POST(new Request(`${origin}/api/ai/practice-submissions`, {
        method: "POST", headers: { origin, "content-type": "application/json", "Idempotency-Key": key }, body,
      }));
      const response = await post();
      expect(response.status).toBe(202);
      const receipt = await response.json();
      expect(receipt).toEqual({ submissionId: expect.any(String) });
      expect(await (await post()).json()).toEqual(receipt);
      const result = await GET(new Request(`${origin}/api/ai/attempt-feedback?practiceSubmissionId=${receipt.submissionId}`));
      expect(result.status).toBe(200);
      expect(result.headers.get("cache-control")).toBe("private, no-store");
      const data = await result.json();
      expect(data).toMatchObject({ status: "completed", feedback: { sourceMode: "deterministic-only", scenarioId: definition.id } });
      expect(JSON.stringify(data)).not.toContain("FORGED");
      const { rows } = await pool.query(`select s.payload_json,j.id from public.practice_submissions s
        left join public.ai_attempt_feedback_jobs j on j.practice_submission_id=s.id where s.id=$1`, [receipt.submissionId]);
      expect(rows).toHaveLength(1);
      expect(rows[0].payload_json).not.toHaveProperty("password");
      expect(rows[0].id).toBeNull();
    } finally { globalThis.cnsSimulatorDatabasePool = previous; }
  });
  it("rejects a submission from an older published membership rather than grading against a newer answer", async () => {
    const { createPracticeSubmission } = await import("@/lib/ai/feedback/jobs");
    const fixture = await published();
    await expect(createPracticeSubmission(pool, actorId, randomUUID(), {
      moduleId: "dvor-1150a", scenarioId: fixture.source.id, payload: {}, libraryMembershipId: randomUUID(),
    } as never)).rejects.toMatchObject({ code: "PUBLICATION_CHANGED" });
    const result = await createPracticeSubmission(pool, actorId, randomUUID(), {
      moduleId: "dvor-1150a", scenarioId: fixture.source.id, payload: {}, libraryMembershipId: fixture.membership.id,
    } as never);
    const row = (await pool.query("select library_membership_id from public.practice_submissions where id=$1", [result.submissionId])).rows[0];
    expect(row.library_membership_id).toBe(fixture.membership.id);
  });
  async function examFixture(assessmentRubric: unknown = rubric) {
    const { membership, definition } = await published("exam", assessmentRubric);
    const exam = (await pool.query("insert into public.scenario_exams(name,duration_minutes,created_by) values('Test exam',60,$1) returning id", [actorId])).rows[0];
    const code = (await pool.query("insert into public.scenario_exam_codes(exam_id,code_hash,code_hint,candidate_name,candidate_unit,status,redeem_user_id,created_by) values($1,$2,'TEST','Test candidate','Lab','in_progress',$3,$4) returning id", [exam.id, randomUUID().replaceAll('-','').repeat(2), studentId, actorId])).rows[0];
    const subject = (await pool.query("insert into public.scenario_exam_code_subjects(code_id,module_id,position,status) values($1,'dvor-1150a',1,'in_progress') returning id", [code.id])).rows[0];
    const session = (await pool.query("insert into public.scenario_exam_sessions(code_id,candidate_user_id,session_token_hash,deadline_at) values($1,$2,$3,now()+interval '1 hour') returning id", [code.id, studentId, randomUUID().replaceAll('-','').repeat(2)])).rows[0];
    const item = (await pool.query("insert into public.scenario_exam_session_items(session_id,code_subject_id,module_id,library_membership_id,library_revision_number,scenario_id,scenario_name,definition_snapshot_json,engine_version,evaluator_version) values($1,$2,'dvor-1150a',$3,1,$4,$5,$6,'test','test') returning *", [session.id, subject.id, membership.id, definition.id, definition.name, definition])).rows[0];
    return { item, session, code, membership, definition };
  }
  async function legacyFixture(moduleCode = "vor", nativeAdsb = false) {
    const subjectId = randomUUID(), paperId = randomUUID(), scenarioId = `legacy-${randomUUID()}`;
    await pool.query("insert into public.exam_modules(code,name) values($1,'Legacy device') on conflict do nothing", [moduleCode]);
    await pool.query("insert into public.exam_subjects(id,code,name) values($1,$2,'Test subject')", [subjectId, subjectId.replaceAll('-','').toUpperCase()]);
    await pool.query("insert into public.exam_subject_modules(subject_id,module_code,module_name) values($1,$2,'Test device')", [subjectId, moduleCode]);
    if (moduleCode === "ads-b") await pool.query(`insert into public.scenarios(id,title,description,difficulty,sites_json,target_sensor_id,target_login_user,expected_actions_json,created_at)
      values($1,'Frozen ADS-B','Test only','easy','[]','test','maintenance','[]','2026-01-01')`, [scenarioId]);
    else await pool.query(`insert into public.${moduleCode === "vor" ? "vor" : "dme"}_scenarios(id,title,description,difficulty,prompt) values($1,'Frozen legacy','Test only','easy','Old prompt')`, [scenarioId]);
    if (nativeAdsb) {
      const { DEFAULT_SCENARIOS } = await import("@/stores/default-scenarios");
      const native = DEFAULT_SCENARIOS[0];
      await pool.query(`update public.scenarios set sites_json=$2,target_sensor_id=$3,target_login_user=$4,expected_actions_json=$5,
        hardware_fault_json=$6,event_log_json=$7 where id=$1`, [scenarioId, JSON.stringify(native.sites), native.targetSensorId, native.targetLoginUser,
        JSON.stringify(native.expectedActions), native.hardwareFault ? JSON.stringify(native.hardwareFault) : null, native.eventLog ? JSON.stringify(native.eventLog) : null]);
    }
    const set = (await pool.query("select public.save_exam_set($1,null,'Test set','',$2,true) id", [actorId, JSON.stringify([{ subjectId, papers: [{ id: paperId, paperNumber: 1, title: "Test paper", scenarios: [{ moduleCode, scenarioId, position: 1 }] }] }])])).rows[0].id;
    const examId = (await pool.query("insert into public.exams(name,exam_date,location,decision_basis,exam_set_id,status,created_by) values('Test exam',current_date,'ha_noi','Test only',$1,'open',$2) returning id", [set, actorId])).rows[0].id;
    const client = await pool.connect();
    let candidateId: string;
    try {
      await client.query("begin"); await client.query("select set_config('app.actor_user_id',$1,true)", [actorId]);
      candidateId = (await client.query("select public.save_exam_candidate(null,$1,'Test candidate','Lab','student@attech.com.vn',$2) id", [examId, JSON.stringify([{ subjectId, examPaperId: paperId }])])).rows[0].id;
      await client.query("commit");
    } finally { client.release(); }
    const assignmentId = (await pool.query("select id from public.exam_candidate_subjects where candidate_id=$1", [candidateId!])).rows[0].id;
    return { scenarioId, assignmentId, examId };
  }
  it("legacy RPC submit preserves frozen input without a job, rolls back atomically and never uses edited source", async () => {
    const fixture = await legacyFixture();
    const started = (await pool.query("select public.start_exam_attempt($1,$2) result", [studentId, fixture.assignmentId])).rows[0].result;
    const item = (await pool.query("select * from public.exam_attempt_items where attempt_id=$1", [started.id])).rows[0];
    await expect(pool.query("update public.vor_scenarios set prompt='New answer' where id=$1", [fixture.scenarioId])).rejects.toThrow("không thể sửa");
    const payload = { moduleCode: "vor", events: [], answer: {}, startedAt: "2026-01-01", submittedAt: "2026-01-01" };
    const client = await pool.connect();
    try {
      await client.query("begin"); await client.query("select public.complete_exam_attempt_item($1,$2,null,$3)", [studentId, item.id, payload]);
      expect((await client.query("select id from public.ai_attempt_feedback_jobs where legacy_attempt_item_id=$1", [item.id])).rows).toHaveLength(0);
      await client.query("rollback");
    } finally { client.release(); }
    expect((await pool.query("select status,result_json from public.exam_attempt_items where id=$1", [item.id])).rows[0]).toEqual({ status: item.status, result_json: item.result_json });
    for (let retry = 0; retry < 2; retry++) await pool.query("select public.complete_exam_attempt_item($1,$2,null,$3)", [studentId, item.id, payload]);
    expect((await pool.query("select * from public.ai_attempt_feedback_jobs where legacy_attempt_item_id=$1", [item.id])).rows).toHaveLength(0);
    const saved = (await pool.query("select * from public.exam_attempt_items where id=$1", [item.id])).rows[0];
    expect(saved.definition_snapshot_json.prompt).toBe("Old prompt");
    expect(saved.assessment_rubric_snapshot_json).toBeNull();
    expect(saved.result_json).toMatchObject(payload);
    const admin = await pool.connect();
    try {
      await admin.query("begin");
      await admin.query("select set_config('app.actor_user_id',$1,true)", [actorId]);
      await expect(admin.query("update public.exam_attempt_items set result_json='{}' where id=$1", [item.id])).rejects.toMatchObject({ code: "23514" });
    } finally { await admin.query("rollback"); admin.release(); }
  });
  it("releases legacy feedback only after full attempt and denies revoked or reassigned owners", async () => {
    const repo = await import("@/lib/ai/feedback/jobs");
    const fixture = await legacyFixture();
    const started = (await pool.query("select public.start_exam_attempt($1,$2) result", [studentId, fixture.assignmentId])).rows[0].result;
    const item = (await pool.query("select id from public.exam_attempt_items where attempt_id=$1", [started.id])).rows[0];
    await pool.query("select public.complete_exam_attempt_item($1,$2,null,$3)", [studentId, item.id, { moduleCode: "vor", events: [], answer: {}, startedAt: "2026-01-01", submittedAt: "2026-01-01" }]);
    const target = { legacyAttemptItemId: item.id };
    expect(await repo.readAttemptFeedback(pool, studentId, target)).toEqual({ status: "withheld" });
    const result = await repo.readAttemptFeedback(pool, actorId, target);
    expect(result).toMatchObject({ status: "completed", feedback: { whatToAchieve: ["Old prompt"], sourceMode: "deterministic-only" } });
    await pool.query("select public.complete_exam_attempt($1,$2)", [studentId, started.id]);
    expect(await repo.readAttemptFeedback(pool, studentId, target)).toEqual(result);
    try {
      await pool.query("update public.users set email='reassigned@attech.com.vn' where id=$1", [studentId]);
      for (const id of [studentId, actorId]) await expect(repo.readAttemptFeedback(pool, id, target)).rejects.toMatchObject({ code: "NOT_FOUND" });
    } finally { await pool.query("update public.users set email='student@attech.com.vn' where id=$1", [studentId]); }
    const client = await pool.connect();
    try {
      await client.query("begin"); await client.query("select set_config('app.actor_user_id',$1,true)", [actorId]);
      await client.query("update public.exam_attempts set revoked_at=now() where id=$1", [started.id]); await client.query("commit");
    } finally { client.release(); }
    for (const id of [studentId, actorId]) await expect(repo.readAttemptFeedback(pool, id, target)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("processes legacy VOR/DME frozen evidence without inventing native criteria or scores", async () => {
    for (const moduleCode of ["vor", "dme"]) {
      const fixture = await legacyFixture(moduleCode);
      const attempt = (await pool.query("select public.start_exam_attempt($1,$2) result", [studentId, fixture.assignmentId])).rows[0].result;
      const item = (await pool.query("select id from public.exam_attempt_items where attempt_id=$1", [attempt.id])).rows[0];
      await pool.query("select public.complete_exam_attempt_item($1,$2,null,$3)", [studentId, item.id, { moduleCode, events: [], answer: {}, startedAt: "2026-01-01", submittedAt: "2026-01-01" }]);
      const { readAttemptFeedback } = await import("@/lib/ai/feedback/jobs");
      const result = await readAttemptFeedback(pool, actorId, { legacyAttemptItemId: item.id });
      expect(result).toMatchObject({ status: "completed", feedback: { scenarioId: fixture.scenarioId, status: "UNVERIFIED", solved: null, sourceMode: "deterministic-only", references: [] } });
      expect(result.feedback?.stepAssessment).toBeUndefined();
      expect((await pool.query("select official_score from public.exam_candidate_subjects where id=$1", [fixture.assignmentId])).rows[0].official_score).toBeNull();
    }
  });
  it("freezes only a definition-matched legacy ADS-B rubric, never the latest changed answer", async () => {
    const { DEFAULT_SCENARIOS } = await import("@/stores/default-scenarios");
    const { parseAdsbScenarioDefinition } = await import("@/modules/devices/adsb/scenario-parameters");
    for (const matched of [true, false]) {
      const fixture = await legacyFixture("ads-b");
      const existing = (await pool.query("select * from public.scenarios where id=$1", [fixture.scenarioId])).rows[0];
      // Legacy source is already locked by the applied paper: use its exact shape.
      const definition = { schemaVersion: 1, id: fixture.scenarioId, name: existing.title, description: existing.description,
        difficulty: "basic", sites: JSON.parse(existing.sites_json), targetSensorId: existing.target_sensor_id,
        targetLoginUser: existing.target_login_user, expectedActions: JSON.parse(existing.expected_actions_json) };
      const snapshotRubric = { ...rubric, moduleId: "ads-b" };
      const source = (await pool.query(`insert into public.simulator_scenario_parameters(module_id,scenario_id,name,description,difficulty,schema_version,definition_json,assessment_rubric_json,created_by)
        values('ads-b',$1,$2,'','basic',1,$3,$4,$5) returning id`, [fixture.scenarioId, existing.title, matched ? definition : { ...definition, description: "newer canonical" }, snapshotRubric, actorId])).rows[0];
      const attempt = (await pool.query("select public.start_exam_attempt($1,$2) result", [studentId, fixture.assignmentId])).rows[0].result;
      const item = (await pool.query("select * from public.exam_attempt_items where attempt_id=$1", [attempt.id])).rows[0];
      expect(item.assessment_rubric_snapshot_json).toEqual(matched ? snapshotRubric : null);
      await pool.query("update public.simulator_scenario_parameters set definition_json=$2,assessment_rubric_json=$3 where id=$1", [source.id, parseAdsbScenarioDefinition(DEFAULT_SCENARIOS[0]), { ...snapshotRubric, citations: [{ changed: true }] }]);
      await pool.query("select public.complete_exam_attempt_item($1,$2,null,$3)", [studentId, item.id, { moduleCode: "ads-b", selectedActions: [], allActions: [], diagnosedComponentIds: [], inspectedComponentIds: [] }]);
      const saved = (await pool.query("select * from public.exam_attempt_items where id=$1", [item.id])).rows[0];
      expect(saved.definition_snapshot_json).toEqual(definition);
      expect(saved.assessment_rubric_snapshot_json).toEqual(matched ? snapshotRubric : null);
      // Missing/invalid legacy native data must fail closed, never borrow defaults.
      const { readAttemptFeedback } = await import("@/lib/ai/feedback/jobs");
      expect(await readAttemptFeedback(pool, actorId, { legacyAttemptItemId: item.id })).toEqual({ status: "failed" });
    }
  });
  it("executes native ADS-B and code-based feedback end to end from frozen submissions without provider", async () => {
    const { readAttemptFeedback } = await import("@/lib/ai/feedback/jobs");
    const fixture = await legacyFixture("ads-b", true);
    const attempt = (await pool.query("select public.start_exam_attempt($1,$2) result", [studentId, fixture.assignmentId])).rows[0].result;
    const item = (await pool.query("select id from public.exam_attempt_items where attempt_id=$1", [attempt.id])).rows[0];
    await pool.query("select public.complete_exam_attempt_item($1,$2,null,$3)", [studentId, item.id, { moduleCode: "ads-b", selectedActions: [], allActions: [], diagnosedComponentIds: [], inspectedComponentIds: [] }]);
    expect(await readAttemptFeedback(pool, actorId, { legacyAttemptItemId: item.id })).toMatchObject({ status: "completed", feedback: { moduleId: "ads-b", scenarioId: fixture.scenarioId, sourceMode: "deterministic-only" } });
    const evidence = evidenceFixture();
    const code = await examFixture(evidence.rubric);
    await pool.query("update public.scenario_exam_session_items set status='submitted',submitted_at=now(),result_json=$2 where id=$1", [code.item.id, { payload: evidence.payload }]);
    expect(await readAttemptFeedback(pool, actorId, { examItemId: code.item.id })).toMatchObject({ status: "completed", feedback: { moduleId: "dvor-1150a", scenarioId: code.definition.id, sourceMode: "deterministic-only", stepAssessment: { correct: 4, totalRequiredSteps: 6 } } });
  });
  it("freezes exam rubric at begin without enqueue on submit or timeout", async () => {
    for (const status of ["submitted", "timed_out"]) {
      const { item, definition, membership } = await examFixture();
      expect(item.assessment_rubric_snapshot_json).toEqual(rubric);
      await pool.query("update public.simulator_scenario_library_memberships set archived_at=now() where id=$1", [membership.id]);
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query("update public.scenario_exam_session_items set status=$2,submitted_at=now(),result_json=$3 where id=$1", [item.id, status, { payload: { visitedViewIds: ["monitor"] } }]);
        expect((await client.query("select * from public.ai_attempt_feedback_jobs where exam_item_id=$1", [item.id])).rows).toHaveLength(0);
        await client.query("rollback");
      } finally { client.release(); }
      expect((await pool.query("select status,result_json from public.scenario_exam_session_items where id=$1", [item.id])).rows[0]).toEqual({ status: item.status, result_json: item.result_json });
      await pool.query("update public.scenario_exam_session_items set status=$2,submitted_at=now() where id=$1", [item.id, status]);
      await pool.query("update public.scenario_exam_session_items set status=$2 where id=$1", [item.id, status]);
      expect((await pool.query("select * from public.ai_attempt_feedback_jobs where exam_item_id=$1", [item.id])).rows).toHaveLength(0);
      const saved = (await pool.query("select * from public.scenario_exam_session_items where id=$1", [item.id])).rows[0];
      expect(saved.definition_snapshot_json).toEqual(definition);
      expect(saved.assessment_rubric_snapshot_json).toEqual(rubric);
      await expect(pool.query("update public.scenario_exam_session_items set result_json='{}' where id=$1", [item.id])).rejects.toMatchObject({ code: "23514" });
    }
  });
  it("authorizes reads against current ownership and withholds answers until the whole session ends", async () => {
    const repo = await import("@/lib/ai/feedback/jobs");
    const { item, session, code } = await examFixture();
    await pool.query("update public.scenario_exam_session_items set status='submitted',submitted_at=now() where id=$1", [item.id]);
    await pool.query(`insert into public.ai_attempt_feedback_jobs(exam_item_id,module_id,definition_json,status,feedback_json)
      select id,module_id,definition_snapshot_json,'completed',$2 from public.scenario_exam_session_items where id=$1`, [item.id, { summary: "SECRET ANSWER" }]);
    const target = { examItemId: item.id };
    expect(await repo.readAttemptFeedback(pool, studentId, target)).toEqual({ status: "withheld" });
    expect(await repo.readAttemptFeedback(pool, actorId, target)).toEqual({ status: "completed", feedback: { summary: "SECRET ANSWER" } });
    await pool.query("update public.scenario_exam_sessions set status='submitted',submitted_at=now(),terminal_reason='submitted' where id=$1", [session.id]);
    await pool.query("update public.scenario_exam_codes set status='submitted' where id=$1", [code.id]);
    expect(await repo.readAttemptFeedback(pool, studentId, target)).toEqual({ status: "completed", feedback: { summary: "SECRET ANSWER" } });
    await pool.query("update public.scenario_exam_codes set status='revoked' where id=$1", [code.id]);
    for (const id of [studentId, actorId]) await expect(repo.readAttemptFeedback(pool, id, target)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("requires the current active practice owner even for a retry", async () => {
    const { createPracticeSubmission, readAttemptFeedback } = await import("@/lib/ai/feedback/jobs");
    const { definition } = await published();
    const key = randomUUID();
    const submit = () => createPracticeSubmission(pool, studentId, key, { moduleId: "dvor-1150a", scenarioId: definition.id, payload: {} });
    const { submissionId } = await submit();
    const target = { practiceSubmissionId: submissionId };
    await expect(readAttemptFeedback(pool, actorId, target)).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const [active, reset] of [[false, false], [true, true]]) {
      try {
        await pool.query("update public.users set is_active=$2,must_change_password=$3 where id=$1", [studentId, active, reset]);
        await expect(readAttemptFeedback(pool, studentId, target)).rejects.toMatchObject({ code: "ACTOR_FORBIDDEN" });
        await expect(submit()).rejects.toMatchObject({ code: "ACTOR_FORBIDDEN" });
      } finally { await pool.query("update public.users set is_active=true,must_change_password=false where id=$1", [studentId]); }
    }
  });
  it("accepts consecutive submissions without jobs, serializes the daily quota and permits exact retries", async () => {
    const { createPracticeSubmission } = await import("@/lib/ai/feedback/jobs");
    const user = randomUUID();
    await pool.query(`insert into public.users(id,username,email,password_hash,full_name,work_unit,role,must_change_password) values($1,$2,$3,'non-login-fixture','Quota','Lab','student',false)`, [user, user, `${user}@attech.com.vn`]);
    const { definition } = await published();
    const input = { moduleId: "dvor-1150a" as const, scenarioId: definition.id, payload: {} };
    const submit = (key = randomUUID()) => createPracticeSubmission(pool, user, key, input);
    const key = randomUUID();
    const first = await submit(key);
    for (let count = 1; count < 49; count++) await submit();
    const concurrent = await Promise.allSettled([submit(), submit()]);
    expect(concurrent.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(concurrent.filter(r => r.status === "rejected")).toMatchObject([{ reason: { code: "DAILY_QUOTA" } }]);
    expect(await submit(key)).toEqual(first);
    expect((await pool.query(`select count(*)::int submissions, count(j.id)::int jobs from public.practice_submissions s
      left join public.ai_attempt_feedback_jobs j on j.practice_submission_id=s.id where s.actor_id=$1`, [user])).rows[0]).toEqual({ submissions: 50, jobs: 0 });
  });
  it("stores one immutable practice snapshot for concurrent exact retries and reads it after archival", async () => {
    const { createPracticeSubmission, readAttemptFeedback } = await import("@/lib/ai/feedback/jobs");
    const evidence = evidenceFixture();
    const { definition, membership, source } = await published("practice", evidence.rubric);
    const input = { moduleId: "dvor-1150a" as const, scenarioId: definition.id, libraryMembershipId: membership.id, payload: evidence.payload };
    const key = randomUUID();
    const submit = () => createPracticeSubmission(pool, studentId, key, input);
    const [first, retry] = await Promise.all([submit(), submit()]);
    expect(retry).toEqual(first);
    expect(first).toEqual({ submissionId: expect.any(String) });
    const saved = (await pool.query("select * from public.practice_submissions where idempotency_key=$1", [key])).rows;
    expect(saved).toHaveLength(1);
    expect(saved[0].assessment_rubric_json).toEqual(evidence.rubric);
    expect(saved[0].definition_json).toEqual(definition);
    await expect(pool.query("update public.practice_submissions set payload_json='{}' where id=$1", [first.submissionId])).rejects.toMatchObject({ code: "23514" });
    await pool.query("update public.simulator_scenario_parameters set definition_json=$2 where id=$1", [source.id, { ...definition, name: "later" }]);
    await pool.query("update public.simulator_scenario_library_memberships set archived_at=now() where id=$1", [membership.id]);
    expect(await submit()).toEqual(first);
    await expect(createPracticeSubmission(pool, studentId, key, { ...input, payload: { altered: true } })).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(createPracticeSubmission(pool, studentId, randomUUID(), input)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const read = () => readAttemptFeedback(pool, studentId, { practiceSubmissionId: first.submissionId });
    const result = await read();
    expect(result).toMatchObject({ status: "completed", feedback: { scenarioName: definition.name, sourceMode: "deterministic-only", stepAssessment: { correct: 4, totalRequiredSteps: 6 } } });
    expect(result.feedback?.explanations).toBeUndefined();
    expect(await read()).toEqual(result);
    expect((await pool.query("select id from public.ai_attempt_feedback_jobs where practice_submission_id=$1", [first.submissionId])).rows).toHaveLength(0);
  });
  it("the shipped publication route versions definitions and freezes assignment rubric across republish", async () => {
    const previous = globalThis.cnsSimulatorDatabasePool; globalThis.cnsSimulatorDatabasePool = pool;
    try {
      const { PUT } = await import("@/app/api/scenario-libraries/route");
      const { source, definition } = await published();
      const revision = (await pool.query("select revision from public.simulator_scenario_library_revisions where module_id='dvor-1150a' and library_kind='practice'")).rows[0].revision;
      const publish = (expectedRevision: number) => PUT(new Request("https://labs.cnsvn.com/api/scenario-libraries", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ moduleId: "dvor-1150a", libraryKind: "practice", scenarioIds: [source.id], expectedRevision }) }));
      expect((await publish(revision)).status).toBe(200);
      const first = (await pool.query("select * from public.simulator_review_scenario_assignments where scenario_parameters_id=$1", [source.id])).rows[0];
      expect(first.definition_snapshot_json).toEqual(definition); expect(first.assessment_rubric_snapshot_json).toEqual(rubric);
      const updated = { ...definition, description: "Republished definition" };
      await pool.query("update public.simulator_scenario_parameters set definition_json=$2 where id=$1", [source.id, updated]);
      expect((await pool.query("select definition_snapshot_json from public.simulator_review_scenario_assignments where id=$1", [first.id])).rows[0].definition_snapshot_json).toEqual(definition);
      expect((await publish(revision + 1)).status).toBe(200);
      const second = (await pool.query("select * from public.simulator_review_scenario_assignments where scenario_parameters_id=$1", [source.id])).rows[0];
      expect(second.definition_snapshot_json).toEqual(updated); expect(second.assessment_rubric_snapshot_json).toBeNull();
      const memberships = (await pool.query("select revision_number,definition_json,assessment_rubric_json from public.simulator_scenario_library_memberships where scenario_parameters_id=$1 order by revision_number", [source.id])).rows;
      expect(memberships.map(m => m.revision_number)).toEqual([1, 2, 3]);
      expect(memberships[1].assessment_rubric_json).toEqual(rubric); expect(memberships[2].assessment_rubric_json).toBeNull();
    } finally { globalThis.cnsSimulatorDatabasePool = previous; }
  });
  it("does not allow a published exam snapshot to be relabelled as practice", async () => {
    const { membership } = await published("exam");
    await expect(pool.query("update public.simulator_scenario_library_memberships set library_kind='practice' where id=$1", [membership.id])).rejects.toMatchObject({ code: "23514" });
    await expect(pool.query("update public.simulator_scenario_library_memberships set scenario_id='other-id' where id=$1", [membership.id])).rejects.toMatchObject({ code: "23514" });
  });
  it("freezes rubric on publication and invalidates only mutable source edits", async () => {
    const { source, membership, definition } = await published();
    expect(membership.assessment_rubric_json).toEqual(rubric);
    await pool.query("update public.simulator_scenario_parameters set definition_json=$2 where id=$1", [source.id, { ...definition, description: "changed after publication" }]);
    expect((await pool.query("select assessment_rubric_json from public.simulator_scenario_parameters where id=$1", [source.id])).rows[0].assessment_rubric_json).toBeNull();
    expect((await pool.query("select assessment_rubric_json from public.simulator_scenario_library_memberships where id=$1", [membership.id])).rows[0].assessment_rubric_json).toEqual(rubric);
    await expect(pool.query("update public.simulator_scenario_library_memberships set assessment_rubric_json=null where id=$1", [membership.id])).rejects.toMatchObject({ code: "23514" });
  });
});
