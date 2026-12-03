import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render as rtlRender } from "@testing-library/react";

import { SimulatorDashboard } from "@/components/home/simulator-dashboard";
import { AppShell } from "@/components/layout/app-shell";

afterEach(cleanup);

const mockUsePathname = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: mockUsePathname,
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/login/actions", () => ({ logoutAction: vi.fn() }));

const adminUser = {
  id: "admin-user",
  email: "admin@attech.com.vn",
  fullName: "Quản trị viên",
  workUnit: "Trung tâm Bảo đảm kỹ thuật",
  role: "admin" as const,
  mustChangePassword: false,
};

describe("landing hero motion surface", () => {
  it("marks the hero copy as a cascade group and renders the scan layer", () => {
    const { container } = rtlRender(<SimulatorDashboard />);
    const copy = container.querySelector(".cns-landing__hero-copy");
    expect(copy).not.toBeNull();
    expect(copy?.children.length).toBeGreaterThanOrEqual(4);
    expect(container.querySelector(".cns-landing__hero-scan")).not.toBeNull();
    expect(container.querySelector(".cns-landing__hero-image")).not.toBeNull();
  });

  it("styles the hero CTA as an illuminated console push-button", () => {
    rtlRender(<SimulatorDashboard />);
    const cta = screen.getByRole("link", { name: /^More/ });
    expect(cta).toHaveClass("cns-btn", "cns-btn--action");
  });

  it("styles the detail-panel actions as console push-buttons", () => {
    rtlRender(<SimulatorDashboard />);
    const openLink = screen.getAllByRole("link", { name: "Mở simulator" }).pop();
    expect(openLink).toHaveClass("cns-btn", "cns-btn--action");
    const diagramLink = screen.getAllByRole("link", { name: "Sơ đồ khối" }).pop();
    expect(diagramLink).toHaveClass("cns-btn", "cns-btn--console-amber");
  });

  it("styles the orbit card actions as console push-buttons", () => {
    rtlRender(<SimulatorDashboard />);
    const overlayLink = screen.getByRole("link", { name: "Mở simulator DVOR 1150" });
    expect(overlayLink).toHaveClass("cns-btn", "cns-btn--console");
  });
});

describe("application footer", () => {
  function renderShell(pathname: string, user: typeof adminUser | null = adminUser) {
    mockUsePathname.mockReturnValue(pathname);
    return rtlRender(
      <AppShell currentUser={user}>
        <p>Nội dung kiểm thử</p>
      </AppShell>,
    );
  }

  it("renders a contentinfo footer with the product identity", () => {
    renderShell("/");
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText(/ATTECH/)).toBeInTheDocument();
    expect(within(footer).getByText("CNS Simulation Lab")).toBeInTheDocument();
  });

  it("links to the simulator catalog and the about page for signed-in users", () => {
    renderShell("/");
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Simulator" })).toHaveAttribute("href", "/simulator");
    expect(within(footer).getByRole("link", { name: "Giới thiệu" })).toHaveAttribute("href", "/about");
  });

  it("keeps private workspace links out of the anonymous footer", () => {
    renderShell("/", null);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).queryByRole("link", { name: "Simulator" })).not.toBeInTheDocument();
    expect(within(footer).getByRole("link", { name: "Giới thiệu" })).toHaveAttribute("href", "/about");
  });

  it("does not render the footer on the login route", () => {
    mockUsePathname.mockReturnValue("/login");
    rtlRender(
      <AppShell currentUser={null}>
        <p>Nội dung kiểm thử</p>
      </AppShell>,
    );
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });
});
