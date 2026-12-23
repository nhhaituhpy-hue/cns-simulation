import { describe, expect, it } from "vitest";
import { DVOR_BLOCKS } from "@/modules/devices/dvor-1150a/block-diagram-data";

describe("DVOR 1150A block diagram test point tolerances", () => {
  const point = (blockId: string, pointId: string) => {
    const block = DVOR_BLOCKS.find((item) => item.id === blockId);
    const found = block?.testPoints.find((item) => item.id === pointId);
    if (!found) throw new Error(`missing ${blockId} ${pointId}`);
    return found;
  };

  it("carries HC tolerance, instrument and page citation for synthesizer points", () => {
    const tp1 = point("synthesizer", "TP1");
    expect(tp1.nominal).toBe("0.0 VDC");
    expect(tp1.tolerance).toBe("±0.05 V (±50 mV)");
    expect(tp1.instrument).toBe("DMM/DVM");
    expect(tp1.source).toContain("HC IV.1");
    expect(tp1.source).toContain("TM §6.4.12");
    expect(point("synthesizer", "TP2").tolerance).toContain("2–8 V");
  });

  it("keeps the HC/TM conflict visible on the sideband phase error points", () => {
    const tp1 = point("sideband", "TP1 / TP7");
    expect(tp1.nominal).toBe("0.90–0.95 VDC");
    expect(tp1.tolerance).toContain("0.90–0.95 VDC");
    expect(tp1.instrument).toBe("DMM/DVM");
    expect(tp1.source).toContain("HC IV.3.1");
    const tp6 = point("sideband", "TP6");
    expect(tp6.tolerance).toContain("±50 mV");
    expect(tp6.tolerance).toContain("±0.1 VDC");
    expect(point("sideband", "TP4 / TP10").tolerance).toContain("2–10 VDC");
  });
});
