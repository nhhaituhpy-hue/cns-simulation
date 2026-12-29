import { expect, test } from "@playwright/test";

test.skip(process.env.MEDIA_CAPTURE_MODE !== "1" || process.env.DATABASE_URL !== "",
  "Use the local synthetic identity without a database.");

const devices = [
  ["DVOR 1150", "/simulator/dvor-1150", ".dvor1150-pmdt-page", "[aria-label=\"Sơ đồ khối DVOR 1150\"]"],
  ["DVOR 1150A", "/simulator/dvor-1150a", ".dvor1150a-pmdt-page", "[aria-label=\"Chọn sơ đồ khối DVOR\"]"],
  ["DME 1119A", "/simulator/dme-1119a", ".dme-pmdt-page", "section[aria-label=\"Sơ đồ khối DME 1119A\"]"],
  ["DVOR 220", "/simulator/software/dvor-220", "section[aria-label=\"Simulator Tools\"]", "section[aria-label=\"Sơ đồ khối DVOR 220\"]"],
  ["DME 320", "/simulator/software/dme-320", "section[aria-label=\"Simulator Tools\"]", "section[aria-label=\"Sơ đồ khối DME 320\"]"],
  ["ADS-B", "/simulator/ads-b", ".adsb-simulator-page", "[aria-label=\"Chọn COMSOFT Quadrant ADS-B Sensor — Outdoor\"]"],
  ["VHF", "/simulator/software/vhf", '[aria-label="Jotron TR7750"]', 'section[aria-label="Sơ đồ khối VHF"]'],
  ["VSAT", "/simulator/software/vsat", '[aria-label="VSAT TST"]', 'section[aria-label="Sơ đồ khối VSAT"]'],
] as const;

for (const [name, path, software, diagram] of devices) {
  test(`${name}: both tools open from the same card`, async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.goto("/simulator");
    const menu = page.getByRole("region", { name: "Danh sách công cụ mô phỏng" });
    const card = menu.getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });
    const link = card.getByRole("link", { name: `Sơ đồ khối ${name}`, exact: true });
    await expect(link).toHaveAttribute("href", `${path}/block-diagram`);
    await link.click();
    await expect(page).toHaveURL(`${path}/block-diagram`);
    await expect(page.locator(diagram)).toBeVisible();
    await page.goBack();
    await card.getByRole("button", { name: "Phần mềm khai thác" }).click();
    await expect(page).toHaveURL(path);
    await expect(page.locator(software)).toBeVisible();
  });
}

test("catalog lists every model once and retains the old DVOR bookmark", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/simulator");
  const menu = page.getByRole("region", { name: "Danh sách công cụ mô phỏng" });
  await expect(menu.getByRole("heading")).toHaveText(devices.map(([name]) => name));
  await expect(menu.getByText("Đang hoàn thiện", { exact: true })).toHaveCount(0);
  await page.goto("/simulator/software/dvor-1150?from=bookmark");
  await expect(page).toHaveURL("/simulator/dvor-1150?from=bookmark");
  await expect(page.locator(".dvor1150-pmdt-page")).toBeVisible();
});
