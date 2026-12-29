import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { params, type Command } from './engine';
import type { PanelProps } from './panel';
import { Edit, Readings } from './RemoteReadings';
import s from './remote.module.css';

const actions = {
  save: ['Save', 'Lưu'],
  restore: ['Restore', 'Khôi phục'],
  reboot: ['Reboot', 'Khởi động lại'],
  switch: ['Switch path', 'Đổi nhánh'],
  set: ['Apply', 'Áp dụng'],
};
export function allowed({ state, disabled }: PanelProps, cmd: Command) {
  const permission = cmd.type === 'set' ? cmd.key : cmd.type;
  return !disabled && (!state.allowed || Boolean(permission && state.allowed.includes(permission)));
}

type ConfirmProps = PanelProps & { command: Command; cancel: () => void; children?: ReactNode };
export function Confirm(props: ConfirmProps) {
  const { command, lang, cancel, send, children } = props;
  const vi = lang === 'vi';
  const { type, key, value } = command;
  const safe = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const origin = document.activeElement;
    safe.current?.focus();
    return () => {
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus();
    };
  }, []);
  const field = params.find((p) => p.key === key);
  const label = actions[type as keyof typeof actions]?.[vi ? 1 : 0] ?? type;
  return (
    <div
      className={s.confirm}
      role="group"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cancel();
        }
      }}
    >
      <strong>
        {label} · {field ? (vi ? field.vi : field.label) : key?.toUpperCase()}
        {value !== undefined && ` → ${String(value)}`}
      </strong>
      {(type === 'reboot' || type === 'restore') && (
        <p>{vi ? 'Thay đổi chưa lưu sẽ bị mất.' : 'Unsaved settings will be lost.'}</p>
      )}
      {children}
      <div className={s.line}>
        <button ref={safe} type="button" onClick={cancel}>
          {vi ? 'Hủy thao tác' : 'Cancel action'}
        </button>
        <button
          type="button"
          disabled={!allowed(props, command)}
          onClick={() => {
            send(command);
            cancel();
          }}
        >
          {vi ? 'Xác nhận' : 'Confirm'}
        </button>
      </div>
    </div>
  );
}

export type DeviceTarget = 'mp' | 'cdm' | 'cel' | 'buc';
export function fieldsFor(unit: DeviceTarget) {
  return params.filter(
    (p) => !p.trainer && (p.unit === unit || (p.unit === 'lnb' && (unit === 'cdm' || unit === 'cel'))),
  );
}
type Ops = PanelProps & { unit: DeviceTarget; writable: boolean; source: 'web' | 'nms' };
export function Maintenance(props: Ops) {
  const { unit, writable, source, state, view, lang } = props;
  const vi = lang === 'vi';
  const [pending, setPending] = useState<Command | null>(null);
  const modified = fieldsFor(unit).filter((p) => state.stored[p.key] !== state.values[p.key]);
  return (
    <>
      {unit === 'buc' && source === 'web' && (
        <>
          <Edit {...props} keys={['firmware']} />
          <p>{vi ? 'Chỉ lưu lựa chọn TST, không nạp tệp.' : 'Stored TST selection only; no file upload.'}</p>
        </>
      )}
      <div className={s.tools}>
        {unit !== 'mp' && (
          <Readings
            rows={[
              [
                vi ? 'Nhánh đang chạy' : 'Active path',
                view.backup[unit] ? (vi ? 'Dự phòng' : 'Standby') : vi ? 'Chính' : 'Main',
              ],
              ['SELECT', state.connections.select],
            ]}
          />
        )}
        <p>
          {vi ? 'Chưa lưu' : 'Unsaved'}:{' '}
          {modified.length ? modified.map((p) => (vi ? p.vi : p.label)).join(', ') : '—'}
        </p>
        <div className={s.line}>
          {(['save', 'restore', 'reboot', 'switch'] as const).map((type) => {
            if (type === 'switch' && unit === 'mp') return null;
            const cmd = { type, source, key: unit };
            return (
              <button
                key={type}
                type="button"
                disabled={!writable || !allowed(props, cmd)}
                onClick={() => setPending(cmd)}
              >
                {actions[type][vi ? 1 : 0]}
              </button>
            );
          })}
        </div>
        {pending && writable && <Confirm {...props} command={pending} cancel={() => setPending(null)} />}
      </div>
    </>
  );
}
