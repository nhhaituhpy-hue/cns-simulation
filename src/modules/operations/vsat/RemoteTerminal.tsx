import { useState } from 'react';
import { params, reasonText, validValue, type Command } from './engine';
import type { PanelProps } from './panel';
import { parseRequest, sensors, type Protocol, type TerminalUnit } from './remote-protocol';
import { allowed, Confirm } from './RemoteActions';
import s from './remote.module.css';

type Props = PanelProps & { unit: TerminalUnit; protocol: Protocol; writable: boolean };
type Entry = { at: number; output: string; reason?: string };

export function Terminal(props: Props) {
  const { state, view, send, unit, protocol, writable, lang, disabled } = props;
  const vi = lang === 'vi';
  const verb = protocol === 'snmp' ? 'GET' : 'SHOW';
  const [draft, setDraft] = useState('');
  const [lines, setLines] = useState<Entry[]>([]);
  const [pending, setPending] = useState<Command | null>(null);
  const writableKeys = params.filter((p) => p.unit === unit && !p.trainer);
  const log = (output: string, reason?: string) =>
    setLines((old) => [{ at: state.now, output, reason }, ...old].slice(0, 12));
  function run() {
    if (disabled || pending) return;
    const cmd = parseRequest(draft, protocol, unit, params);
    setDraft('');
    if (!cmd?.key) return log('', 'invalid');
    const { key, type, value } = cmd;
    if (type === 'inspect') {
      if (key === unit) {
        send(cmd);
        if (draft.trim().toLowerCase().endsWith('alarms')) {
          const alarms = view.alarms.filter((a) => a.unit === unit);
          return log(`ALM ${alarms.length} · ${alarms.map((a) => (vi ? a.vi : a.title)).join(' / ')}`);
        }
        return log(
          unit === 'buc'
            ? `MUTE ${state.values.mute ? 'ON' : 'OFF'} · ${view.temperature} °C · ${view.current} A`
            : `LOCK ${view.lock ? 'ON' : 'OFF'} · Eb/No ${view.ebNo} dB · ${view.rxLevel} dBm`,
        );
      }
      const sensor = sensors[unit].find((k) => k === key);
      const reading = sensor ? view[sensor] : state.values[key];
      const suffix =
        params.find((p) => p.key === key)?.suffix ??
        (key === 'current' ? 'A' : key === 'rxLevel' ? 'dBm' : sensor && typeof reading === 'number' ? 'dB' : '');
      send(cmd);
      return log(`${key} = ${String(reading)} ${suffix}`.trim());
    }
    if (!writable) return log('', 'session');
    if (!allowed(props, cmd)) return log('', 'denied');
    if (type !== 'set') return setPending(cmd);
    if (!validValue(key, value)) return log('', 'value');
    send(cmd);
    log(`SET ${key} → ${String(value)}`);
  }
  return (
    <div className={s.terminal}>
      <h3>{protocol === 'snmp' ? 'SNMP' : 'Telnet'} · TST</h3>
      <p>
        {vi
          ? 'Lệnh nội bộ, không kết nối mạng. Không nhập mật khẩu.'
          : 'Local commands only. No network. Do not enter passwords.'}
      </p>
      <p>
        <code>
          {verb} {unit === 'buc' ? 'current' : 'ebNo'} · SET {unit === 'buc' ? 'mute ON' : 'carrier OFF'}
          {protocol === 'telnet' && ' · SAVE · RESTORE · REBOOT'}
        </code>
      </p>
      <details>
        <summary>{vi ? 'Danh mục lệnh' : 'Command reference'}</summary>
        <p>
          {verb}: status, alarms, {sensors[unit].join(', ')}
        </p>
        <ul>
          {writableKeys.map((p) => (
            <li key={p.key}>
              <code>
                {verb} / SET {p.key}
              </code>{' '}
              · {vi ? p.vi : p.label} ·{' '}
              {p.options?.join(' | ') ??
                (typeof p.default === 'boolean' ? 'ON | OFF' : `${p.min}…${p.max} ${p.suffix ?? ''} / ${p.step}`)}
            </li>
          ))}
        </ul>
      </details>
      <div role="log" aria-label={vi ? 'Phản hồi' : 'Responses'} aria-live="polite">
        {lines.map((entry, i) => (
          <div key={`${entry.at}:${lines.length - i}`}>
            {entry.at} ms · {entry.output}
            {entry.reason && reasonText(entry.reason, lang)}
          </div>
        ))}
      </div>
      <div className={s.line}>
        <label>
          {vi ? 'Lệnh' : 'Command'}
          <input
            type="text"
            value={draft}
            maxLength={96}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            disabled={disabled || !!pending}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                run();
              }
            }}
          />
        </label>
        <button type="button" disabled={disabled || !draft.trim() || !!pending} onClick={run}>
          {vi ? 'Chạy' : 'Run'}
        </button>
      </div>
      {pending && <Confirm {...props} command={pending} cancel={() => setPending(null)} />}
    </div>
  );
}
