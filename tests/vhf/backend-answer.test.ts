// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { saveScenarioExamItemAction, submitScenarioExamItemAction } from '@/lib/scenario-exams/actions';
import { samples, makePayload, startScenario } from '@/modules/operations/vhf/scenario';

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
  const def = samples[2];
  const id = crypto.randomUUID();
  const answer = { reasoning: 'current' };
  const prior = { version: 1, sessionItemId: id, moduleId: 'vhf', scenarioId: def.id, revision: 1,
    capturedAt: new Date().toISOString(), payload: { ...makePayload(startScenario(def, id)), answer } };
  const row = { id, status: 'in_progress', subject_status: 'in_progress', module_id: 'vhf', scenario_id: def.id,
    library_revision_number: 1, result_json: prior, definition_snapshot_json: def };
  const next = { ...prior, payload: { ...prior.payload, now: 10, answer: { reasoning: 'edited' } } };
  query.mockReset().mockResolvedValue({ rows: [row] });
  expect(await action(id, next, { reasoning: 'stale' })).toMatchObject({ ok: false, message: expect.stringContaining('VHF draft changed') });
  expect(query).toHaveBeenCalledTimes(1);
  expect(await action(id, next, answer)).toMatchObject({ ok: true });
  expect(query).toHaveBeenCalledWith(expect.stringContaining('set result_json'), [id, next, expect.any(Object)]);
});
