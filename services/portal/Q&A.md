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
- `src/app/health/page.tsx:1` — useEffect + useState 探活 + 手动刷新
- `src/app/estimator/history/page.tsx:1` — fetch + useEffect + DELETE 操作
- `src/components/model-info/retry-button.tsx:1` — 模型详情页的"重新加载"按钮（Server Component 不支持 onClick，交互部分拆成 Client Component）

**关键决策**：页面壳（layout / page）尽量做成 Server Component，把交互逻辑下沉到 `components/` 下的 Client Component。这样首页、导航、Footer 都是纯 HTML，可以被 edge cache、不需要发 JS 到浏览器。

### ❓ FAQ：Server Components 和 Client Components 有什么不同，分别有什么用

#### 核心本质：运行位置不同（所有优缺点都从这里派生）

| | Server Component (SC) | Client Component (CC) |
|---|---|---|
| **代码执行位置** | Node.js（SSR 时）或预渲染时 | 浏览器 JS 引擎 |
| **会不会被打包到浏览器** | ❌ 永远不会 | ✅ 全部打包到 bundle |
| **React 运行时** | 不需要（只做静态渲染） | 需要完整 React 运行时（做交互/状态管理） |
| **默认** | ✅ Next.js App Router 默认就是 SC | ❌ 必须显式 `"use client"` |

---

#### Server Component：优点 & 适用场景

##### ✅ 优点（对应必须用 SC 的理由）

**1. 零 bundle 体积——省流量省内存**

SC 的代码**永远不会被下载到浏览器**。比如我们项目里的：
- `navbar.tsx`（34 行）、`footer.tsx`（12 行）——用户浏览器根本不会下载这两个文件
- `model-info/page.tsx`（376 行）——核心渲染逻辑在 Node.js 跑完，只把最终 HTML 发给浏览器

对比：Client Component 的代码会被打包进 `.js` 文件，用户每次访问都要下载、解析、执行。比如 `estimator-client.tsx`（190 行），加上依赖的 hooks，至少多几十 KB 的 bundle 体积。

**2. 首屏秒开——没有 loading 闪烁**

SC 在 SSR 阶段**同步拉完数据、渲染好完整 HTML**，直接发给浏览器。用户点页面 → 直接看到完整内容，不需要等：

JS 下载 → JS 解析执行 → React 水合 → 客户端 fetch 数据 → 渲染

**我们改的 model-info 就是典型例子**：
- 改前（CC）：点"模型详情" → 显示"加载中…" → 客户端 fetch → 渲染（2-3 秒闪烁）
- 改后（SC）：点"模型详情" → 直接看到完整的卡片 + 表格 + 系数说明（无闪烁）

**3. 可以用 server-only 的安全能力**
- **私有环境变量**：`process.env.BFF_URL`（不暴露到浏览器 bundle）。如果放在 CC 里必须改成 `NEXT_PUBLIC_BFF_URL`，后端地址会被任何打开 DevTools 的用户看到
- **直接读数据库/文件系统**：不需要走自己的 API Route 转发（我们 model-info 就是直连 python-bff，绕过 Portal 的 API Route Handler，少一层 HTTP 转发开销）
- **可以用 Node.js 专属 API**：比如 `fs`、`path`、`http`（CC 里没有）

**4. fetch 自动缓存 + 去重**

Next.js 13+ 对 SC 里的 `fetch` 做了增强：
- **自动去重**：同一请求在一次 SSR 里只发一次（多个 SC 组件同时 fetch 同一个接口，底层只发一个 HTTP 请求）
- **缓存策略**：默认 `cache: "force-cache"`（静态 prerender），可以手动指定 `cache: "no-store"`（实时拉）、`revalidate: 3600`（每小时重新验证）

对比 CC 里的 `fetch`：就是原生 fetch，没有任何缓存/去重，需要自己装 SWR/React Query 处理。

**5. 代码更简洁——不需要管理 loading/error 状态**

