import Link from "next/link";

export default function MarketLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <nav aria-label="市场分析子导航" className="flex items-center gap-4 text-sm border-b border-border pb-4">
        <Link href="/market" className="font-medium text-text-primary hover:text-primary">仪表板</Link>
        <span className="text-border">|</span>
        <Link href="/market/what-if" className="text-text-secondary hover:text-primary">What-If</Link>
      </nav>
      {children}
    </div>
  );
}