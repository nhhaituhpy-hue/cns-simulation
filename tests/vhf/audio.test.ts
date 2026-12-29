import { expect, it } from "vitest";
import { mix } from "@/modules/operations/vhf/mix";

const radio = {
  audio: true,
  sidetone: false,
  signal: true,
  connected: true,
  level: 100,
  side: 50,
  master: 50,
};
it("never plays a received signal through a closed or disconnected path", () => {
  expect(mix(radio).rx).toBeGreaterThan(0);
  expect(mix({ ...radio, connected: false }).rx).toBe(0);
  expect(mix({ ...radio, audio: false }).rx).toBe(0);
  expect(mix({ ...radio, signal: false }).noise).toBeGreaterThan(0);
  expect(mix({ ...radio, signal: false }).rx).toBe(0);
});
it("keeps sidetone separate from receiver mute and caps gain", () => {
  expect(
    mix({ ...radio, sidetone: true, audio: false }).sidetone,
  ).toBeGreaterThan(0);
  expect(mix({ ...radio, sidetone: true, master: 0 })).toEqual({
    rx: 0,
    noise: 0,
    sidetone: 0,
  });
  expect(mix({ ...radio, level: 1e6, master: 300 }).rx).toBeLessThanOrEqual(
    0.1,
  );
});
it("uses the TX monitor independently of squelch opening or closing the selected RX path", () => {
  expect(
    mix({ ...radio, connected: false, sidetone: true }).sidetone,
  ).toBeGreaterThan(0);
});