SC 里异步加载数据直接 `async/await` + `try/catch`：
```tsx
// 我们 model-info/page.tsx:107-115
export default async function ModelInfoPage() {
  let info, error;
  try { info = await fetchModelInfo(); }
  catch (e) { error = String(e); }
  if (error) return <ErrorView error={error} />;
  return <div>...</div>;
}
```

对比 CC 里要写三个状态：
```tsx
// 我们 history/page.tsx（CC 现状）
export default function HistoryPage() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => { fetch('/api/bff/api/history').then(...); setLoading(false); }, []);

  if (loading) return <p>加载中…</p>;
  if (error) return <p>错误：{error}</p>;
  return <table>...</table>;
}
```

##### ❌ 缺点（对应不能用 SC 的场景）

**1. 没有任何交互能力**
- ❌ 不能用 `useState` / `useEffect` / `useRef` 等 React hooks
- ❌ 不能加 `onClick` / `onSubmit` / `onChange` 等事件处理器
- ❌ 不能做任何"用户操作后触发"的逻辑

比如我们的 `estimator-client.tsx`（表单提交）、`retry-button.tsx`（onClick 刷新）、`what-if-tool.tsx`（滑块调整）——这些必须是 CC。

**2. 不能用浏览器 API**

`window`、`document`、`localStorage`、`navigator`、`requestAnimationFrame` 等**只有浏览器有**，SC 里没有，一用就报错。比如 `retry-button.tsx` 里的 `window.location.reload()`，只能放 CC。

**3. 动态路由的 prerender 配置麻烦**

如果 SC 里有 `fetch()`，Next.js 会尝试静态 prerender，可能弹出警告（我们之前遇到的 "Next.js encountered uncached data during prerendering"）。需要手动加：
```tsx
export const instant = false;  // Next.js 16 推荐，禁用 prerender
// 或
export const dynamic = "force-dynamic";  // 旧写法
```

---

#### Client Component：优点 & 适用场景

##### ✅ 优点（对应必须用 CC 的场景）

**1. 完整的 React 交互能力**
- ✅ 所有 hooks（`useState`/`useEffect`/`useMemo`/`useCallback`/`useContext` 等）
- ✅ 所有事件处理器（`onClick`/`onSubmit`/`onChange`/`onMouseEnter` 等）
- ✅ 可以做实时状态更新、动画、表单验证

**我们项目里的例子**：
- `estimator-client.tsx`：`handleSubmit` 提交表单、`useState` 管理结果
- `feature-form.tsx`：`onSubmit` 处理表单输入、实时验证 7 个字段
- `what-if-tool.tsx`：滑块 `onChange` 实时调整特征值、实时重新计算预测价
- `history/page.tsx`：`handleDelete` 删除单条记录、`useState` 管理列表

**2. 可以用所有浏览器 API**

`window.location`、`localStorage`（持久化主题/用户偏好）、`navigator.clipboard`（复制到剪贴板）、`MediaDevices.getUserMedia`（摄像头）等——这些只能在 CC 里用。

比如如果我们要加"深色模式切换"，需要：
- 用 `useState` 管理主题状态
- 用 `localStorage` 持久化用户选择
- 用 `onClick` 触发切换
→ 必须是 CC（或者 SC 外壳 + CC 子组件处理按钮）

**3. 可以做实时响应用户输入**
- 表单输入时实时验证（比如面积输入负数立刻报错）
- 滑块拖动时实时显示预测价变化
- 滚动时动态加载更多内容（无限滚动）

这些都需要 `useEffect`/`useState` 监听输入变化，只能在 CC 里做。

##### ❌ 缺点（对应尽量少用 CC 的理由）

**1. 有 bundle 体积开销**

所有 CC 代码都会被打包到浏览器 JS bundle，增加：
- 下载时间（移动端网络慢时很明显）
- 内存占用（浏览器要把 JS 全部加载到内存）
- 解析执行时间（JS 是单线程，执行时会卡主线程）

**规则**：CC 里写的代码越多，bundle 越大，首屏越慢。

**2. 首屏有水合延迟**

