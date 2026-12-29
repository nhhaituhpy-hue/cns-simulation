import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DME_320_SOFTWARE_MODULE } from "@/modules/operations/dme-320";
import { DVOR_220_SOFTWARE_MODULE } from "@/modules/operations/dvor-220";
import { OperationsSoftwareSimulator } from "@/modules/operations/software-module-pages";
import { VHF_SOFTWARE_MODULE } from "@/modules/operations/vhf";
import { VSAT_SOFTWARE_MODULE } from "@/modules/operations/vsat";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

describe("operations software route dispatcher", () => {
  it.each([
    {
      module: DVOR_220_SOFTWARE_MODULE,
      name: "DVOR 220",
      applicationLabel: "MOPIENS 220 DVOR PMDT",
    },
    {
      module: DME_320_SOFTWARE_MODULE,
      name: "DME 320",
      applicationLabel: "MOPIENS 320 DME PMDT",
    },
  ])("renders the real $name simulator", ({ module, applicationLabel }) => {
    render(<OperationsSoftwareSimulator module={module} />);

    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/simulator");
    expect(screen.getByLabelText(applicationLabel)).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Connection List" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Ranh giới module đã sẵn sàng" })).not.toBeInTheDocument();
  });

  it("opens TR7750 and carries physical changes to the diagram", () => {
    render(<OperationsSoftwareSimulator module={VHF_SOFTWARE_MODULE} />);
    expect(screen.getByLabelText("Jotron TR7750")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Mặt sau" }));
    fireEvent.click(screen.getByRole("button", { name: "PSU AC INPUT" }));
    fireEvent.click(screen.getByRole("button", { name: "Sơ đồ khối" }));
    expect(screen.getByRole("button", { name: /PSU-7006.*DC/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(screen.getByRole("button", { name: "Rear panel" })).toBeVisible();
  });

  it("opens VSAT with independent SCPC and TDMA paths", () => {
    render(<OperationsSoftwareSimulator module={VSAT_SOFTWARE_MODULE} />);
    expect(screen.getByLabelText("VSAT TST")).toBeVisible();
    fireEvent.click(screen.getByRole("button",{name:"Sơ đồ khối"}));
    expect(screen.getByLabelText("Sơ đồ khối VSAT")).toHaveTextContent("MP4100");
    fireEvent.click(screen.getByRole("button",{name:"TDM/TDMA"}));
    expect(screen.getByLabelText("Sơ đồ khối VSAT")).toHaveTextContent("CEL-230");
    expect(screen.getByLabelText("Sơ đồ khối VSAT")).not.toHaveTextContent("MP4100");
  });
});
