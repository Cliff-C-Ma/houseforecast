# Portal 技术实现 Q&A

---

## Next.js 实现

### a. 使用 App Router

**怎么做的**：目录结构完全遵循 Next.js 16 App Router 约定，`src/app/` 下每个文件夹 = 一个路由段，`page.tsx` = 页面入口，`layout.tsx` = 该路由段及其子路由共享的布局，`route.ts` = API Route Handler。

关键位置：

```
src/app/
├── layout.tsx              ← 根布局（所有路由共享）
├── page.tsx                ← "/" 首页
├── estimator/
│   ├── layout.tsx          ← "/estimator" 及其子路由的子导航
│   ├── page.tsx            ← "/estimator"
│   ├── history/page.tsx    ← "/estimator/history"
│   └── compare/page.tsx    ← "/estimator/compare"
├── market/
│   ├── layout.tsx          ← "/market" 子布局
│   └── page.tsx            ← "/market"
├── model-info/page.tsx     ← "/model-info"
├── health/page.tsx         ← "/health"
└── api/
    ├── bff/[...path]/route.ts      ← BFF 反向代理
    └── market/[...path]/route.ts   ← java-market 反向代理
```

额外证据：`next.config.ts` 中启用了 `partialPrefetching: true`、`cacheComponents: true`——这两个都是 App Router 专有的优化开关（Pages Router 不支持）。

### b. 恰当地实现服务端组件与客户端组件

**默认 = 服务端组件**。只有在需要浏览器 API（useState / useEffect / onClick / fetch）时才显式加 `"use client"`。这遵循了 Next.js 官方推荐的"先 Server，按需 Client"模式。

**服务端组件示例**（纯静态渲染、无交互）：
- `src/app/page.tsx` — 首页，纯展示两个入口卡片，无 fetch、无 state
- `src/app/layout.tsx` — 根布局，只包含 Navbar/Footer + children
- `src/app/estimator/layout.tsx` — 子导航，纯 `<Link>` 列表
- `src/app/market/layout.tsx` — 市场模块子布局
- `src/app/estimator/page.tsx` — 页面壳，组合 EstimatorClient + HistoryListPreview（实际 fetch 在子组件里）

**客户端组件示例**（显式声明 `"use client"`）：
- `src/components/estimator/estimator-client.tsx:1` — 有 useState、useEffect、onClick 提交
- `src/components/estimator/feature-form.tsx:1` — 表单受控组件，useState 管理输入和校验错误
- `src/components/market/dashboard.tsx:1` — 有多个 useState 管理筛选维度 + useEffect fetch + useMemo 计算排序
- `src/app/model-info/page.tsx:1` — useEffect + useState 加载模型详情
- `src/app/health/page.tsx:1` — useEffect + useState 探活 + 手动刷新
- `src/app/estimator/history/page.tsx:1` — fetch + useEffect + DELETE 操作

**关键决策**：页面壳（layout / page）尽量做成 Server Component，把交互逻辑下沉到 `components/` 下的 Client Component。这样首页、导航、Footer 都是纯 HTML，可以被 edge cache、不需要发 JS 到浏览器。

### c. 使用 React Server Components 进行初始数据加载

**实际做法**：本项目的"初始数据加载"走的是 **在 Client Component 内 `useEffect` + `fetch`** 的模式，而不是 Server Component 直接 `fetch`。原因有两个：

1. **数据依赖用户交互**：估算器、市场细分这些页面的核心数据需要用户选完参数才知道查什么（选哪个维度、查哪个时间段），Server Component 在请求时并不知道。
2. **Portal 的 API 是动态代理**：`src/app/api/bff/[...path]/route.ts` 和 `src/app/api/market/[...path]/route.ts` 是 Next.js 自己的 API Route，Server Component 不能直接用 `fetch` 调自己的 API Route（Next.js 会把它当成普通 HTTP 请求，产生不必要的网络开销）。

**RSC 的实际运用**：
- `src/app/layout.tsx` — 纯 Server Component，不需要数据加载但提供了 SSR 的 HTML 骨架
- `src/app/estimator/layout.tsx` — 子导航直接静态渲染成 `<Link>`，Next.js 可以做预取
- `src/app/page.tsx` — 首页静态，不需要 fetch

