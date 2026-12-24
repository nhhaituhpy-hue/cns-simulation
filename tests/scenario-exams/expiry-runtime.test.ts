// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { register } from '@/instrumentation';

const { sweep, pool } = vi.hoisted(() => ({ sweep: vi.fn(), pool: {} }));
vi.mock('@/lib/db', () => ({ getDatabasePool: () => pool }));
vi.mock('@/lib/scenario-exams/expiration', () => ({ sweepExpiredScenarioExamSessions: sweep }));
vi.mock('@/sentry.server.config', () => ({}));
vi.mock('@/sentry.edge.config', () => ({}));
vi.mock('@sentry/nextjs', () => ({ captureRequestError: vi.fn() }));

afterEach(() => {
  clearTimeout(globalThis.cnsExamExpiryTimer);
  globalThis.cnsExamExpiryTimer = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it('keeps expiring abandoned exams in the web process, without overlapping sweeps or a worker', async () => {
  vi.useFakeTimers();
  vi.stubEnv('DATABASE_URL', 'postgresql://unused.invalid/mock');
  vi.stubEnv('NEXT_RUNTIME', 'edge');
  await register();
  vi.stubEnv('NEXT_RUNTIME', 'nodejs');
  vi.stubEnv('NEXT_PHASE', 'phase-production-build');
  await register();
  vi.stubEnv('NEXT_PHASE', '');
  vi.stubEnv('DATABASE_URL', '');
  await register();
  await vi.advanceTimersByTimeAsync(9000);
  expect(sweep).not.toHaveBeenCalled();
  vi.stubEnv('DATABASE_URL', 'postgresql://unused.invalid/mock');
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  let finish!: () => void;
  sweep.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }))
    .mockRejectedValueOnce(new Error('private diagnostic')).mockResolvedValue(0);
  await register();
  await register();
  await vi.advanceTimersByTimeAsync(9000);
  expect(sweep).toHaveBeenCalledExactlyOnceWith(pool, 25);
  finish();
  await vi.advanceTimersByTimeAsync(6000);
  expect(sweep).toHaveBeenCalledTimes(3);
  expect(error).toHaveBeenCalledExactlyOnceWith('Scenario exam expiry sweep failed.');
});
