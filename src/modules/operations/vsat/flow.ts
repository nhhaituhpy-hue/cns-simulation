import type { Chain, Snapshot } from "./engine";
export type Direction = "tx" | "rx";
export const directions: Direction[] = ["tx", "rx"];
// The network terminates at the hub. Never route an SCPC frame through the CEL.
export function route(chain: Chain, d: Direction, v?: FlowLink) {
  if (v?.paths) return v.paths[d];
  const base =
    chain === "scpc"
      ? ["service", "e1", "card", "mp", "cdm"]
      : ["lan", "switch", "cel"];
  const uplink = d === "tx";
  const path = [
    ...base,
    ...(uplink ? ["ifTx", "buc"] : ["ifRx", "lnb"]),
    "feed",
    "antenna",
    "carrier",
    "satellite",
    "hub",
  ];
  return uplink ? path : path.reverse();
}
export type FlowLink = Pick<
  Snapshot,
  | "loss"
  | "stopTx"
  | "stopRx"
  | "queue"
  | "throughput"
  | "margin"
  | "burst"
  | "backup"
> &
  Partial<Pick<Snapshot, "paths" | "slot" | "allocated" | "directionLoss">>;
export function cutoff(chain: Chain, d: Direction, v: FlowLink) {
  const ids = route(chain, d, v),
    fault = d === "tx" ? v.stopTx : v.stopRx;
  if (!fault) return ids.length;
  const i = ids.indexOf(fault);
  return i < 0 ? 0 : i;
}
export function packets(
  chain: Chain,
  d: Direction,
  v: FlowLink,
  ms: number,
  grant?: Grant,
) {
  const slots = chain === "tdma" && d === "tx";
  const length = route(chain, d, v).length - 1,
    stop = cutoff(chain, d, v);
  if (!stop || (slots && !v.burst && !grant?.pulses.length)) return [];
  // Payload availability is bidirectional. Do not turn a TX interruption
  // into RX packet loss or vice versa.
  const loss =
    v.directionLoss?.[d] ??
    (stop > length && (v.stopRx || v.stopTx) ? 0 : v.loss);
  const faded = loss > 0 && v.margin < 2;
  const load = Math.min(1, Math.max(0, v.throughput) / 2048),
    rate = (1.2 + 1.7 * load) * (faded ? 0.68 : 1);
  const count = slots
    ? (grant?.pulses.length ?? 1) * 3
    : Math.ceil(4 + 8 * load);
  return Array.from({ length: count }, (_, id) => {
    const start = grant?.pulses[Math.floor(id / 3)] ?? 0;
    const progress =
      slots && grant
        ? (ms - start) * 0.001 * rate + (id % 3) * 0.14
        : (ms * 0.001 * rate + (slots ? id * 0.14 : (id * length) / count)) %
          length;
    const index = Math.floor(progress),
      fraction = progress - index;
    const dropped =
      (stop <= length && index === stop - 1 && fraction > 0.52) ||
      (stop > length &&
        loss > 0 &&
        (id * 37 + 13) % 100 < loss &&
        fraction > 0.6);
    return {
      id,
      index,
      fraction,
      dropped,
      radius: 2.6 + load * 1.8,
      color: dropped
        ? "#ff665c"
        : faded
          ? "#ffd94c"
          : d === "tx"
            ? "#4af0ff"
            : "#ffaf62",
    };
  }).filter((p) => p.index < stop && p.index < length);
}

export type Grant = { pulses: number[]; slot: number };
// Keep in-flight bursts after a grant ends. This cursor only changes playback,
// never the simulated clock, physical state or graded timeline.
export function advanceFlow(
  prev: Grant | undefined,
  chain: Chain,
  v: FlowLink,
  ms: number,
): Grant {
  const slot = Math.floor(ms / 200);
  const pulses = prev?.pulses.filter((t) => ms >= t && ms - t < 12000) ?? [];
  if (
    chain === "tdma" &&
    v.burst &&
    slot !== prev?.slot &&
    (!pulses.length || ms - pulses.at(-1)! >= 600)
  )
    pulses.push(ms);
  return { pulses: pulses.slice(-10), slot };
}
export function laneOffset(id: string, link: FlowLink) {
  return link.backup[id] ? 0.55 : 0;
}

export function peer(v: Pick<Snapshot, "paths">) {
  return v.paths.tx.at(-1) === "remote" ? "remote" : "hub";
}
