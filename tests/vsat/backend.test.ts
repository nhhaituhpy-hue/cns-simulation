import { expect, it } from 'vitest';
import { getScenarioParametersModule, SCENARIO_PARAMETERS_MODULES } from '@/lib/scenario-parameters';
import { validateIssueScenarioExamCodeInput } from '@/lib/scenario-exams/validation';

it('registers VSAT TST once alongside VHF and the legacy modules in the exam code validator', () => {
  expect(getScenarioParametersModule('vsat')).toMatchObject({ label: 'VSAT TST', schemaVersion: 1 });
  const moduleIds = SCENARIO_PARAMETERS_MODULES.map(item => item.moduleId);
  const input = { examId: crypto.randomUUID(), candidateName: 'Test', candidateUnit: 'TST', moduleIds };
  expect(validateIssueScenarioExamCodeInput(input).moduleIds).toHaveLength(8);
  expect(() => validateIssueScenarioExamCodeInput({ ...input, moduleIds: ['vsat', 'vsat'] })).toThrow();
});

it('binds the exact VSAT result envelope to the issued run and rejects client scores and injected answers', async () => {
  const { parseCandidateScenarioExamResult: parse } = await import('@/lib/scenario-exams/results');
  const runId = crypto.randomUUID();
  const payload = { runId, scenarioId: 'exercise', events: [], now: 0 };
  const result = { version: 1, sessionItemId: runId, scenarioId: payload.scenarioId, moduleId: 'vsat', revision: 1, capturedAt: new Date().toISOString(), payload };
  expect(parse(result)).toEqual(result);
  for (const extra of [{ runId: crypto.randomUUID() }, { scenarioId: 'foreign' }, { score: 100 }, { answer: { score: 'test' } }, { events: [{ command: { pin: 'test' } }] }, { now: -1 }]) {
    expect(parse({ ...result, payload: { ...payload, ...extra } })).toBeNull();
  }
});

it('accepts native Request JSON and PostgreSQL JSONB, not a candidate brief or a VHF scenario', async () => {
  const { samples, scenarioBrief } = await import('@/modules/operations/vsat/scenario');
  const { parseScenarioParameters: parse } = await import('@/lib/scenario-parameters');
  const { mapRowToStoredScenarioParameters, storedScenarioParametersToRow } = await import('@/lib/scenario-parameters-storage');
  const { types } = await import('pg');
  for (const definition of [samples[0], samples[2]]) {
    const request = new Request('http://localhost/api/scenario-parameters', { method: 'POST', body: JSON.stringify({ definition }) });
    expect(parse('vsat', (await request.json()).definition)).toEqual(definition);
    const row = storedScenarioParametersToRow({ moduleId: 'vsat', definition, createdBy: crypto.randomUUID() });
    const json = types.getTypeParser(3802, 'text')(JSON.stringify(definition));
    expect(mapRowToStoredScenarioParameters({ ...row, id: crypto.randomUUID(), definition_json: json, created_at: row.updated_at }).definition).toEqual(definition);
    expect(parse('vsat', scenarioBrief(definition))).toBeNull();
    expect(parse('vhf', definition)).toBeNull();
  }
});
