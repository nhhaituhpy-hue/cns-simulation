import { expect, test, type Locator } from "@playwright/test";

test.skip(process.env.MEDIA_CAPTURE_MODE !== "1" || process.env.DATABASE_URL !== "", "Local synthetic identity only");

async function geometry(face: Locator) {
  return face.evaluate(root => {
    const box = root.getBoundingClientRect();
    const physical = Array.from(root.querySelectorAll("[data-lcu-control],[data-lcu-lamp],[data-lcu-part]"), el => {
      const rect = el.getBoundingClientRect();
      const id = el.getAttribute("data-lcu-control") ?? el.getAttribute("data-lcu-lamp") ?? el.getAttribute("data-lcu-part");
      return [id, ...[rect.x - box.x, rect.y - box.y, rect.width, rect.height].map(Math.round)];
    });
    return { width: Math.round(box.width), height: Math.round(box.height), physical };
  });
}

test("both LCU fronts use the same physical positions while the DME LCD cycles through its own pages", async ({ page, isMobile }, info) => {
  test.skip(isMobile, "Desktop equipment panel");
  await page.route("**/api/**", route => route.abort());
  const face = page.locator('[data-faceplate="selex-lcu"]');
  const lcd = face.getByRole("region", { name: "Màn hình LCU" });
  const open = async (model: string, hotspot: string) => {
    await page.goto(`/simulator/${model}/block-diagram`);
    await page.getByRole("button", { name: hotspot, exact: true }).click();
    await expect(face).toBeVisible();
    await face.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    await face.screenshot({ path: info.outputPath(`${model}.png`) });
  };
  await open("dvor-1150a", "Chọn 1A1");
  const reference = await geometry(face);
  expect(reference.physical.length).toBeGreaterThan(40);
  await open("dme-1119a", "Chọn Local Control Unit");
  await expect(lcd).toContainText("Integral Monitor 1");
  for (const title of ["Integral Monitor 2", "Standby Monitor 1", "Standby Monitor 2", "Triggers"]) {
    await lcd.getByRole("button", { name: "Next" }).click();
    await expect(lcd).toContainText(title);
    expect(await lcd.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBeTruthy();
  }
  await lcd.getByRole("button", { name: "Main" }).click();
  await expect(lcd).toContainText("Integral Monitor 1");
  const dme = await geometry(face);
  expect(dme).toEqual(reference);
});
