import type { State, Unit } from "./engine-types";
export type End = Unit | "psu";
// The first end is the loose plug when an older exercise starts with a broken circuit.
// LAN and AUX represent two independent drops, not a cord between the radios.
const topology: Record<string, readonly End[]> = {
  link: ["tx", "rx"],
  rem: ["tx", "psu"],
  txDc: ["tx", "psu"],
  lan1: ["tx", "rx"],
  lan2: ["tx", "rx"],
  aux: ["tx", "rx"],
};
export function ends(s: State, key: string): readonly End[] {
  if (key === "rxAnt" && s.values.sharedAntenna) return ["rx", "tx"];
  return Object.hasOwn(topology, key) ? topology[key] : [];
}
export function split(key: string) {
  return key === "lan1" || key === "lan2" || key === "aux";
}
export function attached(s: State, key: string, end: End) {
  const pins = ends(s, key);
  if (!pins.length) return !!s.connections[key];
  if (!pins.includes(end)) return false;
  return (
    s.plugs?.[key + ":" + end] ??
    (s.connections[key] || (!split(key) && pins[0] !== end))
  );
}
export function setCable(s: State, key: string, value: boolean, end?: End) {
  const pins = ends(s, key);
  if (end && !pins.includes(end)) return false;
  if (!pins.length || !end) {
    if (s.plugs) {
      for (const p of ["tx", "rx", "psu"]) delete s.plugs[key + ":" + p];
    }
    s.connections[key] = value;
    return true;
  }
  const plugs = { ...s.plugs };
  for (const pin of pins)
    plugs[key + ":" + pin] = pin === end ? value : attached(s, key, pin);
  s.plugs = plugs;
  s.connections[key] = pins.every((pin) => plugs[key + ":" + pin]);
  return true;
}
