'use client';

import { useState, type KeyboardEvent } from 'react';
import { reasonText, catalog, validValue, type Param, type Value } from './engine';
import type { PanelProps } from './panel';
import { adjust, cdmTree, mpTree, mpDb, digitSteps, vfdRows, type Menu } from './rack-menu';
import { faults, summary } from './rack-status';
import { locked } from './RackRear';
import { lamp, Stamp } from './RackFaces';
import s from './rack.module.css';

type ConsoleProps = PanelProps & { unit: 'mp' | 'cdm'; compact?: boolean };
type Key = 'ENTER' | 'CLEAR' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
const keys: Key[] = ['LEFT', 'UP', 'RIGHT', 'DOWN', 'ENTER', 'CLEAR'];
const keyMap: Record<string, Key> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowRight: 'RIGHT',
  ArrowLeft: 'LEFT',
  Enter: 'ENTER',
  Escape: 'CLEAR',
};
const captions = { LEFT: '◀', UP: '▲', RIGHT: '▶', DOWN: '▼', ENTER: 'ENTER', CLEAR: 'CLEAR' };
const hints = {
  LEFT: 'Trái',
  UP: 'Tăng / lên',
  RIGHT: 'Phải',
  DOWN: 'Giảm / xuống',
  ENTER: 'Chọn / áp dụng',
  CLEAR: 'Hủy / trở lại',
};
const cycle = (x: number, length: number) => (x + length) % length;
const onOff = (v: Value) => (typeof v === 'boolean' ? (v ? 'ON' : 'OFF') : String(v));
function valueText(p: Param, v: Value) {
  if (typeof v !== 'number' || !p.step || !Number.isFinite(v)) return onOff(v);
  const fraction = String(p.step).split('.')[1]?.length ?? 0;
  const number = Math.abs(v)
    .toFixed(fraction)
    .padStart(digitSteps(p).length + (fraction ? 1 : 0), '0');
  return (v < 0 ? '-' : '') + number;
}

function CdmLights(p: ConsoleProps) {
  const { view, state, lang, open } = p;
  const on = view.power.cdm;
  const led = lamp(lang);
  const failed = state.faults[view.backup.cdm ? 'cdmStandby' : 'cdmMain'];
  const active = faults(p, 'cdm').length > 0;
  const stored = state.cdmLog.length > 0;
  return (
    <button
      type="button"
      className={s.lights}
      onClick={() => open('cdm', 'cdm')}
      title={lang === 'vi' ? 'Mặt máy CDM-570AL' : 'CDM-570AL panel'}
    >
      {led(
        'UNIT STATUS',
        on || (failed && view.power.power && state.connections.cdmPower),
        failed ? 'red' : active ? 'amber' : 'green',
      )}
      {led('STORED EVENT', on && stored, 'amber')}
      {led('Tx TRAFFIC', on && view.tx)}
      {led('REMOTE', on && state.access.cdm === 'control', 'amber')}
      {led('Rx TRAFFIC', on && view.lock && view.rx)}
      {led('EDMAC MODE', false, 'amber')}
      {led('ONLINE', on && !failed)}
      {led('TEST MODE', false, 'amber')}
    </button>
  );
}

function Keypad({ run, blocked, vi }: { run: (key: Key) => void; blocked: boolean; vi: boolean }) {
  return (
    <div className={s.pad}>
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          aria-label={key}
          title={vi ? hints[key] : key}
          data-key={key}
          disabled={blocked}
          onClick={() => run(key)}
        >
          {captions[key]}
        </button>
      ))}
    </div>
  );
}

function NumericLine({ param, value, cursor }: { param: Param; value: Value; cursor: number }) {
  const text = valueText(param, value);
  const pos = [...text]
    .map((c, i) => (/\d/.test(c) ? i : -1))
    .filter((i) => i >= 0)
    .reverse()[cursor];
  return (
    <span>
      {param.options || !param.step || pos === undefined ? (
        <mark>{text}</mark>
      ) : (
        <>
          {text.slice(0, pos)}
          <u>{text[pos]}</u>
          {text.slice(pos + 1)}
        </>
      )}{' '}
      {param.suffix}
    </span>
  );
}

