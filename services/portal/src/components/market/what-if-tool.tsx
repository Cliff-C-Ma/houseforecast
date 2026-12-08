"use client";

import { useState } from "react";

interface WhatIfItem {
  index: number;
  features: Record<string, number>;
  predicted_price: number;
  market_baseline: { median_price: number; sample_count: number };
  delta: number;
  warnings: string[];
}

interface WhatIfResult {
  count: number;
  results: WhatIfItem[];
  ml_model_version: string;
  request_id: string;
}

interface FieldDef {
  key: keyof typeof defaultFeatures;
  label: string;
  min: number;
  max: number;
  step?: string;
  integer?: boolean;
  multipleOf?: number;
}

const defaultFeatures = {
  square_footage: 1800,
  bedrooms: 3,
  bathrooms: 2,
  year_built: 2000,
  lot_size: 7500,
  distance_to_city_center: 3.5,
  school_rating: 7.5,
};

const fields: FieldDef[] = [
  { key: "square_footage", label: "建筑面积 (sqft)", min: 1, max: 100000, integer: true },
  { key: "bedrooms", label: "卧室数", min: 1, max: 20, integer: true },
  { key: "bathrooms", label: "浴室数", min: 0.5, max: 20, step: "0.5", multipleOf: 0.5 },
  { key: "year_built", label: "建造年份", min: 1800, max: 2100, integer: true },
  { key: "lot_size", label: "地块面积 (sqft)", min: 1, max: 1000000, integer: true },
  { key: "distance_to_city_center", label: "距市中心 (km)", min: 0, max: 1000, step: "0.1" },
  { key: "school_rating", label: "学校评分 (0-10)", min: 0, max: 10, step: "0.1" },
];

function validateFeatures(f: Record<string, number>): Record<string, string> {
  const errs: Record<string, string> = {};
  for (const def of fields) {
    const v = f[def.key];
    if (v === undefined || v === null || Number.isNaN(v)) {
      errs[def.key] = `${def.label} 不能为空`;
      continue;
    }
    if (def.integer && !Number.isInteger(v)) {
      errs[def.key] = `${def.label} 必须是整数`;
      continue;
    }
    if (v < def.min) {
      errs[def.key] = `${def.label} 不能小于 ${def.min}`;
      continue;
    }
    if (v > def.max) {
      errs[def.key] = `${def.label} 不能大于 ${def.max}`;
      continue;
    }
    if (def.multipleOf !== undefined) {
      const ratio = v / def.multipleOf;
      if (Math.abs(ratio - Math.round(ratio)) > 1e-9) {
        errs[def.key] = `${def.label} 必须是 ${def.multipleOf} 的倍数`;
      }
    }
  }
  return errs;
}

const fieldChinese: Record<string, string> = {
  square_footage: "建筑面积",
  bedrooms: "卧室数",
  bathrooms: "浴室数",
  year_built: "建造年份",
  lot_size: "地块面积",
  distance_to_city_center: "距市中心",
  school_rating: "学校评分",
};

function parseBackendError(raw: string): string {
  try {
    const obj = JSON.parse(raw);
    const inner = obj?.error;
    if (!inner) return raw;
    const msg: string = inner.message || inner.details || raw;
    return msg.replace(/\b(square_footage|bedrooms|bathrooms|year_built|lot_size|distance_to_city_center|school_rating)\b/g,
      (m) => fieldChinese[m] || m);
  } catch {
    if (raw.startsWith("HTTP ")) {
      const code = raw.split(" ")[1];
      const map: Record<string, string> = {
        "400": "请求参数有误，请检查表单",
        "422": "请求参数校验失败",
        "502": "预测服务暂不可用，请稍后重试",
        "504": "预测服务响应超时，请稍后重试",
        "500": "服务内部错误，请联系管理员",
      };
      return map[code] || `请求失败 (HTTP ${code})`;
    }
    return raw;
  }
}

