import { test, expect } from "@playwright/test";

const MODEL_INFO_RESP = {
  model_version: "1.2.0",
  schema_version: "1.0.0",
  model_type: "Ridge",
  feature_order: [
    "square_footage",
    "bedrooms",
    "bathrooms",
    "year_built",
    "lot_size",
    "distance_to_city_center",
    "school_rating",
  ],
  count: 7,
  coefficients: [
    { name: "square_footage", value: 0.4521, original_scale_value: 125.5 },
    { name: "bedrooms", value: 0.1234, original_scale_value: 8500.0 },
    { name: "bathrooms", value: 0.0876, original_scale_value: 12000.0 },
    { name: "year_built", value: 0.3456, original_scale_value: 320.0 },
    { name: "lot_size", value: 0.2345, original_scale_value: 15.8 },
    { name: "distance_to_city_center", value: -0.2134, original_scale_value: -8500.0 },
    { name: "school_rating", value: 0.1987, original_scale_value: 5500.0 },
  ],
  intercept: 0.0,
  intercept_original_scale: -285000.0,
  metrics: {
    r2: 0.9423,
    rmse: 18500,
    mae: 14200,
    evaluation: "GroupKFold(5) on price_segment",
    n_splits: 5,
    grouping: "price_segment",
    segment_metrics: {
      low_price: { count: 25, r2: 0.921, rmse: 16200, mae: 12500 },
      high_price: { count: 25, r2: 0.958, rmse: 20800, mae: 15900 },
    },
  },
  training_samples: 50,
  training_source: "docs/HousePriceDataset.csv",
  coefficient_disclaimer: "系数为 Ridge 回归拟合结果，仅反映训练集规律，不构成投资建议。",
};

test.describe("Model Info 页面", () => {
  test("成功加载：元信息卡 + 性能指标 + 系数表格全部渲染", async ({ page }) => {
    await page.route("**/api/bff/api/model-info", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(MODEL_INFO_RESP) });
    });

    await page.goto("/model-info", { waitUntil: "networkidle" });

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

  test("加载失败：API 502 显示中文错误 + 重试按钮", async ({ page }) => {
    await page.route("**/api/bff/api/model-info", async (route) => {
      await route.fulfill({
        status: 502,
        body: JSON.stringify({ error: { code: "MODEL_UNAVAILABLE", message: "ml-model 不可用" } }),
      });
    });

    await page.goto("/model-info", { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { name: /模型详情/i })).toBeVisible();
    await expect(page.getByText(/加载失败/)).toBeVisible();
    await expect(page.getByText(/ml-model 不可用/)).toBeVisible();
    await expect(page.getByRole("button", { name: /重新加载/i })).toBeVisible();
  });

  test("重新加载按钮：点击后重新请求 API", async ({ page }) => {
    let callCount = 0;
    await page.route("**/api/bff/api/model-info", async (route) => {
      callCount++;
      if (callCount === 1) {
        await route.fulfill({
          status: 502,
          body: JSON.stringify({ error: { code: "MODEL_UNAVAILABLE", message: "down" } }),
        });
      } else {
        await route.fulfill({ status: 200, body: JSON.stringify(MODEL_INFO_RESP) });
      }
    });

    await page.goto("/model-info", { waitUntil: "networkidle" });
    await expect(page.getByText(/加载失败/)).toBeVisible();

    await page.getByRole("button", { name: /重新加载/i }).click();
    await expect(page.getByRole("heading", { name: /特征系数/i }), { timeout: 5000 }).toBeVisible();
    expect(callCount).toBeGreaterThanOrEqual(2);
  });

  test("Navbar 模型详情链接正确指向 /model-info", async ({ page }) => {
    await page.route("**/api/bff/api/model-info", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(MODEL_INFO_RESP) });
    });

    await page.goto("/");
    await page.getByRole("link", { name: /模型详情/i }).first().click();
    await expect(page).toHaveURL(/\/model-info/);
    await expect(page.getByRole("heading", { name: /模型详情/i }), { timeout: 5000 }).toBeVisible();
  });
});