CC 渲染的页面会经历：
```
浏览器拿到 HTML → 下载 JS bundle → 解析 JS → 执行 JS → React 水合（Hydration）→ 页面可交互
```
水合期间**页面是"死"的**——点按钮没反应、表单不能输入。如果 bundle 大，水合可能要几百毫秒甚至几秒，用户会觉得"页面卡"。

**对比 SC**：直接拿到完整 HTML，立刻显示，不需要水合（或者水合极快，因为 SC 输出的 HTML 已经是最终状态）。

**3. fetch 没有自动缓存/去重**

CC 里的 `fetch` 就是原生 fetch，没有 Next.js 的增强：
- ❌ 不会自动去重（同一组件里写两次 fetch 会发两次请求）
- ❌ 不会自动缓存（每次渲染都重新 fetch，除非手动用 SWR/React Query）
- ❌ 不能用 Next.js 的 `revalidate` 策略

**4. 不能用 server-only 的环境变量**

CC 里读 `process.env.BFF_URL` 会拿到 `undefined`（Next.js 会过滤掉所有非 `NEXT_PUBLIC_` 开头的变量）。如果要让 CC 读环境变量，必须改成 `NEXT_PUBLIC_XXX`，但**任何 `NEXT_PUBLIC_` 开头的变量都会被 Next.js 注入到浏览器 bundle 里**——任何用户打开 DevTools → Sources → 搜索 `NEXT_PUBLIC_` 就能看到所有值。

**绝对不能放**：API key、数据库密码、内部服务私有地址（如果不想暴露的话）。

**5. 需要手动管理 loading/error 状态**

CC 里异步加载数据必须用 `useState` 管理至少三个状态：`loading`、`error`、`data`，还要处理卸载时的竞态问题（组件卸载了还 setState 会报警告）。代码冗余且容易出错。

---

#### 混合模式：Next.js 推荐的最佳实践

**90% 的 Next.js 页面是 SC + CC 的混合体**——SC 做"骨架和初始数据"，CC 做"交互和动态部分"。

##### ✅ 我们项目里已有的：`model-info`

```tsx
// app/model-info/page.tsx —— SC 外壳，拉数据 + 渲染静态部分
export default async function ModelInfoPage() {
  let info, error;
  try { info = await fetchModelInfo(); }
  catch (e) { error = String(e); }
  if (error) return <ErrorView error={error} />;  // 错误视图里引 CC 子组件
  return (
    <div>
      <header>...</header>
      <FeatureTable data={info.coefficients} />  {/* 纯 SC 渲染表格 */}
      <RetryButton />  {/* 唯一需要 onClick 的部分 → 拆成 CC 子组件 */}
    </div>
  );
}

// components/model-info/retry-button.tsx —— 仅交互部分的 CC 子组件
"use client";
export function RetryButton() {
  return <button onClick={() => window.location.reload()}>重新加载</button>;
}
```
**好处**：首屏 SSR 直接渲染完整表格（无 loading），只有"重新加载"按钮这一点点逻辑被打包到 bundle，体积极小。

##### 🔍 可以优化的：`history/page.tsx`（当前全 CC）

```tsx
// 现状：全 CC，有 loading 闪烁
"use client";
export default function HistoryPage() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { fetchHistory().then(setRecords); setLoading(false); }, []);
  if (loading) return <p>加载中…</p>;  // ← 闪烁
  return (
    <table>
      {records.map(r => (
        <tr>
          <td>{r.predicted_price}</td>
          <td><button onClick={() => deleteRecord(r.id)}>删除</button></td>  {/* 唯一交互 */}
        </tr>
      ))}
    </table>
  );
}

// 改后：混合模式
// page.tsx —— SC，首屏直接 fetch 渲染
export default async function HistoryPage() {
  const records = await fetchHistory();  // ← SSR 直接拉，无 loading
  return <HistoryTable records={records} />;
}

// HistoryTable.tsx —— SC，渲染表格
function HistoryTable({ records }) {
  return (
    <table>
      {records.map(r => (
        <tr>
          <td>{r.predicted_price}</td>
          <td><DeleteButton recordId={r.id} /></td>  {/* 删除按钮拆成 CC */}
        </tr>
      ))}
    </table>
  );
}

// DeleteButton.tsx —— 仅 onClick 的 CC 子组件
"use client";
export function DeleteButton({ recordId }) {
  return <button onClick={() => fetch(`/api/bff/api/history/${recordId}`, { method: 'DELETE' })}>删除</button>;
}
```
**好处**：首屏直接显示完整表格（无闪烁），只有"删除"按钮这一点点逻辑进 bundle。

