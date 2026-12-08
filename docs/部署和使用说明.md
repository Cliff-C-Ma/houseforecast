# PriceForcast · 部署和使用说明

> 本文档覆盖本机一键启动、健康检查、一键停止、手动分步启动、测试执行、以及常见问题。

---

## 1. 架构总览

```
┌─────────────────────────────────────────────────────────┐
│  Next.js Portal  (:3000)                                │
│    ├── /estimator  ──► python-bff (:8001)                │
│    └── /market     ──► java-market (:8080)              │
└─────────────────────────────────────────────────────────┘
          │                    │
          ▼                    ▼
   ┌──────────────┐    ┌──────────────┐
   │ python-bff   │    │ java-market  │
   │ (FastAPI)    │    │ (Spring Boot)│
   └──────┬───────┘    └──────┬───────┘
          │                   │
          └──────────┬────────┘
                     ▼
            ┌──────────────┐
            │  ml-model    │
            │  (FastAPI)   │
            │  :8000       │
            └──────────────┘
```

| 服务 | 技术栈 | 端口 | 健康端点 |
|------|--------|------|---------|
| ml-model | Python 3.13 · FastAPI · scikit-learn | 8000 | `GET /health` |
| python-bff | Python 3.12 · FastAPI · SQLite | 8001 | `GET /health` |
| java-market | Java 21 · Spring Boot 3.4 · Caffeine | 8080 | `GET /health` |
| portal | Next.js 16 · Turbopack · Tailwind 4 | 3000 | `GET /` |

---

## 2. 一键启动

```bash
bash scripts/start-all.sh
```

脚本做了这些事：

1. **端口清理** — 自动终止 8000/8001/8080/3000 上的残留进程
2. **环境准备** — ml-model 缺产物自动训练；Python venv 不存在自动创建；portal 缺 node_modules 自动 `pnpm install`
3. **后台启动** — 4 个服务依次启动，PID 写入 `.pids/*.pid`，日志写入 `.pids/*.log`
4. **就绪等待** — 轮询健康端点，java-market 最久等 60s，其它 30s
5. **结果汇报** — 全部 ✅ 或指出 ❌ 并提示查日志

预期输出：

```
╔══════════════════════════════════════════════════════════════╗
║  PriceForcast · 一键启动                                      ║
╚══════════════════════════════════════════════════════════════╝

[1/4] ▶  启动 ml-model (端口 8000)
  PID=12345
...
  ✅ ml-model    (http://localhost:8000/health)
  ✅ python-bff  (http://localhost:8001/health)
  ✅ java-market (http://localhost:8080/health)
  ✅ portal      (http://localhost:3000/)

🎉 全部服务启动成功！

  Portal:     http://localhost:3000
  ml-model:   http://localhost:8000/docs
  python-bff: http://localhost:8001/docs
  java-market: http://localhost:8080/api/market/summary
```

### 环境变量覆盖

| 变量 | 默认值 | 用途 |
|------|--------|------|
| `APP_ML_MODEL_URL` | `http://localhost:8000` | java-market 调 ml-model 的地址 |
| `NEXT_PUBLIC_BFF_URL` | `http://localhost:8001` | portal 代理 → python-bff |
| `NEXT_PUBLIC_MARKET_URL` | `http://localhost:8080` | portal 代理 → java-market |

---

## 3. 健康检查

```bash
bash scripts/health-check.sh
```

检查 **9 个端点**：

| 类别 | 检查项 | 期望 |
|------|--------|------|
| 下游服务 | ml-model / python-bff / java-market 的 `/health` | HTTP 200 |
| Portal 代理 | `/` → /api/bff/health → /api/market/health | HTTP 200 |
| Swagger | ml-model / python-bff 的 `/docs` | HTTP 200 |
| 核心接口 | POST /predict（期望 422 无入参） · GET /model-info · GET /summary | 各端点 |

退出码：全部通过 = 0，有失败 = 1（适合 CI 里做 smoke test）。

---

## 4. 一键停止

```bash
bash scripts/stop-all.sh
```

按 **逆序** 停止（portal → java-market → python-bff → ml-model），然后扫一遍残留端口并强制清理，最后删掉 `.pids/` 目录。

---

## 5. 手动分步启动（调试用）

