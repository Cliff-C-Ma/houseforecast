"use client";

import { useState } from "react";
import { FeatureForm, type Features } from "./feature-form";

interface Result {
  predicted_price: number;
  confidence_interval?: [number, number];
  warnings?: string[];
  record_id?: string;
  created_at?: string;
  features?: Features;
}

const FEATURE_LABELS: Record<string, string> = {
  square_footage: "建筑面积 (sq ft)",
  bedrooms: "卧室数",
  bathrooms: "浴室数",
  year_built: "建造年份",
  lot_size: "地块面积 (sq ft)",
  distance_to_city_center: "距市中心 (mi)",
  school_rating: "学校评分",
};

const FEATURE_MAX: Record<string, number> = {
  square_footage: 10000,
  bedrooms: 20,
  bathrooms: 10,
  year_built: 2025,
  lot_size: 100000,
  distance_to_city_center: 30,
  school_rating: 10,
};

function ResultTable({ features }: { features: Features }) {
  const rows = Object.entries(FEATURE_LABELS);
  return (
    <table className="min-w-full text-sm" aria-label="输入特征">
      <thead className="bg-surface border-b border-border">
        <tr>
          <th className="px-4 py-2 text-left font-semibold text-text-secondary">特征</th>
          <th className="px-4 py-2 text-right font-semibold text-text-secondary">值</th>
          <th className="px-4 py-2 w-40 font-semibold text-text-secondary" aria-hidden>占比</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map(([key, label]) => {
          const val = features[key as keyof Features] ?? 0;
          const pct = Math.min(100, (Number(val) / FEATURE_MAX[key]) * 100);
          return (
            <tr key={key} className="hover:bg-surface">
              <td className="px-4 py-2 font-medium text-text-primary">{label}</td>
              <td className="px-4 py-2 text-right text-text-primary tabular-nums">
                {typeof val === "number" ? Number.isInteger(val) ? val : val.toFixed(1) : val}
              </td>
              <td className="px-4 py-2">
                <div className="h-2 bg-surface rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function PriceBarChart({ predicted }: { predicted: number }) {
  const ctx = Math.round(predicted * 0.15);
  const low = Math.max(0, predicted - ctx);
  const high = predicted + ctx;
  const baseline = Math.floor(low / 50000) * 50000;
  const ceiling = Math.ceil(high / 50000) * 50000;
  const range = ceiling - baseline || 1;
  const chartW = 300;
  const barY = 20;
  const barH = 24;
  const xFor = (v: number) => ((v - baseline) / range) * chartW;
  const ticks = [baseline, baseline + range * 0.25, baseline + range * 0.5, baseline + range * 0.75, ceiling];

  return (
    <div className="mt-2" role="img" aria-label={`预估价格范围图, 最低价 ${low}, 预估 ${Math.round(predicted)}, 最高价 ${high}`}>
      <svg viewBox={`0 0 ${chartW} 70`} className="w-full max-w-md" aria-hidden>
        <rect x={xFor(low)} y={barY} width={xFor(high) - xFor(low)} height={barH}
              fill="rgba(99,102,241,0.15)" rx="4" />
        <line x1={xFor(low)} y1={barY} x2={xFor(low)} y2={barY + barH} stroke="#6366f1" strokeWidth="2" />
        <line x1={xFor(high)} y1={barY} x2={xFor(high)} y2={barY + barH} stroke="#6366f1" strokeWidth="2" />
        <circle cx={xFor(predicted)} cy={barY + barH / 2} r="5" fill="#6366f1" />
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={xFor(t)} y1={barY + barH + 2} x2={xFor(t)} y2={barY + barH + 6}
                  stroke="#94a3b8" strokeWidth="1" />
            <text x={xFor(t)} y={barY + barH + 18} fontSize="9" textAnchor="middle" fill="#64748b">
              ${Math.round(t / 1000)}k
            </text>
          </g>
        ))}
      </svg>
      <div className="flex justify-between text-xs text-text-secondary mt-1 max-w-md">
        <span>${Math.round(low).toLocaleString()}</span>
        <span className="font-medium text-primary">
          预估 ${Math.round(predicted).toLocaleString()}
        </span>
        <span>${Math.round(high).toLocaleString()}</span>
      </div>
    </div>
  );
}

export function EstimatorClient() {
  const [result, setResult] = useState<Result | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (features: Features) => {
    setSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const resp = await fetch("/api/bff/api/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(features),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data?.error?.message || `请求失败 (${resp.status})`);
        return;
      }
      setResult(data);
    } catch (e) {
      setError(`网络错误: ${String(e)}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <FeatureForm onSubmit={handleSubmit} submitting={submitting} error={error} />

      {result && (
        <div
          role="region"
          aria-label="估算结果"
          className="bg-card rounded-xl p-6 shadow-card border border-border"
        >
          <h3 className="text-lg font-semibold text-text-primary mb-4">估算结果</h3>
          <div className="text-3xl font-bold text-primary mb-2">
            ${result.predicted_price.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>

          <PriceBarChart predicted={result.predicted_price} />

          {result.features && (
            <div className="mt-6">
              <h4 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-2">
                输入特征
              </h4>
              <div className="overflow-x-auto rounded-lg border border-border">
                <ResultTable features={result.features} />
              </div>
            </div>
          )}

          {result.warnings && result.warnings.length > 0 && (
            <div className="mt-4 p-3 rounded bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm">
              <strong>⚠️ 模型警告：</strong>
              <ul className="list-disc list-inside mt-1">
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {result.record_id && (
            <p className="mt-4 text-xs text-text-secondary">
              记录已保存：{result.record_id.slice(0, 8)}… · {result.created_at || ""}
            </p>
          )}
        </div>
      )}
    </div>
  );
}