import { MarketDashboard } from "@/components/market/dashboard";

export const metadata = { title: "房产市场分析 · PriceForcast" };

export default async function MarketPage() {
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-text-primary">房产市场分析</h1>
      <MarketDashboard />
    </div>
  );
}