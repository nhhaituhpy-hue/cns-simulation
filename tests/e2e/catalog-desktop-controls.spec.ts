import { expect, test } from "@playwright/test";

test.skip(process.env.MEDIA_CAPTURE_MODE !== "1" || process.env.DATABASE_URL !== "", "Local synthetic identity only");

test("desktop catalog buttons share the primary action size and clickable cursor", async ({ page, isMobile }) => {
  test.skip(isMobile, "Desktop pointer contract");
  await page.route("**/api/**", route => route.abort());
  await page.goto("/simulator");
  const software = page.getByRole("button", { name: "Phần mềm khai thác" });
  const diagram = page.getByRole("link", { name: /^Sơ đồ khối / });
  await expect(software).toHaveCount(6);
  const primarySize = await software.first().evaluate(e => getComputedStyle(e).fontSize);
  for (const control of await software.all()) {
    await control.hover();
    await expect.soft(control).toHaveCSS("cursor", "pointer");
  }
  await expect(diagram.first()).toHaveCSS("cursor", "pointer");
  await page.goto("/authoring");
  const open = page.getByRole("link", { name: "Mở kịch bản", exact: true });
  expect(await open.count()).toBeGreaterThan(0);
  for (const link of await open.all()) await expect.soft(link).toHaveCSS("font-size", primarySize);
});