---

#### 为什么 Next.js 要分这两种？

Next.js 13+ App Router 的核心设计哲学就是：**让组件"自由地"在服务器和客户端之间分配，而不是强制所有组件都在浏览器里跑**。

传统 React（Pages Router、CRA）里所有组件都在浏览器执行。这意味着：
1. 用户下载完整 JS bundle 后才开始渲染（白屏时间长）
2. 哪怕只是一行 `const title = "房价预测"` 也要发 50KB+ 的 React runtime
3. 每次打开页面都要重复拉取相同的外部依赖（数据库连接、文件系统、敏感环境变量）

Server Component 把这三件事解决了：**零 JS 开销 + 服务器端直连后端能力 + 默认缓存**。

---

#### 本项目怎么分工的

**纯 SC（零 JS 到浏览器）**：
```
src/app/layout.tsx          ← Navbar + Footer + children
src/app/page.tsx            ← 首页两张卡片
src/app/estimator/layout.tsx ← 子导航 <Link>
src/app/estimator/page.tsx   ← 页面壳（组合 SC + CC）
src/app/market/layout.tsx    ← 市场子导航
src/app/model-info/page.tsx  ← 模型详情（async fetch + SSR 完整 HTML）
src/components/shared/navbar.tsx  ← 纯导航链接，无 onClick
src/components/shared/footer.tsx  ← 纯文本，无交互
```

**纯 CC（有交互 / 需要浏览器 API）**：
```
src/components/estimator/feature-form.tsx    ← 表单 useState + onChange + onSubmit
src/components/estimator/estimator-client.tsx ← 提交请求 + 显示结果
src/components/estimator/history-list.tsx    ← 侧边栏历史记录预览
src/components/market/dashboard.tsx           ← useEffect fetch + useState 筛选
src/components/market/what-if-tool.tsx       ← 滑块 onChange 实时计算
src/app/health/page.tsx                      ← useEffect 探活 + 手动刷新
src/app/estimator/history/page.tsx           ← DELETE 操作
src/components/model-info/retry-button.tsx    ← 刷新按钮 onClick（拆出来的小 CC）
```

---

#### 常见误区

**❌ 误区 1：CC 不能 import SC？**

**错**。SC 可以 import CC，但 CC 不能 import SC。
- ✅ SC → CC：我们一直在这么做（`model-info/page.tsx` 引 `RetryButton`，`estimator/page.tsx` 引 `EstimatorClient`）
- ❌ CC → SC：绝对不行——CC 代码会被打包到浏览器，而 SC 代码不能在浏览器里跑，Next.js 会直接报错

如果需要在 CC 里用 SC 渲染的内容，必须把 SC 作为**父组件**，把渲染好的 JSX 作为 `children` 或 `props` 传给 CC：
```tsx
// 父组件（SC）
export default function Page() {
  const staticContent = <div>我是 SC 渲染的</div>;
  return <ClientWrapper staticContent={staticContent} />;
}

// 子组件（CC）
"use client";
export function ClientWrapper({ staticContent }) {
  return <div>{staticContent}<button onClick={...}>交互</button></div>;
}
```

**❌ 误区 2：SC 只能在 App Router 用？**

**错**。Next.js 13+ 的 Pages Router 也能开 SC，但 App Router 是原生支持，更方便（不需要额外配置）。

**❌ 误区 3：所有页面都应该改 SC？**

**错**。如果页面**全是交互**（比如纯表单页、纯实时计算页），改成混合模式的收益很小，反而增加代码复杂度。**只有"初始加载数据 + 少量交互"的页面，改 SC 的收益最大**（比如 model-info、history、health）。

---

#### 判断决策树

