import { test, expect } from "@playwright/test";

test.describe("可访问性", () => {
  test("estimator 表单字段都有 label 关联", async ({ page }) => {
    await page.goto("/estimator");
    await expect(page.getByRole("heading", { name: /房产价值估算器/i })).toBeVisible();

    const labels = page.locator("label[for]");
    const count = await labels.count();
    expect(count).toBeGreaterThanOrEqual(7);

    const inputIds = ["square_footage", "bedrooms", "bathrooms", "year_built", "lot_size", "distance_to_city_center", "school_rating"];
    for (const id of inputIds) {
      await expect(page.locator(`label[for="${id}"]`)).toBeVisible();
      await expect(page.locator(`#${id}`)).toBeVisible();
      const labelFor = await page.locator(`label[for="${id}"]`).getAttribute("for");
      expect(labelFor).toBe(id);
    }
  });

  test("estimator 页面提交后显示结果区", async ({ page }) => {
    await page.route("**/api/bff/api/submit", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({ predicted_price: 385000, model_version: "v1", request_id: "e2e-test" }),
      });
    });

    await page.goto("/estimator");
    await page.locator("#square_footage").fill("2000");
    await page.locator("#bedrooms").fill("3");
    await page.locator("#bathrooms").fill("2");
    await page.locator("#year_built").fill("2000");
    await page.locator("#lot_size").fill("7500");
    await page.locator("#distance_to_city_center").fill("4");
    await page.locator("#school_rating").fill("8");

    await page.getByRole("button", { name: /获取估算/i }).click();

    await expect(page.locator('.text-3xl').filter({hasText:'385,000'})).toBeVisible({ timeout: 10_000 });
  });

  test("form validation: 非法 bedrooms 显示错误", async ({ page }) => {
    await page.goto("/estimator");
    await page.locator("#bedrooms").fill("999");
    await page.getByRole("button", { name: /获取估算/i }).click();
    await expect(page.locator("#bedrooms")).toHaveAttribute("aria-invalid", "true");
  });

  test("form validation: 空 square_footage 显示错误", async ({ page }) => {
    await page.goto("/estimator");
    await page.locator("#square_footage").fill("-5");
    await page.getByRole("button", { name: /获取估算/i }).click();
    await expect(page.locator("#square_footage")).toHaveAttribute("aria-invalid", "true");
  });

  test("aria-invalid + aria-describedby 错误关联", async ({ page }) => {
    await page.goto("/estimator");
    await page.locator("#bedrooms").fill("999");
    await page.getByRole("button", { name: /获取估算/i }).click();
    const describedBy = await page.locator("#bedrooms").getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(page.locator(`#${describedBy}`)).toBeVisible();
  });

  test("role=alert 存在于错误场景", async ({ page }) => {
    await page.route("**/api/bff/api/submit", async (route) => {
      await route.fulfill({ status: 500, body: JSON.stringify({ detail: "服务器内部错误" }) });
    });
    await page.goto("/estimator");
    await page.locator("#square_footage").fill("1800");
    await page.getByRole("button", { name: /获取估算/i }).click();
    await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 10_000 });
  });
});
