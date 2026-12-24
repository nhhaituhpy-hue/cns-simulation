import { getDatabasePool } from '@/lib/db';
import { sweepExpiredScenarioExamSessions } from './expiration';

declare global {
  var cnsExamExpiryTimer: NodeJS.Timeout | undefined;
}

/** One sweep per Node process. PostgreSQL skips rows locked by another replica. */
export function startExamExpiry() {
  if (globalThis.cnsExamExpiryTimer) return;
  const schedule = () => {
    globalThis.cnsExamExpiryTimer = setTimeout(async () => {
      try {
        await sweepExpiredScenarioExamSessions(getDatabasePool(), 25);
      } catch {
        console.error('Scenario exam expiry sweep failed.');
      } finally {
        schedule();
      }
    }, 3000);
    globalThis.cnsExamExpiryTimer.unref();
  };
  schedule();
}