```
写新组件/页面时：
┌─ 有没有"用户操作后触发"的逻辑？（onClick/onSubmit/onChange/useState/useEffect）
│   ├─ 没有 → 直接写 Server Component ✅
│   └─ 有 → 继续看
├─ 有没有"初始数据加载"的需求？（首屏就要显示的内容）
│   ├─ 没有 → 写 Client Component ✅
│   └─ 有 → 写混合模式 ✅（SC 壳拉数据 + CC 子组件处理交互）
└─ 有没有需要用浏览器 API 的地方？（window/localStorage/navigator）
    └─ 有 → 必须是 Client Component（或 CC 子组件）
```

**一句话原则：默认写 Server Component，遇到写不了的（需要交互/浏览器 API）再加 `"use client"`，把交互部分拆成 CC 子组件。**

---

#### SC 的 fetch 和 CC 的 fetch 有什么区别？

```tsx
// ✅ Server Component 里的 fetch —— Next.js 魔法
async function Page() {
  // 默认 force-cache，多次渲染 dedupe 成一次请求
  const res = await fetch("https://api.example.com/data");
  
  // 或者显式控制
  await fetch(url, { cache: "no-store" });        // 每次都去拉
  await fetch(url, { next: { revalidate: 60 } }); // 60 秒 ISR
}

// ⚠️ Client Component 里的 fetch —— 普通浏览器 fetch
function Page() {
  useEffect(() => {
    // 每次组件 mount 都发请求，没有 dedupe
    fetch("/api/...").then(r => r.json());
  }, []);
}
```

另外，**SC 里不能 fetch 自己的 API Route Handler**（`/api/bff/...`）——那是给客户端/外部设计的。SC 应该直连真实后端（`process.env.BFF_URL + '/api/model-info'`），省一层 HTTP 转发。

---

#### 为什么 model-info 改成 SC，其他页面还没改？

见上面 **c 节 RSC 改造分析**。简单说：
- model-info 的数据是**固定 URL 无参数**的，完美适合 SC fetch
- estimator 的核心是**7 字段受控表单**，必须 useState，只能 CC
- market 的 segments **依赖用户选维度**，SC fetch 时不知道参数

**如果有时间继续改**，`/estimator/history` 可以拆成 "查询用 SC + DELETE 按钮用 CC"，`/health` 可以直接改成 SC（首屏 SSR 探活 + 手动刷新按钮拆 CC），`/market` 的 summary 可以用 SC fetch + segments 用 CC。

### c. 使用 React Server Components 进行初始数据加载

**部分页面已完成 RSC 改造**，其余保留 Client Component `useEffect + fetch`——按"数据是否依赖用户交互"的标准取舍。

#### ✅ 已改用 RSC SSR 的页面

**`/model-info`**（`src/app/model-info/page.tsx`）— 理想的 RSC 候选：

```tsx
// src/app/model-info/page.tsx:62-81
export const dynamic = "force-dynamic";   // 告诉 Next.js 不要 prerender，每次都实时 fetch
export const metadata = { title: "模型详情" };

const BFF_URL =
  process.env.BFF_URL ||          // server-only 环境变量（SSR 时读）
  process.env.NEXT_PUBLIC_BFF_URL ||  // 兼容 client 端
  "http://localhost:8001";

async function fetchModelInfo(): Promise<ModelInfo> {
  const resp = await fetch(`${BFF_URL}/api/model-info`, { cache: "no-store" });
  if (!resp.ok) throw new Error(...);
  return resp.json();
}

export default async function ModelInfoPage() {
  let info = null, error = null;
  try { info = await fetchModelInfo(); } catch (e) { error = String(e); }
  if (error) return <ErrorView error={error} />;
  return <ModelInfoView info={info} />;  // 完整 HTML 直接 SSR 出来
}
```

**关键设计决策**：

