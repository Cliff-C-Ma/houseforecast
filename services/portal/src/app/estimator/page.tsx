import { EstimatorClient } from "@/components/estimator/estimator-client";
import { HistoryListPreview } from "@/components/estimator/history-list";

export const metadata = { title: "房产价值估算器 · PriceForcast" };

export default function EstimatorPage() {
  return (
    <div className="grid lg:grid-cols-3 gap-8">
      <div className="lg:col-span-2 space-y-6">
        <h1 className="text-2xl font-bold text-text-primary">房产价值估算器</h1>
        <EstimatorClient />
      </div>
      <aside className="space-y-4">
        <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide">最近记录</h2>
        <HistoryListPreview />
      </aside>
    </div>
  );
}