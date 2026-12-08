import { test, expect } from "@playwright/test";

const SUBMIT = /运行 What-If|🔮/;
const REQUEST = (r: any) => r.url().includes("/api/market/what-if") && r.method() === "POST";

test.describe("Market 功能", () => {
  test("market dashboard 加载", async ({ page }) => {
    await page.route("**/api/market/summary*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify({ row_count: 50, price_stats: { mean: 264600, median: 245000 } }) });
    });
    await page.route("**/api/market/segments*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify({ groups: [] }) });
    });
    await page.goto("/market");
    await expect(page.getByRole("heading", { name: /房产市场分析/i })).toBeVisible();
  });

  test("what-if 页面加载表单", async ({ page }) => {
    await page.goto("/market/what-if");
    await expect(page.getByRole("heading", { name: /假设特征/i })).toBeVisible();
    await expect(page.locator("input#square_footage")).toBeVisible();
  });

  test("what-if 合法请求 → 真后端返回预测结果", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#square_footage").fill("2000");
    await page.locator("input#bedrooms").fill("3");
    await page.locator("input#bathrooms").fill("2");
    await page.locator("input#year_built").fill("2000");
    await page.locator("input#lot_size").fill("7500");
    await page.locator("input#distance_to_city_center").fill("4");
    await page.locator("input#school_rating").fill("8");

    const [req] = await Promise.all([
      page.waitForRequest(REQUEST, { timeout: 15000 }),
      page.getByRole("button", { name: SUBMIT }).click(),
    ]);

    expect((await req.response())?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: /模拟结果/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Model:/i)).toBeVisible();
  });

  test("what-if 后端 502 → 显示中文错误提示", async ({ page }) => {
    await page.route("**/api/market/what-if*", async (route) => {
      await route.fulfill({
        status: 502,
        body: JSON.stringify({ error: { code: "ML_MODEL_UNAVAILABLE", message: "预测服务暂不可用，请稍后重试" } }),
      });
    });
    await page.goto("/market/what-if");
    await page.getByRole("button", { name: SUBMIT }).click();
    await expect(page.locator("div.bg-red-50")).toContainText(/预测服务暂不可用|稍后重试/i, { timeout: 10000 });
  });
});

test.describe("What-If 边界校验（前端拦截，不发请求）", () => {
  test("square_footage=0 → 前端拦截，红框 + 提示", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#square_footage").fill("0");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);

    await expect(page.locator("input#square_footage")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("input#square_footage")).toHaveClass(/border-red-500/);
  });

  test("bedrooms=99 → 前端拦截", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#bedrooms").fill("99");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);

    await expect(page.locator("input#bedrooms")).toHaveAttribute("aria-invalid", "true");
  });

  test("bathrooms=0.3 → 前端拦截（非 0.5 倍数）", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#bathrooms").fill("0.3");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);

    await expect(page.locator("input#bathrooms")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText(/0\.5.*倍数|必须是.*0\.5/)).toBeVisible();
  });

  test("bathrooms=0 → 前端拦截（低于 min 0.5）", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#bathrooms").fill("0");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);
    await expect(page.locator("input#bathrooms")).toHaveAttribute("aria-invalid", "true");
  });

  test("year_built=2500 → 前端拦截", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#year_built").fill("2500");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);
    await expect(page.locator("input#year_built")).toHaveAttribute("aria-invalid", "true");
  });

  test("year_built=1500 → 前端拦截", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#year_built").fill("1500");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);
    await expect(page.locator("input#year_built")).toHaveAttribute("aria-invalid", "true");
  });

  test("lot_size=-1 → 前端拦截", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#lot_size").fill("-1");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);
    await expect(page.locator("input#lot_size")).toHaveAttribute("aria-invalid", "true");
  });

  test("school_rating=15 → 前端拦截", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#school_rating").fill("15");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);
    await expect(page.locator("input#school_rating")).toHaveAttribute("aria-invalid", "true");
  });

  test("school_rating=-0.5 → 前端拦截", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#school_rating").fill("-0.5");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);
    await expect(page.locator("input#school_rating")).toHaveAttribute("aria-invalid", "true");
  });

  test("修正后错误消失、请求正常发出", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#square_footage").fill("0");
    await page.getByRole("button", { name: SUBMIT }).click();
    await expect(page.locator("input#square_footage")).toHaveAttribute("aria-invalid", "true");

    await page.locator("input#square_footage").fill("2000");
    await expect(page.locator("input#square_footage")).not.toHaveAttribute("aria-invalid");

    const [req] = await Promise.all([
      page.waitForRequest(REQUEST, { timeout: 15000 }),
      page.getByRole("button", { name: SUBMIT }).click(),
    ]);
    expect((await req.response())?.status()).toBe(200);
  });

  test("多个字段同时非法 → 全部显示红色", async ({ page }) => {
    await page.goto("/market/what-if");
    await page.locator("input#square_footage").fill("0");
    await page.locator("input#bedrooms").fill("99");
    await page.locator("input#bathrooms").fill("0.3");
    await page.locator("input#year_built").fill("2500");

    let fired = false;
    page.on("request", (r) => { if (REQUEST(r)) fired = true; });
    await page.getByRole("button", { name: SUBMIT }).click();
    await page.waitForTimeout(500);
    expect(fired).toBe(false);

    await expect(page.locator("input#square_footage")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("input#bedrooms")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("input#bathrooms")).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("input#year_built")).toHaveAttribute("aria-invalid", "true");
  });
});

