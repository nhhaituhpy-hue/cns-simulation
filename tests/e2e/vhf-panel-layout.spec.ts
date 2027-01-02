import { expect, test } from "@playwright/test";

test.skip(process.env.MEDIA_CAPTURE_MODE !== "1" || process.env.DATABASE_URL !== "",
  "Use the local synthetic identity without a database.");

for (const size of [{ width: 1920, height: 869 }, { width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test(`VHF controls clear the radio and status line at ${size.width} × ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/simulator/software/vhf");
    const vhf = page.getByRole("region", { name: "Jotron TR7750" });
    const nav = vhf.getByRole("navigation");
    await nav.getByRole("button", { name: "RCMS", exact: true }).click();
    const device = vhf.getByRole("region", { name: "Thiết bị", exact: true });
    const title = device.getByText("TRANSMITTER", { exact: true });
    await expect(title).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const toolbar = device.getByRole("button", { name: "Đọc lại", exact: true }).locator("..");
    const top = await toolbar.evaluate(el => el.getBoundingClientRect().bottom);
    const face = await title.evaluate(el => el.parentElement!.getBoundingClientRect().top);
    const tab = device.getByRole("button", { name: "Hệ thống", exact: true });
    expect.soft(face).toBeGreaterThanOrEqual(top);
    expect.soft(await tab.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(top);

    await nav.getByRole("button", { name: "RRC", exact: true }).click();
    const rrc = vhf.getByRole("region", { name: "RRC · JDU" });
    const lan = rrc.getByText(/LAN1.*LAN2.*RTP/);
    await expect(lan).toBeVisible();
    const bottom = await rrc.locator("footer").evaluate(el => el.getBoundingClientRect().top);
    expect(await lan.evaluate(el => el.parentElement!.getBoundingClientRect().bottom)).toBeLessThan(bottom);
  });
}
