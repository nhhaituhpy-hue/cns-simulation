import { afterEach, expect, it, vi } from 'vitest';
import { GET, POST, PUT } from '@/app/api/simulator-config/[simulatorId]/route';
import { loadSimulatorConfig, initializeSimulatorConfig, applySimulatorConfig } from '@/lib/simulator-config/client';
import { getDefaultDme1119aConfig } from '@/lib/simulator-config/dme-1119a';
const repo = vi.hoisted(() => ({ query: vi.fn(), transaction: vi.fn() }));
vi.mock('@/lib/auth/profile', () => ({ getCurrentProfile: async () => ({id:'signed-in-B'}) }));
vi.mock('@/lib/db', () => ({ queryDatabase: repo.query, withDatabaseTransaction: repo.transaction }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
it('refuses stale DME tab reads, initialization and explicit saves before accessing a different account', async () => {
  const handlers = { GET, POST, PUT };
  const simulatorId = 'dme-1119a';
  vi.stubGlobal('fetch', async (url:string, init:RequestInit) => handlers[init.method as keyof typeof handlers](new Request('http://localhost'+url, init), {params:Promise.resolve({simulatorId})}));
  await expect(loadSimulatorConfig(simulatorId, 'tab-A')).rejects.toMatchObject({status:409});
  await expect(initializeSimulatorConfig(simulatorId, 'tab-A')).rejects.toMatchObject({status:409});
  await expect(applySimulatorConfig({simulatorId, config:getDefaultDme1119aConfig(), expectedRevision:2, expectedOwner:'tab-A'})).rejects.toMatchObject({status:409});
  expect(repo.query).not.toHaveBeenCalled(); expect(repo.transaction).not.toHaveBeenCalled();
});
