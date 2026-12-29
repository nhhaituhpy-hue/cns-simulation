// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { samples, makePayload, startScenario } from '@/modules/operations/vhf/scenario';
import { transition } from '@/modules/operations/vhf/engine';
import { evaluateScenarioExamResult } from '@/lib/scenario-exams/evaluation';
import { analyzeAttemptEvidence } from '@/lib/ai/feedback/attempt-feedback';
import { createPracticeSubmission } from '@/lib/ai/feedback/jobs';
import { isJournalDraftContinuation } from '@/lib/scenario-exams/journal-draft';

const append = (saved: unknown, payload: Record<string, unknown>, base?: unknown) =>
  isJournalDraftContinuation(saved, payload, base, 'vhf', 1);

const definition = samples[2];
const runId = crypto.randomUUID();
const empty = { runId, scenarioId: definition.id, events: [], now: 0 };

it('does not trust a successful claim or turn a pending attempt into an unverified one', () => {
  expect(evaluateScenarioExamResult('vhf', definition, empty)).toMatchObject({ status: 'IN_PROGRESS', score: 0 });
  for (const invalid of [{ ...empty, score: 100 }, { ...empty, solved: true }, { ...empty, scenarioId: 'another' }]) {
    expect(evaluateScenarioExamResult('vhf', definition, invalid)).toMatchObject({ status: 'UNVERIFIED', solved: null });
  }
});

it('requires the published membership and the same UUID run as the idempotency key before acquiring a connection', async () => {
  const pool = new Pool();
  const connect = vi.spyOn(pool, 'connect').mockImplementation(() => { throw new Error('unexpected database access'); });
  const input = { moduleId: 'vhf' as const, scenarioId: definition.id, payload: empty };
  for (const data of [input, { ...input, libraryMembershipId: crypto.randomUUID(), payload: { ...empty, runId: crypto.randomUUID() } }]) {
    await expect(createPracticeSubmission(pool, crypto.randomUUID(), runId, data)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  }
  expect(connect).not.toHaveBeenCalled();
  await pool.end();
});

it('grades native commands against the assigned definition for both exams and bilingual practice feedback', () => {
  const state = transition(startScenario(definition, runId), { type: 'set', source: 'front', key: 'rssiThreshold', value: 10 });
  const payload = makePayload(state);
  const result = evaluateScenarioExamResult('vhf', definition, { ...payload, answer: { reasoning: 'RSSI' } });
  expect(result).toMatchObject({ status: 'SOLVED', solved: true, score: 100 });
  const feedback = analyzeAttemptEvidence('vhf', definition, payload);
  expect(feedback).toMatchObject({ status: 'SOLVED', score: 100, sourceMode: 'deterministic-only', checks: result.checks });
  expect(result.checks[0].labelEn).toBeTruthy();
  for (const extra of [{ accepted: false }, { runId: crypto.randomUUID() }, { scenarioId: 'wrong' }, { seq: 2 }, { after: 42 }]) {
    expect(evaluateScenarioExamResult('vhf', definition, { ...payload, events: [{ ...state.events[0], ...extra }] }).status).toBe('UNVERIFIED');
  }
});

it('rejects stale, shortened or rewritten VHF drafts while allowing append-only progression across JSONB key reordering', () => {
  const first = transition(startScenario(definition, runId), { type: 'set', source: 'front', key: 'rssiThreshold', value: 10 });
  const next = transition(first, { type: 'main', source: 'front', unit: 'rx' });
  const draft = { version: 1, sessionItemId: runId, moduleId: 'vhf', scenarioId: definition.id, revision: 1,
    capturedAt: new Date().toISOString(), payload: makePayload(first) };
  expect(append(draft, empty)).toBe(false);
  expect(append({ ...draft, payload: { ...draft.payload, now: 4 } }, makePayload(next))).toBe(false);
  const altered = transition(startScenario(definition, runId), { type: 'set', source: 'front', key: 'rssiThreshold', value: 8 });
  expect(append(draft, makePayload(altered))).toBe(false);
  expect(append({ ...draft, payload: { ...draft.payload, events: first.events.map(e => Object.fromEntries(Object.entries(e).reverse())) } }, makePayload(next))).toBe(true);
});

it('honours the frozen technical assessment for released exam feedback, not an incompatible new evaluator', () => {
  const frozen = { status: 'SOLVED' as const, solved: true, score: 100, blockers: [],
    checks: [{ id: 'recorded', label: 'Thu', labelEn: 'RX', passed: true, detail: 'RX' }] };
  const report = analyzeAttemptEvidence('vhf', definition, empty, null, frozen);
  expect(report).toMatchObject({ solved: true, score: 100, checks: frozen.checks });
  expect(analyzeAttemptEvidence('vhf', definition, { ...empty, technicalSummary: frozen })).toMatchObject({ solved: null });
});

it('requires the last acknowledged answer for VHF edits, even if the clock or journal advances', () => {
  const answer = { reasoning: 'server' };
  const draft = { version: 1, sessionItemId: runId, moduleId: 'vhf', scenarioId: definition.id, revision: 1,
    capturedAt: new Date().toISOString(), payload: { ...empty, answer } };
  const stale = { ...empty, now: 10, answer: { reasoning: 'old' } };
  expect(append(draft, stale)).toBe(false);
  expect(append(draft, { ...empty, now: 20 })).toBe(false);
  expect(append(draft, stale, stale.answer)).toBe(false);
  const more = makePayload(transition(startScenario(definition, runId), { type: 'main', source: 'front', unit: 'rx' }));
  expect(append(draft, { ...more, answer: stale.answer }, stale.answer)).toBe(false);
  expect(append(draft, { ...empty, now: 10, answer })).toBe(true);
  expect(append(draft, { ...empty, answer: { reasoning: '' } }, answer)).toBe(true);
  expect(append(null, stale)).toBe(true);
});
