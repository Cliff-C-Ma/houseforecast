import { test, expect, request } from "@playwright/test";

const MOCK_BFF = "http://localhost:18001";

async function setMockMode(mode: "ok" | "fail" | "fail_once") {
  const resp = await fetch(`${MOCK_BFF}/__set_mode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode }),
  });
  expect(resp.ok, `setMockMode(${mode}) failed: ${resp.status}`).toBe(true);
}

test.describe("Model Info 页面 (RSC SSR)", () => {
  test("成功加载：SSR 直接输出完整 HTML，元信息卡 + 性能指标 + 系数表格", async ({ page }) => {
    await setMockMode("ok");
    await page.goto("/model-info");

    await expect(page.getByRole("heading", { name: /模型详情/i })).toBeVisible();
    await expect(page.getByText("模型版本", { exact: true })).toBeVisible();
    await expect(page.getByText("1.2.0")).toBeVisible();
    await expect(page.getByText("模型类型", { exact: true })).toBeVisible();
    await expect(page.getByText("Ridge", { exact: true })).toBeVisible();
    await expect(page.getByText("训练样本", { exact: true })).toBeVisible();
    await expect(page.getByText("50", { exact: true })).toBeVisible();

    await expect(page.getByRole("heading", { name: /性能指标/i })).toBeVisible();
    await expect(page.getByText(/R² 决定系数/)).toBeVisible();
    await expect(page.getByText("0.9423")).toBeVisible();
    await expect(page.getByText(/RMSE 均方根误差/)).toBeVisible();
    await expect(page.getByText(/\$18,500/)).toBeVisible();
    await expect(page.getByText(/MAE 平均绝对误差/)).toBeVisible();
    await expect(page.getByText(/\$14,200/)).toBeVisible();
    await expect(page.getByText(/GroupKFold/)).toBeVisible();

    await expect(page.getByText(/分段性能/)).toBeVisible();
    await expect(page.getByText(/低价段/)).toBeVisible();
    await expect(page.getByText(/高价段/)).toBeVisible();
    await expect(page.getByText(/样本 25 行/)).toHaveCount(2);

    await expect(page.getByRole("heading", { name: /特征系数/i })).toBeVisible();
    const table = page.getByRole("table");
    await expect(table).toBeVisible();
    const rows = table.locator("tbody tr");
    await expect(rows).toHaveCount(7);

    await expect(rows.first().getByText("面积（sqft）")).toBeVisible();
    await expect(rows.first().getByText(/\+\$125\.5/)).toBeVisible();

    const distRow = rows.nth(5);
    await expect(distRow.getByText(/距市中心/)).toBeVisible();
    await expect(distRow.getByText(/\$-8,500/)).toBeVisible();

    await expect(page.getByText(/免责声明/)).toBeVisible();
    await expect(page.getByText(/不构成投资建议/)).toBeVisible();

    await expect(page.getByText(/多重共线性/)).toBeVisible();
    await expect(page.getByText(/因果解读/)).toBeVisible();
    await expect(page.getByText(/特征顺序.*feature_order/)).toBeVisible();

    await expect(page.locator("text=/undefined/")).toHaveCount(0);
    await expect(page.locator("text=/NaN/")).toHaveCount(0);
  });

  test("加载失败：mock BFF 返回 502 → SSR 输出错误页面 + 重试按钮", async ({ page }) => {
    await setMockMode("fail");
    await page.goto("/model-info");

    await expect(page.getByRole("heading", { name: /模型详情/i })).toBeVisible();
    await expect(page.getByText(/加载失败/)).toBeVisible();
    await expect(page.getByText(/ml-model 不可用/)).toBeVisible();
    await expect(page.getByRole("button", { name: /重新加载/i })).toBeVisible();

    await setMockMode("ok");
  });

  test("重新加载按钮：点击后 window.location.reload → 重新 SSR 请求成功", async ({ page }) => {
    await setMockMode("fail");
    await page.goto("/model-info");
    await expect(page.getByText(/加载失败/)).toBeVisible();

    await setMockMode("ok");
    await page.getByRole("button", { name: /重新加载/i }).click();

    await expect(page.getByRole("heading", { name: /特征系数/i }), { timeout: 5000 }).toBeVisible();
    await expect(page.getByText(/加载失败/)).toHaveCount(0);
  });

  test("Navbar 模型详情链接正确指向 /model-info", async ({ page }) => {
    await setMockMode("ok");
    await page.goto("/");
    await page.getByRole("link", { name: /模型详情/i }).first().click();
    await expect(page).toHaveURL(/\/model-info/);
    await expect(page.getByRole("heading", { name: /模型详情/i }), { timeout: 5000 }).toBeVisible();
  });
});