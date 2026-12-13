import Link from "next/link";

const navItems = [
  { href: "/estimator", label: "估算器" },
  { href: "/market", label: "市场分析" },
  { href: "/model-info", label: "模型详情" },
  { href: "/health", label: "健康检查" },
];

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 bg-card/80 backdrop-blur border-b border-border">
      <nav aria-label="主导航" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14">
          <Link href="/" className="font-semibold text-text-primary hover:text-primary transition-colors">
            🏠 PriceForcast
          </Link>
          <ul className="flex items-center gap-6">
            {navItems.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="text-sm text-text-secondary hover:text-primary transition-colors font-medium"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>
    </header>
  );
}