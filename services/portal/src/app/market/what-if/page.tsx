import { WhatIfTool } from "@/components/market/what-if-tool";

export const metadata = { title: "What-If 工具 · 房产市场分析" };

export default function WhatIfPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-text-primary">What-If 工具</h1>
      <p className="text-sm text-text-secondary">
        调整特征，模拟不同房产配置下模型的预测价，并与市场中位基准对比。
      </p>
      <WhatIfTool />
    </div>
  );
}