test.describe("Market: 交互维度筛选 + 排序/筛选表格", () => {
  const SEGMENTS_BEDROOMS = {
    dimensions: ["bedrooms"],
    groups: [
      { dimensions: { bedrooms: 1 }, count: 12, mean_price: 180000, median_price: 175000, std_price: 12000 },
      { dimensions: { bedrooms: 2 }, count: 20, mean_price: 250000, median_price: 240000, std_price: 18000 },
      { dimensions: { bedrooms: 3 }, count: 18, mean_price: 320000, median_price: 310000, std_price: 25000 },
    ],
    cache_hit: false,
  };
  const SEGMENTS_BATHROOMS = {
    dimensions: ["bathrooms"],
    groups: [
      { dimensions: { bathrooms: 1 }, count: 10, mean_price: 200000, median_price: 195000, std_price: 15000 },
      { dimensions: { bathrooms: 2 }, count: 25, mean_price: 270000, median_price: 260000, std_price: 20000 },
      { dimensions: { bathrooms: 3 }, count: 15, mean_price: 350000, median_price: 340000, std_price: 22000 },
    ],
    cache_hit: false,
  };
  const SEGMENTS_COMBO = {
    dimensions: ["bedrooms", "price_segment"],
    groups: [
      { dimensions: { bedrooms: 2, price_segment: "low" }, count: 8, mean_price: 190000, median_price: 185000, std_price: 10000 },
      { dimensions: { bedrooms: 2, price_segment: "high" }, count: 12, mean_price: 310000, median_price: 300000, std_price: 16000 },
    ],
    cache_hit: false,
  };

  test("交互维度筛选器：切换主维度 → segments 重新加载", async ({ page }) => {
    let fetchCount = 0;
    await page.route("**/api/market/segments*", async (route) => {
      fetchCount++;
      const url = route.request().url();
      if (url.includes("bathrooms")) {
        await route.fulfill({ status: 200, body: JSON.stringify(SEGMENTS_BATHROOMS) });
      } else {
        await route.fulfill({ status: 200, body: JSON.stringify(SEGMENTS_BEDROOMS) });
      }
    });
    await page.route("**/api/market/summary*", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({ row_count: 50, price_stats: { mean: 264600, median: 245000, std: 80000, min: 160000, max: 410000 }, dataset: "test.csv", cache_hit: false }),
      });
    });

    await page.goto("/market");
    await expect(page.locator('[data-testid="primary-dim-select"]')).toBeVisible({ timeout: 5000 });

    const beforeCount = fetchCount;
    await page.locator('[data-testid="primary-dim-select"]').selectOption("bathrooms");
    await page.waitForTimeout(300);
    expect(fetchCount).toBeGreaterThan(beforeCount);

    await expect(page.getByText(/浴室数/).first()).toBeVisible();
    await expect(page.getByRole("columnheader", { name: /浴室数/ })).toBeVisible();
  });

  test("次级维度组合: bedrooms × price_segment", async ({ page }) => {
    await page.route("**/api/market/segments*", async (route) => {
      const url = route.request().url();
      if (url.includes("bedrooms") && url.includes("price_segment")) {
        await route.fulfill({ status: 200, body: JSON.stringify(SEGMENTS_COMBO) });
      } else if (url.includes("bathrooms")) {
        await route.fulfill({ status: 200, body: JSON.stringify(SEGMENTS_BATHROOMS) });
      } else {
        await route.fulfill({ status: 200, body: JSON.stringify(SEGMENTS_BEDROOMS) });
      }
    });
    await page.route("**/api/market/summary*", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({ row_count: 50, price_stats: { mean: 264600, median: 245000, std: 80000, min: 160000, max: 410000 }, dataset: "test.csv", cache_hit: false }),
      });
    });

    await page.goto("/market");
    await page.locator('[data-testid="secondary-dim-select"]').selectOption("price_segment");

    await expect(page.getByRole("columnheader", { name: /卧室数/ })).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("columnheader", { name: /价格段/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /细分市场分析.*×/ })).toBeVisible();
  });

  test("可排序表格: 点击列头切换排序", async ({ page }) => {
    await page.route("**/api/market/segments*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(SEGMENTS_BEDROOMS) });
    });
    await page.route("**/api/market/summary*", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({ row_count: 50, price_stats: { mean: 264600, median: 245000, std: 80000, min: 160000, max: 410000 }, dataset: "test.csv", cache_hit: false }),
      });
    });

    await page.goto("/market");
    const meanHeader = page.getByRole("columnheader", { name: /均价/ });
    await expect(meanHeader).toBeVisible({ timeout: 5000 });

    await meanHeader.click();
    await expect(meanHeader).toHaveAttribute("aria-sort", "ascending");

    await meanHeader.click();
    await expect(meanHeader).toHaveAttribute("aria-sort", "descending");
  });

  test("表格筛选: 输入关键词过滤行", async ({ page }) => {
    await page.route("**/api/market/segments*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(SEGMENTS_BEDROOMS) });
    });
    await page.route("**/api/market/summary*", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({ row_count: 50, price_stats: { mean: 264600, median: 245000, std: 80000, min: 160000, max: 410000 }, dataset: "test.csv", cache_hit: false }),
      });
    });

    await page.goto("/market");
    const filterInput = page.getByRole("searchbox", { name: /筛选细分市场/i });
    await expect(filterInput).toBeVisible({ timeout: 5000 });

    await filterInput.fill("3");
    const rows = page.locator("tbody tr");
    await expect(rows).toHaveCount(1);

    await filterInput.fill("999999");
    await expect(page.getByText(/无匹配数据/)).toBeVisible();
  });

  test("每行显示 SVG mini bar 可视化", async ({ page }) => {
    await page.route("**/api/market/segments*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(SEGMENTS_BEDROOMS) });
    });
    await page.route("**/api/market/summary*", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({ row_count: 50, price_stats: { mean: 264600, median: 245000, std: 80000, min: 160000, max: 410000 }, dataset: "test.csv", cache_hit: false }),
      });
    });

    await page.goto("/market");
    const miniBars = page.locator("tbody tr div.h-1\\.5");
    await expect(miniBars.first()).toBeVisible({ timeout: 5000 });
    const count = await miniBars.count();
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(SEGMENTS_BEDROOMS.groups.length * 2);
  });

  test("CSV 和 PDF 导出按钮都存在且链接正确", async ({ page }) => {
    await page.route("**/api/market/segments*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(SEGMENTS_BEDROOMS) });
    });
    await page.route("**/api/market/summary*", async (route) => {
      await route.fulfill({
        status: 200,
        body: JSON.stringify({ row_count: 50, price_stats: { mean: 264600, median: 245000, std: 80000, min: 160000, max: 410000 }, dataset: "test.csv", cache_hit: false }),
      });
    });

    await page.goto("/market");

    const csvBtns = page.getByRole("link", { name: /CSV ↓/ });
    const pdfBtns = page.getByRole("link", { name: /PDF ↓/ });
    await expect(csvBtns).toHaveCount(2, { timeout: 5000 });
    await expect(pdfBtns).toHaveCount(2);

    const segCsvHref = await csvBtns.nth(1).getAttribute("href");
    expect(segCsvHref).toMatch(/export\?format=csv&scope=segments/);
    const segPdfHref = await pdfBtns.nth(1).getAttribute("href");
    expect(segPdfHref).toMatch(/export\?format=pdf&scope=segments/);

    const sumCsvHref = await csvBtns.first().getAttribute("href");
    expect(sumCsvHref).toMatch(/export\?format=csv&scope=summary/);
    const sumPdfHref = await pdfBtns.first().getAttribute("href");
    expect(sumPdfHref).toMatch(/export\?format=pdf&scope=summary/);
  });
});