**如果要真正用 RSC 加载**，可以在 Server Component 里直接 `fetch(process.env.NEXT_PUBLIC_BFF_URL + '/api/...')` 绕过自己的 API Route，但当前架构下没必要——因为 BFF 和 market 都需要外部进程先启动，SSR 时它们可能还没 ready。

### d. 实现恰当的数据获取策略

**策略一：反向代理隔离后端**（`src/app/api/bff/[...path]/route.ts`、`src/app/api/market/[...path]/route.ts`）

浏览器只请求 `/api/bff/api/submit`、`/api/market/api/market/summary`，Portal 的 Next.js 进程负责转发到 `localhost:8001`（python-bff）或 `localhost:8080`（java-market）。好处：
- 浏览器端不需要知道三个后端的端口
- 可以在 route handler 里统一处理 502 错误（upstream unavailable）
- 绕过浏览器的 CORS 限制

```ts
// src/app/api/bff/[...path]/route.ts:35-38
} catch (e) {
  return NextResponse.json(
    { error: { code: "UPSTREAM_UNAVAILABLE", message: String(e) } },
    { status: 502 }
  );
}
```

**策略二：useEffect 首次加载**

所有需要动态数据的 Client Component 都用 `useEffect(() => { fetch(...).then(...).finally(...) }, [])` 模式。例如：
- `src/components/estimator/history-list.tsx:29-35` — 侧边栏历史记录预览
- `src/components/market/dashboard.tsx:276-299` — summary 和 segments 分开请求（segments 有依赖项，会在 primaryDim 变化时重新 fetch）
- `src/app/health/page.tsx:94-96` — 健康检查页面

**策略三：cache: "no-store"**

`src/app/health/page.tsx:81` 用了 `fetch("/api/bff/api/diagnostics", { cache: "no-store" })`，因为健康状态是实时的，不能缓存。其他请求（如 market summary）依赖 Java 端自己的 Caffeine 缓存，Portal 端不额外设 cache，走 Next.js 默认的 revalidate。

### e. 为共享功能创建自定义 hooks

**现状**：项目规模还小，**尚未引入通用 hooks**。当前的 fetch/loading/error 模式在每个 Client Component 内局部实现，没有抽成 `useFetch` 之类的通用 hook。

**已有局部封装**：
- `extractRecords(data: unknown)` — 在 `history-list.tsx` 和 `history/page.tsx` 各写了一份完全相同的函数，应该抽到 `src/lib/` 下

**可以改进的方向**（给面试官看你知道这个问题）：
```ts
// 还没写，但知道该写
// src/lib/use-fetch.ts
export function useAutoFetch<T>(url: string, options?: RequestInit) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  useEffect(() => { /* ... */ }, [url]);
  return { data, loading, error, refetch };
}
```

---

## UI/UX 要求

### a. 使用 Tailwind CSS 创建响应式布局

**Tailwind v4 + Turbopack**：`package.json` 里 `tailwindcss: 4.3.3`，`next.config.ts` 里配了 Turbopack loader，比 v3 更快。

**设计系统集中在 `src/app/globals.css` 的 `@theme` 块**，定义了 CSS 变量：
```css
@theme {
  --color-primary: #2563eb;
  --color-surface: #f8fafc;
  --color-card: #ffffff;
  --color-border: #e2e8f0;
  --shadow-card: 0 1px 3px rgba(...);
}
```

这意味着所有颜色、阴影、字体都有统一来源，不会出现某个卡片偷偷用 `bg-gray-100` 而另一个用 `bg-slate-100` 的情况。

**响应式设计的三个断点**（全部使用了 Tailwind 的 `sm:` / `md:` / `lg:` 前缀）：

| 位置 | 例子 |
|------|------|
| `src/app/layout.tsx:25` | `px-4 sm:px-6 lg:px-8 py-8` — 容器 padding |
| `src/app/estimator/page.tsx:8` | `grid lg:grid-cols-3 gap-8` — 桌面 3 列、移动端 1 列 |
| `src/components/estimator/feature-form.tsx:81` | `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4` — 表单字段自适应 |
| `src/app/page.tsx:34` | `grid md:grid-cols-2 gap-6` — 首页两栏 |
| `src/components/market/dashboard.tsx:336` | `grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6` — 统计卡片自适应 |

**平滑滚动**：`globals.css:23` 设置了 `html { scroll-behavior: smooth }`。

### b. 遵循 WCAG 指南实现具备可访问性的 UI 组件

