import type { Command } from "./engine-types";

export const workstations = ["rack", "rear", "diagram", "rcms", "mdt", "rrc", "vcs"] as const;
export type Workstation = (typeof workstations)[number];

export function validWorkstations(x: unknown): x is Workstation[] {
  return Array.isArray(x) && x.length > 0 && x.length <= workstations.length &&
    new Set(x).size === x.length && x.every((id) => workstations.includes(id));
}

export function workstationName(id: Workstation, lang: "vi" | "en") {
  if (id === "rack") return lang === "vi" ? "Mặt trước" : "Front panel";
  if (id === "rear") return lang === "vi" ? "Mặt sau" : "Rear panel";
  if (id === "diagram") return lang === "vi" ? "Sơ đồ khối" : "Block diagram";
  return id.toUpperCase();
}

export function workstationSummary(panels: readonly Workstation[], lang: "vi" | "en") {
  const label = lang === "vi" ? "Vị trí được phép" : "Allowed workstations";
  return `${label}: ${panels.map((id) => workstationName(id, lang)).join(", ")}`;
}

// Distinguish actual controls from the broader legacy protocol. The two
// operator consoles share the same wire source and radio settings.
export function hasControl(panel: Workstation, type: Command["type"], key = "") {
  switch (panel) {
    case "rack":
      if (type === "connect") return key === "mic" || key === "headset";
      if (type === "ack" && (key === "txPowerLoss" || key === "rxPowerLoss")) return false;
      return type !== "tick" && type !== "fault";
    case "rear": return type === "connect";
    case "diagram": return type === "inspect";
    case "rcms":
    case "mdt":
      return type === "inspect" || (type === "ack" && panel === "rcms") ||
        type === "recall" || type === "store" || (type === "set" && !key.endsWith("Service"));
    case "vcs":
    case "rrc":
      return type === "press" || type === "release" || type === "recall" ||
        (type === "set" && ["txFrequency", "rxFrequency", "txStandby", "rxStandby",
          "squelch", "voipVolume", "sidetoneLevel"].includes(key));
  }
}

// Both the interactive engine and server replay use the assigned list, never
// one supplied by a journal. Unscoped v1 journals have no operator metadata.
export function permitsCommand(panels: readonly Workstation[] | undefined, c: Command) {
  if (!panels) return c.operatorPanel === undefined;
  if (c.source === "system") return c.type === "tick";
  if (c.source === "trainer") return false;
  const panel = c.source === "rrc" ? c.operatorPanel : c.source === "front" ? "rack" : c.source;
  return !!panel && panels.includes(panel) && hasControl(panel, c.type, c.key);
}
