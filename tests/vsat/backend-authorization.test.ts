// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { createPracticeSubmission } from '@/lib/ai/feedback/jobs';

it('requires a publication and caller run ID equal to the practice idempotency key before opening a connection', async () => {
  const pool = new Pool();
  const connect = vi.spyOn(pool, 'connect').mockImplementation(() => { throw new Error('unexpected database access'); });
  const runId = crypto.randomUUID();
  const payload = { runId, scenarioId: 'exercise', events: [], now: 0 };
  const input = { moduleId: 'vsat' as const, scenarioId: 'exercise', libraryMembershipId: crypto.randomUUID(), payload };
  for (const data of [
    { ...input, libraryMembershipId: undefined },
    { ...input, payload: { ...payload, runId: crypto.randomUUID() } },
    { ...input, payload: { ...payload, scenarioId: 'unassigned' } },
    { ...input, payload: { ...payload, definition: {} } },
    { ...input, payload: { ...payload, score: 100 } },
    { ...input, payload: { ...payload, answer: { reasoning: 'not an exam' } } },
  ]) {
    await expect(createPracticeSubmission(pool, crypto.randomUUID(), runId, data)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  }
  expect(connect).not.toHaveBeenCalled();
  await pool.end();
});

it('does not silently strip extra keys before validating VSAT evidence at the real route', async () => {
  const actor = crypto.randomUUID();
  vi.doMock('@/lib/auth/profile', () => ({ getCurrentProfile: async () => ({ id: actor, role: 'student' }) }));
  const pool = new Pool();
  const connect = vi.spyOn(pool, 'connect').mockImplementation(() => { throw new Error('unexpected database access'); });
  vi.doMock('@/lib/db', () => ({ getDatabasePool: () => pool }));
  const { POST } = await import('@/app/api/ai/practice-submissions/route');
  const runId = crypto.randomUUID();
  const origin = process.env.CNS_PUBLIC_ORIGIN || 'http://localhost';
  const payload = { runId, scenarioId: 'exercise', events: [], now: 0, definition: {} };
  const input = { moduleId: 'vsat', scenarioId: 'exercise', libraryMembershipId: crypto.randomUUID(), payload };
  const response = await POST(new Request(`${origin}/api/ai/practice-submissions`, { method: 'POST',
    headers: { 'Idempotency-Key': runId, 'Content-Type': 'application/json', origin }, body: JSON.stringify(input) }));
  expect(response.status).toBe(400);
  expect(connect).not.toHaveBeenCalled();
  await pool.end();
});

it('replays against the locked native practice publication before inserting new evidence', async () => {
  const { samples, makePayload, solveSample } = await import('@/modules/operations/vsat/scenario');
  const actor = crypto.randomUUID();
  const runId = crypto.randomUUID();
  const def = samples[0];
  const membership = { id: crypto.randomUUID(), scenario_id: def.id, definition_json: def, revision_number: 3 };
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('from public.users')) return { rows: [{ id: actor, role: 'student' }] };
    if (sql.includes('daily')) return { rows: [{ daily: 0 }] };
    if (sql.includes('from public.simulator_scenario_library_memberships')) return { rows: [membership] };
    if (sql.startsWith('insert into public.practice_submissions')) return { rows: [{ id: 'receipt' }] };
    return { rows: [] };
  });
  const pool = { connect: async () => ({ query, release: vi.fn() }) } as unknown as Pool;
  const payload = makePayload(solveSample(def, runId));
  const input = { moduleId: 'vsat' as const, scenarioId: def.id, libraryMembershipId: membership.id, payload };
  const forged = { ...payload, events: payload.events.map(e => ({ ...e, accepted: false })) };
  await expect(createPracticeSubmission(pool, actor, runId, { ...input, payload: forged })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  expect(query.mock.calls.some(([sql]) => sql.startsWith('insert'))).toBe(false);
  await expect(createPracticeSubmission(pool, actor, runId, input)).resolves.toEqual({ submissionId: 'receipt' });
  expect(query).toHaveBeenCalledWith(expect.stringMatching(/library_kind='practice' and archived_at is null[\s\S]*for share/), ['vsat', def.id]);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('insert into public.practice_submissions'),
    [actor, 'vsat', def.id, membership.id, 3, def, undefined, payload, expect.any(String), runId]);
});

it('enforces the teacher rollout and source grant even if the caller already knows the membership UUID', async () => {
  const { samples, makePayload, solveSample } = await import('@/modules/operations/vsat/scenario');
  const actor = crypto.randomUUID();
  const runId = crypto.randomUUID();
  const def = samples[0];
  const membership = { id: crypto.randomUUID(), scenario_id: def.id, definition_json: def,
    scenario_parameters_id: crypto.randomUUID(), revision_number: 1 };
  let grant = false;
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('from public.users')) return { rows: [{ id: actor, role: 'teacher' }] };
    if (sql.includes('daily')) return { rows: [{ daily: 0 }] };
    if (sql.includes('from public.simulator_scenario_library_memberships')) return { rows: [membership] };
    if (sql.includes('from public.simulator_scenario_parameters')) return { rows: grant ? [{ id: membership.scenario_parameters_id }] : [] };
    if (sql.startsWith('insert into public.practice_submissions')) return { rows: [{ id: 'receipt' }] };
    return { rows: [] };
  });
  const pool = { connect: async () => ({ query, release: vi.fn() }) } as unknown as Pool;
  const input = { moduleId: 'vsat' as const, scenarioId: def.id, libraryMembershipId: membership.id, payload: makePayload(solveSample(def, runId)) };
  try {
    vi.stubEnv('CNS_TEACHER_SCENARIO_AUTHORING', '0');
    await expect(createPracticeSubmission(pool, actor, runId, input)).rejects.toMatchObject({ code: 'ACTOR_FORBIDDEN' });
    vi.stubEnv('CNS_TEACHER_SCENARIO_AUTHORING', '1');
    await expect(createPracticeSubmission(pool, actor, runId, input)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(query.mock.calls.some(([sql]) => sql.startsWith('insert'))).toBe(false);
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/created_by[\s\S]*permission\.permission = 'manage'/),
      [membership.scenario_parameters_id, 'vsat', actor]);
    grant = true;
    await expect(createPracticeSubmission(pool, actor, runId, input)).resolves.toEqual({ submissionId: 'receipt' });
  } finally { vi.unstubAllEnvs(); }
});