1. **fetch 绕过自己的 API Route**：Server Component 运行在 Node.js 进程里，直接 `fetch(BFF_URL + '/api/model-info')` 直连后端，不走 `src/app/api/bff/[...path]/route.ts` 的 HTTP 转发。少一层网络开销。
2. **环境变量分层**：Server Component 读 `process.env.BFF_URL`（server-only，不暴露到浏览器），fallback 到 `NEXT_PUBLIC_BFF_URL`（已有配置）。在 `scripts/start-all.sh:126` 加了 `export BFF_URL`。
3. **`dynamic = "force-dynamic"` + `cache: "no-store"`**：model-info 数据是实时的，不允许 prerender 或 ISR 缓存。
4. **交互部分拆分**："重新加载"按钮需要 `onClick`，拆成小 Client Component `src/components/model-info/retry-button.tsx`（`"use client"` + `window.location.reload()`）。

**Playwright 测试策略**：Server Component 的 fetch 发生在 Node.js SSR 阶段，`page.route()` 拦截不到。解决方案是 `playwright.config.ts` 加了 `webServer` 配置同时启动：
- `node scripts/mock-bff.mjs` — 在 :18001 返回固定 JSON 的 Node.js mock BFF，带 `POST /__set_mode` 控制端点切换 ok/fail/fail_once
- `BFF_URL=http://localhost:18001 pnpm dev` — portal dev server 直连 mock BFF

测试里先 `POST /__set_mode` 设置 mock 状态，再 `page.goto()` 触发 SSR 拿对应状态的 HTML。

#### ❌ 为什么其他页面保持 Client Component

| 页面 | 原因 |
|------|------|
| `/estimator` | 核心交互是 7 字段受控表单，必须 useState。唯一可 RSC 的侧边栏 history-preview 还没改（计划中） |
| `/market` segments | 依赖用户选 `primaryDim` 维度后才知道 fetch 什么参数 |
| `/estimator/history` DELETE | 查询可 RSC，但删除操作需要 Client Component 处理（可拆分，计划中） |
| `/health` "重新检查" | 手动刷新是 Client Component 的事；初始 SSR 探活可行但需权衡后端延迟 |

#### RSC 的骨架级运用（所有页面都受益）

- `src/app/layout.tsx` — 纯 Server Component，无 fetch，提供 SSR HTML 骨架
- `src/app/estimator/layout.tsx` — 子导航静态渲染成 `<Link>`，Next.js 自动预取
- `src/app/page.tsx` — 首页纯 Server Component，零 JS 即可渲染

**改造后收益**：`/model-info` 打开时直接看到完整的卡片 + 表格，**没有 loading 闪烁**，bundle 里少了一个 Client Component 的 useEffect/useState 逻辑。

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

#### ❓ FAQ：Portal 调用 python-bff 的 HTTP 路径是怎么匹配的？全路径 vs 简写路径

Portal 有 **两种调用模式**，核心区别在于：**Server Component 直连后端（全路径），Client Component 走自己的反向代理（简写路径）**。

##### 模式一：Server Component 直连（全路径）

**只有一个文件用这种模式**：`src/app/model-info/page.tsx`（我们 RSC 改造的标杆）。

```tsx
// src/app/model-info/page.tsx:69-75
const BFF_URL =
  process.env.BFF_URL ||           // ← Server-only 环境变量
  process.env.NEXT_PUBLIC_BFF_URL ||
  "http://localhost:8001";

async function fetchModelInfo() {
  const resp = await fetch(`${BFF_URL}/api/model-info`, { cache: "no-store" });
  //                             ↑ 完整 URL，直接拼 python-bff 的真实地址
}
```

**路径拼接规则**：
```
process.env.BFF_URL + "/api/model-info"
↓
http://localhost:8001 + /api/model-info
↓
http://localhost:8001/api/model-info  ← 直接打到 python-bff
```

**为什么不走反向代理**：Server Component 运行在 Node.js 上，没有浏览器 CORS 问题，也不需要走自己的 `/api/bff/...` 路由再转发一次——那是给浏览器请求设计的。直连省一层 HTTP 转发，少 ~30ms 延迟。

**环境变量分层**：
```
process.env.BFF_URL           ← Server-only，不暴露到浏览器 bundle
process.env.NEXT_PUBLIC_BFF_URL ← Client Component 也能读（但会暴露）
```
Server Component 优先读 `BFF_URL`，读不到才 fallback 到 `NEXT_PUBLIC_BFF_URL`。

