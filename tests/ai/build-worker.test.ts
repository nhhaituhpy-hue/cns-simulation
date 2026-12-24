// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('ships the supervised web process without a worker entry, stage or service config', () => {
  const dockerfile = readFileSync('Dockerfile', 'utf8');
  expect(dockerfile.trim().endsWith('FROM runner AS web')).toBe(true);
  expect(dockerfile).toContain('CMD ["node", "server.js"]');
  expect(dockerfile).not.toMatch(/ai-worker|ai:worker/);
  expect(Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).scripts)).not.toContain('ai:worker:start');
  expect(readFileSync('.env.example', 'utf8')).not.toContain('CNS_AI_');
  for (const path of ['src/ai-worker/entry.ts', 'src/ai-worker/document-child.ts', 'scripts/build-ai-worker.mjs']) {
    expect(existsSync(path)).toBe(false);
  }
});
