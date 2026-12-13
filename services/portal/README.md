# Portal · Next.js 16 前端

## 本地启停

### 前置依赖

| 依赖 | 命令检查 | 必须 |
|------|----------|------|
| pnpm 10+ | `pnpm -v` | ✅ |
| Node 22+ | `node -v` | ✅ |
| python-bff | `curl http://localhost:8001/health` | ✅（estimator / history / model-info 都依赖） |
| java-market | `curl http://localhost:8080/health` | ✅（market 页面依赖） |

### 首次启动

```bash
cd services/portal
pnpm install
```

### 开发模式

```bash
BFF_URL=http://localhost:8001 \
NEXT_PUBLIC_BFF_URL=http://localhost:8001 \
NEXT_PUBLIC_MARKET_URL=http://localhost:8080 \
pnpm dev
```

访问 [http://localhost:3000](http://localhost:3000)，Turbopack 热更新。

### 停止

直接 `Ctrl+C`。如果端口残留：

```bash
lsof -ti :3000 | xargs kill -9
```

### 生产构建

```bash
pnpm build && pnpm start
```

## 代码结构

```
src/
├── app/
│   ├── layout.tsx                 根布局（侧边栏导航、全局样式）
│   ├── page.tsx                   → 重定向到 /estimator
│   ├── estimator/page.tsx         房价预测页
│   ├── history/page.tsx           历史记录页
│   ├── market/page.tsx            市场概览页
│   ├── model-info/page.tsx        模型详情页 ← Server Component
│   └── api/
│       ├── bff/[...path]/route.ts       转发 → python-bff (:8001)
│       └── market/[...path]/route.ts    转发 → java-market (:8080)
├── components/
│   ├── estimator/
│   │   ├── estimator-client.tsx   "use client" · 表单 + 提交 fetch → /api/bff/api/submit
│   │   ├── feature-form.tsx       7 字段输入表单
│   │   └── history-list.tsx       最近记录
│   ├── model-info/
│   │   └── retry-button.tsx       "use client" · onClick 触发 window.location.reload()
│   └── market/                    dashboard.tsx / what-if-tool.tsx（全 Client Component）
└── lib/
    └── config.ts                  环境变量读取
```

## 各页面数据流 & 断点指引

### ⭐ model-info（Server Component，直连 python-bff）

**数据什么时候拉？** 你点侧边栏"模型详情" → Next.js 在 **Node.js SSR 阶段** 执行 `ModelInfoPage()` → 同步 `await fetchModelInfo()` → 返回完整 HTML 给浏览器。**没有客户端 loading 状态**。

**断点打在哪？** 在 VS Code 里：

| 想断什么 | 断点位置 | 怎么触发 |
|----------|----------|----------|
| fetch 发请求前 | `src/app/model-info/page.tsx:75`（`const resp = await fetch(...)`） | 浏览器访问 `/model-info` |
| 拿到响应后 | `src/app/model-info/page.tsx:82`（`return resp.json()`） | 同上 |
| 渲染阶段 | `src/app/model-info/page.tsx:108`（`info = await fetchModelInfo()`） | 同上 |
| 错误分支 | `src/app/model-info/page.tsx:80`（`throw new Error(...)`） | 停掉 python-bff 再访问 |
| "重新加载"按钮 | `src/components/model-info/retry-button.tsx` 里的 `window.location.reload()` | 页面出错时点按钮 |

**重要：** 这是 Server Component，fetch 在 Node.js 侧跑。要断进去需要 **Node.js Attach 调试**（见下方调试章节）。浏览器 DevTools 的 Sources 面板**看不到** Server Component 的源码。

### estimator（Client Component，走 Portal API Route）

**数据流：**

```
浏览器 → POST /api/bff/api/submit
       → Next.js route.ts (src/app/api/bff/[...path]/route.ts:27)
       → fetch("http://localhost:8001/api/submit") → python-bff
       ← result
       → setResult(data) → React re-render
```

**断点打在哪？**

| 想断什么 | 断点位置 | 怎么触发 |
|----------|----------|----------|
| 浏览器发起 fetch | `src/components/estimator/estimator-client.tsx:124` | 填表单 → 点"估算" |
| Portal 转发逻辑 | `src/app/api/bff/[...path]/route.ts:27`（`const resp = await fetch(url, init)`） | 同上 |
| 拿到后端响应 | `src/components/estimator/estimator-client.tsx:129`（`const data = await resp.json()`） | 同上 |

### market（Client Component，走 Portal API Route → java-market）

**数据流：** 浏览器 `fetch('/api/market/api/...')` → `src/app/api/market/[...path]/route.ts` → java-market `:8080`。

断点思路同 estimator。

---

## 调试方法

### 方式 A：浏览器 DevTools（最快，Client Component 专属）

直接 `pnpm dev`，浏览器 `F12` → Sources → 找到 `src/components/estimator/estimator-client.tsx`，打红标。表单提交后断点命中。

> **局限：** Server Component（如 `model-info/page.tsx`）的代码在 Node.js SSR 阶段执行，浏览器 Sources 面板里**没有**它，打不上断点。

### 方式 B：VS Code Node.js Attach（Server Component + API Route 专属）

1. 编辑 `.vscode/launch.json`：

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Portal Dev (attach)",
      "type": "node",
      "request": "attach",
      "port": 9229,
      "skipFiles": ["<node_internals>/**"]
    }
  ]
}
```

2. 启动 portal 时加调试端口：

```bash
BFF_URL=http://localhost:8001 \
NEXT_PUBLIC_BFF_URL=http://localhost:8001 \
NEXT_PUBLIC_MARKET_URL=http://localhost:8080 \
NODE_OPTIONS="--inspect=9229" \
pnpm dev
```

3. VS Code 按 `F5` 选 "Portal Dev (attach)" 启动 Attach。
4. 在 `src/app/model-info/page.tsx:75` 打红标。
5. 浏览器访问 `/model-info` → **断点在 VS Code 里命中**。

这时候你能看到 `BFF_URL` 的实际值、`resp.status`、`info.model_version` 等所有 SSR 阶段的变量。

### 方式 C：Client + Server 双端同时调

一个 VS Code 窗口 Attach Node.js（调 Server Component / API Route），另一个浏览器窗口 `F12`（调 Client Component 的 onClick / useState）。两边打断点，按请求链路触发。

### Playwright Trace（E2E 级）

```bash
pnpm test:e2e -- --trace on
```

跑完在 `test-results/` 下有 trace.zip，拖到 [Playwright Trace Viewer](https://playwright.dev/trace-viewer) 可以看每一步的 DOM 快照、网络请求、console log —— 适合排查 SSR 渲染出来的 HTML 对不对。

---

## 环境变量

| 变量 | 默认值 | 谁读它 |
|------|--------|--------|
| `BFF_URL` | `http://localhost:8001` | **Server-only**，仅 Server Component 和 API Route Handler |
| `NEXT_PUBLIC_BFF_URL` | `http://localhost:8001` | Server + Client，Client Component 的 fetch 必须用这个 |
| `NEXT_PUBLIC_MARKET_URL` | `http://localhost:8080` | Server + Client，market 页 Client Component 用 |

