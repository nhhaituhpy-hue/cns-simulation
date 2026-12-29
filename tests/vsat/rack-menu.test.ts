import { expect, it } from 'vitest';
import { adjust, digitSteps } from '@/modules/operations/vsat/rack-menu';
import type { Param } from '@/modules/operations/vsat/engine';

it('edits a CDM frequency by cursor place, respecting resolution and stops', () => {
  const p: Param = {
    unit: 'cdm',
    key: 'txFreq',
    label: 'Tx',
    vi: 'Phát',
    group: 'Tx',
    page: 120,
    default: 1200,
    min: 950,
    max: 2250,
    step: 0.0001,
    fidelity: 'manual-backed',
  };
  expect(digitSteps(p)).toEqual([0.0001, 0.001, 0.01, 0.1, 1, 10, 100, 1000]);
  expect(adjust(p, 1200, 1, 4)).toBe(1201);
  expect(adjust(p, 1200.0001, -1, 0)).toBe(1200);
  expect(adjust(p, 950, -1, 1)).toBe(950);
  expect(adjust(p, 2249, 1, 3)).toBe(2249.1);
});

it('cycles discrete modulation and switches without crossing into numeric editing', () => {
  const p: Param = {
    unit: 'cdm',
    key: 'modulation',
    label: 'Mod',
    vi: 'Điều chế',
    group: 'Tx',
    page: 118,
    default: 'QPSK',
    options: ['QPSK', '8PSK'],
    fidelity: 'training-model',
  };
  expect(adjust(p, 'QPSK', -1, 0)).toBe('8PSK');
  expect(adjust({ ...p, options: [13, 18] }, 13, 1, 0)).toBe(18);
  expect(adjust({ ...p, options: undefined, default: true }, true, 1, 0)).toBe(false);
});

import { cdmTree, vfdRows } from '@/modules/operations/vsat/rack-menu';
import { params } from '@/modules/operations/vsat/engine';

it('presents CDM-570AL 2 x 24 SELECT and reaches every TST modem setting from Config', () => {
  expect(vfdRows(cdmTree, 1).map((row) => row.join(' '))).toEqual([
    'SELECT: Config Monitor',
    'Test Info Save/Load Util',
  ]);
  const config = cdmTree.children?.[0];
  expect(config?.label).toBe('Config');
  function walk(node: typeof cdmTree): string[] {
    const labels = vfdRows(node, 0).map((row) => row.join(' '));
    expect(
      labels.every((line) => line.length <= 24),
      node.label,
    ).toBe(true);
    return node.key ? [node.key] : (node.children?.flatMap(walk) ?? []);
  }
  const keys = walk(config!);
  expect(keys).toEqual(expect.arrayContaining(params.filter((p) => p.unit === 'cdm').map((p) => p.key)));
  expect(keys).toEqual(expect.arrayContaining(['mute', 'gain', 'lnbPower', 'lnbVoltage']));
  for (const k of keys) expect(params.find((p) => p.key === k)?.trainer).toBe(false);
  walk(cdmTree);
});
