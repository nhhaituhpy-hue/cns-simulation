import type { DmePmdtData } from "@/lib/dme-types";
import { extractDme1119aConfig, hydrateDme1119aData, type Dme1119aPersistedConfig } from "./dme-1119a";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Copy changed leaves only: live data and the persisted profile can disagree
// even before Apply. Keep unrelated fields in the target, including runtime
// fields when projecting a clean profile back onto the local backup.
function overlayChanges(target: unknown, before: unknown, after: unknown): unknown {
  if (Object.is(before, after)) return target;
  if (Array.isArray(target) && Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
    return after.map((value, index) => overlayChanges(target[index], before[index], value));
  }
  if (isRecord(target) && isRecord(before) && isRecord(after)) {
    const result = { ...target };
    for (const key of Object.keys(after)) {
      result[key] = overlayChanges(target[key], before[key], after[key]);
    }
    return result;
  }
  return after;
}

export function projectDme1119aApply(
  applied: Dme1119aPersistedConfig,
  live: DmePmdtData,
  draft: DmePmdtData,
  accepted: DmePmdtData,
  powerIntent: Partial<DmePmdtData["monitorTransmitterStatus"]["transmitterOn"]>,
): Dme1119aPersistedConfig {
  const next = overlayChanges(applied, extractDme1119aConfig(live), extractDme1119aConfig(accepted)) as Dme1119aPersistedConfig;
  const savedRoute = applied.monitorTransmitterStatus;
  const liveRoute = live.monitorTransmitterStatus;
  const draftRoute = draft.monitorTransmitterStatus;
  const layoutChanged = draft.rmsConfigStation.transmitterConfig !== live.rmsConfigStation.transmitterConfig;
  const standbyChanged = draft.rmsConfigStation.hotStandby !== live.rmsConfigStation.hotStandby;
  // An explicit selector/equipment edit stages a coupled route. Include its
  // companion relay/power values even if they already match the live LCU.
  const routeEdited = layoutChanged || liveRoute.mainSelect !== draftRoute.mainSelect || liveRoute.antennaSelect !== draftRoute.antennaSelect;
  const routing = next.monitorTransmitterStatus;
  routing.mainSelect = routeEdited ? draftRoute.mainSelect : savedRoute.mainSelect;
  routing.antennaSelect = routeEdited ? draftRoute.antennaSelect : savedRoute.antennaSelect;
  routing.transmitterOn = routeEdited ? { ...draftRoute.transmitterOn } : {
    tx1: liveRoute.transmitterOn.tx1 !== draftRoute.transmitterOn.tx1 ? draftRoute.transmitterOn.tx1 : savedRoute.transmitterOn.tx1,
    tx2: liveRoute.transmitterOn.tx2 !== draftRoute.transmitterOn.tx2 ? draftRoute.transmitterOn.tx2 : savedRoute.transmitterOn.tx2,
  };
  if (standbyChanged && !routeEdited && !next.rmsConfigStation.hotStandby) {
    // Draft power was normalized using the live antenna path, which might
    // have been switched by the LCU. Normalize against the projected path.
    routing.transmitterOn = hydrateDme1119aData({
      ...next, monitorTransmitterStatus: { ...routing, transmitterOn: { ...savedRoute.transmitterOn, ...powerIntent } },
    }).monitorTransmitterStatus.transmitterOn;
  }
  return next;
}

export function projectDme1119aLocalBackup(backup: DmePmdtData, config: Dme1119aPersistedConfig): DmePmdtData {
  return overlayChanges(backup, extractDme1119aConfig(backup), config) as DmePmdtData;
}
