'use client';

import { useId, useState } from 'react';
import type { PanelProps } from './panel';
import { lpodMuteState, reasonText, validValue, type Command, type Value } from './engine';
import {
  enterprise,
  notices,
  readings,
  settings,
  symbolOf,
  systemDescription,
  type MibNode,
  type Setting,
  type Unit,
} from './mib';
import s from './mib.module.css';

type Props = PanelProps & { unit: Unit; writable: boolean };

export function MibBrowser(props: Props) {
  const { state, view, unit } = props;
  const role = state.access[unit];
  if (
    !view.management.snmp ||
    !view.management[unit] ||
    (unit === 'cdm' && state.chain !== 'scpc') ||
    (role !== 'view' && role !== 'control')
  )
    return null;
  return (
    <Browser key={JSON.stringify([unit, role, state.runId, state.scenarioId, state.chain])} {...props} />
  );
}

function format(value: Value, suffix = '') {
  if (typeof value === 'boolean') return value ? 'ON' : 'OFF';
  return `${value} ${suffix}`.trim();
}

type Request = (command: Command, line: string) => void;
type Pending = { command: Command; line: string; index: number };

function response({ command, line, index }: Pending, { state, lang }: Props) {
  const event = state.events[index];
  if (
    !event || event.seq !== index + 1 || event.runId !== state.runId ||
    event.scenarioId !== state.scenarioId || event.command.source !== command.source ||
    event.command.type !== command.type || event.command.key !== command.key ||
    event.command.value !== command.value ||
    (event.accepted && command.type === 'set' && event.after !== command.value)
  ) return lang === 'vi' ? 'Không có phản hồi' : 'No response';
  return event.accepted ? line : reasonText(event.reason, lang);
}

function Editor({ field, props, request }: { field: Setting; props: Props; request: Request }) {
  const { lang, writable, state, disabled, unit } = props;
  const vi = lang === 'vi';
  const { key, min, max, step, suffix } = field;
  const [draft, edit] = useState(format(state.values[key]));
  const boolean = typeof field.default === 'boolean';
  const candidate = boolean
    ? ['ON', 'OFF'].includes(draft)
      ? draft === 'ON'
      : undefined
    : draft === ''
      ? undefined
      : Number(draft);
  const valid = validValue(key, candidate);
  const manualPowerBlocked = key === 'txPower' && state.values.aupc === true;
  const locked =
    (props.remainingEvents ?? Infinity) < 1 ||
    manualPowerBlocked ||
    disabled ||
    !writable ||
    state.access[unit] !== 'control' ||
    (state.allowed !== undefined && !state.allowed.includes(key));
  const hint = useId();
  function set() {
    if (locked || !valid) return;
    request(
      { type: 'set', key, source: 'snmp', value: candidate },
      `SET ${symbolOf(field)} ← ${format(candidate, suffix)}`,
    );
  }
  return (
    <div className={s.editor}>
      <label>
        {vi ? 'Giá trị mới' : 'New value'}
        {boolean ? (
          <select disabled={locked} value={draft} onChange={(e) => edit(e.target.value)}>
            <option>ON</option>
            <option>OFF</option>
          </select>
        ) : (
          <input
            type="number"
            disabled={locked}
            value={draft}
            min={min}
            max={max}
            step={step}
            aria-invalid={!valid}
            aria-describedby={hint}
            onChange={(e) => edit(e.target.value)}
          />
        )}
      </label>
      <button type="button" disabled={locked || !valid} onClick={set}>
        SET
      </button>
      {!boolean && (
        <span id={hint}>
          {min}…{max} {suffix} · {vi ? 'bước' : 'step'} {step}
        </span>
      )}
      {!valid && <span role="alert">{vi ? 'Giá trị không hợp lệ' : 'Invalid value'}</span>}
      {locked && <span>{manualPowerBlocked ? 'AUPC' : vi ? 'Chỉ đọc' : 'Read only'}</span>}
    </div>
  );
}

