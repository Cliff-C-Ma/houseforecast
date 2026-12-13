import http from "node:http";

const PORT = process.env.MOCK_BFF_PORT || "18001";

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

const FAIL_BODY = JSON.stringify({
  error: { code: "MODEL_UNAVAILABLE", message: "ml-model 不可用" },
});

globalThis.__modelInfoMode = "ok";
globalThis.__modelInfoFailOnce = false;

const setMode = (mode) => {
  globalThis.__modelInfoMode = mode;
  globalThis.__modelInfoFailOnce = false;
};

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "POST" && req.url === "/__set_mode") {
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { mode } = JSON.parse(body);
      setMode(mode);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, mode }));
    } catch {
      res.writeHead(400);
      res.end();
    }
    return;
  }

  if (req.url?.startsWith("/api/model-info")) {
    if (globalThis.__modelInfoFailOnce) {
      globalThis.__modelInfoFailOnce = false;
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(FAIL_BODY);
      return;
    }
    if (globalThis.__modelInfoMode === "fail") {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(FAIL_BODY);
      return;
    }
    if (globalThis.__modelInfoMode === "fail_once") {
      globalThis.__modelInfoFailOnce = true;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(MODEL_INFO_RESP));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(MODEL_INFO_RESP));
    return;
  }

  if (req.url?.startsWith("/health")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not found", path: req.url }));
});

server.listen(PORT, () => {
  console.log(`[mock-bff] listening on http://localhost:${PORT}`);
});