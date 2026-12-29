import { expect, it } from 'vitest';
import { initial, snapshot, transition } from '@/modules/operations/vsat/engine';
import { exchange, registers } from '@/modules/operations/vsat/telnet';

it('uses CRLF, mode error, LPOD busy indication and exact no-echo LRS ACK', () => {
  const s = initial();
  const decode = (line: string) => exchange(line, 'buc', s, snapshot(s), true);
  expect(decode('<1/LRS=3').reply).toBe('>0001/LRS=\r\n');
  expect(decode('<1/LRS=0').reply).toBe('>0001/LRS*\r\n');
  expect(decode('<1/ATT=01.25')).toEqual({ request: '<1/ATT=…', reply: '>0001/ATT#\r\n' });
  expect(decode('<1/ATT=00.11').reply).toBe('>0001/ATT?\r\n');
  expect(decode('<1/RCS?').reply).toContain('RCS=\rATT=00.00\rAMP=1');
  for (const line of ['<1/MUT?\r<1/AMP=0', '<1/MUT=1\n', '<10000/MUT?', '<1/MUT=1<1/AMP=0']) {
    expect(decode(line)).toEqual({ issue: 'invalid' });
  }
});

for (const unit of ['buc', 'cdm'] as const) {
  it(`keeps fixed ${unit} metadata local and inspects only the specific engine field`, () => {
    const state = initial();
    state.access[unit] = 'control';
    for (const code of Object.keys(registers[unit])) {
      const result = exchange(`<1/${code}?`, unit, state, snapshot(state));
      expect(result.reply, code).not.toMatch(/NaN|undefined|=\r\n$/);
      if (['LRS', 'ONL', 'RED', 'ESW', 'CMO'].includes(code)) {
        expect(result.command, code).toBeUndefined();
        expect(result.reply, code).toBe(`>0001/${code}=${code === 'LRS' ? 3 : 1}\r\n`);
        continue;
      }
      expect(result.command?.type, code).toBe('inspect');
      expect(result.command?.key, code).not.toBe(unit);
      if (code === 'SPA' || code === 'RUS') expect(result.command?.key).toBe('remoteAddress');
      if (code === 'RCS') expect(result.command?.key).toBe('mute');
      expect(transition(state, result.command!).events.at(-1)?.accepted, code).toBe(true);
    }
  });
}
