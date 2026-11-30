import { expect, test } from "@playwright/test";

test.skip(process.env.MEDIA_CAPTURE_MODE !== "1" || process.env.DATABASE_URL !== "",
  "Use the local synthetic identity without a database.");

test("one model per card, both DVOR 1150 tools, and the old PMDT bookmark", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/simulator");
  const cards = page.getByRole("region", { name: "Danh sách công cụ mô phỏng" });
  await expect(cards.getByRole("heading")).toHaveText([
    "DVOR 1150", "DVOR 1150A", "DME 1119A", "DVOR 220", "DME 320", "ADS-B", "VHF", "VSAT",
  ]);
  const card = cards.getByRole("article").filter({ has: page.getByRole("heading", { name: "DVOR 1150", exact: true }) });
  await card.getByRole("link", { name: "Sơ đồ khối DVOR 1150", exact: true }).click();
  await expect(page.getByRole("region", { name: "Sơ đồ khối DVOR 1150", exact: true })).toBeVisible();
  await page.goBack();
  await card.getByRole("button", { name: "Mở simulator" }).click();
  await expect(page).toHaveURL(/\/simulator\/dvor-1150$/);
  await page.goto("/simulator/software/dvor-1150?from=bookmark");
  await expect(page).toHaveURL(/\/simulator\/dvor-1150\?from=bookmark$/);
});
