import { expect, it } from 'vitest';
import { getScenarioCapabilities, previewNativeDefinition } from '@/lib/ai/scenario-generation/capabilities';
import { parameterAdapterFor } from '@/lib/ai/scenario-generation/parameters';
import { authoringAdapterFor } from '@/lib/ai/scenario-authoring/forms/registry';
import { trainingLoginFor } from '@/lib/simulator-training-accounts';
import { createDefaultDvor1150aScenarioDefinition } from '@/lib/dvor1150a/scenario';

it('does not select a retired generation adapter or default PMDT credentials for VHF', () => {
  expect(() => getScenarioCapabilities('vhf')).toThrow();
  expect(() => authoringAdapterFor('vhf')).toThrow();
  expect(() => parameterAdapterFor('vhf')).toThrow();
  expect(() => previewNativeDefinition('vhf', createDefaultDvor1150aScenarioDefinition())).toThrow();
  expect(trainingLoginFor('vhf', 'login')).toEqual({ kind: 'unsupported-account' });
});
