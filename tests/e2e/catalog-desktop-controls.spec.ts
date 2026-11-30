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
    await expect.soft(control).toHaveCSS("font-weight", "400");
    await control.hover();
    await expect.soft(control).toHaveCSS("cursor", "pointer");
  }
  await expect(diagram.first()).toHaveCSS("cursor", "pointer");
  expect(primarySize).toBe("16px");
  for (const [path, name] of [["/authoring", "Mở kịch bản"], ["/review", "Vào ôn tập"]] as const) {
    await page.goto(path);
    const links = page.getByRole("link", { name, exact: true });
    await expect(links).toHaveCount(6);
    const styles = await links.evaluateAll(nodes => nodes.map(node => {
      const { fontSize, fontWeight } = getComputedStyle(node);
      return `${fontSize}/${fontWeight}`;
    }));
    expect(styles, path).toEqual(Array(6).fill(`${primarySize}/400`));
  }
});
