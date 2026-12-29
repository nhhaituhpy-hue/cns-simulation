import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { push, redirect, notFound } = vi.hoisted(() => ({
  push: vi.fn(),
  redirect: vi.fn((path: string): never => { throw new Error(`redirect:${path}`); }),
  notFound: vi.fn((): never => { throw new Error("not found"); }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push,
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  redirect,
  notFound,
}));

import SimulatorSoftwarePage, { generateStaticParams } from "@/app/simulator/software/[moduleId]/page";
import { getSimulatorModule, TRAINING_MODULES } from "@/modules/core/registry";
import { SimulatorCatalog } from "@/modules/simulator/simulator-catalog";
import { TrainingWorkspaceCatalog } from "@/modules/training/training-workspace";

function cardForHeading(name: string) {
  const card = screen.getByRole("heading", { name }).closest("article");
  if (!card) throw new Error(`Card not found for ${name}`);
  return within(card);
}

describe("operations software availability", () => {
  it("lists each model once and preserves the native DVOR software launch", () => {
    render(<SimulatorCatalog />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "DVOR 1150", "DVOR 1150A", "DME 1119A", "DVOR 220", "DME 320", "ADS-B", "VHF", "VSAT",
    ]);
    const device = cardForHeading("DVOR 1150");
    expect(device.getByRole("link", { name: "Sơ đồ khối DVOR 1150" })).toHaveAttribute("href", "/simulator/dvor-1150/block-diagram");
    fireEvent.click(device.getByRole("button", { name: "Phần mềm khai thác" }));
    expect(push).toHaveBeenCalledExactlyOnceWith("/simulator/dvor-1150");
    expect(device.getByRole("button", { name: "Đang mở…" })).toBeDisabled();
    expect(getSimulatorModule("dvor-1150")).toMatchObject({ category: "device", routes: { simulator: "/simulator/dvor-1150" } });
    expect(TRAINING_MODULES.filter(({ id }) => id === "dvor-1150")).toHaveLength(1);
  });

  it.each([
    ["DVOR 1150", "/simulator/dvor-1150"],
    ["DVOR 1150A", "/simulator/dvor-1150a"],
    ["DME 1119A", "/simulator/dme-1119a"],
    ["DVOR 220", "/simulator/software/dvor-220"],
    ["DME 320", "/simulator/software/dme-320"],
    ["ADS-B", "/simulator/ads-b"],
    ["VHF", "/simulator/software/vhf"],
  ])("opens the two distinct tools on the %s card", (name, route) => {
    push.mockClear();
    render(<SimulatorCatalog />);
    const card = cardForHeading(name);
    expect(card.getByRole("link", { name: `Sơ đồ khối ${name}` })).toHaveAttribute("href", `${route}/block-diagram`);
    fireEvent.click(card.getByRole("button", { name: "Phần mềm khai thác" }));
    expect(push).toHaveBeenCalledExactlyOnceWith(route);
  });

  it.each(["VSAT"])("does not offer unavailable tools on the %s card", (name) => {
    render(<SimulatorCatalog />);
    const card = cardForHeading(name);
    expect(card.getByText("Đang hoàn thiện")).toBeVisible();
    expect(card.queryByRole("link")).not.toBeInTheDocument();
    expect(card.queryByRole("button")).not.toBeInTheDocument();
  });

  it("redirects the Operations URL to the native PMDT and preserves the query", async () => {
    expect(generateStaticParams()).toContainEqual({ moduleId: "dvor-1150" });
    const params = Promise.resolve({ moduleId: "dvor-1150" });
    await expect(SimulatorSoftwarePage({ params, searchParams: Promise.resolve({}) }))
      .rejects.toThrow("redirect:/simulator/dvor-1150");
    await expect(SimulatorSoftwarePage({ params, searchParams: Promise.resolve({ review: "1", scenarioId: "a/b", item: ["x", "y"] }) }))
      .rejects.toThrow("redirect:/simulator/dvor-1150?review=1&scenarioId=a%2Fb&item=x&item=y");
  });

  it.each(["dvor-1150a", "dme-1119a"])("does not add an Operations alias for %s", async (moduleId) => {
    await expect(SimulatorSoftwarePage({ params: Promise.resolve({ moduleId }), searchParams: Promise.resolve({}) }))
      .rejects.toThrow("not found");
  });

  it("marks the completed MOPIENS simulator workspaces as available", () => {
    render(<SimulatorCatalog />);

    expect(cardForHeading("DVOR 220").getByRole("button", { name: "Phần mềm khai thác" })).toBeEnabled();
    expect(cardForHeading("DME 320").getByRole("button", { name: "Phần mềm khai thác" })).toBeEnabled();
  });

  it("marks DVOR 220 and DME 320 authoring workspaces as available", () => {
    render(<TrainingWorkspaceCatalog mode="authoring" />);

    expect(cardForHeading("DVOR 220").getByRole("link", { name: "Mở kịch bản" })).toHaveAttribute(
      "href",
      "/authoring/dvor-220",
    );
    expect(cardForHeading("DME 320").getByRole("link", { name: "Mở kịch bản" })).toHaveAttribute(
      "href",
      "/authoring/dme-320",
    );
  });

  it("marks the DVOR 220 and DME 320 review workspaces as available", () => {
    render(<TrainingWorkspaceCatalog mode="review" />);

    expect(cardForHeading("DVOR 220").getByRole("link", { name: "Vào ôn tập" })).toHaveAttribute(
      "href",
      "/review/dvor-220",
    );
    expect(cardForHeading("DME 320").getByRole("link", { name: "Vào ôn tập" })).toHaveAttribute(
      "href",
      "/review/dme-320",
    );
  });
});
