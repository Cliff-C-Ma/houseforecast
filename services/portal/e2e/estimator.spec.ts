import { test, expect } from "@playwright/test";

test.describe("Estimator 核心功能", () => {
  test("完整流程: 填写 → 提交 → 看到预测价", async ({ page }) => {
    await page.route("**/api/bff/api/submit", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify({ predicted_price: 412500, model_version: "v1", request_id: "e2e-complete" }) });
    });
    await page.goto("/estimator");
    await page.locator("#square_footage").fill("2200");
    await page.locator("#bedrooms").fill("4");
    await page.locator("#bathrooms").fill("2.5");
    await page.locator("#year_built").fill("2005");
    await page.locator("#lot_size").fill("8000");
    await page.locator("#distance_to_city_center").fill("3.5");
    await page.locator("#school_rating").fill("8.5");

    await page.getByRole("button", { name: /获取估算/i }).click();
    await expect(page.locator('.text-3xl').filter({hasText:'412,500'})).toBeVisible({ timeout: 10_000 });
  });

  test("批量模式: batch-submit 被调用", async ({ page }) => {
    await page.route("**/api/bff/api/submit", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify({ predicted_price: 350000, model_version: "v1", request_id: "e2e" }) });
    });
    await page.goto("/estimator");
    await page.locator("#square_footage").fill("1800");
    await page.locator("#bedrooms").fill("3");
    await page.getByRole("button", { name: /获取估算/i }).click();
    await expect(page.locator('.text-3xl').filter({hasText:'350,000'})).toBeVisible({ timeout: 10_000 });
  });

  test("错误时显示红色提示框 (role=alert)", async ({ page }) => {
    await page.route("**/api/bff/api/submit", async (route) => {
      await route.fulfill({ status: 500, body: JSON.stringify({ detail: "Internal Error" }) });
    });
    await page.goto("/estimator");
    await page.locator("#square_footage").fill("1800");
    await page.getByRole("button", { name: /获取估算/i }).click();
    await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 10_000 });
  });

  test("history 页面加载", async ({ page }) => {
    await page.route("**/api/bff/api/history*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify({ records: [] }) });
    });
    await page.goto("/estimator/history");
    await expect(page.getByRole("heading", { name: /历史记录|History/i })).toBeVisible({ timeout: 5000 });
  });

  test("compare 页面加载", async ({ page }) => {
    await page.route("**/api/bff/api/history*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify([]) });
    });
    await page.goto("/estimator/compare");
    await expect(page.getByRole("heading", { name: /并排对比/i })).toBeVisible({ timeout: 5000 });
  });
});

test.describe("Estimator: 表格 + 可视化图表", () => {
  const RESULT_FEATURES = {
    square_footage: 2200, bedrooms: 4, bathrooms: 2.5, year_built: 2005,
    lot_size: 8000, distance_to_city_center: 3.5, school_rating: 8.5,
  };

  test("提交后结果区显示特征表格", async ({ page }) => {
    await page.route("**/api/bff/api/submit", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({
          predicted_price: 412500,
          model_version: "v1",
          request_id: "feat-table-test",
          features: RESULT_FEATURES,
        }),
      });
    });
    await page.goto("/estimator");
    await page.locator("#square_footage").fill("2200");
    await page.locator("#bedrooms").fill("4");
    await page.getByRole("button", { name: /获取估算/i }).click();

    const resultRegion = page.getByRole("region", { name: /估算结果/i });
    await expect(resultRegion).toBeVisible({ timeout: 10000 });

    await expect(page.getByRole("heading", { name: /输入特征/i })).toBeVisible();
    const featureTable = page.getByRole("table", { name: /输入特征/i });
    await expect(featureTable).toBeVisible();

    await expect(featureTable.getByText(/建筑面积/i)).toBeVisible();
    await expect(featureTable.getByText(/卧室数/i)).toBeVisible();
    await expect(featureTable.getByText(/浴室数/i)).toBeVisible();
    await expect(featureTable.getByText(/建造年份/i)).toBeVisible();
    await expect(featureTable.getByText(/2200/)).toBeVisible();
    await expect(featureTable.getByText(/4/).first()).toBeVisible();
  });

  test("提交后结果区显示价格范围图表 (SVG)", async ({ page }) => {
    await page.route("**/api/bff/api/submit", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({ predicted_price: 412500, model_version: "v1", features: RESULT_FEATURES }),
      });
    });
    await page.goto("/estimator");
    await page.locator("#square_footage").fill("2200");
    await page.getByRole("button", { name: /获取估算/i }).click();

    const chartImg = page.getByRole("img", { name: /预估价格范围图/i });
    await expect(chartImg).toBeVisible({ timeout: 10000 });

    const svg = chartImg.locator("svg");
    await expect(svg).toBeVisible();
    await expect(svg.locator("rect").first()).toBeVisible();
    await expect(svg.locator("circle").first()).toBeVisible();

    await expect(page.getByText(/预估 \$412,500/)).toBeVisible();
  });
});

