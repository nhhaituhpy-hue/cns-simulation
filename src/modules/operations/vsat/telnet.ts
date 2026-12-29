import { catalog, lpodMuteState, validValue, type Command, type State, type Snapshot, type Value } from './engine';

export type Target = 'buc' | 'cdm';
export type Exchange = {
  request?: string;
  reply?: string;
  command?: Command;
  issue?: string;
  local?: boolean;
};

type Register = {
  key?: string;
  read: (state: State, view: Snapshot) => string;
  parse?: (argument: string) => Value | undefined;
  format?: string;
};

const pad = (value: Value, width: number) => String(value).padStart(width, '0');
const number = (value: Value, width: number, precision: number) =>
  pad(Number(value).toFixed(precision), width);
const valueOf = (s: State, key: string) => s.values[key] ?? catalog.get(key)?.default;

function decimal(key: string, format: string, negative = false): Register {
  const digits = format.split('.')[1]?.length ?? 0;
  const pattern = new RegExp(`^${format.replace('.', '\\.').replaceAll('x', '\\d')}$`);
  return {
    key,
    format,
    read: (s) => number(Math.abs(Number(valueOf(s, key))), format.length, digits),
    parse: (arg) => (pattern.test(arg) ? Number(arg) * (negative ? -1 : 1) || 0 : undefined),
  };
}

function choice(key: string, options: Record<string, Value>): Register {
  return {
    key,
    format: Object.keys(options).join('|'),
    read: (s) => Object.keys(options).find((code) => options[code] === valueOf(s, key)) ?? '',
    parse: (arg) => (Object.hasOwn(options, arg) ? options[arg] : undefined),
  };
}
const bit = (key: string) => choice(key, { 0: false, 1: true });
const query = (key: string, read: Register['read']): Register => ({ key, read });

// Fixed profile data is not an observation of a device or an engine parameter.
const fixed = (value: string): Register => ({ read: () => value });

// MN-LPOD Rev 10 §5.2. AUX/XRM are settings, not simulated discrete input signals.
const mute = bit('mute');
const lpod: Record<string, Register> = {
  MUT: {
    ...mute,
    read: (s) => String(lpodMuteState(s)),
  },
  ATT: decimal('attenuation', 'xx.xx'),
  AMP: bit('amp'),
  AOF: decimal('attOffset', 'xx.xx'),
  AFR: bit('autoRecovery'),
  AUX: bit('auxMute'),
  OFM: choice('offlineMute', {
    0: 'Disabled',
    1: 'Enabled',
    2: 'MuteRx',
    3: 'MuteTx',
    4: 'MuteRx+LNB',
    5: 'MuteTx+LNB',
  }),
  XRM: bit('extRefMute'),
  REF: decimal('refAdjust', 'xxx'),
  LPT: decimal('lowForward', 'xx.xx'),
  SPA: decimal('remoteAddress', 'xxxx'),
  SFA: decimal('fskAddress', 'xx'),
  SBR: {
    ...choice('baudRate', { '2400': 2400, '4800': 4800, '9600': 9600, '19K2': 19200, '38K4': 38400 }),
    read: (s) => pad(valueOf(s, 'baudRate'), 5),
  },
  TMP: query('temperature', (_, { temperature: t }) => (t < 0 ? '-' : '+') + number(Math.abs(t), 4, 1)),
  LRS: fixed('3'),
  ONL: fixed('1'), // M&C addresses the active leg of the TST pair.
  RED: fixed('1'),
  ESW: fixed('1'),
  RCS: query('mute', (s, view) => {
    const codes = ['ATT', 'AMP', 'MUT', 'ONL', 'ESW', 'AOF', 'AFR'];
    return codes.map((code) => `\r${code}=${lpod[code].read(s, view)}`).join('') + '\rXRF=N/A';
  }),
  RUS: query(
    'remoteAddress',
    (s, view) =>
      `\rADR=${lpod.SPA.read(s, view)}\rBDR=${lpod.SBR.read(s, view)}\rREF=${lpod.REF.read(s, view)}`,
  ),
};