一键启动失败时，按以下顺序手动跑，每一步确认没问题再进下一步。

### Step 1 — 训练模型产物（仅首次）

```bash
bash scripts/train.sh
# 生成: services/ml-model/artifacts/{model.joblib, metrics.json, feature_schema.json}
```

### Step 2 — 启动 ml-model

```bash
cd services/ml-model
[ ! -x .venv/bin/python ] && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
# 验证: curl http://localhost:8000/health
```

### Step 3 — 启动 python-bff

```bash
cd services/python-bff
[ ! -x .venv/bin/python ] && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8001
# 验证: curl http://localhost:8001/health
```

### Step 4 — 启动 java-market

```bash
cd services/java-market
APP_ML_MODEL_URL=http://localhost:8000 \
  mvn spring-boot:run -Dspring-boot.run.arguments="--server.port=8080"
# 验证: curl http://localhost:8080/health
```

### Step 5 — 启动 Next.js Portal

```bash
cd services/portal
[ ! -d node_modules ] && pnpm install
NEXT_PUBLIC_BFF_URL=http://localhost:8001 \
NEXT_PUBLIC_MARKET_URL=http://localhost:8080 \
  pnpm dev
# 验证: curl http://localhost:3000/
```

### Step 6 — 打开浏览器

| 页面 | URL |
|------|-----|
| Portal 首页 | http://localhost:3000 |
| 房产价值估算器 | http://localhost:3000/estimator |
| 历史记录 | http://localhost:3000/estimator/history |
| 并排对比 | http://localhost:3000/estimator/compare |
| 市场分析仪表板 | http://localhost:3000/market |
| What-If 工具 | http://localhost:3000/market/what-if |
| ml-model Swagger | http://localhost:8000/docs |
| python-bff Swagger | http://localhost:8001/docs |

---

## 6. 快速体验流程

```
首页 → 房产价值估算器 → 填入 7 个特征 → "获取估算"
                                    ↓
                        python-bff POST /api/submit
                                    ↓
                        ml-model POST /predict → 返回 predicted_price
                                    ↓
                        portal 显示 $XXX,XXX + 保存到 SQLite history
```

市场分析链：

```
首页 → 房产市场分析 → 仪表板加载
                    ↓
            portal → GET /api/market/api/market/summary → java-market
                    ↓                                ↓
                    ↓                         聚合 50 行数据集
                    ↓                         (mean/median/distribution)
                    ↓
            What-If 工具 → POST /api/market/api/market/what-if
                                    ↓
                        java-market → ml-model predict
                                    ↓
                        返回 predicted_price + market_baseline + delta
```

---

## 7. 测试执行

### 分层测试矩阵

```
UT  (单元)    → services/xxx/tests/    pytest / mvn test
CT  (契约)    → contracts/schemas/      schema 校验
IT  (集成)    → services/xxx/tests/    真实 DB / HTTP
BDD (行为)    → services/xxx/tests/steps/  Gherkin + pytest-bdd / Cucumber
E2E (端到端)  → services/portal/e2e/   Playwright
```

### 一键跑全量测试

```bash
cd services/ml-model && .venv/bin/python -m pytest -v           # UT + CT + IT + BDD
cd services/python-bff && .venv/bin/python -m pytest -v        # UT + CT + IT + BDD
cd services/java-market && mvn test                             # UT + IT + Cucumber
cd services/portal && pnpm exec playwright test                  # E2E (需先起 Next.js)
```

### 单独跑 BDD

```bash
# ml-model (9 scenes)
cd services/ml-model && .venv/bin/python -m pytest tests/steps/ -v

# python-bff (10 scenes)
cd services/python-bff && .venv/bin/python -m pytest tests/steps/ -v

# java-market (9 scenes)
cd services/java-market && mvn test -Dtest=CucumberRunner

# portal accessibility + 功能 (20 scenes)
bash scripts/start-all.sh   # 先起服务
cd services/portal && pnpm exec playwright test --project=chromium
```

### 测试覆盖

| 服务 | 框架 | 场景数 |
|------|------|--------|
| ml-model | pytest-bdd | 9 |
| python-bff | pytest-bdd | 10 |
| java-market | Cucumber-JVM | 9 |
| portal | Playwright | 20 |
| **合计** | | **48 BDD/E2E** |

