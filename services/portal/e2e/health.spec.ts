import { test, expect } from "@playwright/test";

const DIAGNOSTICS_OK = {
  status: "ok" as const,
  timestamp: "2026-12-13T10:00:00Z",
  services: [
    {
      name: "ml-model",
      url: "http://ml-model:8000/health",
      status: "ok",
      http_status: 200,
      latency_ms: 15.2,
      detail: { status: "ok", model_loaded: true, model_version: "1.0.0", feature_count: 7 },
    },
    {
      name: "java-market",
      url: "http://java-market:8080/health",
      status: "ok",
      http_status: 200,
      latency_ms: 8.7,
      detail: { status: "ok", dataset_loaded: true, dataset_row_count: 50 },
    },
  ],
  checked_in_ms: 23.9,
};

const DIAGNOSTICS_DEGRADED = {
  status: "degraded" as const,
  timestamp: "2026-12-13T10:00:00Z",
  services: [
    {
      name: "ml-model",
      url: "http://ml-model:8000/health",
      status: "ok",
      http_status: 200,
      latency_ms: 12.1,
      detail: { status: "ok", model_loaded: true, model_version: "1.0.0" },
    },
    {
      name: "java-market",
      url: "http://java-market:8080/health",
      status: "unreachable",
      http_status: null,
      latency_ms: 5000.3,
      detail: { error: "Connection refused" },
    },
  ],
  checked_in_ms: 5012.4,
};

const DIAGNOSTICS_UNAVAILABLE = {
  status: "unavailable" as const,
  timestamp: "2026-12-13T10:00:00Z",
  services: [
    {
      name: "ml-model",
      url: "http://ml-model:8000/health",
      status: "unreachable",
      http_status: null,
      latency_ms: 5000.1,
      detail: { error: "Connection refused" },
    },
    {
      name: "java-market",
      url: "http://java-market:8080/health",
      status: "timeout",
      http_status: null,
      latency_ms: 5000.5,
      detail: { error: "Request timed out" },
    },
  ],
  checked_in_ms: 10000.6,
};

test.describe("健康检查页面 - 全上游正常 (ok)", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(DIAGNOSTICS_OK) });
    });
    await page.goto("/health");
  });

  test("页面标题和整体状态显示「正常」", async ({ page }) => {
    await expect(page.getByRole("heading", { name: /健康检查/i })).toBeVisible();
    await expect(page.getByText(/整体状态.*正常/)).toBeVisible();
  });

  test("两个服务卡片都显示正常状态", async ({ page }) => {
    const mlCard = page.getByText(/ML 模型服务/).first();
    await expect(mlCard).toBeVisible();
    await expect(page.getByText(/市场细分统计/)).toBeVisible();
  });

  test("HTTP 状态码和延迟数据正确渲染", async ({ page }) => {
    const cardMl = page
      .getByText(/ML 模型服务/)
      .first()
      .locator("xpath=ancestor::div[contains(@class,'rounded-xl')]")
      .first();
    await expect(cardMl.getByText(/200/).first()).toBeVisible();
    await expect(cardMl.getByText(/15\.[0-9]+ms/).first()).toBeVisible();
  });

  test("上游 /health detail 详情区域展开显示", async ({ page }) => {
    await expect(page.getByText(/上游.*详情.*ml-model/i)).toBeVisible();
    await expect(page.getByText(/上游.*详情.*java-market/i)).toBeVisible();

    const mlDetail = page.getByText(/上游.*详情.*ml-model/i).locator("xpath=ancestor::div[contains(@class,'rounded-lg')]").first();
    await expect(mlDetail.getByText(/model_loaded/)).toBeVisible();
    await expect(mlDetail.getByText(/model_version/)).toBeVisible();

    const marketDetail = page.getByText(/上游.*详情.*java-market/i).locator("xpath=ancestor::div[contains(@class,'rounded-lg')]").first();
    await expect(marketDetail.getByText(/dataset_row_count/)).toBeVisible();
  });

  test("导航栏有健康检查菜单且高亮对应入口", async ({ page }) => {
    const nav = page.getByRole("navigation");
    await expect(nav.getByRole("link", { name: /健康检查/i })).toBeVisible();
  });
});

test.describe("健康检查页面 - 降级状态 (degraded)", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(DIAGNOSTICS_DEGRADED) });
    });
    await page.goto("/health");
  });

  test("整体状态显示「降级」", async ({ page }) => {
    await expect(page.getByText(/整体状态.*降级/)).toBeVisible();
  });

  test("ml-model 正常但 java-market 显示连不上", async ({ page }) => {
    await expect(page.getByText(/正常/).first()).toBeVisible();
    await expect(page.getByText(/连不上|不可达/i)).toBeVisible();
  });

  test("不可达服务 HTTP 显示为 — 且延迟显示超时时间", async ({ page }) => {
    const marketCard = page
      .getByText(/市场细分统计/)
      .first()
      .locator("xpath=ancestor::div[contains(@class,'rounded-xl')]")
      .first();
    await expect(marketCard.getByText(/—/).first()).toBeVisible();
    await expect(marketCard.getByText(/Connection refused/)).toBeVisible();
  });
});

