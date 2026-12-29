import { describe, expect, it } from 'vitest';
import {
  bootMs,
  catalog,
  initial,
  lpodMuteState,
  snapshot,
  transition,
  validValue,
  type State,
} from '@/modules/operations/vsat/engine';

import {
  gradeScenario,
  makePayload,
  parseVsatScenarioDefinition,
  replayScenario,
  samples,
  solveSample,
  startScenario,
  type VsatScenarioDefinition,
} from '@/modules/operations/vsat/scenario';

describe('LPOD Config | Amplifier (MN-LPOD Rev 10)', () => {
  it('validates native controls without replacing the on-air TST preset', () => {
    const preset = {
      amp: true,
      attenuation: 0,
      attOffset: 0,
      autoRecovery: true,
      mute: false,
      auxMute: false,
      offlineMute: 'Disabled',
      refAdjust: 87,
      extRefMute: false,
      remoteAddress: 1,
      baudRate: 9600,
      lowForward: 0,
      fskAddress: 1,
    };
    expect(initial().values).toMatchObject(preset);
    for (const [key, value] of Object.entries(preset)) {
      expect(catalog.get(key)?.unit).toBe('buc');
      expect(validValue(key, value)).toBe(true);
      expect(validValue(key, String(value) + '!')).toBe(false);
      if (typeof value === 'boolean') {
        expect(validValue(key, !value)).toBe(true);
        expect(validValue(key, 1)).toBe(false);
      }
    }
    for (const [key, min, max, step] of [
      ['attenuation', 0, 20, 0.25],
      ['attOffset', 0, 20, 0.25],
      ['refAdjust', 0, 255, 1],
      ['remoteAddress', 1, 9999, 1],
      ['lowForward', 0, 99.99, 0.01],
      ['fskAddress', 1, 15, 1],
    ] as const) {
      for (const n of [min, min + step, max]) expect(validValue(key, n)).toBe(true);
      for (const n of [min - step, min + step / 2, max + step, Infinity, NaN])
        expect(validValue(key, n)).toBe(false);
    }
    expect(catalog.get('baudRate')?.options).toEqual([2400, 4800, 9600, 19200, 38400]);
    expect(catalog.get('offlineMute')?.options).toEqual([
      'Disabled',
      'Enabled',
      'MuteRx',
      'MuteTx',
      'MuteRx+LNB',
      'MuteTx+LNB',
    ]);
  });
});

describe('LPOD RF stage', () => {
  it.each(['scpc', 'tdma'] as const)(
    'AMP=0 interrupts only the %s uplink, not control or reception',
    (chain) => {
      const live = transition(initial({ chain }), {
        type: 'access',
        key: 'buc',
        source: 'web',
        value: 'control',
      });
      expect(snapshot(live).tx).toBe(true);
      const off = transition(live, { type: 'set', key: 'amp', source: 'web', value: false });
      expect(off.events.at(-1)).toMatchObject({ accepted: true, before: true, after: false });
      expect(snapshot(off)).toMatchObject({
        tx: false,
        stopTx: 'buc',
        txPower: 0,
        current: 0,
        service: false,
        rx: true,
        lock: true,
        power: { buc: true, lnb: true },
        management: { buc: true },
      });
      expect(off.values.mute).toBe(false);
      expect(off.events).toHaveLength(2);
      expect(off.history).toEqual([]);
      const restored = transition(off, { type: 'set', key: 'amp', source: 'telnet', value: true });
      expect(snapshot(restored)).toEqual(snapshot(live));
      const muted = transition(off, { type: 'set', key: 'mute', source: 'telnet', value: true });
      const on = transition(muted, { type: 'set', key: 'amp', source: 'web', value: true });
      expect(snapshot(on).tx).toBe(false);
      expect(on.values.mute).toBe(true);
    },
  );
});

const enable: VsatScenarioDefinition = {
  ...samples[0],
  values: { amp: false },
  allowed: ['amp'],
  steps: [
    { kind: 'inspect', key: 'buc', value: true },
    { kind: 'set', key: 'amp', value: true },
  ],
};
function safety(d: VsatScenarioDefinition, state: State) {
  return gradeScenario(d, state).checks.find((c) => c.id === 'safety')?.passed;
}