---

## 8. 常见问题

### Q1: `start-all.sh` 报端口已被占用

脚本会自动清理。如果清理不掉：

```bash
lsof -ti:8000 | xargs kill -9     # 把 8000 换成对应端口
bash scripts/start-all.sh          # 重启
```

### Q2: java-market 启动后 `/health` 返回 `ml-model unavailable`

java-market 默认配的是 `http://ml-model:8000`（Docker 内部地址）。本机直接跑时需要覆盖：

```bash
APP_ML_MODEL_URL=http://localhost:8000 \
  mvn spring-boot:run -Dspring-boot.run.arguments="--server.port=8080"
```

一键脚本已自动处理这个。

### Q3: portal 页面打开但 API 调不通（CORS / 502）

portal 不直接跨域调后端，而是通过 Next.js Route Handler 反向代理：

- `/api/bff/*` → `NEXT_PUBLIC_BFF_URL` (默认 `http://localhost:8001`)
- `/api/market/*` → `NEXT_PUBLIC_MARKET_URL` (默认 `http://localhost:8080`)

检查这两个环境变量是否正确，以及后端是否健康（`curl http://localhost:8001/health`）。

### Q4: npm install 极慢 / ECONNRESET

换淘宝镜像：

```bash
pnpm config set registry https://registry.npmmirror.com
npm config set registry https://registry.npmmirror.com
```

### Q5: Playwright 报 `does not support chromium on mac12`

Playwright 1.60+ 要求 macOS 13+。降级到 1.49.1：

```bash
cd services/portal
pnpm remove @playwright/test
pnpm add -D @playwright/test@1.49.1
pnpm exec playwright install chromium
```

### Q6: Dataset 加载失败 / row_count = 0

`HousePriceDataset.csv` 可能带 UTF-8 BOM。检查：

```bash
head -c 3 services/java-market/src/main/resources/data/HousePriceDataset.csv | xxd
# 如果开头是 ef bb bf (BOM)，用 Python 去掉:
python3 -c "
data = open('services/java-market/src/main/resources/data/HousePriceDataset.csv','rb').read()
open('services/java-market/src/main/resources/data/HousePriceDataset.csv','wb').write(data.lstrip(b'\xef\xbb\xbf'))
"
```

### Q7: ml-model 的 `artifacts/model.joblib` 不存在

```bash
bash scripts/train.sh
```

### Q8: Docker 方式部署（可选）

```bash
colima start
docker build -f services/ml-model/Dockerfile -t priceforcast/ml-model:latest .
docker run -d --name ml-model -p 8000:8000 priceforcast/ml-model:latest
```

> 容器只覆盖 ml-model。其余三个服务本机启动时要把 `APP_ML_MODEL_URL` 指向 `http://localhost:8000`（默认就是）。

---

## 9. 目录速查

```
priceforcast/
├── contracts/schemas/              # 唯一契约源 (JSON Schema)
├── docs/                           # 设计、测试计划、部署文档
├── scripts/
│   ├── start-all.sh                # 一键启动 4 个服务
│   ├── stop-all.sh                 # 一键停止
│   ├── health-check.sh             # 全链路健康检查
│   ├── train.sh                    # 训练 ml-model
│   └── verify-container.sh         # Docker 容器验证
├── services/
│   ├── ml-model/                   # FastAPI · 端口 8000
│   │   ├── app/                    # 训练 + 推理 + 三端点
│   │   ├── artifacts/              # model.joblib + metrics + schema
│   │   ├── tests/                  # UT / CT / IT / BDD
│   │   └── Dockerfile
│   ├── python-bff/                 # FastAPI · 端口 8001
│   │   ├── app/                    # submit / batch / compare / history
│   │   └── tests/steps/            # BDD step definitions
│   ├── java-market/                # Spring Boot · 端口 8080
│   │   ├── src/main/java/          # summary / segments / what-if / export / ops
│   │   └── src/test/               # JUnit + Cucumber-JVM
│   └── portal/                     # Next.js 16 · 端口 3000
│       ├── src/app/                # /estimator · /market · /api/* 代理
│       └── e2e/                    # Playwright E2E
└── .pids/                          # 启动时生成，stop 时清理
```