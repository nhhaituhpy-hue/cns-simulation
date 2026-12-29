// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { saveScenarioExamItemAction, submitScenarioExamItemAction } from '@/lib/scenario-exams/actions';
import { samples, makePayload, startScenario, solveSample } from '@/modules/operations/vsat/scenario';

const query = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/profile', () => ({ getCurrentProfile: async () => ({ id: 'candidate', role: 'student' }) }));
vi.mock('@/lib/scenario-exams/session', () => ({ getScenarioExamSessionToken: async () => 'session', hashScenarioExamSessionToken: () => 'hash' }));
vi.mock('@/lib/scenario-exams/expiration', () => ({
  lockOwnedScenarioExamSession: async () => ({ id: 'session', status: 'in_progress', code_status: 'in_progress', deadline_at: Date.now() + 60000 }),
  finalizeExpiredScenarioExamSession: async () => false,
}));
vi.mock('@/lib/db', () => ({ withDatabaseTransaction: (run: (client: { query: typeof query }) => Promise<unknown>) => run({ query }) }));

it.each([
  ['save', saveScenarioExamItemAction],
  ['submit', submitScenarioExamItemAction],
] as const)('checks edits against the locked answer on %s', async (_, action) => {
  const def = samples[0];
  const id = crypto.randomUUID();
  const answer = { reasoning: 'current' };
  const prior = { version: 1, sessionItemId: id, moduleId: 'vsat', scenarioId: def.id, revision: 1,
    capturedAt: new Date().toISOString(), payload: { ...makePayload(startScenario(def, id)), answer } };
  const row = { id, status: 'in_progress', subject_status: 'in_progress', module_id: 'vsat', scenario_id: def.id,
    library_revision_number: 1, result_json: prior, definition_snapshot_json: def };
  const next = { ...prior, payload: { ...prior.payload, now: 10, answer: { reasoning: 'edited' } } };
  query.mockReset().mockResolvedValue({ rows: [row] });
  expect(await action(id, next, { reasoning: 'stale' })).toMatchObject({ ok: false, message: expect.stringContaining('VSAT draft changed') });
  expect(query).toHaveBeenCalledTimes(1);
  const solved = makePayload(solveSample(def, id));
  const forged = { ...solved, events: solved.events.map(e => ({ ...e, accepted: false })), answer };
  expect(await action(id, { ...prior, payload: forged }, answer)).toMatchObject({ ok: false });
  expect(query.mock.calls.every(([sql]) => !sql.startsWith('update'))).toBe(true);
  expect(await action(id, next, answer)).toMatchObject({ ok: true });
  expect(query).toHaveBeenCalledWith(expect.stringContaining('set result_json'), [id, next, expect.any(Object)]);
});

it('rejects the stale valid prefix, a rewind, and cross-revision replacement; accepts reordered JSONB', async () => {
  const def = samples[0];
  const id = crypto.randomUUID();
  const solved = makePayload(solveSample(def, id));
  const draft = { version: 1, sessionItemId: id, moduleId: 'vsat', scenarioId: def.id, revision: 3,
    capturedAt: new Date().toISOString(), payload: solved };
  const row = { id, status: 'in_progress', subject_status: 'in_progress', module_id: 'vsat', scenario_id: def.id,
    library_revision_number: 3, result_json: draft, definition_snapshot_json: def };
  query.mockReset().mockResolvedValue({ rows: [row] });
  const empty = makePayload(startScenario(def, id));
  expect((await saveScenarioExamItemAction(id, { ...draft, payload: empty })).ok).toBe(false);
  expect((await saveScenarioExamItemAction(id, { ...draft, revision: 1 })).ok).toBe(false);
  query.mockResolvedValueOnce({ rows: [{ ...row, result_json: { ...draft, revision: 1 } }] });
  expect((await saveScenarioExamItemAction(id, draft)).ok).toBe(false);
  query.mockResolvedValueOnce({ rows: [{ ...row, result_json: { ...draft, payload: { ...empty, now: 1 } } }] });
  expect((await saveScenarioExamItemAction(id, { ...draft, payload: { ...solved, now: 5 } })).ok).toBe(false);
  const reordered = solved.events.map(e => Object.fromEntries(Object.entries(e).reverse()));
  expect((await saveScenarioExamItemAction(id, { ...draft, payload: { ...solved, events: reordered } })).ok).toBe(true);
  expect(query).toHaveBeenCalledWith(expect.stringContaining('set result_json'), [id, draft, expect.objectContaining({ score: 100, solved: true })]);
});