export function WhatIfTool() {
  const [features, setFeatures] = useState(defaultFeatures);
  const [result, setResult] = useState<WhatIfResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleChange = (key: keyof typeof defaultFeatures, raw: string) => {
    const val = raw === "" ? 0 : parseFloat(raw);
    setFeatures((prev) => ({ ...prev, [key]: Number.isNaN(val) ? 0 : val }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const runWhatIf = async () => {
    const errs = validateFeatures(features);
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/market/api/market/what-if", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify([features]),
      });
      if (!resp.ok) {
        let body = "";
        try { body = await resp.text(); } catch {}
        throw new Error(`HTTP ${resp.status} ${body}`);
      }
      setResult(await resp.json());
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(parseBackendError(msg));
    } finally {
      setLoading(false);
    }
  };

  const allErrors: Record<string, string> = {};

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <form
        onSubmit={(e) => { e.preventDefault(); runWhatIf(); }}
        noValidate
        className="bg-card rounded-xl shadow-card border border-border p-6 space-y-4"
      >
        <h2 className="font-semibold text-text-primary">假设特征</h2>
        <p className="text-xs text-text-secondary">调整参数后点击运行，查看预测价与市场基准对比。</p>
        <div className="grid grid-cols-2 gap-3">
          {fields.map((f) => {
            const err = fieldErrors[f.key];
            return (
              <div key={f.key}>
                <label htmlFor={f.key} className="block text-xs font-medium text-text-secondary mb-1">
                  {f.label}
                  <span className="text-text-tertiary ml-1">({f.min}–{f.max}{f.integer ? ", 整数" : ""}{f.multipleOf ? `, ${f.multipleOf} 的倍数` : ""})</span>
                </label>
                <input
                  id={f.key}
                  type="number"
                  step={f.step || "1"}
                  aria-invalid={err ? "true" : undefined}
                  aria-describedby={err ? `${f.key}-err` : undefined}
                  value={features[f.key]}
                  onChange={(e) => handleChange(f.key, e.target.value)}
                  className={`w-full px-3 py-1.5 border rounded-md text-sm focus:outline-none focus:ring-2 ${
                    err
                      ? "border-red-500 focus:ring-red-300 bg-red-50"
                      : "border-border focus:ring-primary"
                  }`}
                />
                {err && (
                  <p id={`${f.key}-err`} className="mt-1 text-xs text-red-600" role="alert">
                    {err}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {error && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-md p-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2 bg-primary text-white rounded-md text-sm font-medium hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? "模拟中..." : "🔮 运行 What-If"}
        </button>
      </form>

      <div className="bg-card rounded-xl shadow-card border border-border p-6">
        <h2 className="font-semibold text-text-primary mb-4">模拟结果</h2>
        {!result ? (
          <p className="text-sm text-text-secondary">调整左侧参数，点击运行查看预测价与市场基准对比。</p>
        ) : (
          result.results.map((r) => {
            const positive = r.delta >= 0;
            return (
              <div key={r.index} className="space-y-4">
                <div>
                  <p className="text-xs text-text-secondary">预测价</p>
                  <p className="text-3xl font-bold text-primary">
                    ${r.predicted_price.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </p>
                </div>
                <div className="border-t border-border pt-4">
                  <p className="text-xs text-text-secondary">
                    市场基准（同户型中位价 · n={r.market_baseline.sample_count}）
                  </p>
                  <p className="text-xl font-semibold">
                    ${r.market_baseline.median_price.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </p>
                </div>
                <div className="border-t border-border pt-4">
                  <p className="text-xs text-text-secondary">与基准的差值</p>
                  <p className={`text-lg font-bold ${positive ? "text-success" : "text-error"}`}>
                    {positive ? "▲" : "▼"} ${Math.abs(r.delta).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </p>
                </div>
                {r.warnings.length > 0 && (
                  <div className="bg-yellow-50 border border-yellow-200 rounded p-3 text-xs text-yellow-800">
                    {r.warnings.map((w, i) => <p key={i}>⚠️ {w}</p>)}
                  </div>
                )}
                <p className="text-xs text-text-secondary pt-2 border-t border-border">
                  Model: {result.ml_model_version} · req: {result.request_id.slice(0, 12)}…
                </p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}