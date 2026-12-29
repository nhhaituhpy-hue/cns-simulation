'use client';

import { useState } from 'react';
import type { PanelProps } from './panel';
import { Device, menus, pages, type Page } from './RemoteDevice';
import { Access, type ManagedUnit } from './RemoteAccess';
import { Network } from './RemoteNetwork';
import { Terminal } from './RemoteTerminal';
import { LpodWeb } from './LpodWeb';
import { CdmWeb } from './CdmWeb';
import { MibBrowser } from './MibBrowser';
import type { Protocol } from './RemoteAccess';
import { Stamp } from './RackFaces';
import { params, reasonText } from './engine';
import s from './remote.module.css';

type Props = PanelProps & { mode: 'cel' | 'modem' | 'buc' | 'nms' };
const models = { cel: 'CEL-230 / UHP', cdm: 'CDM-570A/AL', buc: 'LPOD · PS1-25C', nms: 'RADview EMS' };
function Console(props: Props) {
  const { mode, state, lang, view } = props;
  const unit: ManagedUnit = mode === 'modem' ? 'cdm' : mode;
  const vi = lang === 'vi';
  const [page, setPage] = useState<Page>('overview');
  const [protocol, setProtocol] = useState<'web' | Protocol>('web');
  const channel = unit === 'nms' ? 'nms' : protocol;
  const online = view.management[unit] && view.management[channel];
  const last = state.events.at(-1);
  const role = state.access[unit];
  const alarm = view.alarms.find((a) => a.id === 'rf-safety' || a.id === 'overdrive');
  const field = last?.command.type === 'set' ? params.find((p) => p.key === last.command.key) : undefined;
  const belongs =
    unit === 'nms' ||
    last?.command.key === unit ||
    field?.unit === unit ||
    (field?.unit === 'lnb' && (unit === 'cdm' || unit === 'cel'));
  const rad = unit === 'nms' && state.chain === 'scpc';
  const model = unit === 'nms' && !rad ? 'E-NMS' : models[unit];
  const active = online && (role === 'view' || role === 'control');
  const comtech = unit === 'buc' || unit === 'cdm';
  const writable = role === 'control' && !props.disabled;
  if ((unit === 'cel' && state.chain !== 'tdma') || (unit === 'cdm' && state.chain !== 'scpc')) {
    return (
      <p role="status">
        {model} · {vi ? 'Không thuộc chuỗi đang chọn' : 'Not in the selected chain'}
      </p>
    );
  }
  return (
    <section className={s.console} data-unit={unit} data-chain={state.chain} aria-label={model}>
      <div className={s.title}>
        <div className={s.brand}>
          <Stamp rad={rad} />
        </div>
        <b>{model}</b>
        <Access {...props} unit={unit} protocol={channel} online={online} />
      </div>
      {comtech && (
        <div
          className={`${s.line} ${s.protocol}`}
          role="group"
          aria-label={vi ? 'Giao thức quản lý' : 'Management protocol'}
        >
          {(['web', 'snmp', 'telnet'] as const).map((id) => (
            <button type="button" key={id} aria-pressed={id === protocol} onClick={() => setProtocol(id)}>
              {id === 'web' ? 'HTTP' : id === 'snmp' ? 'SNMP' : 'Telnet'}
            </button>
          ))}
        </div>
      )}
      {active && alarm && (
        <p role="alert" className={s.issue}>
          RF · {vi ? alarm.vi : alarm.title}
        </p>
      )}
      {active &&
        protocol === 'web' &&
        belongs &&
        last &&
        last.command.source === channel &&
        last.command.type !== 'inspect' &&
        last.command.type !== 'access' && (
          <p className={last.accepted ? s.result : s.issue} role="status">
            #{last.seq} · {field ? (vi ? field.vi : field.label) : last.command.key} ·{' '}
            {reasonText(last.reason, lang)}
          </p>
        )}
      {!online && (
        <p role="alert" className={s.issue}>
          {vi ? 'Mất kết nối quản lý' : 'Management unavailable'}
        </p>
      )}
      {active && comtech && protocol === 'snmp' && (
        <MibBrowser key={role} {...props} unit={unit} writable={writable} />
      )}
      {online &&
        comtech &&
        protocol === 'telnet' &&
        (role === 'control' ? (
          <Terminal {...props} unit={unit} protocol="telnet" writable={writable} />
        ) : (
          <p role="status" className={s.notice}>
            {vi ? 'Telnet yêu cầu quyền điều khiển.' : 'Telnet requires control access.'}
          </p>
        ))}
      {active && protocol === 'web' && unit === 'buc' && (
        <LpodWeb key={role} {...props} writable={writable} />
      )}
      {active && protocol === 'web' && unit === 'cdm' && <CdmWeb key={role} {...props} writable={writable} />}
      {active && unit === 'nms' && <Network {...props} />}
      {active && protocol === 'web' && unit === 'cel' && (
        <div className={s.layout}>
          <nav className={s.menu} aria-label={model}>
            {(menus[unit] ?? []).map((id) => (
              <button type="button" key={id} aria-pressed={page === id} onClick={() => setPage(id)}>
                {pages[id][vi ? 1 : 0]}
              </button>
            ))}
          </nav>
          <div className={s.body} key={`${role}:${page}`}>
            <h3>{pages[page][vi ? 1 : 0]}</h3>
            <Device navigate={setPage} {...props} writable={role === 'control'} unit={unit} page={page} />
          </div>
        </div>
      )}
    </section>
  );
}

export function Remote(props: Props) {
  const { state, mode } = props;
  return <Console key={JSON.stringify([state.runId, state.scenarioId, state.chain, mode])} {...props} />;
}
