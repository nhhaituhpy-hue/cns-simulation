import { expect, test, type Page, type Route } from "@playwright/test";
import { getDefaultDme1119aConfig } from "../../src/lib/simulator-config/dme-1119a";

const pmdtPath = "/simulator/dme-1119a";
const diagramPath = `${pmdtPath}/block-diagram`;

test.skip(process.env.MEDIA_CAPTURE_MODE !== "1" || process.env.DATABASE_URL !== "",
  "Run with MEDIA_CAPTURE_MODE=1 DATABASE_URL='' for a synthetic identity and no database.");

async function mockProfile(page: Page, persisted: boolean, getBarrier?: Promise<void>) {
  const methods: string[] = [];
  const config = getDefaultDme1119aConfig();
  config.rmsConfigStation.stationDescription = "Fixture DME profile";
  const fulfill = (route: Route) => route.fulfill({ json: {
    simulatorId: "dme-1119a", schemaVersion: 1, initialConfig: config, appliedConfig: config,
    backupConfig: config, preferences: {}, persisted, revision: persisted ? 7 : 0, history: [],
  } });
  await page.route("**/api/**", (route) => route.abort());
  await page.route("**/api/simulator-config/dme-1119a", async (route) => {
    const method = route.request().method();
    methods.push(method);
    if (method !== "GET") return route.abort();
    await getBarrier;
    return fulfill(route);
  });
  return methods;
}

test("keeps the actual LCU state and native logon across App Router navigation", async ({ page }) => {
  const methods = await mockProfile(page, true);
  await page.goto(pmdtPath);
  await expect(page.getByRole("heading", { name: /Fixture DME profile/ })).toBeVisible();
  await page.getByLabel("User ID").fill("SEC3");
  await page.getByLabel("Password").fill("THREE");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(page.getByText("Level 3", { exact: true })).toBeVisible();
  await page.evaluate(() => document.documentElement.setAttribute("data-route-test", "same-document"));

  await page.getByRole("link", { name: "Sơ đồ khối DME 1119A" }).click();
  await expect(page).toHaveURL(diagramPath);
  await page.getByRole("button", { name: "Chọn Local Control Unit", exact: true }).click();
  const local = page.getByRole("button", { name: "LOCAL CONTROL", exact: true });
  await local.click();
  await expect(local).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "ANTENNA 2", exact: true }).click();
  await page.getByRole("button", { name: "OFF 1", exact: true }).click();

  await page.getByRole("link", { name: "Về PMDT DME 1119A" }).click();
  await expect(page).toHaveURL(pmdtPath);
  await expect(page.getByRole("button", { name: "Local", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-dme-field-id="transmitters.tx2.antenna"]')).toHaveAttribute("data-dme-field-value", "green");
  await expect(page.locator('[data-dme-field-id="transmitters.tx1.off"]')).toHaveAttribute("data-dme-field-value", "red");
  await expect(page.getByText("Level 3", { exact: true })).toBeVisible();
  await expect(page.getByText("SEC3", { exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-route-test", "same-document");
  expect(methods).toEqual(["GET"]);
});

test("a fresh diagram waits for its profile and never initializes it", async ({ page }) => {
  const getBarrier = Promise.withResolvers<void>();
  const methods = await mockProfile(page, false, getBarrier.promise);
  await page.goto(diagramPath);
  try {
    await expect.poll(() => methods).toEqual(["GET"]);
    await expect(page.getByRole("button", { name: "Chọn Local Control Unit", exact: true })).toHaveCount(0);
  } finally {
    getBarrier.resolve();
  }

  await page.getByRole("button", { name: "Chọn Local Control Unit", exact: true }).click();
  const local = page.getByRole("button", { name: "LOCAL CONTROL", exact: true });
  await local.click();
  await expect(local).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Về PMDT DME 1119A" }).click();
  await expect(page).toHaveURL(pmdtPath);
  await expect(page.getByRole("form", { name: "Login", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Fixture DME profile/ })).toBeVisible();
  await expect(page.locator('[data-dme-field-id="local"]')).toHaveAttribute("aria-pressed", "true");
  expect(methods).toEqual(["GET"]);
});