**跳过导航链接**（Skip Link）— `src/app/layout.tsx:18-23`：
```tsx
<a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 ...">
  跳至主内容
</a>
```
屏幕阅读器用户按 Tab 第一个就能看到这个链接，点击跳到主内容区，不用遍历整个导航。

**语义化 HTML**：
- `<header>` + `<nav aria-label="主导航">` — `navbar.tsx:12-13`
- `<main id="main">` — `layout.tsx:25`，配合 skip link
- `<section aria-label="全局汇总">` — `dashboard.tsx:317`
- `<aside>` — `estimator/page.tsx:13`

**aria 属性完整**：
- 表单 `aria-invalid` + `aria-describedby` — `feature-form.tsx:93-94`
- 列表筛选 `aria-label="筛选细分市场"` — `dashboard.tsx:179`
- 排序表头 `aria-sort="ascending|descending|none"` — `dashboard.tsx:86`
- 错误提示 `role="alert"` — `estimator-client.tsx:76`、`dashboard.tsx:400`
- SVG 图表 `role="img"` + `aria-label` — `estimator-client.tsx:86`
- 状态栏 `role="region"` — `estimator-client.tsx:148`

**键盘可达**：
- 所有交互元素都是原生 `<button>` / `<a>`，自带 focus 环（`globals.css:32-36` 定义 `:focus-visible`）
- `SortableHeader` 的 `<th onClick>` 不是好实践，因为 `<th>` 本身不可键盘聚焦——**这里有改进空间**，应该改成 `<button>` 或加 `tabIndex`

**Playwright 可访问性测试**：`e2e/accessibility.spec.ts` 跑了 axe-core 检测。

### c. 使用恰当的加载状态与错误边界

**加载状态**：

| 组件 | 写法 |
|------|------|
| `estimator-client.tsx` | `submitting` state → 按钮显示 "计算中..." + `disabled={submitting}` |
| `model-info/page.tsx` | `if (loading) return <p>加载中…</p>` |
| `dashboard.tsx` | 两个独立 loading state：`loadingSummary` 和 `loadingSegs`（因为两个请求并行但互不依赖） |
| `health/page.tsx` | 独立 `loading` state，手动刷新按钮复用 |
| `history-list.tsx` | `fetch().finally(() => setLoading(false))` — 无论成功失败都结束 loading |

**错误边界**：

本项目没有用 React ErrorBoundary（因为没有崩溃级别的错误场景，所有错误都是 fetch 失败级别），而是用"组件内错误 state + 错误卡片"模式：

```tsx
// src/components/estimator/estimator-client.tsx:75-78
{error && (
  <div role="alert" className="mb-4 p-3 rounded bg-red-50 border border-red-200 text-red-700 text-sm">
    {error}
  </div>
)}
```

**三种错误层级**：
1. **表单校验错误** — `feature-form.tsx:35-45` 的 `validate()` 函数，每个字段独立错误信息，`aria-invalid` + `aria-describedby` 关联
2. **API 请求错误** — 各组件内 `try/catch` + `setError()`，统一红色卡片 + 重新加载按钮
3. **上游 502** — API Route Handler 层统一包装成 `{ error: { code: "UPSTREAM_UNAVAILABLE" } }`

### d. 在页面之间以及应用状态之间实现平滑过渡

**页面间过渡**：Next.js App Router 自带的 `<Link>` 组件会自动做客户端路由切换，不需要整页刷新。加上 `next.config.ts` 里的 `partialPrefetching: true`，鼠标悬停 `<Link>` 时就会预取目标页面的 JS chunk。

**组件内过渡**：
- `src/app/page.tsx:39` — 卡片 hover: `hover:shadow-card-hover transition-all hover:-translate-y-0.5`
- `src/components/shared/navbar.tsx:12` — 粘性导航 + 毛玻璃效果 `backdrop-blur border-b border-border`
- `src/components/estimator/estimator-client.tsx:59` — 价格条 chart bar: `transition-all`（宽度变化平滑过渡）
- `src/components/market/dashboard.tsx:99` — MiniBar 宽度变化: `transition-all`

**提交状态反馈**：`feature-form.tsx:108-116` 按钮有 `disabled:opacity-50 disabled:cursor-not-allowed transition-colors`，submit 时从 "获取估算" → "计算中..." 平滑切换。

### e. 设计遵循现代设计原则、整体统一的 UI

**统一来源：`globals.css` 的 `@theme` 块**。所有颜色、阴影、字体都从 CSS 变量取：

