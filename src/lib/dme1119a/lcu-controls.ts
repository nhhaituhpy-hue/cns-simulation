import type { DmePmdtData } from "@/lib/dme-types";

export type DmeLcuRoutingCommand = "main" | "antenna" | "load" | "off";
export type DmeLcuCommand = DmeLcuRoutingCommand | "local" | "integral-bypass" | "standby-bypass" | "silence" | "reset";

type TransmitterStatus = DmePmdtData["monitorTransmitterStatus"];
type RouteUpdate = Partial<Pick<TransmitterStatus, "mainSelect" | "antennaSelect">> & {
  transmitterOn: Partial<TransmitterStatus["transmitterOn"]>;
};

/** Computes the physical command's relay and power writes, not an RF measurement. */
export function dmeLcuRoute(data: DmePmdtData, command: DmeLcuRoutingCommand, tx?: 1 | 2):
  { route: RouteUpdate } | { reason: string } {
  if (tx !== 1 && tx !== 2) return { reason: "Select TX1 or TX2." };
  const dual = data.rmsConfigStation.transmitterConfig === "Dual Transmitters";
  if (!dual && tx === 2) return { reason: "TX2 is unavailable in Single Transmitter mode." };
  const selected = tx === 1 ? "tx1" : "tx2";
  if (command === "off") return { route: { transmitterOn: { [selected]: false } } };
  if (data.rmsStatus.interlocked) return { reason: "Interlocked Off inhibits transmitter start." };

  const hotStandby = dual && data.rmsConfigStation.hotStandby;
  const otherTx = tx === 1 ? 2 : 1;
  const other = tx === 1 ? "tx2" : "tx1";
  if (command === "load") {
    if (!hotStandby) return { reason: "LOAD requires a dual hot-standby station." };
    return { route: { antennaSelect: otherTx, transmitterOn: { [selected]: true } } };
  }
  return {
    route: {
      ...(command === "main" ? { mainSelect: tx } : {}),
      antennaSelect: tx,
      transmitterOn: { [selected]: true, [other]: hotStandby },
    },
  };
}
