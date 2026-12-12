"use client";

import { useEffect, useState } from "react";

interface Coefficient {
  name: string;
  value: number;
  original_scale_value: number;
}

interface SegmentMetrics {
  count: number;
  r2: number;
  rmse: number;
  mae: number;
}

interface Metrics {
  r2: number;
  rmse: number;
  mae: number;
  evaluation: string;
  n_splits: number;
  grouping?: string;
  segment_metrics: {
    low_price?: SegmentMetrics;
    high_price?: SegmentMetrics;
  };
}

interface ModelInfo {
  model_version: string;
  schema_version: string;
  model_type: string;
  feature_order: string[];
  count: number;
  coefficients: Coefficient[];
  intercept: number;
  intercept_original_scale: number;
  metrics: Metrics;
  training_samples: number;
  training_source: string;
  coefficient_disclaimer: string;
}

const FEATURE_LABELS: Record<string, string> = {
  square_footage: "面积（sqft）",
  bedrooms: "卧室数",
  bathrooms: "浴室数",
  year_built: "建造年份",
  lot_size: "地块面积（sqft）",
  distance_to_city_center: "距市中心（mi）",
  school_rating: "学校评分",
};

const statCard = (label: string, value: string, sub?: string) => (
  <div className="bg-card rounded-xl p-5 shadow-card border border-border">
    <p className="text-xs font-medium text-text-secondary uppercase tracking-wide">{label}</p>
    <p className="mt-2 text-2xl font-bold text-text-primary tabular-nums">{value}</p>
    {sub && <p className="text-xs text-text-secondary mt-1">{sub}</p>}
  </div>
);

