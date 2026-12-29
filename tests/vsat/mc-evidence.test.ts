import { expect, it } from 'vitest';
import { snapshot, transition } from '@/modules/operations/vsat/engine';
import { exchange } from '@/modules/operations/vsat/telnet';
import { gradeScenario, makePayload, replayScenario, samples, startScenario } from '@/modules/operations/vsat/scenario';

it.each(['LRS=3', 'LRS?', 'SPA?', 'RUS?', 'ONL?', 'RED?', 'ESW?', 'RCS?'])(
  '%s cannot stand in for a device inspection in the hot BUC exercise', (query) => {
    const d = samples.find(({ id }) => id === 'vsat-tst-hot')!;
    let state = startScenario(d, 'mc-evidence');
    function run(unit: 'buc' | 'cdm', frame: string) {
      const result = exchange(`<1/${frame}`, unit, state, snapshot(state));
      expect(result.reply).toContain(`>0001/${frame.slice(0, 3)}=`);
      if (result.command) state = transition(state, result.command);
    }
    state = transition(state, { type: 'access', key: 'buc', source: 'telnet', value: 'control' });
    run('buc', query);
    run('buc', 'MUT=1');
    state = transition(state, { type: 'access', key: 'cdm', source: 'telnet', value: 'control' });
    run('cdm', 'LRS=3');
    expect(state.values.mute).toBe(true);
    expect(state.events.every((e) => e.accepted)).toBe(true);
    const replay = replayScenario(d, JSON.parse(JSON.stringify(makePayload(state))))!;
    expect(replay).toEqual(state);
    const grade = gradeScenario(d, replay);
    expect(grade.solved).toBe(false);
    expect(grade.score).toBeLessThan(100);
    expect(grade.checks.find((c) => c.id === 'action-1')?.passed).toBe(false);
    expect(state.events.filter(({ command: c }) => c.type === 'inspect' && ['buc', 'cdm'].includes(c.key!))).toEqual([]);
  },
);