##### 模式二：Client Component 走反向代理（简写路径）

**几乎所有其他 fetch 都用这种模式**。比如：

```tsx
// src/components/estimator/estimator-client.tsx:124
const resp = await fetch("/api/bff/api/submit", { ... });
//                      ↑ 简写路径，没有 host

// src/app/estimator/history/page.tsx:64
const resp = await fetch("/api/bff/api/history?limit=100");

// src/components/market/dashboard.tsx:277
fetch("/api/market/api/market/summary");
//    ↑ 另一个代理前缀，转发到 java-market
```

**路径拼接规则**（Next.js 的 **Catch-all Route** 机制）：

```
浏览器请求:  GET /api/bff/api/model-info
                        ↓
                    Next.js 匹配到
               src/app/api/bff/[...path]/route.ts
                        ↓
               params.path = ["api", "model-info"]
                        ↓
               // route.ts:10
               const url = new URL(`/${path.join("/")}`, BFF_URL);
               // new URL("/api/model-info", "http://localhost:8001")
                        ↓
               http://localhost:8001/api/model-info  ← 转发到 python-bff
```

**两个代理的对应关系**：

| 浏览器请求前缀 | 匹配的 API Route Handler | 转发到的后端 |
|---|---|---|
| `/api/bff/...` | `src/app/api/bff/[...path]/route.ts` | python-bff (`:8001`) |
| `/api/market/...` | `src/app/api/market/[...path]/route.ts` | java-market (`:8080`) |

##### 为什么 CC 不能用全路径？

如果 Client Component 里写：
```tsx
// ❌ 错误示范（在 CC 里）
const resp = await fetch("http://localhost:8001/api/model-info");
```
会遇到两个问题：
1. **CORS 跨域**：浏览器禁止跨域 fetch，除非 python-bff 显式加了 `Access-Control-Allow-Origin: *` 响应头（虽然我们的 python-bff 开发模式开了 CORS，但生产不应该依赖它）
2. **端口硬编码**：浏览器里写死 `localhost:8001`，生产部署时后端地址变了还要改前端代码

**反向代理的好处**：浏览器只跟 Portal 自己的域名通信，端口/后端地址的变化都藏在 Next.js route handler 里，前端代码永远写相对路径。

##### 完整对照表

| 调用方 | fetch 写法 | 最终请求 | 走代理？ |
|---|---|---|---|
| **SC** `model-info/page.tsx` | `` `${BFF_URL}/api/model-info` `` | `http://localhost:8001/api/model-info` | ❌ 直连 |
| **CC** `estimator-client.tsx` | `"/api/bff/api/submit"` | `http://localhost:3000/api/bff/api/submit` → 转发到 `:8001/api/submit` | ✅ |
| **CC** `history/page.tsx` | `"/api/bff/api/history?limit=100"` | `:3000/api/bff/api/history` → `:8001/api/history` | ✅ |
| **CC** `dashboard.tsx` | `"/api/market/api/market/summary"` | `:3000/api/market/api/market/summary` → `:8080/api/market/summary` | ✅ |
| **CC** `what-if-tool.tsx` | `"/api/market/api/market/what-if"` | `:3000/api/market/api/market/what-if` → `:8080/api/market/what-if` | ✅ |

##### "双层 api" 的由来

你可能注意到路径里有两个 `/api/`：
```
/api/bff/api/model-info
   ↑ Portal 的代理前缀
         ↑ python-bff 自己的路由前缀
```
这不是 bug，是有意设计的：
- `/api/bff/` — Next.js API Route Handler 的目录约定（`src/app/api/bff/[...path]/route.ts`）
- `/api/model-info` — python-bff 里 FastAPI 的路由前缀（`app = FastAPI()`, `@app.get("/api/model-info")`）

两个后端都有自己的 `/api/` 前缀，所以拼起来就是双层。如果你觉得冗余，也可以在 route handler 里做 path 重写（比如去掉一层 `/api/`），但目前保持原样更清晰——一眼能看出"哪层的哪个接口"。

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