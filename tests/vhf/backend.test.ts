import { readFileSync, existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { getScenarioParametersModule, SCENARIO_PARAMETERS_MODULES } from '@/lib/scenario-parameters';
import { validateIssueScenarioExamCodeInput } from '@/lib/scenario-exams/validation';
import { parseCandidateScenarioExamResult } from '@/lib/scenario-exams/results';
import { readFrozenTechnicalSummary } from '@/lib/scenario-exams/frozen-technical-summary';
import { parseScenarioParameters } from '@/lib/scenario-parameters';
import { samples, scenarioBrief } from '@/modules/operations/vhf/scenario';
import { mapRowToStoredScenarioParameters, storedScenarioParametersToRow } from '@/lib/scenario-parameters-storage';
import { types } from 'pg';

it('allows VHF alongside all six existing modules in one code, without duplicates', () => {
  expect(getScenarioParametersModule('vhf')).toMatchObject({ label: 'VHF Jotron TR7750', schemaVersion: 1 });
  const moduleIds = SCENARIO_PARAMETERS_MODULES.filter(m => m.moduleId !== 'vsat').map(item => item.moduleId);
  const input = { examId: crypto.randomUUID(), candidateName: 'Test', candidateUnit: 'TST', moduleIds };
  expect(validateIssueScenarioExamCodeInput(input).moduleIds).toHaveLength(7);
  expect(() => validateIssueScenarioExamCodeInput({ ...input, moduleIds: ['vhf', 'vhf'] })).toThrow();
});

it('expands all five database allowlists, with empty libraries and no publication or legacy row edits', () => {
  const path = 'database/migrations/0021_vhf_scenario_parameters.sql';
  expect(existsSync(path)).toBe(true);
  const sql = readFileSync(path, 'utf8');
  for (const table of ['simulator_review_scenario_assignments', 'simulator_scenario_library_memberships',
    'simulator_scenario_library_revisions', 'scenario_exam_code_subjects', 'scenario_exam_session_items']) {
    const statement = sql.split(';').find(s => s.includes(`add constraint ${table}_module_valid`));
    expect(statement).toContain(`alter table public.${table}`);
    for (const { moduleId } of SCENARIO_PARAMETERS_MODULES.filter(m => m.moduleId !== 'vsat')) expect(statement).toContain(`'${moduleId}'`);
  }
  for (const kind of ['practice', 'exam']) expect(sql).toContain(`('vhf', '${kind}', 0)`);
  expect(sql).not.toMatch(/\b(update|delete|truncate)\b|insert into (?!public\.simulator_scenario_library_revisions)/i);
});

it('round-trips a native source through the shared database mapping and rejects a brief as a rubric', () => {
  const definition = samples[2];
  const row = storedScenarioParametersToRow({ moduleId: 'vhf', definition, createdBy: crypto.randomUUID() });
  expect(mapRowToStoredScenarioParameters({ ...row, id: crypto.randomUUID(), created_at: row.updated_at }).definition).toEqual(definition);
  expect(parseScenarioParameters('vhf', scenarioBrief(definition))).toBeNull();
  expect(parseScenarioParameters('ads-b', definition)).toBeNull();
});

it('bounds examination evidence to the assigned item and refuses extra answers, PINs and claimed scores', () => {
  const runId = crypto.randomUUID();
  const payload = { runId, scenarioId: 'exercise', events: [], now: 0 };
  const result = { version: 1, sessionItemId: runId, scenarioId: payload.scenarioId, moduleId: 'vhf', revision: 1, capturedAt: new Date().toISOString(), payload };
  expect(parseCandidateScenarioExamResult(result)).toEqual(result);
  for (const extra of [{ runId: crypto.randomUUID() }, { scenarioId: 'foreign' }, { score: 100 }, { answer: { pin: 'test' } }, { events: [{ command: { pin: 'test' } }] }]) {
    expect(parseCandidateScenarioExamResult({ ...result, payload: { ...payload, ...extra } })).toBeNull();
  }
});

it('keeps only validated bilingual checks and the technical score from the frozen server row', () => {
  const summary = { status: 'IN_PROGRESS', solved: false, score: 50, blockers: [],
    checks: [{ id: '1', label: 'Nguồn', labelEn: 'Power', passed: true, detail: 'Power' }] };
  expect(readFrozenTechnicalSummary({ ...summary, other: 'discard' })).toEqual(summary);
  expect(readFrozenTechnicalSummary({ ...summary, score: 101 })).not.toHaveProperty('score');
});

it('accepts the actual pg JSONB decoder output for a published VHF snapshot and its event envelope', () => {
  const decode = types.getTypeParser(3802, 'text');
  const def = samples[2];
  expect(parseScenarioParameters('vhf', decode(JSON.stringify(def)))).toEqual(def);
});

it('accepts the platform Request JSON parser used by the authoring API', async () => {
  const request = new Request('http://localhost/api/scenario-parameters', { method: 'POST', body: JSON.stringify({ definition: samples[2] }) });
  const body = await request.json();
  expect(parseScenarioParameters('vhf', body.definition)).toEqual(samples[2]);
});
