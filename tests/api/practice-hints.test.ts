// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/ai/practice-hints/route';

const deps = vi.hoisted(() => ({ profile: vi.fn(), pool: vi.fn() }));
vi.mock('@/lib/auth/profile', () => ({ getCurrentProfile: deps.profile }));
vi.mock('@/lib/db', () => ({ getDatabasePool: deps.pool }));

it.each([['POST', POST], ['GET', GET]] as const)('retires %s for old tabs without reading data or queuing work', async (method, handler: (request: Request) => Response) => {
  const request = new Request('https://lab.test/api/ai/practice-hints?jobId=old', { method });
  const response = await handler(request);
  expect(response.status).toBe(410);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(await response.json()).toMatchObject({ code: 'AI_PRACTICE_HINTS_RETIRED' });
  expect(deps.pool).not.toHaveBeenCalled();
  expect(deps.profile).not.toHaveBeenCalled();
});
