export type Chain = 'scpc' | 'tdma';
export type Value = number | string | boolean;
export type Values = Record<string, Value>;
export type Flags = Record<string, boolean>;
export type Source = 'front' | 'rear' | 'web' | 'nms' | 'snmp' | 'telnet' | 'diagram' | 'trainer' | 'system';
export type Command = {
  type:
    | 'set'
    | 'connect'
    | 'fault'
    | 'reboot'
    | 'save'
    | 'restore'
    | 'ack'
    | 'clear'
    | 'inspect'
    | 'tick'
    | 'access'
    | 'switch';
  source: Source;
  key?: string;
  value?: Value;
  ms?: number;
};
export type Event = {
  seq: number;
  at: number;
  command: Command;
  accepted: boolean;
  reason: string;
  before?: Value;
  after?: Value;
  runId: string;
  scenarioId: string;
};
export type Options = {
  chain?: Chain;
  values?: Values;
  connections?: Flags;
  faults?: Flags;
  allowed?: string[];
  runId?: string;
  scenarioId?: string;
};
export type State = {
  now: number;
  runId: string;
  scenarioId: string;
  chain: Chain;
  values: Values;
  stored: Values;
  connections: Flags;
  faults: Flags;
  events: Event[];
  access: Record<string, string>;
  allowed?: string[];
  bootUntil: Record<string, number>;
  selectedBackup: Flags;
  acknowledged: Flags;
  history: Alarm[];
  cdmLog: { at: number; kind: 'Fault' | 'Clear'; title: 'Demod Lock' }[];
  feedbackAt: number | null;
};
export type Alarm = {
  id: string;
  unit: string;
  title: string;
  vi: string;
  severity: 'critical' | 'major' | 'minor' | 'warning';
  ack: boolean;
  page: number;
};
export type Snapshot = {
  power: Flags;
  management: Flags;
  backup: Flags;
  alarms: Alarm[];
  tx: boolean;
  rx: boolean;
  lock: boolean;
  sync: boolean;
  service: boolean;
  ebNo: number;
  esNo: number;
  cn: number;
  margin: number;
  rxLevel: number;
  txPower: number;
  temperature: number;
  current: number;
  throughput: number;
  latency: number;
  loss: number;
  directionLoss: { tx: number; rx: number };
  queue: number;
  burst: boolean;
  stopTx: string;
  stopRx: string;
  rainLoss: number;
  pointingLoss: number;
  boost: number;
  capacity: number;
  allocated: number;
  slot: number;
  modcod: string;
  e1Sync: boolean;
  rx1: boolean;
  rx2: boolean;
  lan1: boolean;
  lan2: boolean;
  paths: { tx: string[]; rx: string[] };
};
export type Param = {
  key: string;
  unit: string;
  label: string;
  vi: string;
  group: string;
  default: Value;
  min?: number;
  max?: number;
  step?: number;
  options?: Value[];
  suffix?: string;
  page: number;
  fidelity: 'manual-backed' | 'training-model' | 'stored-only';
  trainer?: boolean;
};
