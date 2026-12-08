import Link from "next/link";

const apps = [
  {
    href: "/estimator",
    title: "房产价值估算器",
    subtitle: "Python BFF · 历史 · 对比",
    description:
      "输入房屋特征，即时获得模型预测价；保存历史记录，并排对比多处房产价值。",
    badge: "Python · FastAPI · SQLite",
  },
  {
    href: "/market",
    title: "房产市场分析",
    subtitle: "Java Spring Boot · 仪表板",
    description:
      "全局汇总统计、细分市场分析、what-if 模拟工具、CSV/PDF 导出。Caffeine 缓存加速。",
    badge: "Java 21 · Spring Boot 3.4 · Caffeine",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-12">
      <section className="text-center space-y-4">
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-text-primary">
          PriceForcast Portal
        </h1>
        <p className="text-lg text-text-secondary max-w-2xl mx-auto">
          单一 ML 模型服务 + 两个不同技术栈的应用后端 + 统一 Next.js 16 门户
        </p>
      </section>

      <section className="grid md:grid-cols-2 gap-6">
        {apps.map((app) => (
          <Link
            key={app.href}
            href={app.href}
            className="group block bg-card rounded-xl p-6 shadow-card hover:shadow-card-hover border border-border transition-all hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <div className="flex items-start justify-between mb-3">
              <h2 className="text-xl font-semibold text-text-primary group-hover:text-primary transition-colors">
                {app.title}
              </h2>
              <span className="text-xs text-text-secondary bg-surface px-2 py-1 rounded">
                {app.badge}
              </span>
            </div>
            <p className="text-sm text-text-secondary mb-3">{app.subtitle}</p>
            <p className="text-sm text-text-primary/80">{app.description}</p>
            <div className="mt-4 flex items-center text-primary text-sm font-medium">
              进入 →
            </div>
          </Link>
        ))}
      </section>
    </div>
  );
}
