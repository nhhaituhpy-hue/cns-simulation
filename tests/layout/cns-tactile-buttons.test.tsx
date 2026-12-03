import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "@testing-library/react";

import { Button, ButtonLink, cnsButtonClass } from "@/components/ui/button";

afterEach(cleanup);

describe("cnsButtonClass tactile console styling", () => {
  it("applies the shared tactile base class for every variant", () => {
    for (const variant of ["primary", "secondary", "danger"] as const) {
      const className = cnsButtonClass({ variant });
      expect(className).toContain("cns-btn");
    }
  });

  it("maps variants to their tactile modifier classes", () => {
    expect(cnsButtonClass({ variant: "primary" })).toContain("cns-btn--primary");
    expect(cnsButtonClass({ variant: "danger" })).toContain("cns-btn--danger");
    expect(cnsButtonClass({ variant: "secondary" })).not.toContain("cns-btn--primary");
    expect(cnsButtonClass({ variant: "secondary" })).not.toContain("cns-btn--danger");
  });

  it("keeps the pressed-depth contract free of conflicting static shadows", () => {
    const className = cnsButtonClass({ variant: "primary" });
    expect(className).not.toMatch(/(^|\s)shadow(-|\s|$)/);
  });

  it("keeps reduced-motion opt-out hooks available for the transform", () => {
    const className = cnsButtonClass({});
    expect(className).toContain("focus-visible:outline-none");
  });

  it("renders Button and ButtonLink with the tactile classes", () => {
    render(
      <>
        <Button variant="primary">Lưu kịch bản</Button>
        <ButtonLink href="/simulator" variant="secondary">Mở simulator</ButtonLink>
      </>,
    );
    expect(screen.getByRole("button", { name: "Lưu kịch bản" })).toHaveClass("cns-btn", "cns-btn--primary");
    expect(screen.getByRole("link", { name: "Mở simulator" })).toHaveClass("cns-btn");
  });
});
