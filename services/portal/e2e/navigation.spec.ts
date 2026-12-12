import { test, expect } from "@playwright/test";

test.describe("导航与路由", () => {
  test("首页显示两张卡片", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /PriceForcast Portal/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /房产价值估算器/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /房产市场分析/i })).toBeVisible();
  });

  test("首页 → estimator 导航", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /房产价值估算器/i }).first().click();
    await expect(page).toHaveURL(/\/estimator/);
    await expect(page.getByRole("heading", { name: /房产价值估算器/i })).toBeVisible();
  });

  test("首页 → market 导航", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /房产市场分析/i }).first().click();
    await expect(page).toHaveURL(/\/market/);
    await expect(page.getByRole("heading", { name: /房产市场分析/i })).toBeVisible();
  });

  test("estimator → history 子路由", async ({ page }) => {
    await page.goto("/estimator/history");
    await expect(page).toHaveURL(/\/estimator\/history/);
  });

  test("estimator → compare 子路由", async ({ page }) => {
    await page.goto("/estimator/compare");
    await expect(page).toHaveURL(/\/estimator\/compare/);
  });

  test("market → what-if 子路由", async ({ page }) => {
    await page.goto("/market/what-if");
    await expect(page).toHaveURL(/\/market\/what-if/);
    await expect(page.getByRole("heading", { name: /What-If/i })).toBeVisible();
  });

  test("首页 → model-info 导航", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /模型详情/i }).first().click();
    await expect(page).toHaveURL(/\/model-info/);
  });

  test("model-info 路由可访问", async ({ page }) => {
    await page.goto("/model-info");
    await expect(page).toHaveURL(/\/model-info/);
  });

  test("每个页面 HTTP 200", async ({ page }) => {
    const paths = [
      "/",
      "/estimator",
      "/estimator/history",
      "/estimator/compare",
      "/market",
      "/market/what-if",
      "/model-info",
    ];
    for (const p of paths) {
      const resp = await page.goto(p);
      expect(resp?.status(), `${p} should be 200`).toBe(200);
    }
  });
});