import type { PanelProps } from './panel';
import { portBanks } from './rack-ports';
import s from './rack.module.css';

export function Stamp({ rad = false }: { rad?: boolean }) {
  return (
    <span className={s.stamp}>
      {rad ? (
        <svg viewBox="0 0 104 40" width="78" height="30" role="img" aria-label="RAD">
          <path d="M2 2H102V38H2Z" stroke="currentColor" strokeWidth="2" fill="none" />
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M8 33V7H28Q40 7 36 20L32 23L38 33H28L22 24H17V33ZM17 14V18H26Q30 16 26 14ZM38 33L48 7H60L70 33H60L58 27H49L47 33ZM51 21H56L54 13ZM71 7H85Q98 7 98 20Q98 33 85 33H71ZM80 14V26H85Q90 26 90 20Q90 14 85 14Z"
          />
        </svg>
      ) : (
        <span className={s.comtech}>
          COMTECH<small>EF DATA</small>
        </span>
      )}
      <span>Mô phỏng / Simulation</span>
    </span>
  );
}

export function lamp(lang: PanelProps['lang']) {
  const names =
    lang === 'vi'
      ? { green: 'xanh', red: 'đỏ', amber: 'vàng', off: 'tắt' }
      : { green: 'green', red: 'red', amber: 'amber', off: 'off' };
  return function renderLamp(
    label: string,
    lit: boolean,
    color: 'red' | 'green' | 'amber' = 'green',
    blink = false,
  ) {
    const status = lit ? color : 'off';
    const text = `${label}: ${names[status]}${lit && blink ? (lang === 'vi' ? ' · nhấp nháy' : ' · flashing') : ''}`;
    return (
      <span className={s.indicator} title={text} role="img" aria-label={text}>
        <i data-light={status} data-blink={lit && blink} />
        {label}
      </span>
    );
  };
}

export function MpFace(props: PanelProps) {
  const { lang, view, open, selected } = props;
  const led = lamp(lang);
  const supply = view.power.mp || props.state.bootUntil.mp > props.state.now;
  const alarm = view.alarms.some(
    (a) => ['mp', 'card', 'e1'].includes(a.unit) && ['major', 'critical'].includes(a.severity),
  );
  return (
    <button
      type="button"
      className={`${s.face} ${s.rad}`}
      aria-pressed={selected === 'mp'}
      onClick={() => open('mp', 'mp')}
    >
      <Stamp rad />
      <strong>MEGAPLEX-4100</strong>
      <span className={s.radLights}>
        <b>POWER SUPPLY</b>
        {led('B', supply && (view.power.dc || view.power.ups))}
        {led('A', supply && (view.power.ac || view.power.ups))}
        <b>SYSTEM</b>
        {led('ALARM', view.power.mp && alarm, 'red', true)}
        {led('TEST', false, 'amber')}
      </span>
    </button>
  );
}

export function Cards(props: PanelProps) {
  const { lang, open, view, selected, state } = props;
  const ok = view.power.mp && !state.faults.mpCard;
  const led = lamp(lang);
  return (
    <div className={s.cards}>
      <button type="button" aria-pressed={selected === 'card'} onClick={() => open('mp', 'card')}>
        <b>I/O 1 · E1</b>
        {led(ok ? 'ON LINE' : 'OFF LINE', view.power.mp, ok ? 'green' : 'red')}
      </button>
      <button type="button" aria-pressed={selected === 'e1'} onClick={() => open('mp', 'e1')}>
        <b>E1 · {view.e1Sync ? 'SYNC' : 'LOS'}</b>
        <span>
          TS {state.values.timeslot} · XC {state.values.crossConnect ? 'ON' : 'OFF'}
        </span>
      </button>
      <button type="button" onClick={() => open('diagram', 'card')}>
        <b>{lang === 'vi' ? 'Lưu lượng' : 'Traffic'}</b>
        <span>{view.throughput} kbps</span>
      </button>
    </div>
  );
}

