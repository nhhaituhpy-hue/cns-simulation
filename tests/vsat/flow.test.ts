import { it, expect } from "vitest";
import { route, packets } from "@/modules/operations/vsat/flow";
const link = {
  loss: 0,
  stopTx: "",
  stopRx: "",
  queue: 0,
  throughput: 1024,
  margin: 5,
  burst: true,
  backup: {},
};
it("models receive via LNB, loss at a segment and return channel slots", () => {
  expect(route("scpc", "rx")).toContain("lnb");
  expect(route("scpc", "rx")).not.toContain("buc");
  expect(route("tdma", "tx")).not.toContain("mp");
  expect(packets("tdma", "tx", { ...link, burst: false }, 6000)).toEqual([]);
  expect(
    packets("tdma", "rx", { ...link, burst: false }, 6000).length,
  ).toBeGreaterThan(1);
  const bad = packets(
    "scpc",
    "tx",
    { ...link, stopTx: "buc", throughput: 0, loss: 100 },
    6000,
  );
  expect(bad.length).toBeGreaterThan(0);
  expect(bad.every((p) => p.index < route("scpc", "tx").indexOf("buc"))).toBe(
    true,
  );
  expect(packets("scpc", "tx", link, 6001)).not.toEqual(
    packets("scpc", "tx", link, 6000),
  );
});
it("keeps a packet in flight between allocated slots, with a visible standby lane", async () => {
  const { advanceFlow, laneOffset } =
    await import("@/modules/operations/vsat/flow");
  const slot = advanceFlow(undefined, "tdma", { ...link, burst: true }, 100);
  const quiet = advanceFlow(slot, "tdma", { ...link, burst: false }, 350);
  expect(quiet.pulses.length).toBeGreaterThan(0);
  expect(quiet.pulses[0]).toBe(100);
  expect(
    advanceFlow(quiet, "tdma", { ...link, burst: false }, 30000).pulses,
  ).toEqual([]);
  expect(laneOffset("cdm", { ...link, backup: { cdm: true } })).toBeGreaterThan(
    0,
  );
  expect(laneOffset("cdm", link)).toBe(0);
});
it("uses a real mesh far end and never points at the local rack", async () => {
  const { initial, snapshot } =
    await import("@/modules/operations/vsat/engine");
  const { peer } = await import("@/modules/operations/vsat/flow");
  const view = snapshot(
    initial({ chain: "tdma", values: { profile: "Mesh", meshHub: true } }),
  );
  expect(peer(view)).toBe("remote");
  expect(route("tdma", "tx", view).at(-1)).toBe(peer(view));
  expect(route("tdma", "rx", view)[0]).toBe(peer(view));
});
it("does not mark a healthy receive path as dropped when only the BUC is muted", async () => {
  const { initial, snapshot } =
    await import("@/modules/operations/vsat/engine");
  const view = snapshot(initial({ values: { mute: true } }));
  expect(view.stopRx).toBe("");
  expect(view.stopTx).toBe("buc");
  expect(view.loss).toBe(100);
  const rx = packets("scpc", "rx", view, 2000);
  expect(rx.length).toBeGreaterThan(0);
  expect(rx.every((x) => !x.dropped)).toBe(true);
});
