"use client";

import { useEffect, useState } from "react";

interface HistoryRecord {
  record_id: string;
  features: {
    square_footage: number;
    bedrooms: number;
    bathrooms: number;
    year_built: number;
    lot_size: number;
    distance_to_city_center: number;
    school_rating: number;
  };
  predicted_price: number;
  warnings: string[];
  created_at: string;
}

function extractRecords(data: unknown): HistoryRecord[] {
  if (Array.isArray(data)) return data as HistoryRecord[];
  if (data && typeof data === "object") {
    const obj = data as { records?: HistoryRecord[] };
    if (Array.isArray(obj.records)) return obj.records;
  }
  return [];
}

const ALL_FEATURE_KEYS = [
  "square_footage", "bedrooms", "bathrooms", "year_built",
  "lot_size", "distance_to_city_center", "school_rating",
] as const;

const FEATURE_LABELS: Record<string, string> = {
  square_footage: "面积",
  bedrooms: "卧室",
  bathrooms: "浴室",
  year_built: "年份",
  lot_size: "地块",
  distance_to_city_center: "距市中心",
  school_rating: "学校评分",
};

const FEATURE_SUFFIX: Record<string, string> = {
  square_footage: " sqft",
  bathrooms: "",
  bedrooms: "",
  year_built: "",
  lot_size: " sqft",
  distance_to_city_center: " mi",
  school_rating: "",
};

export default function HistoryPage() {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/bff/api/history?limit=100");
      const data = await resp.json();
      setRecords(extractRecords(data));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (id: string) => {
    const resp = await fetch(`/api/bff/api/history/${id}`, { method: "DELETE" });
    if (resp.ok) {
      setRecords((prev) => prev.filter((r) => r.record_id !== id));
    }
  };

  if (loading) return <p>加载中…</p>;
  if (error) return <p className="text-red-600">错误：{error}</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">历史记录</h1>
        <p className="text-sm text-text-secondary mt-1">
          这里保存了你在估算器提交过的所有房产估算，最多 {records.length} 条。
          可用于复查过往结果，或前往 <a href="/estimator/compare" className="text-primary underline">并排对比</a> 分析差异。
        </p>
      </div>

      {records.length === 0 ? (
        <p className="text-text-secondary bg-card p-6 rounded-xl border border-border">
          暂无估算记录 —— 去 <a href="/estimator" className="text-primary underline">估算器</a> 提交一个看看吧。
        </p>
      ) : (
        <div className="overflow-x-auto bg-card rounded-xl shadow-card border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-surface border-b border-border">
              <tr>
                <th scope="col" className="text-left px-3 py-3 font-semibold text-text-secondary">价格</th>
                <th scope="col" className="text-left px-3 py-3 font-semibold text-text-secondary">面积</th>
                <th scope="col" className="text-left px-3 py-3 font-semibold text-text-secondary">户型</th>
                <th scope="col" className="text-left px-3 py-3 font-semibold text-text-secondary">年份</th>
                <th scope="col" className="text-left px-3 py-3 font-semibold text-text-secondary">地块</th>
                <th scope="col" className="text-left px-3 py-3 font-semibold text-text-secondary">距市中心</th>
                <th scope="col" className="text-left px-3 py-3 font-semibold text-text-secondary">学校评分</th>
                <th scope="col" className="text-left px-3 py-3 font-semibold text-text-secondary">警告</th>
                <th scope="col" className="text-left px-3 py-3 font-semibold text-text-secondary">日期</th>
                <th scope="col" className="text-right px-3 py-3 font-semibold text-text-secondary">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {records.map((r) => {
                const f = r.features;
                const missing = ALL_FEATURE_KEYS.some((k) => f[k] === undefined || f[k] === null);
                return (
                  <tr key={r.record_id} className="hover:bg-surface transition-colors">
                    <td className="px-3 py-3 font-medium text-primary tabular-nums">
                      ${r.predicted_price.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </td>
                    <td className="px-3 py-3 tabular-nums">{f.square_footage ?? "—"}</td>
                    <td className="px-3 py-3 tabular-nums">
                      {(f.bedrooms ?? "—")}bd / {f.bathrooms ?? "—"}ba
                    </td>
                    <td className="px-3 py-3 tabular-nums">{f.year_built ?? "—"}</td>
                    <td className="px-3 py-3 tabular-nums">{f.lot_size ?? "—"}</td>
                    <td className="px-3 py-3 tabular-nums">
                      {f.distance_to_city_center != null ? `${f.distance_to_city_center} mi` : "—"}
                    </td>
                    <td className="px-3 py-3 tabular-nums">{f.school_rating ?? "—"}</td>
                    <td className="px-3 py-3 text-xs">
                      {r.warnings && r.warnings.length > 0 ? (
                        <span className="text-yellow-700 bg-yellow-50 px-2 py-0.5 rounded border border-yellow-200">
                          ⚠️ {r.warnings.length} 条
                        </span>
                      ) : (
                        <span className="text-text-secondary">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-text-secondary text-xs tabular-nums">
                      {r.created_at?.slice(0, 19).replace("T", " ") || "—"}
                    </td>
                    <td className="px-3 py-3 text-right">
                      {missing && (
                        <span className="text-xs text-red-500 mr-2" title="数据不完整">⚠</span>
                      )}
                      <button
                        onClick={() => handleDelete(r.record_id)}
                        className="text-xs text-red-600 hover:text-red-800 hover:underline"
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}