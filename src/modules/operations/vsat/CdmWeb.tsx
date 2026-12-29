'use client';

import { useState } from 'react';
import { catalog, lpodMuteState, manualPowerLocked, validValue, type Value } from './engine';
import type { PanelProps } from './panel';
import { allowed } from './RemoteActions';
import { Readings } from './RemoteReadings';
import s from './cdm-web.module.css';
import { Device } from './RemoteDevice';

type Props = PanelProps & { writable: boolean };
type Fields = [key: string, label: string][];

// One draft per action button, not per page (MN-CDM570A §7.4.1.4, Fig. 7-12).
type Group = { props: Props; title: string; fields: Fields; action: string };
function Controls(group: Group) {
  const { props, fields } = group;
  const version = fields.map(([key]) => props.state.values[key]);
  return <Draft key={JSON.stringify(version)} {...group} />;
}

function Draft({ props, title, fields, action }: Group) {
  const { state, writable, lang, send } = props;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const rows = fields.map(([key, label]) => {
    const p = catalog.get(key)!;
    const current = state.values[key];
    const raw = draft[key] ?? String(current);
    const value: Value =
      typeof current === 'number' ? Number(raw) : typeof current === 'boolean' ? raw === 'true' : raw;
    const command = { type: 'set', source: 'web', key, value } as const;
    const disabled =
      manualPowerLocked(state, command.source, key) || !writable || p.trainer || !allowed(props, command);
    const invalid = !raw.trim() || !validValue(key, value);
    const caption = label + (p.suffix ? ` (${p.suffix})` : '');
    const input = {
      name: key,
      value: raw,
      disabled,
      'aria-label': caption,
      'aria-invalid': invalid,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setDraft({ ...draft, [key]: e.target.value }),
    };
    const options = p.options ?? (typeof current === 'boolean' ? [true, false] : undefined);
    return {
      command,
      disabled,
      invalid,
      dirty: invalid || value !== current,
      control: (
        <label key={key}>
          <span>{caption}</span>
          {options ? (
            <select {...input}>
              {options.map((item) => (
                <option key={String(item)} value={String(item)}>
                  {typeof item === 'boolean' ? (item ? 'ON' : 'OFF') : item}
                </option>
              ))}
            </select>
          ) : (
            <input {...input} type="number" min={p.min} max={p.max} step={p.step} />
          )}
          {invalid && (
            <small role="alert">
              {p.min} – {p.max} · {lang === 'vi' ? 'Bước' : 'Step'} {p.step}
            </small>
          )}
        </label>
      ),
    };
  });
  const changes = rows.filter((row) => row.dirty);
  const full = changes.length > (props.remainingEvents ?? Infinity);
  const locked = full || !changes.length || changes.some((row) => row.disabled || row.invalid);
  return (
    <fieldset className={s.controls}>
      <legend>{title}</legend>
      {rows.map((row) => row.control)}
      <button
        type="button"
        disabled={locked}
        onClick={() => {
          if (!locked) changes.forEach(({ command }) => send(command));
        }}
      >
        {action}
      </button>
      {changes.length > 0 && (
        <button type="button" onClick={() => setDraft({})}>
          Reset
        </button>
      )}
      {full && (
        <span role="alert">
          {lang === 'vi' ? 'Không đủ chỗ trong nhật ký.' : 'Not enough journal space.'}
        </span>
      )}
    </fieldset>
  );
}

const configuration = ['Modem', 'Overhead', 'BUC', 'LNB'] as const;
const status = ['Modem Status', 'System Logs'] as const;
type Page = 'Home' | (typeof configuration)[number] | (typeof status)[number] | 'Maintenance' | 'Statistics';
const titles: Record<Page, string> = {
  Home: 'Home',
  Modem: 'Modem Configuration',
  Overhead: 'Overhead',
  BUC: 'Block Up Converter',
  LNB: 'Low Noise Block Down Converter',
  'Modem Status': 'Modem Status',
  'System Logs': 'System Logs',
  Maintenance: 'Maintenance · TST',
  Statistics: 'Statistics · TST',
};

function Modem(props: Props) {
  const vi = props.lang === 'vi';
  return (
    <>
      <Controls
        props={props}
        title="Interface / Framing"
        action="Submit"
        fields={[['interface', 'Unit Interface Type']]}
      />
      <div className={s.columns}>
        <Controls
          props={props}
          title="Transmit"
          action="Config Tx"
          fields={[
            ['modulation', 'Modulation Type'],
            ['fec', 'FEC Code Rate'],
            ['dataRate', 'Data Rate'],
            ['symbolRate', 'Symbol Rate'],
            ['txFreq', 'Tx Frequency'],
            ['cdmClock', 'Tx Clock'],
            ['carrier', 'Carrier'],
            ['rollOff', 'Tx Filter Rolloff Factor (%)'],
          ]}
        />
        <div>
          <Controls props={props} title="Receive" action="Config Rx" fields={[['rxFreq', 'Rx Frequency']]} />
          <p className={s.note}>
            TST ·{' '}
            {vi
              ? 'Thu và phát dùng chung MODCOD, tốc độ và hệ số dốc lọc.'
              : 'Rx and Tx share MODCOD, rates and rolloff.'}
          </p>
          <Readings
            rows={[
              ['MODCOD', props.view.modcod],
              ['Data Rate', props.state.values.dataRate, 'kbps'],
              ['Symbol Rate', props.state.values.symbolRate, 'ksps'],
              ['Rx Filter Rolloff Factor', props.state.values.rollOff, '%'],
            ]}
          />
        </div>
      </div>
      {props.state.values.aupc && (
        <p className={s.note}>{vi ? 'Tắt AUPC để chỉnh mức phát.' : 'Disable AUPC to edit Tx power.'}</p>
      )}
      <Controls
        props={props}
        title="Tx Power Level"
        action="Config Power Level"
        fields={[['txPower', 'Tx Power Level']]}
      />
      <p className={s.note}>
        TST ·{' '}
        {vi
          ? 'Nhập mức có dấu. Dùng Bảo dưỡng → Lưu để giữ cấu hình khi khởi động lại.'
          : 'Enter signed dBm. Use Maintenance → Save to retain settings across reboot.'}
      </p>
    </>
  );
}