```
主色:   primary (#2563eb) — 按钮、链接、强调文本
背景:   surface (#f8fafc) — body 背景
卡片:   card (#ffffff)    — 所有内容容器
边框:   border (#e2e8f0)  — 所有分隔线
文本:   text-primary / text-secondary / text-tertiary 三级
阴影:   shadow-card / shadow-card-hover 两档
```

**卡片规范**：所有内容卡片统一使用 `bg-card rounded-xl shadow-card border border-border`，没有例外。

**间距规范**：Tailwind 的 `space-y-*` + `gap-*` + `max-w-*` 容器，整个应用视觉密度一致。

**字体**：globals.css 统一设置 `font-family: var(--font-sans)`，系统字体栈。

**图标**：没有引入图标库（如 lucide-react），而是用 emoji 做轻量图标（🏠 / ⚠️ / 📄 / 📦），保持 bundle 小 + 语义明确。

---

## 状态管理与数据流

### a. 实现恰当的客户端状态管理

**答案：零全局状态库，全部组件内 useState**。

原因：Portal 的每个页面是独立功能块——估算器有自己的表单 state，市场分析有自己的筛选维度 state，健康检查有自己的 loading state。**没有跨页面共享的全局状态**（比如"当前用户"、"购物车"这类），所以不需要 Redux / Zustand / Jotai 之类的库。

**如果有跨页面共享的需求**（比如估算器保存了一条记录，历史记录页要知道），当前用的是 **URL + 后端** 模式：estimator 提交 → python-bff 写 SQLite → history 页面 fetch 后端最新列表。这比前端跨组件传 state 更可靠（刷新也不丢）。

**组件内 state 典型模式**：

```tsx
// src/components/estimator/estimator-client.tsx:114-117
const [result, setResult] = useState<Result | null>(null);
const [submitting, setSubmitting] = useState(false);
const [error, setError] = useState<string | null>(null);
```

三个独立 state：数据 / 加载 / 错误——推荐的异步操作状态管理方式（不用一个 `{ loading, data, error }` 大对象，因为它们生命周期不同）。

### b. 结合校验有效处理表单状态

**位置**：`src/components/estimator/feature-form.tsx`

**受控组件 + 独立 validate 函数**：
- `useState<Features>(initialFeatures)` — 7 个字段的受控输入
- `validate(f: Features): Record<string, string>` — 纯函数校验，返回字段 → 错误信息的映射
- `errors` state — 只在校验时才设置，实时与字段关联

**校验规则**（`feature-form.tsx:35-45`）：
```
square_footage > 0
bedrooms      0–10
bathrooms     0–10
year_built    1800–2100
lot_size      ≥ 0
distance      ≥ 0
school_rating 0–10
```

**校验流程**：
1. 用户输入 → `handleChange` 更新 `features`
2. 用户点提交 → `handleSubmit` 先 `validate(features)`
3. 如果 `Object.keys(errors).length === 0` → 调 `onSubmit(features)`（调 BFF）
4. 否则 → 只设 `errors` state，不发请求

**视觉反馈**：
- 每个字段有 `aria-invalid={!!errors[f.key]}` + `aria-describedby={errors[f.key] ? \`${f.key}-err\` : undefined}`，屏幕阅读器能读到错误
- 错误字段边框变红 `border-red-400`
- 字段下方显示具体错误信息

**浏览器原生能力也用了**：每个 `<input type="number">` 带 `step` 属性（卧室 step=1，浴室 step=0.5），移动端弹出合适的数字键盘。

### c. 建立高效的数据获取模式

**三层模式**：

```
浏览器 fetch('/api/bff/api/history')
    ↓
Next.js API Route Handler (src/app/api/bff/[...path]/route.ts)
    ↓
python-bff:8001/api/history
```

**好处**：
1. 浏览器只需要知道一个 base URL（Portal 自己的 origin）
2. API Route Handler 可以统一处理：CORS、错误包装（502）、header 透传、方法代理
3. 后端服务重启时前端不需要改代码

**实际效率**：
- java-market 端有 **Caffeine 内存缓存**（summary 和 segments 计算结果），第二次请求直接命中
- python-bff 端写 SQLite 是 WAL 模式，读写并发不阻塞
- Portal 端 `cache: "no-store"` 只用在健康检查（必须实时），其他走 Next.js 默认

