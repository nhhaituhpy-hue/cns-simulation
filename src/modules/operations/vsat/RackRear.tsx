import type { PanelProps } from './panel';
import { portBanks, type Port } from './rack-ports';
import s from './rack.module.css';

export function locked(props: PanelProps, key: string) {
  return props.disabled || !!(props.state.allowed && !props.state.allowed.includes(key));
}

function Jack({ p, port }: { p: PanelProps; port: Port }) {
  const { key, node, route, name, kind } = port;
  const { state, selected, send, select, lang } = p;
  const fitted = state.connections[key];
  const pinRow = key === 'serial' ? 13 : key === 'select' ? 5 : 8;
  const pitch = 42 / (pinRow - 1);
  const action = lang === 'vi' ? (fitted ? 'Rút' : 'Cắm') : fitted ? 'Disconnect' : 'Connect';
  const label = `${action} ${name} · ${route}`;
  return (
    <button
      type="button"
      className={s.jack}
      aria-label={label}
      title={label}
      aria-pressed={fitted}
      disabled={locked(p, key)}
      data-selected={selected === node}
      onClick={() => {
        select(node);
        send({ source: 'rear', type: 'connect', key, value: !fitted });
      }}
    >
      <strong>{name}</strong>
      <svg viewBox="0 0 84 46" aria-hidden="true" width="84" height="46">
        {kind === 'coax' ? (
          <>
            <path d="M23 23L32 6H52L61 23L52 40H32Z" fill="#97a2aa" stroke="#485059" />
            <circle cx="42" cy="23" r="14" fill="#39424b" stroke="#e0e6e9" strokeWidth="3" />
            <circle cx="42" cy="23" r="8" fill="#f0e8d0" />
            <circle cx="42" cy="23" r="4" fill="#b58437" />
          </>
        ) : kind === 'dsub' ? (
          <>
            <path d="M4 10H80V36H4Z" fill="#a9b6c0" stroke="#51606a" />
            <path d="M13 13H71L67 33H17Z" fill="#142335" stroke="#f4f6fa" strokeWidth="2" />
            {[0, 1].map((row) =>
              Array.from({ length: pinRow - row }, (_, i) => (
                <circle
                  key={i}
                  cx={21 + (row / 2 + i) * pitch}
                  cy={20 + row * 6}
                  r={Math.min(1.8, pitch / 3)}
                  fill="#deb978"
                />
              )),
            )}
            <circle cx="9" cy="23" r="3" />
            <circle cx="75" cy="23" r="3" />
          </>
        ) : kind === 'rj' ? (
          <>
            <rect x="21" y="6" width="42" height="34" rx="2" stroke="#515b65" fill="#adb4bd" />
            <path d="M25 16H35V10H49V16H59V36H25Z" fill="#090d11" />
            {Array.from({ length: 8 }, (_, i) => (
              <path key={i} strokeWidth="2" stroke="#ebc477" d={`M${28 + i * 4} 28v7`} />
            ))}
          </>
        ) : kind === 'usb' ? (
          <path d="M26 16H58L55 30H29Z" fill="#161b20" stroke="#8c969b" strokeWidth="3" />
        ) : (
          <>
            <path d="M17 40V15L25 6H59L67 15V40Z" fill="#161b20" stroke="#47515a" strokeWidth="3" />
            <path
              d={kind === 'dc' ? 'M32 18V28M52 18V28' : 'M30 22V33M42 12V22M54 22V33'}
              stroke="#b9c4cc"
              strokeWidth="4"
            />
          </>
        )}
        {fitted && (
          <g className={s.plug}>
            <rect x="26" y="12" width="32" height="22" rx="6" fill="#3b444a" stroke="#12181c" />
            <path d="M31 16H53M31 19H53M31 22H53" stroke="#787f88" />
            <path d="M42 26Q42 39 65 44" stroke="#0e151b" strokeWidth="12" fill="none" />
            <path
              d="M42 26Q42 39 65 44"
              stroke={kind === 'coax' ? '#1399bc' : kind === 'rj' ? '#d69826' : '#546271'}
              strokeWidth="8"
              fill="none"
            />
          </g>
        )}
      </svg>
      <small>{route}</small>
      <span>{action}</span>
    </button>
  );
}