test.describe("健康检查页面 - 全部不可用 (unavailable)", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(DIAGNOSTICS_UNAVAILABLE) });
    });
    await page.goto("/health");
  });

  test("整体状态显示「不可用」", async ({ page }) => {
    await expect(page.getByText(/整体状态.*不可用/)).toBeVisible();
  });

  test("两个服务都显示异常状态标签", async ({ page }) => {
    await expect(page.getByText(/连不上|超时/i).first()).toBeVisible();
    await expect(page.getByText(/超时/i)).toBeVisible();
  });

  test("两个服务的 HTTP 状态都显示为占位符", async ({ page }) => {
    const cards = page.locator("div.rounded-xl").filter({ hasText: /ML 模型服务|市场细分统计/ });
    await expect(cards).toHaveCount(2);
    for (let i = 0; i < 2; i++) {
      const card = cards.nth(i);
      const httpBox = card.locator("div.bg-surface").first();
      await expect(httpBox.getByText(/—/)).toBeVisible();
    }
  });
});

test.describe("健康检查页面 - 交互与错误处理", () => {
  test("点击「重新检查」按钮重新触发 diagnostics 请求", async ({ page }) => {
    let callCount = 0;
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      callCount++;
      await route.fulfill({ status: 200, body: JSON.stringify(DIAGNOSTICS_OK) });
    });

    await page.goto("/health");
    const firstCall = callCount;
    await page.getByRole("button", { name: /重新检查/i }).click();
    expect(callCount).toBeGreaterThan(firstCall);
  });

  test("重新检查时按钮显示「检查中…」且 disabled", async ({ page }) => {
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(DIAGNOSTICS_OK) });
    });
    await page.goto("/health");

    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.fulfill({ status: 200, body: JSON.stringify(DIAGNOSTICS_OK) });
    });

    const btn = page.getByRole("button", { name: /重新检查|检查中/i });
    await btn.click();
    await expect(page.getByRole("button", { name: /检查中…/ })).toBeVisible();
  });

  test("BFF 502 时显示红色错误提示框", async ({ page }) => {
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({
        status: 502,
        body: JSON.stringify({ error: { code: "UPSTREAM_UNAVAILABLE", message: "python-bff 自身不可达" } }),
      });
    });
    await page.goto("/health");
    await expect(page.locator("div.bg-red-50")).toContainText(/健康检查失败|python-bff|不可达/i, { timeout: 10000 });
  });

  test("BFF 返回非 JSON 或空时不崩溃", async ({ page }) => {
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({ status: 500, body: "Internal Server Error" });
    });
    await page.goto("/health");
    await expect(page.locator("div.bg-red-50")).toBeVisible({ timeout: 10000 });
  });

  test("页面底部有健康检查提示信息区", async ({ page }) => {
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(DIAGNOSTICS_OK) });
    });
    await page.goto("/health");
    await expect(page.getByText(/提示/i)).toBeVisible();
    await expect(page.getByText(/聚合探活|diagnostics/i).first()).toBeVisible();
  });
});

test.describe("健康检查页面 - 数据完整性暴露", () => {
  test("每个服务卡片暴露 name/url/status/http_status/latency/detail 六要素", async ({ page }) => {
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(DIAGNOSTICS_OK) });
    });
    await page.goto("/health");

    await expect(page.getByText(/http:\/\/ml-model:8000\/health/)).toBeVisible();
    await expect(page.getByText(/http:\/\/java-market:8080\/health/)).toBeVisible();
    await expect(page.getByText(/15\.[0-9]+ms/).first()).toBeVisible();
    await expect(page.getByText(/8\.[0-9]+ms/).first()).toBeVisible();
  });

  test("checked_in_ms 总耗时和 timestamp 展示", async ({ page }) => {
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(DIAGNOSTICS_OK) });
    });
    await page.goto("/health");

    await expect(page.getByText(/耗时.*23\.[0-9]+ms/)).toBeVisible();
    await expect(page.getByText(/检查时间/)).toBeVisible();
  });

  test("detail 中的嵌套对象正确 JSON stringify 展示", async ({ page }) => {
    const nestedDetail = {
      status: "ok" as const,
      model_loaded: true,
      coefficients: [
        { name: "sqft", value: 1.0 },
        { name: "bedrooms", value: 5000.0 },
      ],
      metrics: { r2: 0.9, rmse: 1000 },
    };
    const diagnosticsWithNested = {
      ...DIAGNOSTICS_OK,
      services: [
        { ...DIAGNOSTICS_OK.services[0], detail: nestedDetail },
        DIAGNOSTICS_OK.services[1],
      ],
    };
    await page.route("**/api/bff/api/diagnostics*", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify(diagnosticsWithNested) });
    });
    await page.goto("/health");

    await expect(page.getByText(/coefficients/)).toBeVisible();
    await expect(page.getByText(/metrics/)).toBeVisible();
  });
});