test.describe("Market 导出: 真后端数据正确性验证", () => {
  test("summary CSV 内容正确: 包含 7 个 metric + value 行", async ({ request }) => {
    const resp = await request.get("http://localhost:8080/api/market/export?format=csv&scope=summary");
    expect(resp.status()).toBe(200);
    expect(resp.headers()["content-type"]).toMatch(/text\/csv/);
    expect(resp.headers()["content-disposition"]).toMatch(/attachment/);

    const text = await resp.text();
    const lines = text.trim().split("\n");
    expect(lines.length).toBeGreaterThanOrEqual(7);
    expect(lines[0]).toBe("metric,value");
    const metrics = new Set(lines.slice(1).map((l) => l.split(",")[0]));
    expect(metrics).toContain("row_count");
    expect(metrics).toContain("price_mean");
    expect(metrics).toContain("price_median");
    expect(metrics).toContain("price_min");
    expect(metrics).toContain("price_max");
  });

  test("summary PDF 是合法 PDF 文件", async ({ request }) => {
    const resp = await request.get("http://localhost:8080/api/market/export?format=pdf&scope=summary");
    expect(resp.status()).toBe(200);
    expect(resp.headers()["content-type"]).toMatch(/application\/pdf/);
    const cd = resp.headers()["content-disposition"];
    expect(cd).toMatch(/market-summary\.pdf/);

    const body = await resp.body();
    expect(body.byteLength).toBeGreaterThan(500);
    expect(new TextDecoder().decode(body.slice(0, 4))).toBe("%PDF");
  });

  test("segments CSV: 列头正确 + 数据行 > 0", async ({ request }) => {
    const resp = await request.get("http://localhost:8080/api/market/export?format=csv&scope=segments&dimensions=bedrooms");
    expect(resp.status()).toBe(200);
    const text = await resp.text();
    const lines = text.trim().split("\n");
    expect(lines.length).toBeGreaterThanOrEqual(2);
    const headerCols = lines[0].split(",");
    expect(headerCols).toContain("bedrooms");
    expect(headerCols).toContain("count");
    expect(headerCols).toContain("mean_price");
    expect(headerCols).toContain("median_price");
  });

  test("segments PDF 是合法 PDF 文件", async ({ request }) => {
    const resp = await request.get("http://localhost:8080/api/market/export?format=pdf&scope=segments&dimensions=bedrooms");
    expect(resp.status()).toBe(200);
    expect(resp.headers()["content-type"]).toMatch(/application\/pdf/);
    const body = await resp.body();
    expect(body.byteLength).toBeGreaterThan(500);
    expect(new TextDecoder().decode(body.slice(0, 4))).toBe("%PDF");
  });
});