**不要搞混：**

- `model-info/page.tsx:69-72` 用的是 `process.env.BFF_URL` —— Server Component，没问题，不会泄漏到浏览器。
- `estimator-client.tsx:124` 里 fetch 的是**相对路径** `/api/bff/api/submit`，走的是 Portal 自己的 API Route，由 `src/app/api/bff/[...path]/route.ts:3` 用 `NEXT_PUBLIC_BFF_URL` 转发。这是"API Route 做 BFF 转发"模式，Client Component 不需要知道后端地址。

## Server Component vs Client Component

**本项目判断原则：默认 Server Component，需要交互再加 `"use client"`。**

| 能力 | Server Component | Client Component |
|------|:---:|:---:|
| `useState` / `useEffect` / `useRef` | ❌ | ✅ |
| `onClick` / `onSubmit` / `onChange` | ❌ | ✅ |
| 首屏直接展示 | ✅ SSR 成完整 HTML | ❌ 水合后才渲染 |
| fetch 自动 dedupe + 缓存 | ✅ | ❌ |
| bundle 体积 | 0（不下发到浏览器） | 增大 |
| 读 `process.env.BFF_URL` | ✅ | ❌（必须用 `NEXT_PUBLIC_`） |

本项目实际分工：

| 页面 | 类型 | 原因 |
|------|------|------|
| `/model-info` | Server Component | 纯展示，无交互，需要 SSR 时拉数据 |
| `/estimator` / `/history` / `/market` | Client Component | 表单输入、按钮点击、图表，都需要 useState + onClick |

混合模式示例：`model-info/page.tsx`（SC 外壳，取数据）+ `retry-button.tsx`（CC 子组件，只干 `onClick`）。

## Playwright 测试

```bash
pnpm test:e2e                    # 跑全部
pnpm test:e2e -- e2e/model_info.spec.ts   # 只跑 model-info
pnpm test:e2e -- --ui            # 带浏览器 UI
```

**Server Component 的测试特殊处理：** `playwright.config.ts` 里 `webServer` 并行启动了 `scripts/mock-bff.mjs`（:18001），Portal dev server 注入 `BFF_URL=http://localhost:18001` 直连它。测试先 `POST /__set_mode` 切换 mock 返回值，再 `page.goto('/model-info')` 触发 SSR。**不能用 `page.route()` 拦截** —— Server Component 的 fetch 在 Node.js SSR 阶段发出，Playwright 看不到。