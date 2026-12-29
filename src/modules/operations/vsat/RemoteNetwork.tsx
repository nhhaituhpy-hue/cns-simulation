import { useState } from 'react';
import type { PanelProps } from './panel';
import { object } from './objects';
import { Alarms, Events } from './RemoteEvents';
import { Configuration } from './RemoteConfiguration';
import { Performance } from './RemotePerformance';
import { LinkLevels, Traffic } from './RemoteReadings';
import s from './remote.module.css';

const workspace = {
  topology: ['Topology', 'Sơ đồ mạng'],
  alarms: ['Alarms', 'Cảnh báo'],
  events: ['Events', 'Sự kiện'],
  performance: ['Performance', 'Hiệu năng'],
  configuration: ['Configuration', 'Cấu hình'],
};
type Workspace = keyof typeof workspace;
const names: Record<string, string> = {
  antenna: 'Anten',
  feed: 'Bộ tiếp sóng',
  weather: 'Mưa',
  hub: 'Trạm trung tâm',
  remote: 'Trạm xa TST',
  switch: 'Bộ chuyển mạch',
};
export function nodeName(id: string, vi: boolean) {
  return vi && names[id] ? names[id] : object(id).name;
}

function NodeButton({ id, context, props }: { id: string; context: string; props: PanelProps }) {
  const { lang, selected, view, select } = props;
  const vi = lang === 'vi';
  const name = nodeName(id, vi);
  const blocked = (context !== 'RX' && id === view.stopTx) || (context !== 'TX' && id === view.stopRx);
  const count = view.alarms.filter((a) => a.unit === id).length;
  return (
    <button
      type="button"
      aria-label={`${context} · ${name}`}
      aria-pressed={selected === id}
      data-issue={blocked || count > 0}
      onClick={() => select(id)}
    >
      {name}
      {view.backup[id] && ' · B'}
      {blocked && ' · STOP'}
      {count > 0 && ` [${count}]`}
    </button>
  );
}

function Tree(props: PanelProps) {
  const vi = props.lang === 'vi';
  const tdma = props.state.chain === 'tdma';
  const groups: [string, string[]][] = [
    [vi ? 'Trạm TST' : 'TST station', tdma ? ['lan', 'switch', 'cel'] : ['service', 'mp', 'card', 'e1', 'cdm']],
    ['RF', ['ifTx', 'buc', 'feed', 'antenna', 'lnb', 'ifRx']],
    [vi ? 'Tuyến vệ tinh' : 'Satellite link', ['carrier', 'satellite', 'hub', 'remote', 'weather']],
    [vi ? 'Hạ tầng' : 'Infrastructure', ['power', 'nms']],
  ];
  return (
    <nav className={s.tree} aria-label={vi ? 'Cây trạm' : 'Station tree'}>
      <strong>{tdma ? 'TDM / TDMA' : 'SCPC'}</strong>
      {groups.map(([title, ids], i) => (
        <details key={title} open={i === 0}>
          <summary>{title}</summary>
          <ul>
            {ids.map((id) => (
              <li key={id}>
                <NodeButton props={props} id={id} context={vi ? 'Cây' : 'Tree'} />
              </li>
            ))}
          </ul>
        </details>
      ))}
    </nav>
  );
}

function Topology(props: PanelProps) {
  const { selected, view, lang, open } = props;
  const vi = lang === 'vi';
  const node = object(selected);
  return (
    <>
      <div className={s.map}>
        {(['tx', 'rx'] as const).map((direction) => (
          <div key={direction}>
            <b>
              {direction.toUpperCase()} ·{' '}
              {props.state.chain === 'scpc' ? 'SCPC' : direction === 'tx' ? 'TDMA' : 'TDM'}
            </b>
            <ol aria-label={direction.toUpperCase()}>
              {view.paths[direction].map((id) => (
                <li key={id}>
                  <NodeButton id={id} context={direction.toUpperCase()} props={props} />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      <div className={s.object}>
        <strong>
          {nodeName(selected, vi)} · {node.ports}
        </strong>
        <p>{vi ? node.vi : node.en}</p>
        <div className={s.line}>
          <button type="button" onClick={() => open('diagram', selected)}>
            {vi ? 'Xem trên sơ đồ' : 'Locate on diagram'}
          </button>
          {node.panel !== 'nms' && (
            <button type="button" onClick={() => open(node.panel, selected)}>
              {vi ? 'Mở thiết bị' : 'Open device'}
            </button>
          )}
          <span>{node.ref}</span>
        </div>
      </div>
    </>
  );
}

export function Network(props: PanelProps) {
  const { view, lang } = props;
  const vi = lang === 'vi';
  const [tab, setTab] = useState<Workspace>('topology');
  const online = view.management.snmp;
  return (
    <>
      <nav className={s.menu} aria-label={vi ? 'Quản lý mạng' : 'Network management'}>
        {(Object.keys(workspace) as Workspace[]).map((id) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
            {workspace[id][vi ? 1 : 0]}
          </button>
        ))}
      </nav>
      {!online && (
        <p role="status" className={s.issue}>
          SNMP · {vi ? 'Mất kết nối quản lý' : 'Management unavailable'}
        </p>
      )}
      <div className={s.network}>
        <Tree {...props} />
        <div className={s.body}>
          <h3>{workspace[tab][vi ? 1 : 0]} · TST</h3>
          {tab === 'configuration' && <Configuration {...props} />}
          {tab === 'alarms' && <Alarms {...props} unit="nms" />}
          {tab === 'events' && <Events {...props} unit="nms" />}
          {tab === 'topology' && <Topology {...props} />}
          {tab === 'performance' && (
            <>
              {online && (
                <>
                  <LinkLevels {...props} />
                  <Traffic {...props} />
                </>
              )}
              <Performance {...props} online={online} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
