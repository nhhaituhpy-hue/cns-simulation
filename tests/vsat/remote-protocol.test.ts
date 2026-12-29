import { describe, expect, it } from 'vitest';
import type { Param } from '@/modules/operations/vsat/engine';
import { parseRequest } from '@/modules/operations/vsat/remote-protocol';

const gain: Param = {
  key: 'gain',
  unit: 'buc',
  default: 60,
  label: 'Gain',
  vi: 'Độ lợi',
  group: 'RF',
  page: 82,
  fidelity: 'training-model',
};
const catalog: Param[] = [
  gain,
  { ...gain, key: 'mute', default: false },
  { ...gain, key: 'temperature', trainer: true },
];

describe('TST protocol adapters', () => {
  it('maps local SNMP requests to typed, scoped engine commands without accepting shell syntax', () => {
    const parse = (line: string) => parseRequest(line, 'snmp', 'buc', catalog);
    expect(parse(' GET gain ')).toEqual({ type: 'inspect', key: 'gain', source: 'snmp' });
    expect(parse('set MUTE on')).toEqual({ type: 'set', key: 'mute', value: true, source: 'snmp' });
    expect(parse('SET gain 59.5')).toEqual({ type: 'set', key: 'gain', value: 59.5, source: 'snmp' });
    for (const input of [
      'GET gain; ls',
      'GET gain\nSET gain 55',
      'SET gain Infinity',
      'SET gain 0x10',
      'GET constructor',
      'SET temperature 50',
      'SET mute maybe',
      'GET 1.2.3',
      'SET gain 50 60',
      'GET gain' + ' '.repeat(1000),
    ]) {
      expect(parse(input)).toBeNull();
    }
    expect(parseRequest('SET gain 58', 'snmp', 'cdm', catalog)).toBeNull();
  });
});

it('scopes Telnet SHOW, monitoring reads and configuration persistence to the current target', () => {
  const read = (line: string) => parseRequest(line, 'telnet', 'cdm', catalog);
  expect(read('show ebno')).toEqual({ source: 'telnet', type: 'inspect', key: 'ebNo' });
  expect(read('save')).toEqual({ source: 'telnet', type: 'save', key: 'cdm' });
  expect(read('reboot buc')).toBeNull();
  expect(read('show current')).toBeNull();
  expect(parseRequest('get current', 'snmp', 'buc', catalog)?.key).toBe('current');
  expect(parseRequest('save', 'snmp', 'buc', catalog)).toBeNull();
  expect(parseRequest('SET current 10', 'snmp', 'buc', catalog)).toBeNull();
});
