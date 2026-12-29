import { render } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { Diagram } from "@/modules/operations/vsat/Diagram";
import { initial, snapshot } from "@/modules/operations/vsat/engine";
it("tracks exactly one visible TX packet when the first burst has left", () => {
  const state = initial({ chain: "tdma" });
  const view = snapshot(state);
  const { container } = render(
    <Diagram
      state={state}
      view={view}
      send={vi.fn()}
      lang="en"
      select={vi.fn()}
      open={vi.fn()}
      selected="cel"
      disabled={false}
      grant={{ slot: 30, pulses: [0, 5600] }}
      time={6000}
      visible
      track
      gate
    />,
  );
  const lanes = container.querySelectorAll("svg");
  expect(lanes[0].querySelectorAll("circle").length).toBeGreaterThan(0);
  expect(lanes[0].querySelectorAll("circle[stroke=white]")).toHaveLength(1);
  expect(lanes[1].querySelectorAll("circle[stroke=white]")).toHaveLength(0);
});
