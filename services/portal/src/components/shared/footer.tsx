export function Footer() {
  return (
    <footer className="border-t border-border bg-card mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 text-center text-sm text-text-secondary">
        <p>PriceForcast — 统一 ML 模型 + 双后端 + Next.js 门户</p>
        <p className="mt-1 text-xs">
          ml-model (8000) · python-bff (8001) · java-market (8080)
        </p>
      </div>
    </footer>
  );
}
