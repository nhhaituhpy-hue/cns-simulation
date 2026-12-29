import type { Command, Snapshot, State } from "./engine";

export type PanelProps = {
  state: State;
  view: Snapshot;
  send: (command: Command) => void;
  lang: "vi" | "en";
};
