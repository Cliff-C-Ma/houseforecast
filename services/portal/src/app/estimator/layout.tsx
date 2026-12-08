import Link from "next/link";

export default function EstimatorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      <nav aria-label="估算器子导航" className="flex items-center gap-4 text-sm border-b border-border pb-4">
        <Link href="/estimator" className="font-medium text-text-primary hover:text-primary">
          估算
        </Link>
        <span className="text-border">|</span>
        <Link href="/estimator/history" className="text-text-secondary hover:text-primary">
          历史记录
        </Link>
        <span className="text-border">|</span>
        <Link href="/estimator/compare" className="text-text-secondary hover:text-primary">
          并排对比
        </Link>
      </nav>
      {children}
    </div>
  );
}