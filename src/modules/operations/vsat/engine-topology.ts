import type { Alarm, Snapshot, State } from './engine-types';
import { connectors, params } from './engine-catalog';
import { snapshot } from './engine-link';

// Declarative TST patch schedule. These are logical endpoints, not pinouts.
const kinds = {
  service: 'ServiceEndpoint',
  mp: 'Mp4100',
  card: 'Mp4100Card',
  e1: 'Mp4100Port',
  cdm: 'CdmModem',
  cel: 'CelRouter',
  switch: 'Switch',
  buc: 'Buc',
  lnb: 'Lnb',
  feed: 'Feed',
  antenna: 'Antenna',
  satellite: 'Satellite',
  hub: 'HubStation',
  remote: 'RemoteStation',
  weather: 'WeatherCell',
  power: 'PowerSupply',
  nms: 'Nms',
  carrier: 'Carrier',
  lan: 'ServiceEndpoint',
  ifTx: 'Cable',
  ifRx: 'Cable',
} as const;
type NodeId = keyof typeof kinds;
export const nodeIds = Object.keys(kinds);

export class Cable {
  constructor(
    readonly id: string,
    readonly ends: [NodeId, NodeId],
    readonly connected: boolean,
  ) {}
}

function installedCables(s: State): Record<string, [NodeId, NodeId]> {
  const radio = s.chain === 'tdma' ? 'cel' : 'cdm';
  return {
    ac: ['power', 'switch'],
    dc: ['power', 'switch'],
    ups: ['power', 'switch'],
    mpPower: ['power', 'mp'],
    cdmPower: ['power', 'cdm'],
    celPower: ['power', 'cel'],
    e1: ['service', 'e1'],
    serial: ['mp', 'cdm'],
    ifTx: [radio, 'ifTx'],
    ifRx: ['ifRx', radio],
    lan1: s.chain === 'tdma' ? ['lan', 'switch'] : ['mp', 'cdm'],
    lan2: ['switch', 'cel'],
    usb: ['nms', 'cel'],
    alarm: ['cdm', 'nms'],
    select: ['switch', radio],
    buc: ['ifTx', 'buc'],
    lnb: ['lnb', 'ifRx'],
    antenna: ['feed', 'antenna'],
    management: ['nms', 'switch'],
    rx2: ['ifRx', 'cel'],
  };
}
export function cableFor(s: State, key: string): Cable | null {
  return connectors.includes(key) ? new Cable(key, installedCables(s)[key], s.connections[key]) : null;
}

// Read model only: never serialize classes into evidence. An installed but
// unused unit is not in the active path, even if it still has power.
export class StationNode {
  readonly kind: string;
  readonly parameters: string[];
  readonly alarms: Alarm[];
  readonly backup: boolean;
  readonly active: boolean;
  readonly connectedTo: string[];
  readonly cables: Cable[];
  readonly stopped: boolean;
  constructor(
    readonly id: NodeId,
    view: Snapshot,
    cables: Cable[],
  ) {
    this.kind = kinds[id];
    this.parameters = params.filter((p) => p.unit === id).map((p) => p.key);
    this.alarms = view.alarms.filter((a) => a.unit === id);
    this.backup = !!view.backup[id];
    this.stopped = view.stopTx === id || view.stopRx === id;
    this.cables = cables.filter((c) => c.ends.includes(id));
    const peers = new Set<string>();
    for (const path of Object.values(view.paths)) {
      const i = path.indexOf(id);
      if (i < 0) continue;
      if (i > 0) peers.add(path[i - 1]);
      if (i + 1 < path.length) peers.add(path[i + 1]);
    }
    this.active = peers.size > 0 || ['power', 'weather', 'nms', 'switch', 'hub'].includes(id);
    this.connectedTo = [...peers];
  }
}
export function stationObjects(s: State): Record<string, StationNode> {
  const view = snapshot(s);
  const cables = Object.entries(installedCables(s)).map(
    ([key, ends]) => new Cable(key, ends, s.connections[key]),
  );
  return Object.fromEntries(
    (Object.keys(kinds) as NodeId[]).map((id) => [id, new StationNode(id, view, cables)]),
  );
}
