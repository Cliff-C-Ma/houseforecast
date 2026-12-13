import { RetryButton } from "@/components/model-info/retry-button";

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

export const instant = false;

export const metadata = {
  title: "模型详情",
  description: "房价预测模型的内部参数、性能指标、特征系数",
};

const BFF_URL =
  process.env.BFF_URL ||
  process.env.NEXT_PUBLIC_BFF_URL ||
  "http://localhost:8001";

async function fetchModelInfo(): Promise<ModelInfo> {
  const resp = await fetch(`${BFF_URL}/api/model-info`, {
    cache: "no-store",
  });
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({}));
    throw new Error(body?.error?.message || `HTTP ${resp.status}`);
  }
  return resp.json();
}

function ErrorView({ error }: { error: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-text-primary">模型详情</h1>
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700">
        <p className="font-medium">加载失败</p>
        <p className="text-sm mt-1">{error}</p>
        <p className="text-xs text-red-500 mt-2">
          提示：先启动 ml-model 服务（需先运行{" "}
          <code className="bg-red-100 px-1 rounded">.venv/bin/python -m app.train</code>{" "}
          生成模型产物）
        </p>
      </div>
      <RetryButton label="重新加载" />
    </div>
  );
}

export default async function ModelInfoPage() {
  let info: ModelInfo | null = null;
  let error: string | null = null;

  try {
    info = await fetchModelInfo();
  } catch (e) {
    error = String(e);
  }

  if (error || !info) {
    return <ErrorView error={error ?? "未知错误"} />;
  }

  const { metrics, coefficients } = info;
  const fmt = (n: number, digits = 4) =>
    n.toLocaleString(undefined, { maximumFractionDigits: digits });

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
              <span className="text-text-normal font-normal ml-2">
                （按真实价中位数分低/高两档，看模型在哪档更准）
              </span>
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {metrics.segment_metrics.low_price && (
                <div className="p-4 bg-surface rounded-lg border border-border">
                  <p className="text-sm font-medium text-text-primary">低价段</p>
                  <p className="text-xs text-text-secondary mt-0.5">
                    样本 {metrics.segment_metrics.low_price.count} 行
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-xs text-text-secondary">R²</p>
                      <p className="text-sm font-semibold tabular-nums">
                        {fmt(metrics.segment_metrics.low_price.r2, 3)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">RMSE</p>
                      <p className="text-sm font-semibold tabular-nums">
                        ${fmt(metrics.segment_metrics.low_price.rmse, 0)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">MAE</p>
                      <p className="text-sm font-semibold tabular-nums">
                        ${fmt(metrics.segment_metrics.low_price.mae, 0)}
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {metrics.segment_metrics.high_price && (
                <div className="p-4 bg-surface rounded-lg border border-border">
                  <p className="text-sm font-medium text-text-primary">高价段</p>
                  <p className="text-xs text-text-secondary mt-0.5">
                    样本 {metrics.segment_metrics.high_price.count} 行
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-xs text-text-secondary">R²</p>
                      <p className="text-sm font-semibold tabular-nums">
                        {fmt(metrics.segment_metrics.high_price.r2, 3)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">RMSE</p>
                      <p className="text-sm font-semibold tabular-nums">
                        ${fmt(metrics.segment_metrics.high_price.rmse, 0)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">MAE</p>
                      <p className="text-sm font-semibold tabular-nums">
                        ${fmt(metrics.segment_metrics.high_price.mae, 0)}
                      </p>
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
              原始量纲系数最直观：比如面积 +1 sqft 平均影响 +$
              {coefficients[0]?.original_scale_value?.toFixed(1)}。
            </p>
          </div>
          <div className="text-right text-xs text-text-secondary space-y-0.5">
            <p title="StandardScaler 标准化空间的截距">
              截距（标准化）:{" "}
              <span className="tabular-nums">{fmt(info.intercept, 2)}</span>
            </p>
            <p title="原始价格空间的截距，加上 7 个系数 × 输入值即为最终预测价">
              截距（原始量纲）:{" "}
              <span className="tabular-nums">${fmt(info.intercept_original_scale, 0)}</span>
            </p>
          </div>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="min-w-full text-sm">
            <thead className="bg-surface border-b border-border">
              <tr>
                <th
                  scope="col"
                  className="text-left px-3 py-2 font-semibold text-text-secondary"
                >
                  特征
                </th>
                <th
                  scope="col"
                  className="text-right px-3 py-2 font-semibold text-text-secondary"
                >
                  原始量纲系数
                  <div className="text-xs font-normal text-text-normal">
                    <span title="在原始单位下，该特征 +1 单位对价格的影响">
                      最直观，展示给业务方
                    </span>
                  </div>
                </th>
                <th
                  scope="col"
                  className="text-right px-3 py-2 font-semibold text-text-secondary"
                >
                  标准化系数
                  <div className="text-xs font-normal text-text-normal">
                    <span title="StandardScaler 处理后的系数，数值统一在 ±1 附近，用于比较特征相对重要性">
                      建模调试用
                    </span>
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
                      <span
                        className={isPositive ? "text-emerald-600" : "text-red-600"}
                      >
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

        <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-xs text-yellow-800 leading-relaxed space-y-2">
          <div className="font-semibold">⚠ 关于系数方向可能出现的"反常"（例如负数）</div>
          <p>
            你可能注意到某些特征的原始量纲系数为{" "}
            <span className="font-mono font-semibold text-red-700">负数</span>
            —— 比如"建造年份"系数为 −$446，这是否意味着"房子越新越便宜"？
            <span className="font-semibold text-yellow-900">不是的</span>。
            这是数据的多重共线性导致的数学现象，而非模型 bug。
          </p>
          <div className="pl-3 border-l-2 border-yellow-300 space-y-1">
            <p>
              <span className="font-semibold">① 原始相关性：</span>
              建造年份 ↔ 成交价的 Pearson r 为 <span className="font-mono">+0.96</span>
              （正相关：越新越贵）。
            </p>
            <p>
              <span className="font-semibold">② 共线问题：</span>
              所有 7 个特征两两相关系数都 <span className="font-mono">
                &gt; 0.9
              </span>
              （面积越大 → 房间越多 → 地块越大 → 学区越好）。回归模型需要"分配"价格涨幅给各特征，但当特征几乎同步变化时，这个分配是不唯一的。
            </p>
            <p>
              <span className="font-semibold">③ 系数被挤成负：</span>
              Ridge 正则会压缩系数，但在极端共线下，某个特征（如建造年份）可能被其他同方向的强特征"挤掉"，系数被拉到负数区间。这不代表该特征的真实边际效应。
            </p>
          </div>
          <p className="pt-1">
            <span className="font-semibold text-yellow-900">结论：</span>
            模型用于 <span className="underline">整体价格预测</span> 完全可靠（R² = 0.98），
            但 <span className="underline">单个系数的正负和绝对值不可做因果解读</span>。
          </p>
        </div>
      </div>

      <div className="text-xs text-text-secondary space-y-2">
        <p>
          数据源:{" "}
          <code className="bg-surface px-1 rounded">{info.training_source}</code>
        </p>

        <div>
          <p className="font-semibold mb-1">特征顺序 (feature_order)</p>
          <p className="mb-1">
            模型内部处理特征的固定顺序，预测时必须严格按照此顺序传入 7 个值，位置不能调换。
          </p>
          <code className="bg-surface px-1 rounded">
            {info.feature_order.join(" → ")}
          </code>
          <div className="mt-1 text-[11px] text-text-tertiary">
            顺序由训练阶段写入 <code>feature_schema.json</code>，
            下游 ml-model / python-bff / Portal 三层共享同一个顺序契约，任何一层乱序都会导致预测结果完全错乱。
          </div>
        </div>

        <div className="pt-2 border-t border-border">
          <p className="font-semibold mb-1">本模型原始免责声明</p>
          <p className="text-text-tertiary">{info.coefficient_disclaimer}</p>
        </div>
      </div>
    </div>
  );
}