# priceforcast

按 `docs/business_require.md` 实现的面试任务：任务 1 房价预测模型 API，任务 2 统一 Next.js 门户（Python / Java 双后端）。

> **当前进度：阶段 1 已完成（2026-12-07）** —— 唯一契约源、任务 1 模型服务、Dockerfile、自动化测试与 Swagger 现场演示链路。
> 阶段 2 = `python-bff` + 房产价值估算器；阶段 3 = `java-market` + 市场分析 + 门户；阶段 4 = E2E / A11Y / CI 全链路。
> 开工前设计见 `docs/project_design.md`（第 9、10 章是性能与高可用**预案，本次不实现**），测试计划见 `docs/test_plan.md`。

---

## 1. 阶段 1 交付清单

| 路径 | 内容 |
| --- | --- |
| `contracts/schemas/features.schema.json` | 7 个特征的名称、顺序、类型、硬边界、训练范围、单位假设（唯一契约源） |
| `contracts/schemas/api.schema.json` | 三端点的请求 / 响应 / 统一错误结构 |
| `contracts/openapi/ml-model.yaml` | OpenAPI 3.1 描述与现场演示示例 |
| `contracts/README.md` | 契约改动的规矩、9.3 节 10 条约定的落地情况 |
| `services/ml-model/app/` | FastAPI 服务：训练、推理、契约同源校验、三端点、中间件、异常处理 |
| `services/ml-model/artifacts/` | `model.joblib` / `metrics.json` / `feature_schema.json`（随镜像固化） |
| `services/ml-model/Dockerfile` | Python 3.13-slim、非 root、只暴露 8000、HEALTHCHECK |
| `services/ml-model/tests/` | UT / CT / IT / BDD 四层用例 |
| `tests/features/ml_prediction.feature` | 跨服务共享的 Gherkin Feature 1 |
| `infra/docker-compose.yml` | 编排 `ml-model` |
| `scripts/` | 训练、健康检查、真实容器验证脚本 |
| `.github/workflows/ci.yml` | 阶段 1 的 CI job |

## 2. 服务与端口

| 服务 | 端口 | 形态 | 状态 |
| --- | --- | --- | --- |
| `ml-model` | 8000 | Docker 容器（也可本机 uvicorn） | **已实现** |
| `python-bff` | 8001 | 本机进程 uvicorn | 阶段 2 |
| `java-market` | 8080 | 本机进程 Spring Boot 3.4.4 / JDK 21 | 阶段 3 |
| `portal` | 3000 | 本机进程 Next.js 16 App Router | 阶段 3 |

SQLite（历史）与 Caffeine（缓存）随进程、不占端口，故当前部署数量仍为 1（最终 4）。

## 3. 快速开始（本机，无外网依赖）

```bash
# 1) 建独立 venv、装依赖、训练并生成三份产物
bash scripts/train.sh

# 2) 跑全部测试（单元 / 契约 / 集成 / BDD）
cd services/ml-model && .venv/bin/python -m pytest -q --cov=app

# 3) 启动服务
.venv/bin/python -m uvicorn app.main:app --port 8000

# 4) 另开终端做健康检查
cd /Users/mac/projects/priceforcast && bash scripts/health-check.sh
```

容器方式（Docker daemon 需先就绪，本机用 `colima start`）：

```bash
colima start
# 方式 A：compose 可用时（本机 `docker compose` 插件链接失效，但独立的 `docker-compose` 可用）
docker compose -f infra/docker-compose.yml up -d --build ml-model   # 或 docker-compose -f ...
# 方式 B：不用 compose，等价两条命令
docker build -f services/ml-model/Dockerfile -t priceforcast/ml-model:1.0.0 .
docker run -d --name priceforcast-ml-model -p 8000:8000 --restart unless-stopped priceforcast/ml-model:1.0.0
bash scripts/health-check.sh
bash scripts/verify-container.sh   # 真实构建 + 冷启动 + /health + /predict 全链路验证
```

> Dockerfile 的 **build context 必须是仓库根**（要 COPY `contracts/` 与 `services/ml-model/`），
> 所以使用 `docker build -f services/ml-model/Dockerfile -t <tag> .`，不要以 `services/ml-model` 为 context。
>
> **本机容器验证状态（2026-12-07，已闭环）**：Colima 0.10.3 + Docker 29.5.2 / Ubuntu 24.04 下，
> `bash scripts/verify-container.sh` 与 `RUN_CONTAINER_TESTS=1 pytest` 均已实测通过。
> 镜像 `priceforcast/ml-model:verify` 165 MB，容器以非 root `appuser`(uid 999) 运行，仅暴露 8000，
> `HEALTHCHECK` 7 秒转 `healthy`；冷启动后 `/health`、`/predict`（248,979.67，与本机一致）、
> `/model-info`（50 样本 / 7 特征）全部 200，且不依赖任何宿主机挂载。
> 全量测试 **43 passed / 0 skipped**，此前唯一的 skip 用例（`IT-ML-03b` 真实容器构建）已转绿。
>
> 受限网络适配（复现步骤见 `services/ml-model/README.md`）：本机 GitHub Releases 与 Docker Hub 直连不通，
> 故 VM 磁盘镜像走 `colima start --disk-image <本地 .raw> --force-disk-image`，
> 基础镜像经 `docker.m.daocloud.io/library/python:3.13-slim` 拉取后打回官方 tag，
> 构建时用 `PIP_INDEX_URL` 指定可达的 PyPI 源。三者都只改本机环境 / 构建参数，不改交付代码。
>
> 验证中发现并修复一处真实缺陷：`app/config.py` 原用 `SERVICE_ROOT.parents[1]` 推仓库根，
> 容器内只有 `/app/app` 两层，触发 `IndexError` 使 uvicorn 启动即退出；现按父目录层数安全回退。
> 同时去掉 `verify-container.sh` 的 `--rm`，容器异常退出时也能读到日志。

