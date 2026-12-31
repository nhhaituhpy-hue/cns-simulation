'use client';

import { useState } from 'react';
import type { PanelProps } from './panel';
import { LpodAmplifier } from './LpodAmplifier';
import { LpodSamples, LpodStatus } from './LpodStatus';
import { allowed, Confirm, Maintenance } from './RemoteActions';
import { Alarms, Events } from './RemoteEvents';
import s from './lpod.module.css';

const menu = {
  Home: ['Home', 'Contact', 'Support'],
  Admin: ['Access', 'SNMP'],
  Config: ['Amplifier', 'LNB', 'Utility', 'Redundancy'],
  Status: ['Summary', 'Status', 'FETs', 'Events', 'Statistics', 'Trending Graphs'],
} as const;
type Tab = keyof typeof menu;
type Page = (typeof menu)[Tab][number];
type Props = PanelProps & { writable: boolean };

function Redundancy(props: Props) {
  const [pending, setPending] = useState(false);
  const command = { type: 'switch', source: 'web', key: 'buc' } as const;
  return (
    <div className={s.panel}>
      <b>Redundancy · TST</b>
      <p>
        Active path: {props.view.backup.buc ? 'Standby' : 'Main'} · SELECT:{' '}
        {props.state.connections.select ? 'On' : 'Off'}
      </p>
      <button
        type="button"
        disabled={!props.writable || !allowed(props, command)}
        onClick={() => setPending(true)}
      >
        Switch path
      </button>
      {pending && props.writable && <Confirm {...props} command={command} cancel={() => setPending(false)} />}
    </div>
  );
}

function Content({ page, ...props }: Props & { page: Page }) {
  const { lang, state, open } = props;
  const vi = lang === 'vi';
  switch (page) {
    case 'Home':
      return (
        <div className={s.home}>
          <strong>Comtech EF Data</strong>
          <b>LPOD · PS1-25C</b>
          <span>Outdoor Amplifier / Block Up Converter</span>
          <span>Web Server Interface · TST</span>
        </div>
      );
    case 'Contact':
      return (
        <div className={s.panel}>
          <b>Comtech EF Data · Product Support</b>
          <p>
            {vi
              ? 'Tra cứu thông tin liên hệ trong MN-LPOD, Hình 4-2.'
              : 'See MN-LPOD, Figure 4-2 for contact information.'}
          </p>
        </div>
      );
    case 'Support':
      return (
        <div className={s.panel}>
          <b>Contact Information · Problem Report</b>
          <p>
            {vi
              ? 'TST không thu thập thông tin liên hệ hay gửi thư.'
              : 'TST does not collect contact details or send email.'}
          </p>
        </div>
      );
    case 'Access':
    case 'SNMP':
      return (
        <div className={s.panel}>
          <b>
            {page === 'Access'
              ? 'Network Maintenance · System Account Access Information'
              : 'Simple Network Management'}
          </b>
          <p>
            {vi
              ? 'Cần quyền Administrator. TST không cấp quyền này.'
              : 'Administrator required. This role is not available in TST.'}
          </p>
        </div>
      );
    case 'Amplifier':
      return <LpodAmplifier {...props} />;
    case 'Utility':
      return (
        <div className={s.panel}>
          <b>Next Reboot Image · TST</b>
          <Maintenance {...props} unit="buc" source="web" />
        </div>
      );
    case 'Redundancy':
      return <Redundancy {...props} />;
    case 'Summary':
    case 'Status':
      return <LpodStatus {...props} summary={page === 'Summary'} />;
    case 'Statistics':
    case 'Trending Graphs':
      return <LpodSamples {...props} graphs={page === 'Trending Graphs'} />;
    case 'FETs':
      return (
        <div className={s.panel}>
          <b>RF Power FET Current Status</b>
          <p>Q01–Q09 · {vi ? 'TST không có số đo dòng từng FET.' : 'No individual FET readings in TST.'}</p>
          <p>BUC Current: {props.view.current} A</p>
        </div>
      );
    case 'Events':
      return (
        <>
          <div className={s.panel}>
            <b>Events / Faults · TST</b>
            <div className={s.log}>
              <Alarms {...props} unit="buc" disabled={!props.writable} />
            </div>
          </div>
          <div className={s.panel}>
            <b>{vi ? 'Nhật ký thao tác TST' : 'TST command history'}</b>
            <div className={s.log}>
              <Events {...props} unit="buc" />
            </div>
          </div>
        </>
      );
    case 'LNB':
      return (
        <div className={s.panel}>
          <b>LNB Config</b>
          <p>
            {vi
              ? 'TST: LNB nối với thiết bị thu, không nối LPOD.'
              : 'TST: The receiver, not the LPOD, supplies the LNB.'}
          </p>
          {state.chain === 'scpc' ? (
            <button type="button" onClick={() => open('modem', 'lnb')}>
              CDM-570A/AL · LNB
            </button>
          ) : (
            <button type="button" onClick={() => open('cel', 'lnb')}>
              CEL-230 / UHP · LNB
            </button>
          )}
        </div>
      );
  }
}

export function LpodWeb(props: Props) {
  const [tab, setTab] = useState<Tab>('Home');
  const [page, setPage] = useState<Page>('Home');
  const [revision, refresh] = useState(0);
  const writable = props.writable && !props.disabled && props.state.access.buc === 'control';
  return (
    <div className={s.web}>
      <div className={s.header}>
        <nav className={s.tabs} aria-label="LPOD">
          {(Object.keys(menu) as Tab[]).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === tab}
              onClick={() => {
                setTab(item);
                setPage(menu[item][0]);
              }}
            >
              {item}
            </button>
          ))}
        </nav>
        <nav className={s.links} aria-label={`LPOD ${tab}`}>
          {menu[tab].map((item) => (
            <button
              type="button"
              key={item}
              aria-current={item === page ? 'page' : undefined}
              onClick={() => setPage(item)}
            >
              {item}
            </button>
          ))}
        </nav>
      </div>
      <div className={s.content}>
        <div className={s.heading}>
          <h3>{page}</h3>
          {['Amplifier', 'Status', 'Summary', 'Events', 'Utility', 'Redundancy', 'Trending Graphs'].includes(
            page,
          ) && (
            <button type="button" onClick={() => refresh(revision + 1)}>
              Refresh
            </button>
          )}
          <span>PS1-25C · {props.state.chain.toUpperCase()} · TST</span>
        </div>
        <Content
          key={`${props.state.runId}:${props.state.chain}:${page}:${revision}:${writable}`}
          {...props}
          page={page}
          writable={writable}
        />
      </div>
    </div>
  );
}
