"use client";

import { useEffect, useState } from "react";

interface HistorySummary {
  record_id: string;
  predicted_price: number;
  features: {
    square_footage: number;
    bedrooms: number;
    bathrooms: number;
  };
}

interface CompareRow {
  record_id: string;
  label: string;
  source: "history" | "live";
  predicted_price: number;
  warnings: string[];
  features: {
    square_footage: number;
    bedrooms: number;
    bathrooms: number;
    year_built: number;
    lot_size: number;
    distance_to_city_center: number;
    school_rating: number;
  };
}

const FEATURE_LABELS: Record<string, string> = {
  square_footage: "面积 (sqft)",
  bedrooms: "卧室",
  bathrooms: "浴室",
  year_built: "年份",
  lot_size: "地块 (sqft)",
  distance_to_city_center: "距市中心 (mi)",
  school_rating: "学校评分",
};

export default function ComparePage() {
  const [records, setRecords] = useState<HistorySummary[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [results, setResults] = useState<CompareRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/bff/api/history?limit=20")
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : (data?.records ?? []);
        setRecords(list as HistorySummary[]);
      })
      .catch(() => {});
  }, []);

  const toggleSelect = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const runCompare = async () => {
    if (selected.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/bff/api/compare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ record_ids: selected }),
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        setError(body?.error?.message || `对比失败 (HTTP ${resp.status})`);
        return;
      }
      const body = await resp.json();
      setResults(body.rows || body);
    } catch (e) {
      setError(`对比失败: ${String(e)}`);
    } finally {
      setLoading(false);
    }
  };

  const allKeys = ["square_footage", "bedrooms", "bathrooms", "year_built", "lot_size", "distance_to_city_center", "school_rating"] as const;
  type FeatureKey = typeof allKeys[number];
  const priceDiff = results && results.length >= 2
    ? results[results.length - 1].predicted_price - results[0].predicted_price
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">并排对比</h1>
        <p className="text-sm text-text-secondary mt-1">
          从历史记录中选 2–10 条房产估算，一键对比它们的 7 项特征和预测价格差异。
          选完记录后点击「对比」按钮，结果以并排表格呈现。
        </p>
      </div>

      <div className="bg-card rounded-xl shadow-card border border-border p-6">
        <h2 className="font-semibold mb-3">选择要对比的记录（≥ 2）</h2>
        {records.length === 0 ? (
          <p className="text-sm text-text-secondary">
            暂无历史记录 —— 请先到 <a href="/estimator" className="text-primary underline">估算器</a> 提交几个估算。
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {records.map((r) => (
              <label
                key={r.record_id}
                className={`flex items-center gap-2 p-3 rounded border cursor-pointer text-sm transition-colors ${
                  selected.includes(r.record_id)
                    ? "border-primary bg-blue-50"
                    : "border-border hover:border-primary/50"
                }`}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(r.record_id)}
                  onChange={() => toggleSelect(r.record_id)}
                  className="rounded"
                />
                <span className="truncate">
                  ${Math.round(r.predicted_price).toLocaleString()} · {r.features?.square_footage ?? "?"}sqft · {r.features?.bedrooms ?? "?"}bd
                </span>
              </label>
            ))}
          </div>
        )}
        <div className="mt-4 flex items-center gap-3">
          <button
            onClick={runCompare}
            disabled={selected.length < 2 || loading}
            className="px-4 py-2 bg-primary text-white rounded-md text-sm font-medium hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "对比中..." : `对比 ${selected.length} 条`}
          </button>
          {selected.length > 0 && (
            <button
              onClick={() => setSelected([])}
              className="text-sm text-text-secondary hover:text-text-primary"
            >
              清除选择
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="text-red-600 bg-red-50 p-3 rounded-md border border-red-200 text-sm" role="alert">
          {error}
        </p>
      )}

      {results && results.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-text-primary">
              对比结果 ({results.length} 条)
            </h3>
            {results.length >= 2 && (
              <p className="text-sm text-text-secondary">
                最高价 ${Math.max(...results.map((r) => r.predicted_price)).toLocaleString()}
                {" · "}
                最低价 ${Math.min(...results.map((r) => r.predicted_price)).toLocaleString()}
                {" · "}
                价差 ${Math.abs(priceDiff).toLocaleString()}
              </p>
            )}
          </div>
          <div className="overflow-x-auto bg-card rounded-xl shadow-card border border-border">
            <table className="min-w-full text-sm" aria-label="对比结果表格">
              <thead className="bg-surface border-b border-border">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left font-semibold text-text-secondary">特征</th>
                  {results.map((r) => (
                    <th key={r.record_id} scope="col" className="px-4 py-3 text-right font-semibold text-text-primary tabular-nums">
                      <div>{r.label}</div>
                      <div className="text-xs text-text-secondary font-normal">
                        {r.source === "live" ? "即时计算" : "历史记录"}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr className="bg-primary/5 font-semibold">
                  <td className="px-4 py-3 text-text-primary">预测价格</td>
                  {results.map((r) => (
                    <td key={r.record_id} className="px-4 py-3 text-right text-primary tabular-nums">
                      ${Math.round(r.predicted_price).toLocaleString()}
                      {r.warnings && r.warnings.length > 0 && (
                        <div className="text-xs text-yellow-600 font-normal mt-0.5">⚠ {r.warnings.length}</div>
                      )}
                    </td>
                  ))}
                </tr>
                {allKeys.map((k) => {
                  const vals = results.map((r) => r.features?.[k]);
                  const allSame = vals.every((v) => v === vals[0]);
                  return (
                    <tr key={k} className={allSame ? "opacity-60" : ""}>
                      <td className="px-4 py-3 text-text-secondary">{FEATURE_LABELS[k] || k}</td>
                      {results.map((r, i) => (
                        <td key={r.record_id} className={`px-4 py-3 text-right tabular-nums ${vals[i] !== Math.max(...vals) && !allSame && r.features ? "font-medium" : ""}`}>
                          {r.features?.[k] ?? "—"}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-text-secondary">
            💡 提示：灰色行表示所有记录该项特征值相同，可忽略不计。
          </p>
        </div>
      )}
    </div>
  );
}