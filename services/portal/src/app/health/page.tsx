"use client";

import { useEffect, useState } from "react";

interface ProbeResult {
  name: string;
  url: string;
  status: "ok" | "unavailable" | "unreachable" | "timeout" | "error";
  http_status: number | null;
  latency_ms: number;
  detail: Record<string, unknown>;
}

interface DiagnosticsResponse {
  status: "ok" | "degraded" | "unavailable";
  timestamp: string;
  services: ProbeResult[];
  checked_in_ms: number;
}

const STATUS_META: Record<string, { label: string; color: string; bg: string; dot: string }> = {
  ok: { label: "正常", color: "text-green-700", bg: "bg-green-50 border-green-300", dot: "bg-green-500" },
  degraded: { label: "降级", color: "text-yellow-700", bg: "bg-yellow-50 border-yellow-300", dot: "bg-yellow-500" },
  unavailable: { label: "不可用", color: "text-red-700", bg: "bg-red-50 border-red-300", dot: "bg-red-500" },
  unreachable: { label: "连不上", color: "text-red-700", bg: "bg-red-50 border-red-300", dot: "bg-red-500" },
  timeout: { label: "超时", color: "text-orange-700", bg: "bg-orange-50 border-orange-300", dot: "bg-orange-500" },
  error: { label: "异常", color: "text-red-700", bg: "bg-red-50 border-red-300", dot: "bg-red-500" },
};

const SERVICE_LABELS: Record<string, { cn: string; desc: string }> = {
  "ml-model": { cn: "ML 模型服务", desc: "FastAPI · Ridge 回归预测 (端口 8000)" },
  "java-market": { cn: "市场细分统计", desc: "Spring Boot · CSV 分箱聚合 (端口 8080)" },
};

function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? STATUS_META.error;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${meta.bg} ${meta.color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b border-border last:border-0">
      <span className="text-xs text-text-secondary shrink-0">{k}</span>
      <span className="text-xs font-mono text-text-primary text-right break-all">{v}</span>
    </div>
  );
}

function DetailSection({ name, detail }: { name: string; detail: Record<string, unknown> }) {
  const items = Object.entries(detail);
  return (
    <div className="mt-2 bg-surface rounded-lg p-3">
      <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-1.5">
        上游 /health 返回详情（{name}）
      </p>
      {items.map(([k, v]) => (
        <KV
          key={k}
          k={k}
          v={typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)}
        />
      ))}
    </div>
  );
}

export default function HealthPage() {
  const [data, setData] = useState<DiagnosticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/bff/api/diagnostics", { cache: "no-store" });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body?.error?.message || `HTTP ${resp.status}`);
      }
      setData(await resp.json());
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">健康检查</h1>
          <p className="text-sm text-text-secondary mt-1">
            python-bff 聚合探活下游 <code className="bg-surface px-1 rounded">ml-model</code> 和{" "}
            <code className="bg-surface px-1 rounded">java-market</code> 的 /health 端点
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50 transition"
        >
          {loading ? "检查中…" : "🔄 重新检查"}
        </button>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
          <p className="font-semibold text-red-800 text-sm">❌ 健康检查失败</p>
          <p className="text-xs text-red-600 mt-1">{error}</p>
        </div>
      )}

      {data && (
        <>
          <div className={`mb-6 p-4 rounded-xl border ${STATUS_META[data.status]?.bg ?? ""}`}>
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full ${STATUS_META[data.status]?.dot ?? ""} opacity-20`} />
              <div>
                <p className="text-lg font-bold text-text-primary">
                  整体状态: {STATUS_META[data.status]?.label ?? data.status}
                </p>
                <p className="text-xs text-text-secondary">
                  检查时间: {new Date(data.timestamp).toLocaleString()} · 耗时 {data.checked_in_ms}ms
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {data.services.map((svc) => {
              const meta = SERVICE_LABELS[svc.name] ?? { cn: svc.name, desc: "" };
              const sm = STATUS_META[svc.status] ?? STATUS_META.error;
              return (
                <div
                  key={svc.name}
                  className={`bg-card rounded-xl border ${sm.bg} p-5 shadow-sm`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <h3 className="text-base font-bold text-text-primary">
                        {meta.cn}
                      </h3>
                      <p className="text-xs text-text-secondary mt-0.5">{meta.desc}</p>
                    </div>
                    <StatusBadge status={svc.status} />
                  </div>

                  <div className="grid grid-cols-3 gap-3 mt-3">
                    <div className="bg-surface rounded-lg p-2 text-center">
                      <p className="text-[10px] text-text-tertiary uppercase">HTTP</p>
                      <p className="font-mono text-sm font-semibold mt-0.5">
                        {svc.http_status ?? "—"}
                      </p>
                    </div>
                    <div className="bg-surface rounded-lg p-2 text-center">
                      <p className="text-[10px] text-text-tertiary uppercase">延迟</p>
                      <p className="font-mono text-sm font-semibold mt-0.5">
                        {svc.latency_ms}ms
                      </p>
                    </div>
                    <div className="bg-surface rounded-lg p-2 text-center">
                      <p className="text-[10px] text-text-tertiary uppercase">URL</p>
                      <p className="font-mono text-[11px] mt-0.5 truncate" title={svc.url}>
                        {svc.url}
                      </p>
                    </div>
                  </div>

                  {svc.detail && Object.keys(svc.detail).length > 0 && (
                    <DetailSection name={svc.name} detail={svc.detail} />
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-6 p-3 bg-surface rounded-lg text-xs text-text-secondary space-y-1">
            <p className="font-semibold text-text-tertiary mb-1">提示</p>
            <p>• python-bff 自身 <code className="bg-white/50 px-1 rounded">GET /health</code> 返回的是"我 + 上游 ml-model"的聚合状态</p>
            <p>• 本页面的 <code className="bg-white/50 px-1 rounded">GET /api/diagnostics</code> 额外探活了 java-market</p>
            <p>• 如果 ml-model 显示 <code className="bg-white/50 px-1 rounded">model_loaded: false</code>，需要先运行 <code className="bg-white/50 px-1 rounded">bash scripts/train.sh</code> 生成模型产物</p>
          </div>
        </>
      )}

      {!data && !error && loading && (
        <div className="text-center py-16 text-text-secondary">正在检查各服务健康状态…</div>
      )}
    </div>
  );
}