export function RackConsole(p: ConsoleProps) {
  const { state, view, send, lang, unit, disabled, open, compact } = p;
  const vi = lang === 'vi';
  const active = view.power[unit];
  const seconds = Math.ceil(((state.bootUntil[unit] ?? 0) - state.now) / 1000);
  const mp = unit === 'mp';
  const root = mp ? mpTree : cdmTree;
  const remote = !mp && state.access.cdm === 'control';
  const [role, setRole] = useState('monitor');
  const [opening, setOpening] = useState(!mp);
  const [trail, setTrail] = useState<Menu[]>([root]);
  const [index, setIndex] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [draft, setDraft] = useState<Value>();
  const [lastKey, setLastKey] = useState(state.now);
  const saver = !mp && state.now - lastKey >= 3600000;
  const expired = mp && state.now - lastKey >= 180000;
  const readOnly = remote || (mp && role !== 'admin');
  const node = trail[trail.length - 1];
  const options = node.children ?? [];
  const param = node.key ? catalog.get(node.key) : undefined;
  const held = param && (readOnly || locked(p, param.key));
  const value = param ? (draft ?? state.values[param.key]) : '';
  const risk =
    !mp &&
    state.values.maintenance &&
    (state.values.carrier ||
      (param?.key === 'carrier' && value === true) ||
      (param?.key === 'mute' && value === false) ||
      (param?.key === 'txPower' && Number(value) > Number(state.values.txPower)) ||
      (param?.key === 'gain' && Number(value) > Number(state.values.gain)));
  const valid = !param || validValue(param.key, value);
  const blocked =
    disabled || !active || (node.action !== 'access' && (readOnly || locked(p, node.action ?? '')));
  const readings = summary(p, unit, node, index);
  const history = node.read === 'history';
  const stored = history && !mp;
  const alarms = faults(p, unit, history);
  const rowCount = stored ? state.cdmLog.length : alarms.length;
  const event = state.events.at(-1);
  const alarmPage = history || node.read === 'alarms';
  const severity = { critical: 'Nghiêm trọng', major: 'Nặng', minor: 'Nhẹ', warning: 'Cảnh báo' };
  function confirm() {
    if (blocked || !node.action) return;
    if (node.action === 'access')
      send({ type: 'access', source: 'web', key: unit, value: remote ? 'off' : 'control' });
    else send({ type: node.action, source: 'front', key: unit });
    back();
  }
  function main() {
    setTrail([root]);
    setIndex(0);
    setCursor(0);
    setDraft(undefined);
    setLastKey(state.now);
  }
  function back() {
    setLastKey(state.now);
    if (trail.length === 1) {
      setOpening(!mp);
      setIndex(0);
      return;
    }
    const wizard = trail.at(-2)?.label === 'All';
    const parent = trail[trail.length - (wizard ? 3 : 2)];
    setIndex(Math.max(0, parent.children?.indexOf(node) ?? 0));
    setTrail(trail.slice(0, wizard ? -2 : -1));
    setDraft(undefined);
    setCursor(0);
  }
  function denied(child: Menu) {
    if (child.label === 'All')
      return remote || !child.children?.some((item) => item.key && !locked(p, item.key));
    if (!mp || node !== root) return false;
    return child.shortcut === 4
      ? role === 'monitor'
      : (child.shortcut === 2 || child.shortcut === 5) && role !== 'admin';
  }
  function enter(child: Menu) {
    if (denied(child) || disabled || expired) return;

    if (child.label === 'All' && child.children) {
      const first = child.children.find((item) => item.key && !locked(p, item.key))!;
      setTrail([...trail, child, first]);
      send({ type: 'inspect', key: first.key, source: 'front' });
    } else setTrail([...trail, child]);
    setIndex(0);
    setDraft(undefined);
    setCursor(0);
    setLastKey(state.now);
    if (child.read)
      send({
        type: 'inspect',
        source: 'front',
        key:
          child.read === 'rx'
            ? 'ebNo'
            : child.read === 'stats'
              ? 'throughput'
              : child.read === 'link'
                ? 'margin'
                : unit,
      });
    if (child.key) send({ type: 'inspect', source: 'front', key: child.key });
  }
  function run(key: Key) {
    if (!active || disabled || expired) return;
    setLastKey(state.now);
    if (saver) return;
    if (opening) {
      setOpening(false);
      return;
    }
    if (key === 'CLEAR') return back();
    const delta = key === 'RIGHT' || key === 'UP' ? 1 : -1;
    if (param) {
      if (held) return;
      if (key === 'ENTER') {
        if (!valid) return;
        send({ type: 'set', source: 'front', key: param.key, value });
        const wizard = trail.at(-2);
        if (wizard?.label === 'All' && wizard.children) {
          const next = wizard.children
            .slice(wizard.children.indexOf(node) + 1)
            .find((item) => item.key && !locked(p, item.key));
          if (next) {
            setTrail([...trail.slice(0, -1), next]);
            setDraft(undefined);
            setCursor(0);
            return;
          }
        }
        return back();
      }
      const places = digitSteps(param);
      if (places.length && (key === 'LEFT' || key === 'RIGHT'))
        setCursor(cycle(cursor - delta, places.length));
      else setDraft(adjust(param, valid ? value : state.values[param.key], delta, cursor));
    } else if (options.length) {
      if (key === 'ENTER') enter(options[index]);
      else setIndex(cycle(index + (key === 'RIGHT' || key === 'DOWN' ? 1 : -1), options.length));
    } else if (node.action) {
      if (key === 'ENTER') return index === 1 ? confirm() : back();
      if (!blocked) setIndex(1 - index);
    } else if (key === 'ENTER') back();
    else if (rowCount) setIndex(cycle(index + delta, rowCount));
  }
  function keydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || disabled || !active || expired) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
      if (event.key === 'Escape') {
        event.preventDefault();
        back();
      }
      return;
    }
    if (
      event.key === 'Enter' &&
      event.target instanceof HTMLButtonElement &&
      !event.target.classList.contains(s.vfd)
    )
      return;
    if (mp) {
      if (event.key === '!') return main();
      if (event.key === '&') {
        setRole('monitor');
        return main();
      }
      if (event.key === '#') return back();
      if (event.key === '%' && role === 'admin') return enter(mpDb.children![1]);
      const child = options.find((o) => o.shortcut === Number(event.key));
      if (child) return enter(child);
    }
    const key = keyMap[event.key];
    if (!key || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat || (key !== 'ENTER' && key !== 'CLEAR')) run(key);
  }
  function rows() {
    if (!active)
      return seconds > 0 ? (
        <>
          <span>Comtech CDM-570AL Modem</span>
          <span>Starting: {seconds} s</span>
        </>
      ) : null;
    if (saver)
      return (
        <>
          <span>TST · CDM-570AL</span>
          <span>{view.lock ? `Eb/No ${view.ebNo} dB` : 'Demod not locked'}</span>
        </>
      );
    if (opening)
      return (
        <>
          <span>Comtech CDM-570AL Modem</span>
          <span>Firmware Version TST</span>
        </>
      );
    if (param)
      return (
        <>
          <span>
            {param.label}
            {held ? ' · LOCK' : ''}
          </span>
          <NumericLine param={param} value={value} cursor={cursor} />
        </>
      );
    if (node.read) return readings.map((line, i) => <span key={i}>{line.slice(0, 24)}</span>);
    if (node.action)
      return (
        <>
          <span>{node.action === 'access' ? (remote ? 'Local' : 'Ethernet') : node.label} · TST ?</span>
          <span>
            {blocked ? (
              'LOCKED'
            ) : index === 0 ? (
              <>
                <mark>No</mark> Yes
              </>
            ) : (
              <>
                No <mark>Yes</mark>
              </>
            )}
          </span>
        </>
      );
    return vfdRows(node, index).map((row, r) => (
      <span key={r}>
        {row.map((word, i) => (
          <span key={word}>
            {i > 0 ? ' ' : ''}
            {word === options[index]?.label ? <mark>{word}</mark> : word}
          </span>
        ))}
      </span>
    ));
  }
  return (
    <>
      {!mp && (
        <div className={`${s.face} ${s.cdm}`} onKeyDown={keydown}>
          <CdmLights {...p} />
          <Keypad run={run} blocked={!active || disabled} vi={vi} />
          <button
            type="button"
            className={s.vfd}
            aria-label="CDM-570AL VFD"
            aria-live="polite"
            disabled={!active || disabled}
            onClick={() => run('ENTER')}
          >
            {rows()}
          </button>
          <button type="button" className={s.model} onClick={() => open('cdm', 'cdm')}>
            <Stamp />
            <b>CDM-570AL</b>
          </button>
        </div>
      )}
      {risk && (
        <div className={s.caution} role="alert">
          {vi
            ? 'Bảo dưỡng · Tắt sóng mang và khóa phát RF trước khi tăng công suất.'
            : 'Maintenance · Disable the carrier and mute RF before increasing power.'}
        </div>
      )}
      {!compact && (
        <section
          className={mp ? `${s.console} ${s.terminal}` : s.console}
          aria-label={mp ? (vi ? 'Thiết bị giám sát MP-4100' : 'MP-4100 supervision terminal') : 'CDM-570AL'}
          tabIndex={mp ? 0 : undefined}
          onKeyDown={mp ? keydown : undefined}
          onChangeCapture={() => setLastKey(state.now)}
        >
          {mp && (
            <div className={s.terminalHead}>
              <strong>MP-4100 · {vi ? 'Thiết bị giám sát' : 'Supervision'} / LCD · TST</strong>
              <label>
                {vi ? 'Cấp quyền' : 'Access level'}
                <select
                  disabled={!active || disabled}
                  value={expired ? 'monitor' : role}
                  onChange={(e) => {
                    setRole(e.target.value);
                    main();
                  }}
                >
                  <option value="monitor">{vi ? 'Giám sát' : 'Monitor'}</option>
                  <option value="tech">{vi ? 'Kỹ thuật viên' : 'Technician'}</option>
                  <option value="admin">{vi ? 'Quản trị viên' : 'Administrator'}</option>
                </select>
              </label>
            </div>
          )}
          {expired ? (
            <div className={s.controls}>
              <b>{vi ? 'Phiên đã hết hạn' : 'Session expired'}</b>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setRole('monitor');
                  main();
                }}
              >
                {vi ? 'Kết nối lại' : 'Reconnect'}
              </button>
            </div>
          ) : (
            <>
              {!active ? (
                <b>
                  {seconds > 0
                    ? `${vi ? 'Đang khởi động' : 'Starting'} · ${mp ? (seconds > 1 ? 'Loading ... Decompressing to RAM' : 'Running ...') : 'CDM-570AL'} · ${seconds} s`
                    : view.power.power && state.connections[unit + 'Power']
                      ? vi
                        ? 'Thiết bị lỗi'
                        : 'Unit fault'
                      : vi
                        ? 'Mất nguồn'
                        : 'Power off'}
                </b>
              ) : (
                <>
                  <div className={s.crumb}>
                    {opening ? 'CDM-570AL' : trail.map((m) => (vi ? m.vi : m.label)).join(' / ')} ·{' '}
                    {node.page ? `PDF ${node.page}` : 'TST'}
                  </div>
                  {mp && (
                    <div className={s.mpLcd}>
                      <div aria-live="polite">{rows()}</div>
                      <Keypad run={run} blocked={!active || disabled} vi={vi} />
                    </div>
                  )}
                  {opening ? (
                    <div className={s.controls}>
                      <button type="button" disabled={disabled} onClick={() => run('ENTER')}>
                        {vi ? 'Mở menu' : 'Open menu'}
                      </button>
                    </div>
                  ) : (
                    <div className={s.controls}>
                      {options.map((opt, i) => (
                        <button
                          type="button"
                          key={opt.label}
                          aria-pressed={index === i}
                          disabled={disabled || denied(opt)}
                          onClick={() => enter(opt)}
                        >
                          {opt.shortcut && `${opt.shortcut}. `}
                          {vi ? opt.vi : opt.label}
                        </button>
                      ))}
                      <button type="button" disabled={disabled} onClick={back}>
                        {vi ? 'Quay lại' : 'Back'}
                      </button>
                    </div>
                  )}
                  {param && (
                    <div className={s.controls}>
                      <label>
                        {vi ? param.vi : param.label} {param.suffix}
                        {param.step ? (
                          <input
                            type="number"
                            min={param.min}
                            max={param.max}
                            step={param.step}
                            value={String(value)}
                            disabled={held}
                            aria-invalid={!valid}
                            onChange={(e) => setDraft(e.target.value === '' ? '' : Number(e.target.value))}
                          />
                        ) : (
                          <select
                            disabled={held}
                            value={String(value)}
                            onChange={(e) =>
                              setDraft(
                                (param.options ?? [true, false]).find((v) => String(v) === e.target.value),
                              )
                            }
                          >
                            {(param.options ?? [true, false]).map((v) => (
                              <option key={String(v)} value={String(v)}>
                                {onOff(v)}
                              </option>
                            ))}
                          </select>
                        )}
                      </label>
                      <button type="button" disabled={held || !valid} onClick={() => run('ENTER')}>
                        {vi ? 'Áp dụng' : 'Apply'}
                      </button>
                      <button type="button" disabled={disabled} onClick={back}>
                        {vi ? 'Hủy' : 'Cancel'}
                      </button>
                      <span>
                        {vi ? 'Đang chạy' : 'Running'}: {onOff(state.values[param.key])} ·{' '}
                        {vi ? 'Đã lưu' : 'Stored'}: {onOff(state.stored[param.key])}
                      </span>
                      {!valid && (
                        <span role="alert">
                          {vi ? 'Giá trị không hợp lệ' : 'Invalid value'} · {param.min} … {param.max} /{' '}
                          {param.step}
                        </span>
                      )}
                    </div>
                  )}
                  {stored && (
                    <div className={s.alarmList}>
                      {state.cdmLog.map((row, i) => (
                        <button type="button" key={i} disabled={disabled} aria-pressed={i === index}
                          onClick={() => { setIndex(i); setLastKey(state.now); }}>
                          {row.at} ms · {row.kind} · {row.title}
                        </button>
                      ))}
                    </div>
                  )}
                  {alarmPage && !stored && (
                    <div className={s.alarmList}>
                      {!alarms.length && <b>{vi ? 'Không có cảnh báo' : 'No alarms'}</b>}
                      {alarms.map((a, i) => (
                        <div key={a.id} className={s.controls}>
                          <button
                            type="button"
                            aria-pressed={i === index}
                            disabled={disabled}
                            onClick={() => {
                              setIndex(i);
                              setLastKey(state.now);
                              p.select(a.unit);
                            }}
                          >
                            {vi ? severity[a.severity] : a.severity.toUpperCase()} · {vi ? a.vi : a.title} ·
                            PDF {a.page}
                          </button>
                          {mp && history && (
                            <button type="button" disabled={disabled || role === 'monitor'}
                              onClick={() => {
                                setLastKey(state.now);
                                send({ type: 'clear', source: 'front', key: a.id });
                              }}>
                              {vi ? 'Xóa' : 'Clear'} · {vi ? a.vi : a.title}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {node.read && !alarmPage && (
                    <div className={s.controls}>
                      {readings.map((line, i) => (
                        <b key={i}>{line}</b>
                      ))}
                    </div>
                  )}
                  {node.action && (
                    <div className={s.controls}>
                      <span>
                        {node.action === 'access'
                          ? remote
                            ? 'Local'
                            : 'Ethernet'
                          : vi
                            ? node.vi
                            : node.label}{' '}
                        · TST?
                      </span>
                      <button type="button" disabled={blocked} onClick={confirm}>
                        {vi ? 'Xác nhận' : 'Confirm'}
                      </button>
                      <button type="button" disabled={disabled} onClick={back}>
                        {vi ? 'Hủy' : 'Cancel'}
                      </button>
                    </div>
                  )}
                  {event && event.command.source === 'front' && event.command.type !== 'inspect' && (
                    <span role="status">{reasonText(event.reason, lang)}</span>
                  )}
                  {remote && (
                    <span>
                      {vi
                        ? 'Điều khiển từ xa · chỉ giám sát tại chỗ'
                        : 'Remote control · local monitoring only'}
                    </span>
                  )}
                </>
              )}
              {mp && active && (
                <div className={s.shortcuts}>
                  ESC · {vi ? 'Trở lại' : 'Back'} / ! · {vi ? 'Menu chính' : 'Main menu'} / % · DB Update / #
                  · {vi ? 'Hủy' : 'Undo'} / &amp; · {vi ? 'Thoát' : 'Exit'}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
