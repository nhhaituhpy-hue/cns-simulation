import { expect, it } from 'vitest';
import { getScenarioCapabilities, previewNativeDefinition } from '@/lib/ai/scenario-generation/capabilities';
import { parameterAdapterFor } from '@/lib/ai/scenario-generation/parameters';
import { authoringAdapterFor } from '@/lib/ai/scenario-authoring/forms/registry';
import { trainingLoginFor } from '@/lib/simulator-training-accounts';
import { createDefaultDvor1150aScenarioDefinition } from '@/lib/dvor1150a/scenario';

it('does not select a retired generation adapter or default PMDT credentials for VSAT', () => {
  expect(() => getScenarioCapabilities('vsat')).toThrow();
  expect(() => authoringAdapterFor('vsat')).toThrow();
  expect(() => parameterAdapterFor('vsat')).toThrow();
  expect(() => previewNativeDefinition('vsat', createDefaultDvor1150aScenarioDefinition())).toThrow();
  expect(trainingLoginFor('vsat', 'login')).toEqual({ kind: 'unsupported-account' });
});
