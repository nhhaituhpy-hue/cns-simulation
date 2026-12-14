import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminDashboard } from "@/components/admin/admin-dashboard";
import type { Scenario } from "@/lib/types";
import { useScenarioStore } from "@/stores/scenario-store";

function scenarioFixture(overrides: Partial<Scenario> = {}): Scenario {
  const scenario: Scenario = {
    id: "scenario-admin-test",
    title: "Kiểm tra Sensor A",
    description: "Kịch bản dùng để kiểm tra thao tác xóa trong dashboard.",
    difficulty: "medium",
    createdAt: "2026-07-15T00:00:00.000Z",
    sites: [
      {
        id: "site-test",
        name: "Site kiểm tra",
        sensorA: {
          id: "site-test-A",
          sensorLabel: "A",
          status: "red",
          ipAddress: "10.10.1.3",
          name: "Quadrant ADS-B sensor A",
        },
        sensorB: null,
      },
    ],
    targetSensorId: "site-test-A",
    targetLoginUser: "sysadmin",
    expectedActions: [],
  };

  return { ...scenario, ...overrides };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(url.startsWith("/api/ai/") ? { jobs: [] } : [])))));
  useScenarioStore.setState({
    scenarios: [scenarioFixture()],
    isHydrated: true,
    storageError: null,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useScenarioStore.setState({
    scenarios: [],
    isHydrated: false,
    storageError: null,
  });
});

describe("AdminDashboard", () => {
  it("offers guided creation and opens the selected ADS-B scenario in the native simulation", async () => {
    await act(async () => { render(<AdminDashboard activeModule="ads-b" />); });

    expect(screen.getByRole("link", { name: "Tạo kịch bản" })).toHaveAttribute("href", "/authoring/ads-b/create");
    expect(screen.getByRole("link", { name: "Tạo kịch bản" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tạo kịch bản bằng AI" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Mở simulator: Kiểm tra Sensor A" }),
    ).toHaveAttribute(
      "href",
      "/student/simulation?id=scenario-admin-test",
    );
  });

  it("sorts newest scenarios first and shows matching ordinal numbers", async () => {
    useScenarioStore.setState({
      scenarios: [
        scenarioFixture({
          id: "scenario-older",
          title: "Kịch bản cũ hơn",
          createdAt: "2026-07-14T00:00:00.000Z",
        }),
        scenarioFixture({
          id: "scenario-newer",
          title: "Kịch bản mới hơn",
          createdAt: "2026-07-13T00:00:00.000Z",
          updatedAt: "2026-07-16T00:00:00.000Z",
        }),
      ],
      isHydrated: true,
    });

    await act(async () => { render(<AdminDashboard activeModule="ads-b" />); });

    const markers = screen.getAllByLabelText(/Kịch bản số/);
    expect(markers[0]).toHaveTextContent("01");
    expect(markers[0].closest("tr")).toHaveTextContent("Kịch bản mới hơn");
    expect(markers[1]).toHaveTextContent("02");
    expect(markers[1].closest("tr")).toHaveTextContent("Kịch bản cũ hơn");
  });

  it("shows scenario details and deletes only after confirmation", async () => {
    const user = userEvent.setup();
    render(<AdminDashboard activeModule="ads-b" />);

    expect(screen.getByText("Kiểm tra Sensor A")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "Xóa kịch bản: Kiểm tra Sensor A",
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Xóa kịch bản này?" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Kiểm tra Sensor A/)).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Xóa kịch bản" }));

    await waitFor(() =>
      expect(screen.queryByText("Kiểm tra Sensor A")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Chưa có kịch bản")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tạo kịch bản" })).toHaveAttribute("href", "/authoring/ads-b/create");
    expect(screen.getAllByRole("link", { name: "Tạo kịch bản" })).toHaveLength(1);
  });
});