function Backplane({ open, view, lang, state }: PanelProps) {
  const slots = ['PS-A', 'PS-B', '1', '2', '3', '4', '5', 'CL-A', 'CL-B', '6', '7', '8', '9', '10'];
  return (
    <div className={s.backplane} aria-label="MP-4100">
      {slots.map((slot) => {
        const ps = slot.startsWith('PS');
        const cl = slot.startsWith('CL');
        const name = cl || ps ? slot : `I/O ${slot}`;
        if (!ps && slot !== '1' && slot !== 'CL-A')
          return (
            <span key={slot} title={`${name} · ${lang === 'vi' ? 'Trống' : 'Empty'}`}>
              {name}
            </span>
          );
        const ok = ps
          ? slot === 'PS-A'
            ? view.power.ac || view.power.ups
            : view.power.dc || view.power.ups
          : cl || !state.faults.mpCard;
        return (
          <button
            type="button"
            key={slot}
            data-ps={ps}
            data-live={view.power.mp && ok}
            onClick={() => (ps ? open('diagram', 'power') : open('mp', cl ? 'mp' : 'card'))}
          >
            {name}
            <i />
            <b>{ps ? 'PS' : cl ? 'ETH' : 'E1'}</b>
          </button>
        );
      })}
    </div>
  );
}

export function RackRear(p: PanelProps) {
  const { state, view, lang, send } = p;
  const vi = lang === 'vi';
  return (
    <>
      <p className={s.caution}>
        {vi
          ? 'Mô phỏng · Tắt phát và cách ly nguồn trước khi thao tác cáp IF. Có thể có điện áp DC trên đầu nối.'
          : 'Simulation · Mute Tx and isolate power before handling IF cables. DC may be present.'}
      </p>
      <div className={s.rails}>
        {portBanks(state.chain).map((bank) => (
          <div key={bank.unit} className={s.bank} data-unit={bank.unit}>
            <div className={s.bankLabel}>
              <b>{bank.label}</b>
              <small>{bank.ref}</small>
            </div>
            <div className={s.jacks}>
              {bank.unit === 'mp' && <Backplane {...p} />}
              {bank.ports.map((port) => (
                <div className={s.jackPair} key={port.key}>
                  {bank.unit === 'cel' && port.key === 'ifTx' && (
                    <button
                      className={s.reset}
                      type="button"
                      disabled={locked(p, 'reboot') || !view.power.cel}
                      onClick={() => send({ type: 'reboot', source: 'rear', key: 'cel' })}
                    >
                      RESET
                    </button>
                  )}
                  <Jack port={port} p={p} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={s.controls}>
        <span>
          TX · {view.tx ? 'ON' : 'OFF'} / RX · {view.lock ? 'LOCK' : 'UNLOCK'}
        </span>
        {!state.allowed && (
          <button
            type="button"
            disabled={p.disabled}
            aria-pressed={state.faults.ifSwap}
            onClick={() =>
              send({ source: 'trainer', type: 'fault', key: 'ifSwap', value: !state.faults.ifSwap })
            }
          >
            {state.faults.ifSwap
              ? vi
                ? 'Đấu lại IF TX/RX'
                : 'Correct IF TX/RX'
              : vi
                ? 'Đảo cáp IF TX/RX'
                : 'IF swap TX/RX'}
          </button>
        )}
        {state.bootUntil.cel > state.now && state.chain === 'tdma' && (
          <span>{vi ? 'Khởi động' : 'Starting'} · CEL-230</span>
        )}
      </div>
    </>
  );
}
