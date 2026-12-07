# contracts/ — 唯一契约源

> 阶段 1 状态：**已落地，作为任务 1 模型服务的权威接口定义**。
> 依据：`docs/business_require.md` 任务 1、`docs/project_design.md` 4.1 / 8.4 / 9.3、`docs/test_plan.md` 第 2 节夹具。

## 1. 文件职责

| 文件 | 作用 | 消费方 |
| --- | --- | --- |
| `schemas/features.schema.json` | 7 个特征的**名称、顺序、类型、硬边界、训练范围、单位假设**；`id`/`price` 明确排除 | Python（启动校验 + Pydantic 同源断言）、后续 Java / TypeScript |
| `schemas/api.schema.json` | `/predict`、`/model-info`、`/health` 的请求 / 响应 / 统一错误结构 | 契约测试（jsonschema 校验）、后续生成三侧 DTO |
| `openapi/ml-model.yaml` | OpenAPI 3.1 接口描述，含可直接粘贴进 Swagger 的单条 / 批量示例 | `CT-ML-08` 漂移检测、后续 Java / TS 客户端生成 |

**单一来源的落地方式**：`services/ml-model/app/contract.py` 在进程启动时读取 `features.schema.json`，得到 `FEATURE_ORDER`、`TRAINING_RANGES`、硬边界与单位说明；`schemas.py` 的 Pydantic 模型在启动时与它做字段集合 / 顺序断言，不一致直接启动失败。`CT-SCHEMA-01` 再用 jsonschema 校验真实请求与响应，防止「文档写了、代码没跟」。

## 2. 特征契约（实测值，勿凭印象修改）

| 顺序 | 字段 | 类型 | 训练范围 | 硬边界 | 单位假设 |
| --- | --- | --- | --- | --- | --- |
| 1 | `square_footage` | integer | 980–2400 | 1–100000 | sqft（数据集未标注） |
| 2 | `bedrooms` | integer | 2–4 | 1–20 | 间 |
| 3 | `bathrooms` | number | 1–3（半档） | 0.5 步长，0.5–20 | 间 |
| 4 | `year_built` | integer | 1978–2012 | 1800–2100 | 年 |
| 5 | `lot_size` | integer | 4400–10500 | 1–1000000 | sqft（数据集未标注） |
| 6 | `distance_to_city_center` | number | 2.1–8.2 | 0–1000 | km（数据集未标注） |
| 7 | `school_rating` | number | 6.5–9.1 | 0–10 | 0–10 评分（推测） |

- 训练文件 B:H 与预测文件 A:G 同名同序，无需字段映射。
- `id` / `price` 是训练专用列，**不得**进入请求体；输出命名为 `predicted_price`，与真实成交价区分。
- **校验分两层**：违反硬边界（缺字段、类型错、NaN、`bathrooms=1.7`、`lot_size=-1`）→ 422；仅超出 `x-training-range`（如 `year_built=2013`、`school_rating=9.2`、`distance=2.0`）→ 放行并在 `warnings` 标注外推，不硬拒。

## 3. 第 9.3 节的 10 条零成本约定（阶段 1 已兑现的部分）

| # | 约定 | 阶段 1 落地 |
| --- | --- | --- |
| 1 | 契约先占位 `request_id`、`model_version`、`schema_version`、`count`、`warnings`、`limit`/`cursor`、统一 error | 前五个已启用；`limit`/`cursor` 保留在 schema 说明中，历史分页属阶段 2 |
| 2 | 下游调用只走 `clients/` | ml-model 无下游；阶段 2 的 python-bff / java-market 遵守 |
| 3 | 地址、端口、超时、批量上限、TTL 全环境变量化 | `ML_MAX_BATCH_SIZE`、`ML_ARTIFACTS_DIR`、`ML_MODEL_URL` 等已外置 |
| 4 | 健康检查三级语义 | 当前仅 `/health`；文档已写明三级语义，避免未来把「活着」当「可用」 |
| 5 | 服务无状态 | ml-model 完全无状态，模型产物只读、随镜像固化 → 可直接多副本 |
| 6 | 模型产物版本化并绑定 schema 校验 | `artifacts/` 三件套带版本号，启动校验特征顺序 |
| 7 | 请求 ID 贯穿 + 计时埋点占位 | `X-Request-Id` 中间件已实现；指标 / 追踪接口留待阶段 B |
| 8 | 写操作幂等键 | ml-model 无写操作；阶段 2 历史写入遵守 |
| 9 | 前端不直连后端端口 | 阶段 3 门户遵守 |
| 10 | 错误码统一可机读 | `ErrorResponse.code` 枚举已定义，异常处理器统一转换 |

## 4. 改契约的规矩

新增 / 修改字段时，必须**同一次提交**更新：① 本目录两个 schema + OpenAPI；② Python `schemas.py` 与同源断言；③ `CT-*` 契约测试与夹具；④ 后续阶段还要同步 Java DTO、TypeScript 类型。否则 `CT-SCHEMA-01` 或启动断言会失败——这正是「先占位、后启用」要避免的三侧返工。

## 5. 不在本目录范围

- `python-bff` / `java-market` 的 OpenAPI 属阶段 2 / 3，届时在 `openapi/` 下各加一份，结构保持一致。
- 性能与高可用预案见 `docs/project_design.md` 第 9、10 章，**本次不实现**。
