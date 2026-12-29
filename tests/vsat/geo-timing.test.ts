import { expect, it } from "vitest";
import { geoBursts } from "@/modules/operations/vsat/Geo";
it("gates TDMA at 200ms per allocated slot and hands a burst across GEO after one simulated second", () => {
  expect(geoBursts(0, 0, true)).toEqual([]);
  expect(geoBursts(200, 1, true).some((f) => f === 0)).toBe(false);
  expect(geoBursts(200, 2, true)).toContain(0);
  expect(geoBursts(400, 2, true)).toEqual(geoBursts(1400, 2, false));
  expect(geoBursts(1000, 1, true)).toContain(0);
});