// MN-CDM570A Rev 1 §§8.5.2–8.5.9: L-band, CMO=1, no optional IP processor.
const modulation = choice('modulation', {
  0: 'BPSK',
  1: 'QPSK',
  2: 'OQPSK',
  3: '8-PSK',
  4: '16-QAM',
  5: '8-QAM',
});
const fec = choice('fec', { 2: '1/2', 3: '2/3', 4: '3/4', 5: '7/8' });
const dataRate = decimal('dataRate', 'xxxxx.xxx');
const symbolRate = decimal('symbolRate', 'xxxx.xxx');
const modem: Record<string, Register> = {
  TXO: bit('carrier'),
  TFQ: decimal('txFreq', 'xxxx.xxxx'),
  RFQ: decimal('rxFreq', 'xxxx.xxxx'),
  TPL: decimal('txPower', 'xx.x', true),
  AUP: bit('aupc'),
  TXA: choice('rollOff', { 0: 35, 1: 25, 2: 20, 3: 15, 4: 10, 5: 5 }),
  TDR: dataRate,
  RDR: dataRate,
  TSR: symbolRate,
  RSR: symbolRate,
  TMD: modulation,
  RMD: modulation,
  TCR: fec,
  RCR: fec,
  TCK: choice('cdmClock', { 0: 'Internal', 1: 'External', 2: 'Loop' }),
  LPC: query('lnbPower', (s) => (!s.values.lnbPower ? '0' : s.values.lnbVoltage === 18 ? '2' : '1')),
  CMO: fixed('1'),
  LRS: fixed('3'),
  EBN: query('ebNo', (_, v) => (!v.lock ? '99.9' : v.ebNo > 16 ? '+016' : number(v.ebNo, 4, 1))),
  RSL: query('rxLevel', (_, { rxLevel: db }) =>
    db < -99 ? 'LT99' : db > -5 ? 'GT05' : `==${number(-db, 2, 0)}`,
  ),
};

export const registers = { buc: lpod, cdm: modem };
export function addressOf(unit: Target, state: State) {
  return unit === 'buc' ? Number(valueOf(state, 'remoteAddress')) : 1;
}

// The input supplies one line; CR terminates the request, CRLF terminates a device reply.
export function exchange(line: string, unit: Target, state: State, view: Snapshot, busy = false): Exchange {
  if (line === 'Q') return { command: { type: 'access', source: 'telnet', key: unit, value: 'off' } };
  const match =
    line.length <= 64 && /^<(\d{1,4})\/([A-Za-z]{3})([=?])([\x20-\x3b\x3d\x3f-\x7e]*)$/.exec(line);
  if (!match) return { issue: 'invalid' };
  const [, address, mnemonic, operator, argument] = match;
  const code = mnemonic.toUpperCase();
  if (unit === 'cdm' && code !== mnemonic) return { issue: 'invalid' };
  if (Number(address) !== addressOf(unit, state) && !(unit === 'cdm' && Number(address) === 0)) {
    return { issue: 'silent' };
  }
  const reply = (body: string) => `>${pad(address, 4)}/${code}${body}\r\n`;
  // Never copy argument text into history until a device codec accepts it.
  const error = (symbol: string): Exchange => ({
    request: `<${address}/${code}${operator}${argument ? '…' : ''}`,
    reply: reply(symbol),
  });
  const read = operator === '?';
  if (unit === 'buc' && code === 'RBT') {
    if (read || argument !== '1') return error('?');
    return { request: line, reply: reply('='), command: { type: 'reboot', key: 'buc', source: 'telnet' } };
  }
  const register = registers[unit][code];
  if (!register) return error('!');
  const { key } = register;
  if (read) {
    if (argument) return error('?');
    return {
      request: line,
      reply: reply('=' + register.read(state, view)),
      local: !key,
      command: key ? { type: 'inspect', source: 'telnet', key } : undefined,
    };
  }
  if (code === 'LRS' && argument === '3') {
    // The only enabled remote profile is already active. Verify it, never grant access.
    return { request: line, reply: reply('='), local: true };
  }
  if (code === 'LRS' && /^[012]$/.test(argument)) return error('*');
  if (!key || !register.parse) return error('?');
  const value = register.parse(argument);
  if (!validValue(key, value)) return error('?');
  if (code === 'TPL' && state.values.aupc) return error('*');
  if (unit === 'buc' && busy && hardwareKeys.has(key)) return error('#');
  return { request: line, reply: reply('='), command: { type: 'set', source: 'telnet', key, value } };
}

export const hardwareKeys = new Set(['attenuation', 'attOffset', 'refAdjust']);
