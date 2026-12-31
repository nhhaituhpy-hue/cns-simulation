import type { Workstation } from "./workstations";

export type Unit = "tx" | "rx";
export type Source = "front" | "rear" | "rcms" | "mdt" | "rrc" | "trainer" | "system" | "diagram";
export type KeyInput = Source | "rrc2" | "rrc3" | "rrc4";
export type Value = string | number | boolean;
export type Values = Record<string, Value>;
export type Command = {
  type:
    | "set"
    | "power"
    | "press"
    | "release"
    | "ack"
    | "recall"
    | "store"
    | "access"
    | "main"
    | "inspect"
    | "tick"
    | "connect"
    | "fault";
  source: Source;
  // RRC and VCS share an ED-137 input. Only scoped exercises identify the desk.
  operatorPanel?: "rrc" | "vcs";
  unit?: Unit;
  end?: Unit | "psu";
  key?: string;
  value?: Value;
  ms?: number;
  pin?: string;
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
export type Alarm = {
  id: string;
  unit: Unit | "psu" | "system";
  title: string;
  severity: "alarm" | "alert";
  ack: boolean;
  module: string;
  page: number;
  cause: string;
  action: string;
};
export type Flags = Record<string, boolean>;
export type Options = {
  values?: Values;
  connections?: Flags;
  faults?: Flags;
  allowed?: string[];
  allowedPanels?: readonly Workstation[];
  pin?: string;
  runId?: string;
  scenarioId?: string;
};
export type State = {
  version: 1;
  customPin: boolean;
  handover?: "standby";
  savedPreset: Partial<Record<Unit, Values>>;
  muteUntil: number;
  keepaliveAt: number | null;
  started: Record<Unit, number>;
  now: number;
  runId: string;
  scenarioId: string;
  values: Values;
  stored: Values;
  connections: Flags;
  plugs?: Flags;
  faults: Flags;
  events: Event[];
  channels: Record<Unit, number[]>;
  storedChannels: Record<Unit, number[]>;
  allowed?: string[];
  allowedPanels?: readonly Workstation[];
  history: { at: number; alarm: Alarm; status: "active" | "cleared" | "ack" }[];
  held: Partial<Record<KeyInput, number>>;
  expired: Partial<Record<KeyInput, boolean>>;
  on: Record<Unit, boolean>;
  boot: Record<Unit, number>;
  last: Record<Unit, number>;
  dirty: Record<Unit, boolean>;
  ack: string[];
  open: boolean;
  backupAt: number | null;
  backupUnit: Unit | null;
  sipAt: number | null;
  tailAt: number | null;
};
type Supply = "AC" | "DC" | "OFF";
export type Snapshot = {
  tx: boolean;
  rx: boolean;
  psu: boolean;
  txSource: Supply;
  rxSource: Supply;
  volts: number;
  txStandby: boolean;
  rxStandby: boolean;
  backup: boolean;
  keyed: boolean;
  timeout: boolean;
  watts: number;
  low: boolean;
  swr: number; // Simulated load condition for foldback and alarm, not a live reading.
  measuredSwr: number | null;
  sq: boolean;
  audio: boolean;
  sidetone: boolean;
  signal: boolean;
  lan1: boolean;
  lan2: boolean;
  rcms: boolean;
  mdt: boolean;
  sip: "disconnected" | "connecting" | "connected" | "failed";
  alarms: Alarm[];
  txAudio: boolean;
  psuBite: boolean;
  trxIP: boolean;
  txNet: boolean;
  rxNet: boolean;
  monitorLine: boolean;
  linked: boolean;
  txAux1: boolean;
  txAux6: boolean;
  rxAux1: boolean;
  rxBusy: boolean;
  muted: boolean;
  audioGain: number;
  modulation: number;
  measuredRssi: number;
  sct: boolean;
  audioInput: string;
  txCurrent: number;
  rxCurrent: number;
  relay: boolean;
  snmp: boolean;
  tcp: boolean;
  rtp: boolean;
  recorder: boolean;
  sessions: number;
  maxSessions: number;
  headset: boolean;
  speaker: boolean;
  line: boolean;
  voip: boolean;
  txBoot: boolean;
  rxBoot: boolean;
};
export type Param = {
  key: string;
  unit: Unit | "system";
  label: string;
  group: string;
  level: number;
  default: Value;
  min?: number;
  max?: number;
  step?: number;
  options?: Value[];
  suffix?: string;
  page: number;
  fidelity: "manual-backed" | "training-model" | "stored-only";
};
