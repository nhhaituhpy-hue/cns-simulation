import type { PanelProps } from './panel';
import styles from './remote.module.css';

export type ManagedUnit = 'cel' | 'cdm' | 'buc' | 'nms';
export type Protocol = 'snmp' | 'telnet';
export type Channel = 'web' | 'nms' | Protocol;
type AccessProps = Pick<PanelProps, 'state' | 'send' | 'disabled' | 'lang'> & {
  unit: ManagedUnit;
  protocol: Channel;
  online: boolean;
};

export function Access({ state, send, disabled, lang, unit, protocol, online }: AccessProps) {
  const vi = lang === 'vi';
  const role = state.access[unit];
  const labels = {
    view: vi ? 'Chỉ xem' : 'View only',
    control: vi ? 'Điều khiển' : 'Control',
    off: vi ? 'Đăng xuất' : 'Log out',
  };
  return (
    <div className={styles.line} role="group" aria-label={vi ? 'Quyền truy cập' : 'Access level'}>
      <b>{role === 'off' ? (vi ? 'Đăng nhập TST' : 'TST login') : vi ? 'Phiên TST' : 'TST session'}</b>
      {(['view', 'control', 'off'] as const).map(
        (level) =>
          (level !== 'off' || role !== 'off') &&
          !(protocol === 'telnet' && level === 'view') && (
            <button
              key={level}
              type="button"
              aria-pressed={role === level}
              disabled={disabled || (level !== 'off' && !online) || level === role}
              onClick={() => send({ type: 'access', source: protocol, key: unit, value: level })}
            >
              {labels[level]}
            </button>
          ),
      )}
    </div>
  );
}
