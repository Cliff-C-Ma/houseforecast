"use client";

import { useEffect, useMemo, useState, useCallback } from "react";

interface PriceStats {
  count: number;
  mean: number;
  median: number;
  std: number;
  min: number;
  max: number;
}

interface Summary {
  dataset: string;
  row_count: number;
  price_stats: PriceStats;
  feature_stats: Record<string, Record<string, number>>;
  cache_hit: boolean;
  generated_at: string;
}

interface SegmentGroup {
  dimensions: Record<string, unknown>;
  count: number;
  mean_price: number;
  median_price: number;
  std_price?: number;
}

interface Segments {
  dimensions: string[];
  groups: SegmentGroup[];
  cache_hit: boolean;
}

const DIMENSION_OPTIONS = [
  { value: "bedrooms", label: "卧室数" },
  { value: "bathrooms", label: "浴室数" },
  { value: "price_segment", label: "价格段（低/高）" },
  { value: "year_built", label: "建造年份" },
];

const DIMENSION_LABELS: Record<string, string> = {
  bedrooms: "卧室数",
  bathrooms: "浴室数",
  price_segment: "价格段",
  year_built: "建造年份",
};

const statCard = (label: string, value: string, sub?: string) => (
  <div className="bg-card rounded-xl p-5 shadow-card border border-border">
    <p className="text-xs font-medium text-text-secondary uppercase tracking-wide">{label}</p>
    <p className="mt-2 text-2xl font-bold text-text-primary">{value}</p>
    {sub && <p className="text-xs text-text-secondary mt-1">{sub}</p>}
  </div>
);

type SortKey = "dim" | "count" | "mean_price" | "median_price" | "std_price";

function SortableHeader({
  label,
  sortKey,
  currentSort,
  currentDir,
  onSort,
  align = "right",
  title,
}: {
  label: string;
  sortKey: SortKey;
  currentSort: SortKey | null;
  currentDir: "asc" | "desc";
  onSort: (k: SortKey) => void;
  align?: "left" | "right";
  title?: string;
}) {
  const active = currentSort === sortKey;
  return (
    <th
      scope="col"
      className={`px-4 py-3 font-semibold text-text-secondary select-none cursor-pointer hover:text-text-primary transition-colors ${
        align === "right" ? "text-right" : "text-left"
      }`}
      onClick={() => onSort(sortKey)}
      aria-sort={active ? (currentDir === "asc" ? "ascending" : "descending") : "none"}
      title={title}
    >
      {label}
      {active && <span className="ml-1" aria-hidden>{currentDir === "asc" ? "▲" : "▼"}</span>}
    </th>
  );
}

