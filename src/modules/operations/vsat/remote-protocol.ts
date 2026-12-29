import type { Command, Param, Value } from './engine';

export type Protocol = 'snmp' | 'telnet';
export type TerminalUnit = 'cdm' | 'buc';

export const sensors = {
  cdm: ['ebNo', 'esNo', 'cn', 'rxLevel', 'margin', 'lock'],
  buc: ['temperature', 'current'],
} as const;

function decode(token: string, field: Param): Value | null {
  if (typeof field.default === 'boolean') {
    if (/^(on|true|1)$/i.test(token)) return true;
    if (/^(off|false|0)$/i.test(token)) return false;
    return null;
  }
  if (typeof field.default === 'number') {
    return /^-?\d+(?:\.\d+)?$/.test(token) && Number.isFinite(Number(token)) ? Number(token) : null;
  }
  return field.options?.find((v) => String(v).toLowerCase() === token.toLowerCase()) ?? null;
}

// Deliberately not an OID/MIB or modem shell. Only emit typed, local engine commands.
export function parseRequest(
  line: string,
  source: Protocol,
  unit: TerminalUnit,
  catalog: Param[],
): Command | null {
  if (line.length > 96 || /[^a-zA-Z0-9 .\-/]/.test(line)) return null;
  const tokens = line.trim().split(/ +/);
  const verb = tokens[0].toUpperCase();
  const field = catalog.find((p) => p.unit === unit && p.key.toLowerCase() === tokens[1]?.toLowerCase());
  const sensor = sensors[unit].find((k) => k.toLowerCase() === tokens[1]?.toLowerCase());
  if (source === 'telnet' && tokens.length === 1) {
    const type = (['save', 'restore', 'reboot'] as const).find((t) => t === verb.toLowerCase());
    return type ? { type, source, key: unit } : null;
  }
  if (verb === (source === 'telnet' ? 'SHOW' : 'GET') && tokens.length === 2) {
    if (['alarms', 'status'].includes(tokens[1].toLowerCase())) return { type: 'inspect', source, key: unit };
    const key = sensor ?? (field?.trainer ? undefined : field?.key);
    return key ? { type: 'inspect', source, key } : null;
  }
  if (!field) return null;
  if (verb !== 'SET' || tokens.length !== 3 || field.trainer) return null;
  const value = decode(tokens[2], field);
  return value === null ? null : { type: 'set', source, key: field.key, value };
}
