import { useState } from 'react';
import { indicated } from './engine-alarms';
import { cdmIndication } from './rack-status';
import { params, reasonText, type Alarm, type Command, type Event } from './engine';
import type { PanelProps } from './panel';
import type { ManagedUnit } from './RemoteAccess';
import s from './remote.module.css';

const severity = {
  critical: ['Critical', 'Nguy cấp'],
  major: ['Major', 'Nghiêm trọng'],
  minor: ['Minor', 'Nhẹ'],
  warning: ['Warning', 'Cảnh báo'],
};
const verbs: Record<Command['type'], [string, string]> = {
  set: ['Apply', 'Áp dụng'],
  save: ['Save', 'Lưu'],
  restore: ['Restore', 'Khôi phục'],
  access: ['Session', 'Phiên'],
  connect: ['Cable', 'Cáp'],
  inspect: ['Inspect', 'Kiểm tra'],
  switch: ['Switch', 'Đổi nhánh'],
  ack: ['ACK', 'ACK'],
  clear: ['Clear', 'Xóa'],
  reboot: ['Reboot', 'Khởi động lại'],
  fault: ['Fault', 'Lỗi'],
  tick: ['Clock', 'Đồng hồ'],
};
const belongs = (unit: ManagedUnit, target: string) =>
  unit === 'nms' ||
  unit === target ||
  ((unit === 'cdm' || unit === 'cel') && ['lnb', 'ifRx', 'ifTx', 'carrier'].includes(target));

type Props = PanelProps & { unit: ManagedUnit };
export function Alarms(props: Props) {
  const { lang, unit, state, view, disabled, send, open } = props;
  const vi = lang === 'vi';
  const [filter, setFilter] = useState('');
  const active = view.alarms.filter((a) => unit === 'cdm' ? cdmIndication(a) : indicated(a) && belongs(unit, a.unit));
  const past = state.history.filter((a) => indicated(a) && belongs(unit, a.unit));
  const source = 'nms';
  const locked = disabled || state.access[unit] !== 'control';
  function list(alarms: Alarm[], title: string) {
    const rows = alarms.filter((a) => !filter || a.severity === filter);
    return (
      <section className={s.alarms}>
        <h4>
          {title} ({rows.length})
        </h4>
        <ul>
          {rows.map((a) => {
            const name = vi ? a.vi : a.title;
            const clear = vi ? 'Xóa' : 'Clear';
            return (
              <li key={a.id} data-level={a.severity}>
                <span>
                  {severity[a.severity][vi ? 1 : 0]} · {a.unit.toUpperCase()}
                </span>
                <button type="button" className={s.jump} onClick={() => open('diagram', a.unit)}>
                  {name}
                </button>
                {unit === 'nms' && (
                  <div className={s.line}>
                    <button
                      type="button"
                      aria-label={`ACK · ${name}`}
                      aria-pressed={a.ack}
                      disabled={locked || a.ack}
                      onClick={() => send({ source, type: 'ack', key: a.id })}
                    >
                      {a.ack ? (vi ? 'Đã nhận' : 'Acked') : 'ACK'}
                    </button>
                    <button
                      type="button"
                      aria-label={`${clear} · ${name}`}
                      disabled={locked}
                      onClick={() => send({ source, type: 'clear', key: a.id })}
                    >
                      {clear}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );
  }
  return (
    <>
      <div className={s.line}>
        <label>
          {vi ? 'Mức độ' : 'Severity'}{' '}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{vi ? 'Tất cả' : 'All'}</option>
            {Object.entries(severity).map(([id, text]) => (
              <option key={id} value={id}>
                {text[vi ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        {(Object.keys(severity) as Alarm['severity'][]).map((id) => (
          <span key={id} className={s.count} data-level={id}>
            {severity[id][vi ? 1 : 0]}: {active.filter((a) => a.severity === id).length}
          </span>
        ))}
      </div>
      {unit !== 'nms' && (
        <button type="button" onClick={() => open('nms', unit)}>
          {vi ? 'Quản lý cảnh báo tại NMS' : 'Manage alarms in NMS'}
        </button>
      )}
      {list(active, vi ? 'Đang báo' : 'Active alarms')}
      {unit === 'nms' && list(past, vi ? 'Đã hết lỗi' : 'Returned to normal')}
    </>
  );
}

function describe(event: Event, vi: boolean) {
  if (event.command.source === 'trainer') return vi ? 'Dự phòng tự động' : 'Automatic protection';
  const { key, type, value } = event.command;
  const field = params.find((p) => p.key === key);
  const label = field ? (vi ? field.vi : field.label) : key;
  const setting =
    type === 'access'
      ? value === 'control'
        ? vi
          ? 'Điều khiển'
          : 'Control'
        : value === 'view'
          ? vi
            ? 'Chỉ xem'
            : 'View only'
          : vi
            ? 'Đăng xuất'
            : 'Log out'
      : value;
  return `${verbs[type][vi ? 1 : 0]} · ${label}${setting !== undefined ? ` → ${String(setting)}` : ''}`;
}

export function Events({ lang, state, unit }: Props) {
  const vi = lang === 'vi';
  const [rejected, setRejected] = useState(false);
  const [limit, setLimit] = useState(25);
  if (unit === 'cdm') return (
    <ol className={s.events}>
      {state.cdmLog.map((row, index) => (
        <li key={index}><span>{row.at} ms</span><b>{row.kind} · {row.title}</b></li>
      ))}
    </ol>
  );
  const events = state.events.filter((e) => {
    const { source, key } = e.command;
    if (rejected && e.accepted) return false;
    if (source === 'trainer') return unit === 'nms' && ['toStandby', 'toMain', 'rerouted'].includes(e.reason);
    const target = params.find((p) => p.key === key)?.unit ?? key ?? '';
    return belongs(unit, target);
  });
  return (
    <>
      <label className={s.line}>
        <input type="checkbox" checked={rejected} onChange={(e) => setRejected(e.target.checked)} />
        {vi ? 'Chỉ lệnh bị từ chối' : 'Rejected commands only'} · {events.length}
      </label>
      <ol className={s.events}>
        {events
          .slice(-limit)
          .reverse()
          .map((e) => (
            <li key={e.seq}>
              <span>
                #{e.seq} · {e.at} ms · {e.command.source === 'trainer' ? 'TST' : e.command.source.toUpperCase()}
              </span>
              <b>{describe(e, vi)}</b>
              <span data-failed={!e.accepted}>{reasonText(e.reason, lang)}</span>
            </li>
          ))}
      </ol>
      {events.length > limit && (
        <button type="button" onClick={() => setLimit(limit + 25)}>
          {vi ? 'Xem thêm' : 'Show more'}
        </button>
      )}
    </>
  );
}