function Content({ page, ...props }: Props & { page: Page }) {
  const {
    view: v,
    state: { values },
    lang,
    open,
  } = props;
  const vi = lang === 'vi';
  switch (page) {
    case 'Home':
      return <Device {...props} unit="cdm" page="overview" />;
    case 'Modem':
      return <Modem {...props} />;
    case 'Overhead':
      return <Controls props={props} title="AUPC" fields={[['aupc', 'AUPC']]} action="Submit" />;
    case 'BUC':
      return (
        <>
          <h4>BUC Status</h4>
          <Readings
            rows={[
              ['BUC Current', v.current, 'A'],
              ['BUC Temperature', v.temperature, '°C'],
              ['BUC Output Power Level', v.tx || v.txPower !== 0 ? `${v.txPower} dBm` : '—'],
              ['MUTE', [false, true, 'Fault'][lpodMuteState(props.state)]],
              ['Gain', values.gain, 'dB'],
              ['Attenuation', values.attenuation, 'dB'],
              ['Firmware · TST', values.firmware],
            ]}
          />
          <p className={s.note}>
            TST ·{' '}
            {vi
              ? 'Điều khiển LPOD trong phiên BUC riêng.'
              : 'Use the separate BUC session for LPOD controls.'}
          </p>
          <button type="button" onClick={() => open('buc', 'buc')}>
            {vi ? 'Mở BUC' : 'Open BUC'}
          </button>
        </>
      );
    case 'LNB':
      return (
        <>
          <Controls
            props={props}
            title="LNB Control"
            action="Submit LNB Controls"
            fields={[
              ['lnbPower', 'LNB DC Power'],
              ['lnbVoltage', 'LNB voltage (V)'],
            ]}
          />
          <h4>LNB Status</h4>
          <Readings
            rows={[
              ['LNB DC Power', v.power.lnb],
              ['LOCK', v.lock],
            ]}
          />
        </>
      );
    case 'Modem Status':
      return (
        <div className={s.columns}>
          <div>
            <h4>Alarms</h4>
            <Device {...props} disabled={!props.writable || props.disabled} unit="cdm" page="alarms" />
          </div>
          <div>
            <h4>Rx Parameters</h4>
            <Readings
              rows={[
                ['LOCK', v.lock],
                ['Eb/No', v.ebNo, 'dB'],
                ['Signal Level', v.rxLevel, 'dBm'],
              ]}
            />
            <h4>AUPC</h4>
            <Readings
              rows={[
                ['Tx Power Level Increase', v.boost, 'dB'],
                ['AUPC', values.aupc],
              ]}
            />
            <h4>General Status</h4>
            <Readings
              rows={[
                ['Redundancy', v.backup.cdm ? 'Standby' : 'Main'],
                ['TX RF', v.tx],
                ['RX RF', v.rx],
              ]}
            />
          </div>
        </div>
      );
    case 'System Logs':
      return (
        <>
          <h4>Events Log</h4>
          <Device {...props} unit="cdm" page="events" />
        </>
      );
    case 'Statistics':
      return <Device {...props} unit="cdm" page="stats" />;
    case 'Maintenance':
      return <Device {...props} unit="cdm" page="maintenance" />;
  }
}

export function CdmWeb(props: Props) {
  const [page, setPage] = useState<Page>('Home');
  const vi = props.lang === 'vi';
  const tabs = configuration.some((item) => item === page)
    ? configuration
    : status.some((item) => item === page)
      ? status
      : null;
  const tab = (target: Page, label: string = target, selected = page === target) => (
    <button key={label} type="button" aria-pressed={selected} onClick={() => setPage(target)}>
      {label}
    </button>
  );
  return (
    <div className={s.web} data-cdm-page={page}>
      <div className={s.banner}>CDM-570AL: Comtech EF Data Modem :: {titles[page]}</div>
      <nav className={s.tabs} aria-label="CDM-570AL HTTP">
        {tab('Home')}
        {tab('Modem', 'Configuration', tabs === configuration)}
        {tab('Modem Status', 'Status', tabs === status)}
      </nav>
      {tabs && (
        <nav className={s.tabs} aria-label={tabs === configuration ? 'Configuration' : 'Status'}>
          {tabs.map((item) => tab(item))}
        </nav>
      )}
      {page === 'System Logs' && (
        <nav className={s.tabs} aria-label="System Logs">
          {tab(page, 'Modem')}
        </nav>
      )}
      <div className={s.shortcuts}>
        <b>TST</b>
        {tab('Statistics', vi ? 'Thống kê' : 'Statistics')}
        {tab('Maintenance', vi ? 'Bảo dưỡng' : 'Maintenance')}
      </div>
      <div className={s.content}>
        <Content key={page} {...props} page={page} />
      </div>
    </div>
  );
}