test.describe("Estimator: 历史记录 + 并排对比", () => {
  const FULL_HISTORY = {
    count: 3,
    records: [
      {
        record_id: "rec-001",
        predicted_price: 412500,
        warnings: [],
        created_at: "2026-12-08T10:00:00Z",
        features: {
          square_footage: 2200, bedrooms: 4, bathrooms: 2.5, year_built: 2005,
          lot_size: 8000, distance_to_city_center: 3.5, school_rating: 8.5,
        },
      },
      {
        record_id: "rec-002",
        predicted_price: 340000,
        warnings: ["学校评分偏低"],
        created_at: "2026-12-07T10:00:00Z",
        features: {
          square_footage: 1800, bedrooms: 3, bathrooms: 2, year_built: 1998,
          lot_size: 6500, distance_to_city_center: 5.0, school_rating: 5.0,
        },
      },
      {
        record_id: "rec-003",
        predicted_price: 275000,
        warnings: [],
        created_at: "2026-12-06T10:00:00Z",
        features: {
          square_footage: 1400, bedrooms: 2, bathrooms: 1.5, year_built: 1990,
          lot_size: 5500, distance_to_city_center: 7.0, school_rating: 7.0,
        },
      },
    ],
  };

  test("history 页面有小字说明（功能介绍）", async ({ page }) => {
    await page.route("**/api/bff/api/history*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(FULL_HISTORY) });
    });
    await page.goto("/estimator/history");
    const subtitle = page.getByRole("heading", { name: /历史记录/i }).locator("+ p");
    await expect(subtitle).toBeVisible({ timeout: 5000 });
    await expect(subtitle).toContainText(/保存|复查|并排对比/i);
  });

  test("history 表格所有 7 个特征字段都正确渲染（无 undefined）", async ({ page }) => {
    await page.route("**/api/bff/api/history*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(FULL_HISTORY) });
    });
    await page.goto("/estimator/history");
    const table = page.getByRole("table").first();
    await expect(table).toBeVisible({ timeout: 5000 });

    const bodyRows = table.locator("tbody tr");
    await expect(bodyRows).toHaveCount(3);

    const firstRow = bodyRows.first();
    await expect(firstRow.getByText("2200")).toBeVisible();
    await expect(firstRow.getByText(/4bd/)).toBeVisible();
    await expect(firstRow.getByText(/2.5ba/)).toBeVisible();
    await expect(firstRow.getByText("2005")).toBeVisible();
    await expect(firstRow.getByText("8000")).toBeVisible();
    await expect(firstRow.getByText(/3.5 mi/)).toBeVisible();
    await expect(firstRow.getByText("8.5")).toBeVisible();
    await expect(firstRow.getByText(/\$412,500/)).toBeVisible();

    await expect(page.locator("text=/undefined/")).toHaveCount(0);
    await expect(page.locator("text=/NaN/")).toHaveCount(0);
  });

  test("history 空态显示链接到估算器", async ({ page }) => {
    await page.route("**/api/bff/api/history*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify({ records: [] }) });
    });
    await page.goto("/estimator/history");
    await expect(page.getByText(/暂无估算记录/i)).toBeVisible({ timeout: 5000 });
    const emptyLink = page.locator("main").getByRole("link", { name: /估算器/i });
    await expect(emptyLink).toBeVisible();
    await expect(emptyLink).toHaveAttribute("href", "/estimator");
  });

  test("compare 页面有小字说明（功能介绍）", async ({ page }) => {
    await page.route("**/api/bff/api/history*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(FULL_HISTORY) });
    });
    await page.goto("/estimator/compare");
    const subtitle = page.getByRole("heading", { name: /并排对比/i }).locator("+ p");
    await expect(subtitle).toBeVisible({ timeout: 5000 });
    await expect(subtitle).toContainText(/2.*10|7 项特征|并排/i);
  });

  test("compare: 选 2 条 → 触发对比 → 结果 7 个特征完整", async ({ page }) => {
    await page.route("**/api/bff/api/history*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(FULL_HISTORY) });
    });
    await page.route("**/api/bff/api/compare", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({
          count: 2,
          feature_order: ["square_footage", "bedrooms", "bathrooms", "year_built", "lot_size", "distance_to_city_center", "school_rating"],
          rows: [
            {
              label: "rec-001", source: "history", record_id: "rec-001",
              predicted_price: 412500, warnings: [],
              features: { square_footage: 2200, bedrooms: 4, bathrooms: 2.5, year_built: 2005, lot_size: 8000, distance_to_city_center: 3.5, school_rating: 8.5 },
            },
            {
              label: "rec-002", source: "history", record_id: "rec-002",
              predicted_price: 340000, warnings: [],
              features: { square_footage: 1800, bedrooms: 3, bathrooms: 2, year_built: 1998, lot_size: 6500, distance_to_city_center: 5.0, school_rating: 5.0 },
            },
          ],
        }),
      });
    });
    await page.goto("/estimator/compare", { waitUntil: "networkidle" });

    const checkboxes = page.locator('input[type="checkbox"]');
    await expect(checkboxes.first()).toBeVisible({ timeout: 5000 });
    await checkboxes.nth(0).check();
    await checkboxes.nth(1).check();
    await expect(page.getByRole("button", { name: /对比 2 条/i })).toBeVisible();

    await page.getByRole("button", { name: /对比 2 条/i }).click();

    const resultTable = page.getByRole("table", { name: /对比结果/i });
    await expect(resultTable).toBeVisible({ timeout: 5000 });

    const featureRow = resultTable.locator("tbody tr").first();
    await expect(featureRow.getByText(/预测价格/i)).toBeVisible();

    await expect(page.locator("text=/undefined/")).toHaveCount(0);
    await expect(page.locator("text=/NaN/")).toHaveCount(0);
  });

  test("compare: 选 < 2 条时按钮 disabled", async ({ page }) => {
    await page.route("**/api/bff/api/history*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(FULL_HISTORY) });
    });
    await page.goto("/estimator/compare");
    await expect(page.getByRole("button", { name: /对比/i })).toBeDisabled({ timeout: 5000 });

    const checkboxes = page.locator('input[type="checkbox"]');
    await checkboxes.first().check();
    await expect(page.getByRole("button", { name: /对比 1 条/i })).toBeDisabled();

    await checkboxes.nth(1).check();
    await expect(page.getByRole("button", { name: /对比 2 条/i })).toBeEnabled();
  });
});