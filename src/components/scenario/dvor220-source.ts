import type { AuthoringField } from "@/lib/ai/scenario-authoring/types";

// The grouped switches mirror Transmitter Setup. A source change only writes
// the corresponding flag, never the stored station or transmitter setpoints.
const groups: { flag: string; title: string; fields: Record<string, string> }[] = [
  { flag: "useStationAzimuth", title: "phương vị", fields: { azimuthOffsetDeg: "Độ lệch phương vị" } },
  {
    flag: "useStationModulation", title: "điều chế 30 Hz và Voice",
    fields: { am30HzPercent: "Độ sâu điều chế 30 Hz", voiceModulationPercent: "Độ sâu điều chế Voice" },
  },
  {
    flag: "useStationIdent", title: "mã và điều chế IDENT",
    fields: { identModulationPercent: "Độ sâu điều chế IDENT", identCode: "Mã nhận dạng IDENT" },
  },
];

export function dvor220Source(field: AuthoringField, fields: AuthoringField[]) {
  const [, tx, key] = field.id.match(/^configuration\.transmitters\.(tx[12])\.(\w+)$/) ?? [];
  if (!tx) return;
  const group = groups.find(g => Object.hasOwn(g.fields, key));
  if (!group) return;
  const flag = fields.find(f => f.id === `configuration.transmitters.${tx}.${group.flag}`);
  const station = fields.find(f => f.id === `configuration.station.${key}`);
  if (!flag || !station) return;
  return { flag, station, tx: tx.toUpperCase(), title: group.title, label: group.fields[key] };
}

export function isDvor220SourceFlag(field: AuthoringField) {
  const match = field.id.match(/^configuration\.transmitters\.tx[12]\.(\w+)$/);
  return match && groups.some(group => group.flag === match[1]);
}

export function dvor220SearchTerms(field: AuthoringField) {
  const key = field.id.split(".").at(-1)!;
  const group = groups.find(g => Object.hasOwn(g.fields, key));
  if (!group) return "";
  if (field.id.startsWith("configuration.station.")) return group.fields[key];
  const parent = field.id.slice(0, -key.length);
  return `${group.fields[key]} ${parent}${group.flag}`;
}