## 4. Swagger 现场演示（面试可直接照做）

1. 打开 `http://localhost:8000/docs`。
2. `POST /predict` → **Try it out** → Examples 下拉选 `single`（取自 `TestDataForPrediction.csv` 第 1 行）→ **Execute** → 200，约 24.9 万。
3. 同一端点改选 `batch` → Execute → 返回 2 条；第 2 条带 `year_built` / `school_rating` 两条外推 warning，展示「不硬拒但提示」。
4. `GET /model-info` → Execute → 7 个系数、截距、R² / RMSE / MAE、训练样本数 50、评估口径与系数免责声明。
5. `GET /health` → Execute → 模型已加载与 schema 版本。

批量 10 行可直接把 `docs/TestDataForPrediction.csv` 转成 JSON 数组提交；字段顺序必须按下表。

## 5. 契约要点

7 个字段（顺序固定）：`square_footage`、`bedrooms`、`bathrooms`、`year_built`、`lot_size`、`distance_to_city_center`、`school_rating`。`id` / `price` 是训练专用列，**不得**进请求体；输出叫 `predicted_price`。

校验分两层：

- 违反硬边界（缺字段、类型错、NaN、`bathrooms=1.7`、`lot_size=-1`、数组为空、批量超过 `ML_MAX_BATCH_SIZE`）→ 结构化 `error` 响应（422 / 413）。
- 仅超出训练集范围（如 `year_built=2013`、`school_rating=9.2`、`distance=2.0`）→ **放行**，在 `warnings` 中标明外推，不硬拒。

改契约必须同一次提交更新 schema、OpenAPI、Python 模型与三侧 DTO，否则 `CT-SCHEMA-01` 或启动断言会失败。

## 6. 测试与覆盖

```
42 passed, 1 skipped, 行覆盖 97%
```

- `UT-ML-01~12`：BOM 处理、分组防泄漏、可复现性、分档指标、产物写入、异常 CSV。
- `CT-ML-01~08` + `CT-SCHEMA-01`：单条 / 批量 / 一致性 / 非法入参 / 外推 / model-info / health / OpenAPI 漂移 / 契约同源。
- `IT-ML-01~04`：训练行 round-trip（±20% 宽松合理性断言，非精度断言）、产物版本一致、Dockerfile 非 root 与冷启动不依赖挂载。
- `BDD-ML-01~05`：`tests/features/ml_prediction.feature` 的 5 个 Gherkin 场景。
- 唯一跳过项 `IT-ML-03b` 是真实容器构建，由 `scripts/verify-container.sh` 或 `RUN_CONTAINER_TESTS=1 pytest` 触发（需要 Docker daemon）。

本机实测：分组 `GroupKFold(5)` out-of-fold 指标 **R² 0.9831 / RMSE 10325.60 / MAE 8542.78**。

## 7. 环境变量（约定 3：全部外置）

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `ML_ARTIFACTS_DIR` | `services/ml-model/artifacts` | 模型产物目录（容器内 `/app/artifacts`） |
| `ML_CONTRACTS_DIR` | 仓库 `contracts` | 契约目录（容器内 `/app/contracts`） |
| `ML_DATASET_PATH` | `docs/HousePriceDataset.csv` | 训练输入（仅训练时需要） |
| `ML_MAX_BATCH_SIZE` | `1000` | 批量上限，超出返回 413 |
| `ML_MODEL_VERSION` / `ML_SCHEMA_VERSION` | `1.0.0` | 产物版本；schema 版本不一致时启动失败 |
| `ML_MODEL_URL` | `http://localhost:8000` | 供阶段 2 / 3 的后端调用 |
| `ML_RANDOM_SEED` | `42` | 可复现性 |

## 8. 已知边界（如实说明，不夸大）

- 训练集只有 50 行、预测集 10 行且**无 `price`**，不能用来断言准确率；两文件带 UTF-8 BOM。
- 面积 / 地块 / 距离 / 币种单位数据集未标注，OpenAPI 与表单标签里写明的是**显式假设**。
- 特征强共线性、目标列双峰、31–50 行是前 20 行的扰动副本；因此按「房源模板」分组交叉验证，并在 `model-info` 注明系数不可作因果解读。
- 当前是单机单实例，**没有高可用**；负载均衡、PostgreSQL / Redis、探针分级、监控告警是 `project_design.md` 第 10 章的未来阶段，本次不实现。

## 9. 下一步

阶段 2：先写 `CT-PY-*` / `UT-PY-*` / `BDD-EST-*` 失败用例，再实现 `python-bff` 与估算器页面（表单、校验、历史、对比、批量），复用本阶段契约与 `ml-model` 容器。