export default function ModelInfoPage() {
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/bff/api/model-info");
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body?.error?.message || `HTTP ${resp.status}`);
      }
      setInfo(await resp.json());
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  if (loading) return <p>加载中…</p>;
  if (error) return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-text-primary">模型详情</h1>
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700">
        <p className="font-medium">加载失败</p>
        <p className="text-sm mt-1">{error}</p>
        <p className="text-xs text-red-500 mt-2">
          提示：先启动 ml-model 服务（需先运行 <code className="bg-red-100 px-1 rounded">.venv/bin/python -m app.train</code> 生成模型产物）
        </p>
      </div>
      <button onClick={load} className="text-primary hover:underline text-sm">重新加载</button>
    </div>
  );

  if (!info) return null;

  const { metrics, coefficients } = info;
  const fmt = (n: number, digits = 4) => n.toLocaleString(undefined, { maximumFractionDigits: digits });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">模型详情</h1>
        <p className="text-sm text-text-secondary mt-1">
          这里展示房价预测模型的内部参数 —— 训练时学到的 7 个特征系数、整体性能指标、以及模型版本信息。
          数值部分是专业术语，鼠标悬停可看解释。
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {statCard("模型版本", info.model_version, "ml-model 产物版本号")}
        {statCard("模型类型", info.model_type, "本项目使用 Ridge 岭回归")}
        {statCard("训练样本", info.training_samples.toLocaleString(), "HousePriceDataset.csv 行数")}
        {statCard("Schema 版本", info.schema_version, "特征契约版本")}
      </div>

      <div className="bg-card rounded-xl shadow-card border border-border p-5">
        <h2 className="text-lg font-semibold text-text-primary">性能指标</h2>
        <p className="text-xs text-text-secondary mt-0.5" title={metrics.evaluation}>
          {metrics.evaluation}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
          {statCard(
            "R² 决定系数",
            fmt(metrics.r2, 4),
            "模型解释了多少比例的价格波动。越接近 1.0 越好"
          )}
          {statCard(
            "RMSE 均方根误差",
            `$${fmt(metrics.rmse, 0)}`,
            "对大误差更敏感。模型预测价和真实价的典型偏差量级"
          )}
          {statCard(
            "MAE 平均绝对误差",
            `$${fmt(metrics.mae, 0)}`,
            "所有样本的预测价与真实价之差的绝对值平均。比 RMSE 更直观"
          )}
        </div>

        {metrics.segment_metrics && (
          <div className="mt-5 pt-4 border-t border-border">
            <p className="text-xs font-medium text-text-secondary uppercase tracking-wide mb-3">
              分段性能
              <span className="text-text-normal font-normal ml-2">（按真实价中位数分低/高两档，看模型在哪档更准）</span>
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {metrics.segment_metrics.low_price && (
                <div className="p-4 bg-surface rounded-lg border border-border">
                  <p className="text-sm font-medium text-text-primary">低价段</p>
                  <p className="text-xs text-text-secondary mt-0.5">样本 {metrics.segment_metrics.low_price.count} 行</p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-xs text-text-secondary">R²</p>
                      <p className="text-sm font-semibold tabular-nums">{fmt(metrics.segment_metrics.low_price.r2, 3)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">RMSE</p>
                      <p className="text-sm font-semibold tabular-nums">${fmt(metrics.segment_metrics.low_price.rmse, 0)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">MAE</p>
                      <p className="text-sm font-semibold tabular-nums">${fmt(metrics.segment_metrics.low_price.mae, 0)}</p>
                    </div>
                  </div>
                </div>
              )}
              {metrics.segment_metrics.high_price && (
                <div className="p-4 bg-surface rounded-lg border border-border">
                  <p className="text-sm font-medium text-text-primary">高价段</p>
                  <p className="text-xs text-text-secondary mt-0.5">样本 {metrics.segment_metrics.high_price.count} 行</p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-xs text-text-secondary">R²</p>
                      <p className="text-sm font-semibold tabular-nums">{fmt(metrics.segment_metrics.high_price.r2, 3)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">RMSE</p>
                      <p className="text-sm font-semibold tabular-nums">${fmt(metrics.segment_metrics.high_price.rmse, 0)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">MAE</p>
                      <p className="text-sm font-semibold tabular-nums">${fmt(metrics.segment_metrics.high_price.mae, 0)}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="bg-card rounded-xl shadow-card border border-border p-5">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">特征系数</h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Ridge 模型学到的每个特征对价格的影响方向和大小。
              原始量纲系数最直观：比如面积 +1 sqft 平均影响 +${coefficients[0]?.original_scale_value?.toFixed(1)}。
            </p>
          </div>
          <div className="text-right text-xs text-text-secondary space-y-0.5">
            <p title="StandardScaler 标准化空间的截距">
              截距（标准化）: <span className="tabular-nums">{fmt(info.intercept, 2)}</span>
            </p>
            <p title="原始价格空间的截距，加上 7 个系数 × 输入值即为最终预测价">
              截距（原始量纲）: <span className="tabular-nums">${fmt(info.intercept_original_scale, 0)}</span>
            </p>
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="min-w-full text-sm">
            <thead className="bg-surface border-b border-border">
              <tr>
                <th scope="col" className="text-left px-3 py-2 font-semibold text-text-secondary">特征</th>
                <th scope="col" className="text-right px-3 py-2 font-semibold text-text-secondary">
                  原始量纲系数
                  <div className="text-xs font-normal text-text-normal">
                    <span title="在原始单位下，该特征 +1 单位对价格的影响">最直观，展示给业务方</span>
                  </div>
                </th>
                <th scope="col" className="text-right px-3 py-2 font-semibold text-text-secondary">
                  标准化系数
                  <div className="text-xs font-normal text-text-normal">
                    <span title="StandardScaler 处理后的系数，数值统一在 ±1 附近，用于比较特征相对重要性">建模调试用</span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {coefficients.map((c) => {
                const isPositive = c.original_scale_value >= 0;
                return (
                  <tr key={c.name} className="hover:bg-surface transition-colors">
                    <td className="px-3 py-2 font-medium text-text-primary">
                      <div>{FEATURE_LABELS[c.name] || c.name}</div>
                      <div className="text-xs text-text-secondary">{c.name}</div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <span className={isPositive ? "text-emerald-600" : "text-red-600"}>
                        {isPositive ? "+" : ""}${fmt(c.original_scale_value, 2)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-text-secondary">
                      {fmt(c.value, 4)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-xs text-yellow-800">
          <span className="font-semibold">⚠ 免责声明：</span>
          {info.coefficient_disclaimer}
        </div>
      </div>

      <div className="text-xs text-text-secondary space-y-1">
        <p>数据源: <code className="bg-surface px-1 rounded">{info.training_source}</code></p>
        <p>特征顺序: <code className="bg-surface px-1 rounded">{info.feature_order.join(" → ")}</code></p>
      </div>
    </div>
  );
}