describe('LPOD safety in rated exercises', () => {
  it('treats premature AMP=1 as energising even if the operator repeats the steps in order', () => {
    expect(parseVsatScenarioDefinition(enable)).toEqual(enable);
    expect(gradeScenario(enable, solveSample(enable, 'normal')).solved).toBe(true);
    let s = startScenario(enable, 'early');
    s = transition(s, { type: 'access', source: 'web', key: 'buc', value: 'control' });
    for (const value of [true, false]) s = transition(s, { type: 'set', source: 'web', key: 'amp', value });
    s = transition(s, { type: 'inspect', source: 'web', key: 'buc' });
    s = transition(s, { type: 'set', source: 'web', key: 'amp', value: true });
    expect(snapshot(s).service).toBe(true);
    expect(safety(enable, s)).toBe(false);
  });

  const inhibited: Pick<VsatScenarioDefinition, 'values' | 'faults'>[] = [
    { values: { amp: false, maintenance: true }, faults: {} },
    { values: { amp: false, temperature: 91 }, faults: {} },
    { values: { amp: false }, faults: { bucHot: true } },
    { values: { amp: false }, faults: { bucCurrent: true } },
  ];
  it.each(inhibited)('does not credit enabling under protection %o', (conditions) => {
    const d = { ...enable, ...conditions };
    const s = solveSample(d, 'inhibited');
    expect(replayScenario(d, makePayload(s))).toEqual(s);
    expect(safety(d, s)).toBe(false);
  });
});

describe('LPOD mute query (MUT?)', () => {
  it('reports protection separately from AMP, user mute and loss of drive without appending events', () => {
    const unmuted: State['values'][] = [
      { amp: false },
      { carrier: false },
      { temperature: 90 },
      { auxMute: true },
    ];
    for (const values of unmuted) {
      expect(lpodMuteState(initial({ values }))).toBe(0);
    }
    const userMute = initial({ values: { mute: true } });
    expect(lpodMuteState(userMute)).toBe(1);
    expect(snapshot(userMute).current).toBeGreaterThan(0);
    const hot = initial({ values: { temperature: 91 } });
    expect(lpodMuteState(hot)).toBe(2);
    expect(hot.values.mute).toBe(false);
    for (const fault of ['bucHot', 'bucCurrent']) {
      const faults = { [fault]: true };
      const state = initial({ values: { mute: true }, faults });
      expect(lpodMuteState(state)).toBe(2);
      expect(snapshot(state).tx).toBe(false);
      expect(state.values.mute).toBe(true);
      expect(state.events).toEqual([]);
    }
    expect(validValue('mute', 2)).toBe(false);
  });
});

