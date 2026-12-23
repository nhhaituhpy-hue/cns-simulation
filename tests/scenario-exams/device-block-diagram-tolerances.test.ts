import { describe, expect, it } from "vitest";
import { DVOR_1150_BLOCK_BY_ID } from "@/modules/devices/dvor-1150/block-diagram-data";
import { DME_1119A_BLOCK_BY_ID } from "@/modules/devices/dme-1119a/block-diagram-data";
import { ADSB_BLOCK_BY_ID } from "@/modules/devices/adsb/block-diagram-data";

const point = (blockId: string, pointId: string) => {
  const block = (DVOR_1150_BLOCK_BY_ID.get(blockId as never) ?? DME_1119A_BLOCK_BY_ID.get(blockId as never))!;
  const found = block.testPoints.find((item) => item.id === pointId);
  if (!found) throw new Error(`missing ${blockId} ${pointId}`);
  return found;
};

describe("DVOR 1150 tolerances from the Rev. K manual", () => {
  it("cites the locked-loop targets on synthesizer and sideband points", () => {
    expect(point("frequency-synthesizer", "TP3")).toMatchObject({ nominal: "0.0 VDC", instrument: "DMM/DDM" });
    expect((point("frequency-synthesizer", "TP3") as { tolerance?: string }).tolerance).toContain("±0.05 VDC");
    expect((point("frequency-synthesizer", "TP4") as { nominal?: string }).nominal).toContain("2–8 VDC");
    expect((point("sideband-generator", "TP4 / TP7") as { tolerance?: string }).tolerance).toBe("±50 mV");
    expect((point("sideband-generator", "TP1 / TP10") as { tolerance?: string }).tolerance).toContain("3–6 Vpp");
    expect((point("test-generator", "TP3") as { tolerance?: string }).tolerance).toBe("±0.04 kHz");
  });
});

describe("DME 1119A internal supply test points", () => {
  it("documents the RMS and Interface CCA rails from the manual theory sections", () => {
    expect(point("rms", "TP14")).toMatchObject({ nominal: "+5 VDC" });
    expect(point("rms", "TP7")).toMatchObject({ nominal: "+3.3 VDC" });
    expect(point("rms", "TP3")).toMatchObject({ nominal: "+1.2 VDC" });
    expect(point("interface-card", "TP3")).toMatchObject({ nominal: "+24 VDC" });
    expect((point("interface-card", "TP3") as { source?: string }).source).toContain("§2.3.2.8.1");
  });
});

describe("ADS-B sensor maintenance readings", () => {
  it("carries the allowed ranges from the station procedure", () => {
    const sensor = ADSB_BLOCK_BY_ID.get("quadrant-sensor")!;
    const rails = sensor.testPoints ?? [];
    expect(rails.length).toBeGreaterThanOrEqual(10);
    const core = rails.find((item) => item.id === "VCORE")!;
    expect(core.nominal).toBe("1.2 V");
    expect(core.tolerance).toBe("1.0–1.4 V");
    expect(rails.find((item) => item.id === "TEMP")!.tolerance).toBe("−20…70 °C");
    expect(sensor.limits.some((limit) => limit.id === "sensor-rf-level")).toBe(true);
  });
});