function Browser(props: Props) {
  const { unit, send, state, view, lang, disabled } = props;
  const id = useId();
  const [node, pick] = useState<MibNode>(readings[unit][0]);
  const [history, record] = useState<string[]>([]);
  const vi = lang === 'vi';
  function log(line: string) {
    record((old) => [`${state.now} ms · ${line}`, ...old].slice(0, 12));
  }
  const locked = disabled || (props.remainingEvents ?? Infinity) < 1;
  const [pending, setPending] = useState<Pending | null>(null);
  // The host dispatches synchronously in this React batch. Resolve exactly once
  // on its next render, even if the event was dropped and the slot stays empty.
  if (pending) {
    setPending(null);
    log(response(pending, props));
  }
  const request: Request = (command, line) => {
    if (locked) return;
    setPending({ command, line, index: state.events.length });
    send(command);
  };
  function get() {
    if (locked || node.kind === 'notice') return;
    // Static MIB-II identification is local metadata, not inspection evidence.
    if (node.kind === 'system') return log(`GET ${symbolOf(node)} = ${node.value}`);
    let value = format(node.kind === 'reading' ? view[node.key] : state.values[node.key], node.suffix);
    if (node.key === 'mute') {
      const hardware = format(lpodMuteState(state) === 2);
      value = vi ? `Khóa phần mềm ${value} · Khóa phần cứng ${hardware}`
        : `Software mute ${value} · Hardware mute ${hardware}`;
    }
    request({ type: 'inspect', source: 'snmp', key: node.key }, `GET ${symbolOf(node)} = ${value}`);
  }
  function branch(title: string, nodes: MibNode[]) {
    return (
      <fieldset>
        <legend>{title}</legend>
        {nodes.map((item) => (
          <label key={symbolOf(item)}>
            <input type="radio" name={id} checked={node === item} onChange={() => pick(item)} />
            {symbolOf(item)}
          </label>
        ))}
      </fieldset>
    );
  }
  return (
    <section aria-label="MIB Browser" className={s.browser}>
      <h3>
        MIB Browser <span>SNMP · TST</span>
      </h3>
      <div className={s.panes}>
        <div className={s.tree} role="radiogroup" aria-label={vi ? 'Cây đối tượng' : 'Object tree'}>
          {branch(vi ? 'TST · Giám sát' : 'TST · Monitor', readings[unit])}
          {branch(vi ? 'TST · Cấu hình' : 'TST · Configuration', settings[unit])}
          {unit === 'cdm' && branch('MIB-II · System', [systemDescription])}
          {branch(vi ? 'Thông báo SNMPv2' : 'SNMPv2 notifications', notices[unit])}
        </div>
        <div className={s.detail}>
          <strong>{symbolOf(node)}</strong>
          {node.kind === 'reading' || node.kind === 'setting' ? (
            <>
              <p>
                {vi ? node.vi : node.label} {node.suffix && `(${node.suffix})`}
              </p>
              <p>{vi ? 'Ký hiệu TST, không có OID' : 'TST symbol, no OID'}</p>
            </>
          ) : (
            <p>
              {node.kind === 'system' ? 'MIB-II · DisplayString' : 'SNMPv2'} · OID <code>{node.oid}</code>
            </p>
          )}
          {node.kind === 'notice' ? (
            <>
              <p>
                SNMPv1 trap · {node.v1Name} · {node.trap}
              </p>
              <p>{vi ? 'Thông báo sự kiện, không phải biến.' : 'Event notification, not a variable.'}</p>
              <p>{unit === 'buc' ? 'MN-LPOD §4.3.3' : 'MN-CDM570A §7.2.3'}</p>
            </>
          ) : (
            <div className={s.actions}>
              <button type="button" disabled={locked} onClick={get}>
                GET
              </button>
              {node.kind === 'setting' ? (
                <Editor key={`${node.key}:${state.values[node.key]}`} field={node} props={props} request={request} />
              ) : (
                <span>{vi ? 'Chỉ đọc' : 'Read only'}</span>
              )}
            </div>
          )}
          <h4>{vi ? 'Lịch sử' : 'History'}</h4>
          <div className={s.history} role="log" aria-label={vi ? 'Lịch sử' : 'History'} tabIndex={0}>
            {history.length === 0 ? '—' : history.map((line, i) => <div key={i}>{line}</div>)}
          </div>
        </div>
      </div>
      <footer>
        MODULE-IDENTITY · {enterprise.name} · {enterprise.oid}
      </footer>
    </section>
  );
}