**可以改进**：如果有大量读多写少的数据（如 model-info），可以在 API Route Handler 里加 `export const revalidate = 60` 让 Next.js 自动缓存 60 秒。

### d. 妥善管理 API 通信与错误状态

**错误处理三层防线**：

**第一层：API Route Handler 统一兜底**（`route.ts:34-38`）
```ts
} catch (e) {
  return NextResponse.json(
    { error: { code: "UPSTREAM_UNAVAILABLE", message: String(e) } },
    { status: 502 }
  );
}
```
python-bff 或 java-market 完全没启动时，Portal 不会返回 generic 500，而是返回结构化的 502 + "UPSTREAM_UNAVAILABLE"。

**第二层：客户端 try/catch**

每个 fetch 都包 try/catch + 非 2xx 检查：
```tsx
// estimator-client.tsx:123-138
try {
  const resp = await fetch("/api/bff/api/submit", { ... });
  const data = await resp.json();
  if (!resp.ok) {
    setError(data?.error?.message || `请求失败 (${resp.status})`);
    return;
  }
  setResult(data);
} catch (e) {
  setError(`网络错误: ${String(e)}`);
} finally {
  setSubmitting(false);
}
```

**第三层：降级友好提示**

- `dashboard.tsx:302-308` — java-market 挂了 → 显示红色卡片 "市场分析服务暂时不可用...请确认 java-market 容器已启动在 :8080"
- `model-info/page.tsx:95-96` — ml-model 挂了 → "提示：先启动 ml-model 服务（需先运行 bash scripts/train.sh 生成模型产物）"
- `estimator-client.tsx:131` — 后端返回业务错误 → 透传 `data.error.message`

---

## 代码质量与组织

### a. 按照 Next.js 最佳实践组织代码库

目录结构：

```
src/
├── app/                    ← App Router 页面 + API Route（框架层）
│   ├── layout.tsx
│   ├── globals.css
│   ├── page.tsx
│   ├── estimator/
│   ├── market/
│   ├── model-info/
│   ├── health/
│   └── api/                ← API Route Handler（反向代理）
│       ├── bff/[...path]/route.ts
│       └── market/[...path]/route.ts
├── components/             ← 复用 UI（视图层）
│   ├── shared/             ← 跨页面复用：navbar, footer
│   ├── estimator/          ← 估算器专属组件
│   └── market/             ← 市场分析专属组件
└── lib/                    ← 纯函数 + 配置（逻辑层）
    └── config.ts           ← 环境变量集中管理
```

**遵循的 Next.js 规范**：

| 规范 | 实施 |
|------|------|
| App Router 优先 | ✅ 全用 App Router |
| Server Component 默认 | ✅ 页面壳 / layout 都是 Server Component |
| `"use client"` 只给需要的组件 | ✅ 只有 useState/useEffect 的组件才加 |
| metadata 对象 | ✅ 每个页面都有 `export const metadata = { title: ... }` |
| `src/app/api/` 放 API Route | ✅ bff 和 market 两个反向代理 |
| 组件和页面分离 | ✅ `components/` 放 UI，`app/` 放页面组合 |
| 共享逻辑抽 lib | ✅ `lib/config.ts` 集中管理环境变量 |
| TypeScript strict | ✅ `tsconfig.json` 开了 `"strict": true` |
| 路径别名 `@/` | ✅ `tsconfig.json` 配了 `"paths": { "@/*": ["./src/*"] }` |

**已知可以改进的**（展示你有 code review 眼光）：

1. **缺少 `.next/bundle-analyzer` 分析** — 还没做过 bundle 大小审计，不知道哪些组件可以 lazy load
2. **`extractRecords` 重复** — 在 `history-list.tsx` 和 `history/page.tsx` 各写了一份，应该抽 `src/lib/records.ts`
3. **`statCard` 重复** — `model-info/page.tsx:56-62` 和 `dashboard.tsx:51-57` 有几乎一样的 statCard 函数，应该抽 `components/shared/stat-card.tsx`
4. **缺少通用 hooks** — 每个组件自己写 fetch + loading + error，应该抽 `lib/use-fetch.ts`
5. **没有用 `use()` hook** — Next.js 16 的 `use()` 可以把 Promise 组件化，减少 useEffect 样板代码
6. **`SortableHeader` 的 `<th onClick>`** — 应该是 `<th><button>...</button></th>`，让可交互元素可聚焦（键盘可达）