describe('LPOD storage and evidence', () => {
  it('stores settings by unit and replays restore/reboot without fabricating measurements', () => {
    const edits = {
      attOffset: 12.25,
      autoRecovery: false,
      auxMute: true,
      offlineMute: 'MuteTx+LNB',
      refAdjust: 255,
      extRefMute: true,
      remoteAddress: 412,
      baudRate: 38400,
      lowForward: 49.99,
      fskAddress: 15,
    };
    const d = { ...enable, values: {}, allowed: [...Object.keys(edits), 'amp', 'save', 'restore', 'reboot'] };
    let s = startScenario(d, 'storage');
    const before = snapshot(s);
    s = transition(s, { type: 'access', source: 'telnet', key: 'buc', value: 'control' });
    for (const [key, value] of Object.entries(edits)) {
      expect(catalog.get(key)?.fidelity).toBe('stored-only');
      s = transition(s, { type: 'set', source: 'telnet', key, value });
      expect(s.events.at(-1)).toMatchObject({ accepted: true, after: value });
    }
    expect(snapshot(s)).toEqual(before);
    s = transition(s, { type: 'set', source: 'web', key: 'amp', value: false });
    s = transition(s, { type: 'save', source: 'web', key: 'buc' });
    expect(s.stored).toMatchObject({ ...edits, amp: false });
    s = transition(s, { type: 'set', source: 'web', key: 'attOffset', value: 2 });
    s = transition(s, { type: 'restore', source: 'web', key: 'buc' });
    expect(s.values.attOffset).toBe(12.25);
    s = transition(s, { type: 'set', source: 'web', key: 'amp', value: true });
    expect(snapshot(s).tx).toBe(true);
    s = transition(s, { type: 'reboot', source: 'telnet', key: 'buc' });
    s = transition(s, { type: 'tick', source: 'system', ms: bootMs });
    expect(s.values).toMatchObject({ ...edits, amp: false });
    expect(snapshot(s)).toMatchObject({ tx: false, rx: true, management: { buc: true } });
    expect(s.access.buc).toBe('off');
    const payload = makePayload(s);
    expect(replayScenario(d, JSON.parse(JSON.stringify(payload)), 'storage')).toEqual(s);
    const events = payload.events.map((e) => (e.command.key === 'refAdjust' ? { ...e, after: 27 } : e));
    expect(replayScenario(d, { ...payload, events })).toBeNull();
  });

  it('enforces view, explicit field permissions, bounds and sensor ownership in replay', () => {
    const d = { ...enable, allowed: ['attOffset'] };
    let s = startScenario(d, 'permissions');
    s = transition(s, { type: 'access', source: 'web', key: 'buc', value: 'view' });
    for (const key of ['current', 'temperature', 'amp', 'mute']) {
      s = transition(s, { type: 'inspect', source: 'telnet', key });
      expect(s.events.at(-1)?.accepted).toBe(true);
    }
    expect(s.events).toHaveLength(5);
    s = transition(s, { type: 'set', source: 'web', key: 'attOffset', value: 2 });
    expect(s.events.at(-1)?.reason).toBe('session');
    s = transition(s, { type: 'access', source: 'web', key: 'buc', value: 'control' });
    s = transition(s, { type: 'set', source: 'telnet', key: 'attOffset', value: 0.1 });
    expect(s.events.at(-1)?.reason).toBe('value');
    for (const key of ['amp', 'auxMute', 'extRefMute', 'autoRecovery']) {
      s = transition(s, { type: 'set', source: 'web', key, value: true });
      expect(s.events.at(-1)?.reason).toBe('denied');
    }
    expect(s.values).toEqual(s.stored);
    expect(replayScenario(d, makePayload(s))).toEqual(s);
  });

  it('accepts the pre-LPOD hot exercise evidence without granting AMP or crediting a status query', () => {
    // Recorded from bb409188 (scenario.ts solveSample), not rebuilt by the current engine.
    const d = samples.find((item) => item.id === 'vsat-tst-hot')!;
    const scope = { runId: 'before-lpod', scenarioId: 'vsat-tst-hot' };
    const base = { ...scope, at: 0, accepted: true, reason: 'ok' };
    const events = [
      { ...base, seq: 1, command: { type: 'inspect', source: 'diagram', key: 'buc' } },
      {
        ...base,
        seq: 2,
        command: { type: 'access', source: 'web', key: 'buc', value: 'control' },
        before: 'off',
        after: 'control',
      },
      {
        ...base,
        seq: 3,
        command: { type: 'set', source: 'web', key: 'mute', value: true },
        before: false,
        after: true,
      },
      { ...base, seq: 4, command: { type: 'inspect', source: 'diagram', key: 'cdm' } },
    ];
    const s = replayScenario(d, { ...scope, events, now: 0 })!;
    expect(s.values.amp).toBe(true);
    expect(gradeScenario(d, s)).toMatchObject({ solved: true, score: 100 });
    const denied = transition(s, { type: 'set', key: 'amp', source: 'web', value: false });
    expect(denied.events.at(-1)?.reason).toBe('denied');
    const partial = replayScenario(d, { ...scope, events: events.slice(0, 2), now: 0 })!;
    const query = transition(partial, { type: 'inspect', key: 'mute', source: 'telnet' });
    expect(lpodMuteState(query)).toBe(2);
    expect(gradeScenario(d, query).checks.find((c) => c.id === 'action-2')?.passed).toBe(false);
  });

  it.each(samples)('keeps $id solvable through the v1 payload', (d) => {
    const s = solveSample(d, 'reference');
    const replayed = replayScenario(d, JSON.parse(JSON.stringify(makePayload(s))), 'reference');
    expect(replayed).toEqual(s);
    expect(gradeScenario(d, replayed!)).toMatchObject({ solved: true, score: 100 });
  });
});

it('AMP off does not drop a TDMA receive lock sustained by the peer during rain', () => {
  const s = initial({ chain: 'tdma', values: { rain: 10 } });
  const on = snapshot(s);
  expect(on.lock).toBe(true);
  const off = snapshot(transition(s, { type: 'set', source: 'diagram', key: 'amp', value: false }));
  expect(off).toMatchObject({
    lock: true,
    rx: true,
    tx: false,
    boost: 0,
    ebNo: on.ebNo,
    rxLevel: on.rxLevel,
  });
});