export function CelFace({ lang, open, view, selected, state }: PanelProps) {
  const led = lamp(lang);
  const on = view.power.cel;
  const error = !view.lock || !view.sync || !view.tx || view.alarms.some((a) => a.unit === 'cel');
  const traffic = on && view.rx && view.throughput > 0;
  return (
    <button
      type="button"
      className={`${s.face} ${s.router}`}
      aria-pressed={selected === 'cel'}
      onClick={() => open('cel', 'cel')}
    >
      <Stamp />
      <span className={s.vent} />
      <span className={s.celLights}>
        {led('SYSTEM', on, 'green', true)}
        {led('ERROR', on && error, 'red', !view.lock || !view.sync)}
        {led('LOCK', on && view.lock)}
        {led('RX1', traffic && view.rx1 && state.values.rxInput === 'RX1', 'green', true)}
        {led('RX2', traffic && view.rx2 && state.values.rxInput === 'RX2', 'green', true)}
        {led('TX', on && view.tx && view.burst)}
      </span>
      <b>CEL-230 · {view.backup.cel ? 'B' : 'A'}</b>
    </button>
  );
}

export function Utilities({ open, state, view, lang, selected }: PanelProps) {
  const led = lamp(lang);
  const scpc = state.chain === 'scpc';
  const patch = scpc ? 'e1' : 'lan';
  return (
    <>
      <button
        type="button"
        className={`${s.face} ${s.dark}`}
        onClick={() => open('diagram', 'switch')}
        aria-pressed={selected === 'switch'}
      >
        <b>LAN SWITCH</b>
        {led('PWR', view.power.switch)}
        {led('MGT', view.power.switch && state.connections.management)}
        {!scpc && (
          <>
            {led('LAN1', view.lan1 && view.power.switch)}
            {led('LAN2', view.lan2 && view.power.switch)}
          </>
        )}
        <span className={s.vent} />
      </button>
      <div className={`${s.face} ${s.dark}`}>
        <button className={s.patch} type="button" onClick={() => open('rear', patch)}>
          TST · PATCH
        </button>
        {portBanks(state.chain)
          .flatMap((b) => b.ports)
          .filter((port) =>
            ['e1', 'serial', 'management', 'lan1', 'lan2', 'ifTx', 'ifRx', 'rx2'].includes(port.key),
          )
          .map((port) => {
            const connected = state.connections[port.key];
            const status =
              lang === 'vi' ? (connected ? 'Đã cắm' : 'Đã rút') : connected ? 'Connected' : 'Disconnected';
            const label = `PATCH · ${port.name} · ${status}`;
            return (
              <button
                type="button"
                key={port.key}
                className={s.socket}
                title={label}
                aria-label={label}
                aria-pressed={connected}
                data-kind={port.kind}
                onClick={() => open('rear', port.node)}
              >
                {port.name}
              </button>
            );
          })}
      </div>
      <button
        type="button"
        className={`${s.face} ${s.dark}`}
        onClick={() => open('rear', 'power')}
        aria-pressed={selected === 'power'}
      >
        <b>UPS · PDU · {view.power.power ? 'ON' : 'OFF'}</b>
        <span className={s.vent} />
        {led('AC', view.power.ac)}
        {led('DC', view.power.dc)}
        {led('UPS', view.power.ups)}
      </button>
    </>
  );
}

export function Selector(p: PanelProps) {
  const { state, view, lang, disabled, send } = p;
  const vi = lang === 'vi';
  const id = state.chain === 'scpc' ? 'cdm' : 'cel';
  return (
    <div className={s.controls}>
      <b>TST · 1:1</b>
      {[id, 'buc'].map((unit) => {
        const backup = view.backup[unit];
        const name = unit.toUpperCase();
        const power = view.power.power && state.connections[unit === 'buc' ? 'buc' : `${unit}Power`];
        const hold =
          disabled ||
          (state.allowed && !state.allowed.includes('switch')) ||
          !power ||
          !state.connections.select ||
          state.bootUntil[unit] > state.now;
        return (
          <div key={unit} className={s.selector}>
            {lamp(lang)('A', power, state.faults[unit + 'Main'] ? 'red' : backup ? 'amber' : 'green')}
            {lamp(lang)('B', power, state.faults[unit + 'Standby'] ? 'red' : backup ? 'green' : 'amber')}
            <button
              type="button"
              disabled={hold}
              onClick={() => send({ type: 'switch', source: 'front', key: unit })}
            >
              {name} · {vi ? 'Chuyển sang' : 'Switch to'} {backup ? 'A' : 'B'}
            </button>
          </div>
        );
      })}
      {(!state.connections.select || state.faults.failover) && (
        <b>{vi ? 'Mất chuyển tự động' : 'Auto transfer unavailable'}</b>
      )}
    </div>
  );
}
