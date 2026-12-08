# ml-model（任务 1 · PyCharm 工程根）

FastAPI + scikit-learn 的房价回归模型 API。**独立 venv、独立 requirements、可单独打开与测试**。契约在仓库 `contracts/`，本服务不另写一份字段定义。

## 端点

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/predict` | 单条对象或对象数组；统一返回 `count` + `predictions[]`（含 `index`、`predicted_price`、`warnings`） |
| `GET` | `/model-info` | 7 个系数（标准化尺度 + 原始量纲）、截距、指标、训练样本数、评估口径、免责声明 |
| `GET` | `/health` | 模型是否加载、model/schema 版本、特征数 |
| `GET` | `/docs` | Swagger UI，内置 `single` / `batch` 两个可 Execute 的示例 |
| `GET` | `/openapi.json` | 运行时生成的 OpenAPI（`CT-ML-08` 会与 `contracts/openapi/ml-model.yaml` 比对） |

请求示例：

```json
{
  "square_footage": 1550,
  "bedrooms": 3,
  "bathrooms": 2,
  "year_built": 1997,
  "lot_size": 6800,
  "distance_to_city_center": 4.1,
  "school_rating": 7.6
}
```

响应示例（单条）：

```json
{
  "count": 1,
  "predictions": [{ "index": 0, "predicted_price": 248979.67, "warnings": [] }],
  "model_version": "1.0.0",
  "schema_version": "1.0.0",
  "request_id": "5c4b84e6-640b-4e9d-afec-8a8a263b2d86"
}
```

统一错误结构：`{"error": {"code": "...", "message": "...", "details": [{"field","message"}], "request_id": "..."}}`，
错误码 `VALIDATION_ERROR`(422) / `BATCH_TOO_LARGE`(413) / `MODEL_NOT_READY`(503) / `INTERNAL_ERROR`(500)。
响应头带 `X-Request-Id` 与 `X-Process-Time-Ms`（第 9.3 节约定 7 的计时埋点占位，暂不接监控系统）。

## 目录

```
app/
  config.py     环境变量（地址/端口/批量上限/版本/种子）
  contract.py   读 features.schema.json，启动时校验 Pydantic 字段/顺序/边界/类型
  data.py       utf-8-sig 读 CSV + 房源模板分组
  metrics.py    R² / RMSE / MAE + 双峰分档指标
  train.py      Pipeline(StandardScaler, Ridge) + GroupKFold(5) + 产物写入
  schemas.py    Pydantic 请求/响应（边界取自契约）
  model.py      产物加载、推理、外推 warning、model-info 组装
  main.py       FastAPI app、三端点、请求 ID 中间件、异常处理器
artifacts/      model.joblib / metrics.json / feature_schema.json（随镜像固化）
tests/          unit / contract / integration / steps（BDD）
```

## 常用命令

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m app.train                    # 重新训练并覆盖产物
.venv/bin/python -m pytest -q --cov=app         # 42 passed / 1 skipped / 97%
.venv/bin/python -m uvicorn app.main:app --port 8000
RUN_CONTAINER_TESTS=1 .venv/bin/python -m pytest -q tests/integration  # 需要 Docker daemon
```

## 建模口径（面试可能被追问）

- 50 行训练数据，第 31–50 行是前 20 行的扰动副本；随机 80/20 会数据泄漏，所以按模板分组做 `GroupKFold(5)` out-of-fold 评估，并把口径写进 `/model-info`。
- 量纲差异大（`lot_size`≈10³、`price`≈10⁵、`year_built`≈2000），必须 `StandardScaler`；共线性强，用 `Ridge` 而非裸 `LinearRegression`。
- 系数同时给标准化尺度与原始量纲两套；但因共线性与合成数据伪影，只能用于预测，不能作因果解读。
- 略超训练范围不拒绝，给 `warnings`；面积 / 距离 / 币种单位只是显式假设，数据集本身没标注。

## Dockerfile

`python:3.13-slim`、非 root (`appuser`)、`EXPOSE 8000`、`HEALTHCHECK` 打 `/health`；
模型产物与契约 schema 一起打进镜像，容器冷启动不依赖任何宿主机挂载。
**build context 为仓库根**：`docker build -f services/ml-model/Dockerfile -t priceforcast/ml-model:1.0.0 .`

`ARG PIP_INDEX_URL` 是构建时的可选注入点：不传则走 PyPI 官方源，内网/离线环境可传
`--build-arg PIP_INDEX_URL=<镜像站>`。仓库根 `.dockerignore` 把 `.venv`、测试、文档排除出
build context，避免把数百 MB 的虚拟环境发给 daemon。

## 受限网络下的容器验证（本机实操记录）

有些环境里 GitHub Releases 与 `registry-1.docker.io` 不通，但国内镜像源可达。此时容器验证
需要三处「不改交付代码」的本地适配：

```bash
# 1) Colima 从 GitHub 下载 VM 镜像失败时，先自行取得官方镜像（校验 sha512 后 gunzip 成 .raw），
#    再用命令行指定本地磁盘镜像，避免改 ~/.colima 的全局配置
colima start --disk-image /path/to/ubuntu-24.04-minimal-cloudimg-amd64-docker.raw --force-disk-image

# 2) Docker Hub 不可达时，先经可达的镜像站拉基础镜像并打回官方 tag；
#    docker build 默认不 --pull，会直接使用本地已有 tag，Dockerfile 不用改
docker pull docker.m.daocloud.io/library/python:3.13-slim
docker tag docker.m.daocloud.io/library/python:3.13-slim python:3.13-slim

# 3) 构建时把 pip 源指到可达的 PyPI 镜像站（脚本与 IT-ML-03b 都读这个环境变量）
export PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
bash scripts/verify-container.sh                      # 构建 + 冷启动 + /health + /predict + /model-info
RUN_CONTAINER_TESTS=1 .venv/bin/python -m pytest -q   # 把唯一的 skip 用例转为通过
```

`scripts/verify-container.sh` 用 18000 端口，避免与本机 uvicorn 的 8000 冲突；脚本结束时
自动删除临时容器。若测试框架的临时目录被沙箱钩子误报 `EEXIST`，追加
`--basetemp=/tmp/pf-pytest-basetemp` 即可绕过（与业务代码无关）。

**实测结果（2026-12-07）**：镜像 165 MB、非 root `appuser`(uid 999)、仅暴露 8000、
`HEALTHCHECK` 7 秒转 `healthy`；冷启动后三端点均 200，`/predict` 返回 248,979.67，
与本机进程模式一致；`RUN_CONTAINER_TESTS=1 pytest` 为 43 passed / 0 skipped。
容器验证还暴露并修复了 `config.py` 在镜像内 `parents[1]` 越界导致启动即退出的问题。
