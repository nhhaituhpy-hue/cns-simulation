import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('adds VSAT to the native module constraints without publishing, editing old rows or enabling AI', () => {
  const path = 'database/migrations/0022_vsat_scenario_parameters.sql';
  expect(existsSync(path)).toBe(true);
  const sql = readFileSync(path, 'utf8');
  for (const table of ['simulator_review_scenario_assignments', 'simulator_scenario_library_memberships',
    'simulator_scenario_library_revisions', 'scenario_exam_code_subjects', 'scenario_exam_session_items']) {
    const statement = sql.split(';').find(s => s.includes(`add constraint ${table}_module_valid`));
    expect(statement).toContain(`alter table public.${table}`);
    for (const id of ['dvor-1150','dvor-1150a','dme-1119a','dvor-220','dme-320','ads-b','vhf','vsat']) {
      expect(statement).toContain(`'${id}'`);
    }
  }
  for (const kind of ['practice', 'exam']) expect(sql).toContain(`('vsat', '${kind}', 0)`);
  expect(sql).not.toMatch(/\b(update|delete|truncate)\b|insert into (?!public\.simulator_scenario_library_revisions)|public\.ai_/i);
});