function MiniBar({ value, max, color = "#6366f1" }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 w-16 bg-surface rounded-full overflow-hidden ml-auto">
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

function SegmentsTable({
  segments,
  primaryDim,
}: {
  segments: Segments;
  primaryDim: string;
}) {
  const [sortKey, setSortKey] = useState<SortKey | null>("mean_price");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [filter, setFilter] = useState("");

  const groups = segments.groups;
  const maxCount = Math.max(1, ...groups.map((g) => g.count));
  const maxMean = Math.max(1, ...groups.map((g) => g.mean_price));

  const display = useMemo(() => {
    let rows = groups.map((g, i) => ({ ...g, _idx: i }));

    if (filter.trim()) {
      const f = filter.toLowerCase();
      rows = rows.filter((g) =>
        Object.values(g.dimensions).some((v) => String(v).toLowerCase().includes(f)) ||
        g.count.toString().includes(f) ||
        Math.round(g.mean_price).toString().includes(f)
      );
    }

    if (sortKey) {
      rows.sort((a, b) => {
        let av: number | string;
        let bv: number | string;
        if (sortKey === "dim") {
          av = String(a.dimensions[primaryDim] ?? a._idx);
          bv = String(b.dimensions[primaryDim] ?? b._idx);
        } else {
          av = a[sortKey] ?? 0;
          bv = b[sortKey] ?? 0;
        }
        let cmp: number;
        if (typeof av === "string" && typeof bv === "string") {
          cmp = av.localeCompare(bv, undefined, { numeric: true });
        } else {
          cmp = Number(av) - Number(bv);
        }
        return sortDir === "asc" ? cmp : -cmp;
      });
    }

    return rows;
  }, [groups, sortKey, sortDir, filter, primaryDim]);

  const handleSort = useCallback(
    (k: SortKey) => {
      if (sortKey === k) {
        setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      } else {
        setSortKey(k);
        setSortDir(k === "count" || k === "mean_price" || k === "median_price" || k === "std_price" ? "desc" : "asc");
      }
    },
    [sortKey]
  );

  const allDimKeys = segments.dimensions;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <label className="text-sm text-text-secondary">筛选:</label>
        <input
          type="search"
          placeholder="输入维度值或价格关键词..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="flex-1 max-w-xs px-3 py-1.5 text-sm border border-border rounded-md bg-card focus:outline-none focus:ring-2 focus:ring-primary/30"
          aria-label="筛选细分市场"
        />
        {filter && (
          <button
            onClick={() => setFilter("")}
            className="text-xs text-text-secondary hover:text-text-primary px-2 py-1"
          >
            清除
          </button>
        )}
        <span className="text-xs text-text-secondary">
          显示 {display.length} / {groups.length} 行
        </span>
      </div>
      <div className="overflow-x-auto bg-card rounded-xl shadow-card border border-border">
        <table className="min-w-full text-sm">
          <thead className="bg-surface border-b border-border">
            <tr>
              {allDimKeys.map((dk) => (
                <SortableHeader
                  key={dk}
                  label={DIMENSION_LABELS[dk] || dk}
                  sortKey="dim"
                  currentSort={sortKey}
                  currentDir={sortDir}
                  onSort={handleSort}
                  align="left"
                />
              ))}
              <SortableHeader label="样本量" sortKey="count" currentSort={sortKey} currentDir={sortDir} onSort={handleSort} title="该分组内的房屋记录数" />
              <SortableHeader label="均价" sortKey="mean_price" currentSort={sortKey} currentDir={sortDir} onSort={handleSort} title="该分组内所有房屋价格的算术平均值" />
              <SortableHeader label="中位价" sortKey="median_price" currentSort={sortKey} currentDir={sortDir} onSort={handleSort} title="该分组内价格从小到大排列取中间值，比均价更抗极端值干扰" />
              <SortableHeader label="标准差" sortKey="std_price" currentSort={sortKey} currentDir={sortDir} onSort={handleSort} title="该分组内价格围绕均价的离散程度，越小说明越集中" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {display.length === 0 && (
              <tr>
                <td colSpan={allDimKeys.length + 5} className="px-4 py-6 text-center text-text-secondary">
                  无匹配数据
                </td>
              </tr>
            )}
            {display.map((g, i) => {
              const gMean = g.mean_price;
              const gCount = g.count;
              return (
                <tr key={i} className="hover:bg-surface">
                  {allDimKeys.map((dk) => {
                    let v = g.dimensions[dk];
                    if (dk === "price_segment") {
                      v = String(v) === "low" ? "💚 低于中位价" : "💜 高于中位价";
                    }
                    return (
                      <td key={dk} className="px-4 py-3 font-medium">
                        {String(v)}
                      </td>
                    );
                  })}
                  <td className="px-4 py-3 text-right tabular-nums">
                    <div className="flex items-center gap-2 justify-end">
                      {gCount}
                      <MiniBar value={gCount} max={maxCount} />
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right text-primary tabular-nums">
                    <div className="flex items-center gap-2 justify-end">
                      ${Math.round(gMean).toLocaleString()}
                      <MiniBar value={gMean} max={maxMean} color="#6366f1" />
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    ${Math.round(g.median_price).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right text-text-secondary tabular-nums">
                    ${Math.round(g.std_price ?? 0).toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MarketDashboard() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [segments, setSegments] = useState<Segments | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingSegs, setLoadingSegs] = useState(true);

  const [primaryDim, setPrimaryDim] = useState("bedrooms");
  const [secondaryDim, setSecondaryDim] = useState("");
  const [segError, setSegError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/market/api/market/summary")
      .then((r) => r.json())
      .then(setSummary)
      .finally(() => setLoadingSummary(false));
  }, []);

  useEffect(() => {
    if (!primaryDim) return;
    setLoadingSegs(true);
    setSegError(null);
    const dims = secondaryDim ? `${primaryDim},${secondaryDim}` : primaryDim;
    fetch(`/api/market/api/market/segments?dimensions=${dims}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) {
          setSegError(d.error.message || "加载细分数据失败");
        } else {
          setSegments(d);
        }
      })
      .catch((e) => setSegError(String(e)))
      .finally(() => setLoadingSegs(false));
  }, [primaryDim, secondaryDim]);

  if (loadingSummary) return <p className="text-text-secondary">加载市场数据…</p>;
  if (!summary) {
    return (
      <p className="text-red-600 bg-red-50 p-4 rounded-xl border border-red-200">
        市场分析服务暂时不可用（api/market 代理失败）。请确认 java-market 容器已启动在 :8080。
      </p>
    );
  }

  const currentDimensions = segments?.dimensions || [primaryDim];
  const dimsForExport = currentDimensions.join(",");
  const dimsLabel = currentDimensions.map((d) => DIMENSION_LABELS[d] || d).join(" × ");

  return (
    <div className="space-y-8">
      {/* 汇总卡片 */}
      <section aria-label="全局汇总">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold text-text-primary">全局汇总</h2>
            <span className="text-xs text-text-secondary">
              <span title="java-market 正在使用的数据源文件名">📄 {summary.dataset}</span>
              {" · "}
              <span title="数据集中参与统计的房屋记录总数">{summary.row_count} 行</span>
              {" · "}
              <span title={summary.cache_hit ? "结果来自 java-market 的 Caffeine 内存缓存，响应更快。首次请求或数据变更后会重新计算" : "本次为实时计算结果，已更新进缓存"}>
                {summary.cache_hit ? "📦 缓存命中" : "🆕 实时计算"}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ExportButton scope="summary" format="csv" />
            <ExportButton scope="summary" format="pdf" />
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {statCard("样本量", summary.row_count.toLocaleString(), "参与统计的有效记录数")}
          {statCard("均价", `$${Math.round(summary.price_stats.mean).toLocaleString()}`, "所有房屋价格的算术平均值")}
          {statCard("中位价", `$${Math.round(summary.price_stats.median).toLocaleString()}`, "价格从小到大排列取中间值，比均价更抗极端值干扰")}
          {statCard("标准差", `$${Math.round(summary.price_stats.std).toLocaleString()}`, "价格围绕均价的离散程度，越小说明越集中")}
          {statCard("最低价", `$${Math.round(summary.price_stats.min).toLocaleString()}`, "数据集中房屋的最低成交价")}
          {statCard("最高价", `$${Math.round(summary.price_stats.max).toLocaleString()}`, "数据集中房屋的最高成交价")}
        </div>
      </section>

      {/* 细分市场分析 — 交互筛选 */}
      <section aria-label="细分市场分析">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <h2 className="text-lg font-semibold text-text-primary">
            细分市场分析 {segments && <span className="text-text-secondary font-normal text-sm">({dimsLabel})</span>}
          </h2>
          <div className="flex items-center gap-2">
            <ExportButton scope="segments" format="csv" dimensions={dimsForExport} />
            <ExportButton scope="segments" format="pdf" dimensions={dimsForExport} />
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-4 p-4 bg-card rounded-xl shadow-card border border-border mb-4">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1" title="按哪个特征字段把房屋分成组（比如按卧室数看不同户型的价差）">主维度</label>
            <select
              value={primaryDim}
              onChange={(e) => {
                setPrimaryDim(e.target.value);
                if (secondaryDim === e.target.value) setSecondaryDim("");
              }}
              className="px-3 py-1.5 text-sm border border-border rounded-md bg-card focus:outline-none focus:ring-2 focus:ring-primary/30"
              aria-label="选择细分主维度"
              data-testid="primary-dim-select"
            >
              {DIMENSION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1" title="可选：再叠加一个维度做交叉对比（比如卧室数 × 价格段）">次级维度（可选）</label>
            <select
              value={secondaryDim}
              onChange={(e) => setSecondaryDim(e.target.value)}
              className="px-3 py-1.5 text-sm border border-border rounded-md bg-card focus:outline-none focus:ring-2 focus:ring-primary/30"
              aria-label="选择细分次级维度"
              data-testid="secondary-dim-select"
            >
              <option value="">— 不组合 —</option>
              {DIMENSION_OPTIONS.filter((o) => o.value !== primaryDim).map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
          {secondaryDim && (
            <p className="text-xs text-text-secondary">
              提示：组合维度最多 2 个，当前已选 2 个
            </p>
          )}
        </div>

        {loadingSegs && <p className="text-text-secondary text-sm">加载细分数据…</p>}
        {segError && (
          <p className="text-red-600 bg-red-50 p-3 rounded-md border border-red-200 text-sm" role="alert">
            {segError}
          </p>
        )}
        {segments && !segError && (
          <SegmentsTable segments={segments} primaryDim={primaryDim} />
        )}
      </section>
    </div>
  );
}

function ExportButton({ scope, format, dimensions }: { scope: string; format: "csv" | "pdf"; dimensions?: string }) {
  const url = dimensions
    ? `/api/market/api/market/export?format=${format}&scope=${scope}&dimensions=${dimensions}`
    : `/api/market/api/market/export?format=${format}&scope=${scope}`;
  const label = format === "csv" ? "CSV ↓" : "PDF ↓";
  return (
    <a
      href={url}
      download
      data-testid={`export-${scope}-${format}`}
      className="text-xs px-3 py-1.5 border border-border rounded-md hover:bg-surface transition-colors"
      title={`导出${scope === "summary" ? "全局汇总" : "细分数据"}为${format.toUpperCase()}文件`}
    >
      {label}
    </a>
  );
}