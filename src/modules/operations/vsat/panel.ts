import type { Command, State, Snapshot } from "./engine";
export type Panel =
  | "network"
  | "diagram"
  | "rack"
  | "rear"
  | "mp"
  | "cdm"
  | "cel"
  | "modem"
  | "buc"
  | "nms"
  | "link";
export type PanelProps = {
  state: State;
  view: Snapshot;
  send: (command: Command) => void;
  lang: "vi" | "en";
  select: (node: string) => void;
  open: (panel: Panel, node?: string) => void;
  selected: string;
  disabled: boolean;
  remainingEvents?: number;
};
