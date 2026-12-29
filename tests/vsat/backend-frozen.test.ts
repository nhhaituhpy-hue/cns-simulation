// @vitest-environment node
import { expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import { samples, startScenario, solveSample, makePayload } from '@/modules/operations/vsat/scenario';
import { readAttemptFeedback } from '@/lib/ai/feedback/jobs';
import { freezeActivePmdtDrafts } from '@/lib/scenario-exams/frozen-technical-summary';

const def = samples[0];
const id = crypto.randomUUID();
const student = crypto.randomUUID();
const frozen = { status: 'SOLVED', solved: true, score: 100, blockers: [],
  checks: [{ id: 'frozen', label: 'Tuyến', labelEn: 'Link', passed: true, detail: 'Link' }] };

it('uses only the locked server verdict after release; rejects unrelated owners and runs', async () => {
  const row = { module_id: 'vsat', owner_role: 'student', candidate_user_id: student, redeem_user_id: student,
    item_status: 'submitted', session_status: 'in_progress', code_status: 'in_progress', is_active: true,
    definition_json: def, payload_json: makePayload(startScenario(def, id)), result_summary_json: frozen, run_id: id };
  const query = vi.fn(async (sql: string, params?: string[]) => {
    if (sql.includes('from public.users')) return { rows: [{ id: params?.[0], role: 'student' }] };
    if (sql.includes('from public.scenario_exam_session_items')) return { rows: [row] };
    return { rows: [] };
  });
  const pool = { connect: async () => ({ query, release: vi.fn() }) } as unknown as Pool;
  const read = (actor = student) => readAttemptFeedback(pool, actor, { examItemId: id });
  await expect(read(crypto.randomUUID())).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await expect(read()).resolves.toEqual({ status: 'withheld' });
  row.session_status = row.code_status = 'submitted';
  await expect(read()).resolves.toMatchObject({ status: 'completed', feedback: { score: 100, checks: frozen.checks } });
  row.payload_json.runId = crypto.randomUUID();
  await expect(read()).resolves.toEqual({ status: 'failed' });
  row.payload_json.runId = id;
  row.payload_json.scenarioId = 'unrelated';
  await expect(read()).resolves.toEqual({ status: 'failed' });
  row.payload_json.scenarioId = def.id;
  row.result_summary_json.score = 500;
  await expect(read()).resolves.toEqual({ status: 'failed' });
});

it('includes VSAT in the session submit and expiry sweep, freezing the last valid draft', async () => {
  const result = { version: 1, sessionItemId: id, moduleId: 'vsat', scenarioId: def.id, revision: 3,
    capturedAt: new Date().toISOString(), payload: makePayload(solveSample(def, id)) };
  const row = { id, module_id: 'vsat', scenario_id: def.id, library_revision_number: 3, definition_snapshot_json: def, result_json: result };
  const query = vi.fn(async (sql: string) => ({ rows: sql.includes("'vsat'") ? [row] : [] }));
  await freezeActivePmdtDrafts({ query } as unknown as PoolClient, 'session');
  expect(query).toHaveBeenCalledWith(expect.stringContaining('order by id for update'), ['session']);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('set result_summary_json'),
    [id, expect.objectContaining({ solved: true, score: 100 })]);
});
