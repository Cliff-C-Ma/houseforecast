# priceforcast 全功能自动化测试计划（细化版 · 待确认）

> 状态：**计划已确认；阶段 1 用例已按 TDD 落地并全部转绿**（本机 42 passed / 1 skipped，行覆盖 97%）。
> 2026-12-07 补齐真实容器验证后，`RUN_CONTAINER_TESTS=1 pytest` 为 **43 passed / 0 skipped**：
> `IT-ML-03b`（真实镜像构建 + 容器 `/health` + `/predict`）已由 skip 转为通过。阶段 2 / 3 的用例仍按本计划推进。
> 依据：`docs/my_require.txt` 第 7、9 条，`docs/business_require.md` 全部条目，`docs/project_design.md` 第 7 节，以及 `docs/HousePriceDataset.csv` / `docs/TestDataForPrediction.csv` 的实测结果。
> 目标：**需求文档里的每一条能力，都至少有一条自动化用例可追溯**；开发时先写失败用例（Red），再写实现（Green），最后重构。

---

## 1. 分层与编号约定

| 前缀 | 层 | 执行环境 | 主要工具 |
| --- | --- | --- | --- |
| `UT-` | 单元 | 无外部依赖，纯进程内 | pytest / JUnit 5 + Mockito / Vitest + RTL |
| `CT-` | 契约 | 只校验请求/响应与 schema | schemathesis / JSON Schema / OpenAPI 生成类型 |
| `IT-` | 集成 | 真实服务 + 测试替身 | FastAPI TestClient / MockMvc + WireMock / respx / MSW / Docker |
| `BDD-` | 行为验收 | Gherkin 场景驱动 | pytest-bdd / Cucumber-JVM / playwright-bdd |
| `E2E-` | 端到端 | **四个真实服务全启动** | Playwright |
| `A11Y-` | 无障碍 | 真实页面 | axe-core / 键盘操作断言 |
| `OPS-` | 启停与演示链路 | 真实四服务 | 脚本 + 健康检查 + Playwright |
| `CI-` | 流水线门禁 | GitHub Actions | 覆盖率与追踪矩阵校验 |

服务代号：`ML` = ml-model:8000，`PY` = python-bff:8001，`JV` = java-market:8080，`WEB` = portal:3000，`EST` = 估算器页面，`MKT` = 市场分析页面。

---

## 2. 固定测试夹具（全部来自实测数据）

| 夹具 | 内容 | 用途 |
| --- | --- | --- |
| `F-TRAIN` | `HousePriceDataset.csv`：50 行 × 9 列，含 `id`、`price`，UTF-8 BOM | 训练、聚合基准、round-trip |
| `F-PREDICT` | `TestDataForPrediction.csv`：10 行 × 7 列，无标签，UTF-8 BOM | 单条/批量预测、历史种子、对比集、what-if 基线 |
| `F-FIELDS` | `square_footage, bedrooms, bathrooms, year_built, lot_size, distance_to_city_center, school_rating`（顺序固定） | 跨语言唯一契约；`id` / `price` 不得进请求体 |
| `F-RANGE` | sqft 980–2400；bedrooms {2,3,4}；bathrooms {1,1.5,2,2.5,3}；year 1978–2012；lot 4400–10500；distance 2.1–8.2；rating 6.5–9.1 | 校验边界与非法值用例 |
| `F-ROW1` | `1550, 3, 2, 1997, 6800, 4.1, 7.6` | 单条预测标准输入；近邻量级 23–25 万 |
| `F-ROW6` | `2300, 4, 3, 2013, 10300, 8.0, 9.2` | 边界外推（`year_built=2013` > 2012、`school_rating=9.2` > 9.1 两处），期望放行 + warning |
| `F-ROW8` | `1020, 2, 1, 1979, 4400, 2.0, 6.5` | 低位样本；近邻量级 16–17 万；`distance=2.0` < 训练下界 2.1，触发第三处外推 |
| `F-AGG` | 均价 264600、中位 245000、极值 160000 / 410000、样本数 50 | Java 聚合统计基准断言 |
| `F-DUP` | 训练第 31–50 行 ≈ 第 1–20 行加扰动 | 分组划分防泄漏用例 |
| `F-BOM` | 两文件首字节 `\ufeff` | BOM 解析用例（Python `utf-8-sig`、Java BOM 处理） |

说明：测试集无 `price`，**不能**用来断言预测准确率；近邻量级只作数量级合理性检查，公差需放宽并在用例里注明「非精度断言」。

> 事实更正（阶段 1 实测）：训练集 `distance_to_city_center` 上界是 8.2，所以 `F-ROW6` 的 8.0 **不**构成外推。三处边界外推分布在两行：`F-ROW6` 两处（year_built、school_rating）、`F-ROW8` 一处（distance）。`CT-ML-05` 断言第 6 行的 2 条 warning，`CT-ML-05b` 断言第 8 行的 distance warning。

---

## 3. 具体用例清单

### A. 任务 1 · 房价预测模型 API（ML）

| 编号 | 类型 | 用例 | 检查点 |
| --- | --- | --- | --- |
| UT-ML-01 | 单元 | 读取 `F-TRAIN` | 正确跳过 BOM，X 形状 (50,7)，`id`/`price` 不在特征内 |
| UT-ML-02 | 单元 | Pipeline 结构 | 含 StandardScaler；系数 7 项 + 截距；顺序与 `F-FIELDS` 一致 |
| UT-ML-03 | 单元 | 可复现性 | 固定种子两次训练，系数与指标逐值相等 |
| UT-ML-04 | 单元 | 交叉验证指标 | KFold(5)/LOOCV 产出 r2 / rmse / mae，并带评估口径字段 |
| UT-ML-05 | 单元 | 防数据泄漏 | `F-DUP` 的同模板记录不同时出现在训练折与验证折 |
| UT-ML-06 | 单元 | 分档指标 | 低/高价位段分别给出指标（目标列双峰） |
| CT-ML-01 | 契约 | `POST /predict` 单条 | `F-ROW1` → 200，含 `predicted_price`（建议命名）与模型版本，无 `id`/`price` |
| CT-ML-02 | 契约 | `POST /predict` 批量 | `F-PREDICT` 10 行 → 10 条，索引与输入顺序一一对应 |
| CT-ML-03 | 契约 | 单条与批量一致性 | 同一行在两种调用下数值相等 |
| CT-ML-04 | 契约 | 非法入参 | 缺字段 / 类型错 / NaN / `bathrooms=1.7` / `lot_size=-1` → 422 且定位到字段 |
| CT-ML-05 | 契约 | 边界外推 | `F-ROW6` → 200 + `warning`，不硬拒 |
| CT-ML-06 | 契约 | `GET /model-info` | coefficients 7 项含名称与顺序、intercept、metrics、训练样本数 50、评估口径、系数 disclaimer |
| CT-ML-07 | 契约 | `GET /health` | 200 且含模型已加载 / schema 版本标识 |
| CT-ML-08 | 契约 | OpenAPI 3.1 | 三端点均有 schema 与示例，示例值取自 `F-ROW1`；`/docs` 可直接 Execute |
| IT-ML-01 | 集成 | 真实模型 round-trip | 训练行预测值落在真实 `price` 的宽松公差内（如 ±20%），注明为合理性而非精度断言 |
| IT-ML-02 | 集成 | 产物一致性 | `model.joblib`、`metrics.json`、`feature_schema.json` 版本与字段顺序一致 |
| IT-ML-03 | 集成 | 容器构建 | Dockerfile 构建成功、非 root、只暴露 8000、`/health` 与 `/docs` 可访问 |
| IT-ML-04 | 集成 | 冷启动 | 容器从零启动后首个 `/predict` 不依赖外部数据挂载 |
| BDD-ML-01~05 | BDD | 见第 4 节 Feature 1 | 单条、批量、外推、非法入参、model-info |

### B. 门户外壳与技术要求（WEB）

| 编号 | 类型 | 用例 | 检查点 |
| --- | --- | --- | --- |
| UT-WEB-01 | 单元 | `usePrediction` | idle / loading / success / error 四态转换正确 |
| UT-WEB-02 | 单元 | `useMarketFilters` | 组合筛选生成正确查询串，空筛选返回全量 |
| UT-WEB-03 | 单元 | `useHistory` | 增、查、删与持久化；刷新后可恢复 |
| UT-WEB-04 | 单元 | `useExport` | CSV / PDF 请求参数与当前筛选排序一致 |
| UT-WEB-05 | 单元 | 共享导航 | 应用间切换时当前项正确高亮，链接可由键盘聚焦 |
| UT-WEB-06 | 单元 | 设计系统组件 | 两个应用复用同一 `components/ui`，token 一致（快照/样式断言） |
| UT-WEB-07 | 单元 | 表单错误提示 | 逐字段错误带 `aria-describedby` / `role=alert` |
| UT-WEB-08 | 单元 | 图表与表格 | 同一份数据渲染出的数值一致 |
| IT-WEB-01 | 集成 | RSC 初始加载 | 首屏 HTML 已含模型字段与聚合统计，不依赖 `useEffect` 二次拉取 |
| IT-WEB-02 | 集成 | 布局级状态 | 模拟延迟 → `loading.tsx`；模拟失败 → `error.tsx` 且可恢复重试 |
| IT-WEB-03 | 集成 | App Router 路由 | `/`、`/estimator`、`/market` 及各子路由正确渲染；未知路由走 not-found |
| IT-WEB-04 | 集成 | 数据获取与错误映射 | 后端 500 / 超时 → 统一结构化错误，不出现未捕获异常 |
| IT-WEB-05 | 集成 | 服务端/客户端边界 | 页面根组件不含 `use client`，交互叶组件才含 |
| E2E-WEB-01 | E2E | 跨应用导航 | 首页 → 估算器 → 市场分析 → 返回，共享布局不整页重载 |
| E2E-WEB-02 | E2E | 响应式 | 375 / 768 / 1440 三种视口下导航、表单、表格均可用 |
| E2E-WEB-03 | E2E | 页面过渡 | 应用切换期间无白屏闪烁，加载态可见 |
| A11Y-01 | A11Y | axe 扫描 | 所有页面无 critical / serious 违规 |
| A11Y-02 | A11Y | 键盘可达 | 表单、筛选、排序、导出全键盘可完成，焦点顺序正确、对比度达标 |

### C. 应用 1 · 房产价值估算器（EST / PY）

| 编号 | 类型 | 用例 | 检查点 |
| --- | --- | --- | --- |
| UT-PY-01 | 单元 | Pydantic 请求模型 | 7 字段、范围取自 `F-RANGE`、bathrooms 枚举、拒绝 `id`/`price` |
| UT-PY-02 | 单元 | 提交处理 | 转发前剔除无关字段，保留原始字段顺序 |
| UT-PY-03 | 单元 | 历史存储 | SQLite 写入/读取、按时间倒序、删除生效 |
| UT-PY-04 | 单元 | 对比聚合 | 多处房产结果按字段对齐，缺失字段不抛异常 |
| UT-PY-05 | 单元 | 错误映射 | 模型 422 / 500 / 超时 → 稳定的错误对象与提示文案 |
| CT-PY-01 | 契约 | BFF ↔ ML 契约 | 与 `contracts/schemas` 同源，字段/范围/顺序一致 |
| IT-PY-01 | 集成 | 表单提交链路 | 前端 → PY → mock ML → 返回结构；不含 `id`/`price` |
| IT-PY-02 | 集成 | 模型故障 | ML 超时 / 500 → PY 返回结构化错误，前端呈现错误态 |
| IT-PY-03 | 集成 | 历史持久化 | 提交后刷新页面，历史仍在且顺序正确 |
| E2E-EST-01 | E2E | 全字段表单 | `F-FIELDS` 7 个字段全部可见可填，提交后表格与图表同时显示结果 |
| E2E-EST-02 | E2E | 单条预测演示 | 用 `F-ROW1` → 结果落在 23–25 万量级（宽松数量级断言） |
| E2E-EST-03 | E2E | 客户端校验 | 缺字段 / 越界 / 非数值 → 不发起请求，逐字段显示错误提示 |
| E2E-EST-04 | E2E | 历史记录 | 提交后历史新增一条，可查看、可删除 |
| E2E-EST-05 | E2E | 并排对比 | 选 2–3 处房产 → 列对齐、数值可比、可排序 |
| E2E-EST-06 | E2E | 批量估算 | 导入 `F-PREDICT` 10 行 → 10 条结果且顺序保持 |
| BDD-EST-01~04 | BDD | 见第 4 节 Feature 2 | 提交双展示、校验拦截、历史、对比 |

### D. 应用 2 · 房产市场分析（MKT / JV）

| 编号 | 类型 | 用例 | 检查点 |
| --- | --- | --- | --- |
| UT-JV-01 | 单元 | CSV 解析 | BOM 正确处理，50 行、字段名正确、`price` 可转数值 |
| UT-JV-02 | 单元 | 聚合计算 | 总量/均价/中位/极值/每平方英尺单价与 `F-AGG` 一致 |
| UT-JV-03 | 单元 | 分组统计 | 按 bedrooms/bathrooms/年代/评分分档/距离分段，返回均值且**必带 `count`** |
| UT-JV-04 | 单元 | 缓存 | 同筛选键第二次命中；不同键不命中；what-if 不写缓存 |
| UT-JV-05 | 单元 | 导出 | CSV 内容与当前筛选/排序结果逐行一致；PDF 非空且中文正常 |
| UT-JV-06 | 单元 | 表格排序筛选 | 多字段排序与组合筛选结果正确 |
| UT-JV-07 | 单元 | 异常映射 | ML 不可用 → 结构化错误 + 明确 HTTP 状态 |
| CT-JV-01 | 契约 | REST 端点 | `/summary`、`/segments`、`/what-if`、`/export` 的 OpenAPI 与前端类型一致 |
| IT-JV-01 | 集成 | MockMvc 端点 | 四个端点状态码与响应 schema 通过 |
| IT-JV-02 | 集成 | WireMock 调模型 | what-if 发给 ML `/predict` 的请求体字段、顺序与 `F-FIELDS` 一致 |
| IT-JV-03 | 集成 | 缓存命中 | Caffeine 命中计数/日志断言，筛选变化后失效 |
| IT-JV-04 | 集成 | 聚合基准 | 全量 50 行断言均价 264600、中位 245000、样本数 50 |
| IT-JV-05 | 集成 | 无标签数据 | 测试集 10 行不参与真实价格聚合；若展示，标注 `predicted_price` |
| E2E-MKT-01 | E2E | 仪表板 | 图表、关键指标、数据表格同时加载 |
| E2E-MKT-02 | E2E | 筛选联动 | 选 `bedrooms=3` → 表格/图表/统计/导出同步变化并显示样本量 |
| E2E-MKT-03 | E2E | what-if | 基线 `F-ROW1` + 100 sqft → Δprice 有变化且与模型响应一致 |
| E2E-MKT-04 | E2E | 外推提示 | 用 `F-ROW6` → 显示 warning，不报错、不崩溃 |
| E2E-MKT-05 | E2E | 排序筛选表格 | 列排序 + 组合筛选在响应式视口下可用 |
| E2E-MKT-06 | E2E | 导出 | CSV 与 PDF 导出内容与当前筛选结果一致，可打开 |
| BDD-MKT-01~05 | BDD | 见第 4 节 Feature 3 | 聚合基准、筛选、what-if、导出、缓存 |

### E. 交付物、启停与演示链路（OPS / CI）

| 编号 | 类型 | 用例 | 检查点 |
| --- | --- | --- | --- |
| IT-OPS-01 | 集成 | `start-all.sh` | 按 colima → ML → PY → JV → WEB 顺序，每步 health 通过才继续，打印 4 个地址 |
| IT-OPS-02 | 集成 | daemon 未启动 | Colima 未运行时给出明确报错而非静默失败 |
| IT-OPS-03 | 集成 | `stop-all.sh` | 反向停止，无残留进程/容器 |
| IT-OPS-04 | 集成 | 单服务重启 | 只重启单个服务，其余服务不受影响 |
| OPS-01 | E2E | 面试演示全链路 | 从零启动 → 门户 → 一次估值 → 一次 what-if → 一次导出，全程无手工改代码 |
| OPS-02 | E2E | Swagger 现场演示 | 打开 `/docs`，用内置示例直接 Execute 得到 200 |
| CI-01 | CI | 流水线 | Python 3.13 / JDK 21 / Node 22 三个 job + 集成 + E2E 全绿 |
| CI-02 | CI | 覆盖率门禁 | 各服务覆盖率达阈值（建议行覆盖 ≥80%，核心模型/聚合逻辑 ≥90%） |
| CI-03 | CI | 追踪矩阵门禁 | 脚本校验需求每条至少映射 1 条自动化用例，缺失则失败 |

---

## 4. Gherkin 特性文件草案（可直接落地）

> 放在 `tests/features/`；Python 侧用 pytest-bdd、Java 侧用 Cucumber-JVM、门户 E2E 用 playwright-bdd 或等价 step 实现。文件名与步骤措辞为草案，确认后可微调，但**场景与断言点不删减**。

```gherkin
# tests/features/ml_prediction.feature
Feature: 模型服务预测契约
  Background:
    Given 模型服务在 "http://localhost:8000" 健康且已加载 model.joblib

  Scenario: 用测试集第一行做单条预测
    When 以特征 "1550, 3, 2, 1997, 6800, 4.1, 7.6" 调用 POST /predict
    Then 响应状态为 200
    And 返回 1 条预测且 "predicted_price" 为非负数
    And 响应中不含字段 "id" 与 "price"

  Scenario Outline: 批量预测保持输入顺序
    When 用 TestDataForPrediction.csv 的前 <rows> 行调用 POST /predict
    Then 返回 <rows> 条预测且索引与输入顺序一一对应
    Examples:
      | rows |
      | 1    |
      | 10   |

  Scenario: 边界外推放行并给出告警
    When 以 "2300, 4, 3, 2013, 10300, 8.0, 9.2" 调用 POST /predict
    Then 响应状态为 200
    And 响应包含说明超出训练范围的 warning

  Scenario Outline: 非法入参被拒绝并定位字段
    When 提交 <case> 的请求
    Then 响应状态为 422 且错误信息包含 <field>
    Examples:
      | case                   | field            |
      | 缺少 square_footage    | square_footage   |
      | bedrooms 为 "three"    | bedrooms         |
      | bathrooms 为 1.7       | bathrooms        |
      | lot_size 为 -1         | lot_size         |

  Scenario: 模型系数与性能指标可查
    When 调用 GET /model-info
    Then coefficients 含 7 项且顺序与 feature_schema 一致
    And metrics 含 r2、rmse、mae 与评估口径
    And 训练样本数为 50
```

```gherkin
# tests/features/estimator.feature
Feature: 房产价值估算器业务流
  Scenario: 全字段表单提交后表格与图表同时展示
    Given 打开 /estimator 且模型服务健康
    When 填完 7 个模型字段并提交
    Then 页面同时出现结果表格与可视化图表
    And 两处显示的预测价一致

  Scenario: 客户端校验拦截非法输入
    Given 打开 /estimator
    When 把 "square_footage" 留空后提交
    Then 不发起预测请求
    And 该字段下方出现明确的错误提示

  Scenario: 估算结果进入历史并可用于对比
    Given 已完成一次估算
    When 打开历史记录
    Then 新增一条记录且刷新后仍存在
    When 选中该记录与另一处房产加入对比
    Then 对比视图按字段并排列出两处房产与预测价

  Scenario: 批量估算十套房产
    When 导入 TestDataForPrediction.csv 的 10 行
    Then 得到 10 条结果且顺序与文件一致
```

```gherkin
# tests/features/market_analysis.feature
Feature: 房产市场分析业务流
  Scenario: 聚合统计与数据集基准一致
    Given Java 后端已加载 HousePriceDataset.csv
    When 调用 GET /api/market/summary
    Then 样本数为 50、均价为 264600、中位数为 245000
    And 每个分组结果都带有 count 字段

  Scenario: 筛选联动且提示样本量
    Given 打开 /market
    When 选择 "bedrooms = 3" 筛选
    Then 表格、图表、统计卡片与导出内容同步更新
    And 页面显示该分段的样本数量

  Scenario: what-if 分析反映特征扰动
    Given 基线为 "1550, 3, 2, 1997, 6800, 4.1, 7.6"
    When 把 square_footage 增加 100 后运行 what-if
    Then 返回 Δprice 且数值与模型 /predict 响应一致

  Scenario: 外推输入显示告警而非报错
    When 用 "2300, 4, 3, 2013, 10300, 8.0, 9.2" 运行 what-if
    Then 页面显示外推 warning 且结果仍可展示

  Scenario: 导出与当前筛选结果一致
    When 在 "bedrooms = 3" 下分别导出 CSV 与 PDF
    Then 两份内容行数与表格一致
    And CSV 字段顺序与 contracts/schemas 一致
```

```gherkin
# tests/features/failure_and_ops.feature
Feature: 故障状态与演示就绪
  Scenario: 模型容器不可用时两个应用都给出错误状态
    Given 停止 ml-model 容器
    When 分别打开 /estimator 与 /market
    Then 两页都在布局级显示错误状态
    And 控制台没有未捕获异常

  Scenario: 启动后四个服务全部健康
    When 执行 scripts/start-all.sh
    Then :8000 /health、:8001 /health、:8080 /health、:3000 均返回可用
    And 终端打印四个可访问地址
```

```gherkin
# tests/features/accessibility.feature
Feature: 可访问性
  Scenario: 关键页面无严重无障碍违规
    When 对 /、/estimator、/market 运行 axe 扫描
    Then 不存在 critical 或 serious 级别违规

  Scenario: 键盘可完成核心操作
    When 仅使用键盘完成填表、提交、筛选与导出
    Then 每一步都可达且焦点顺序正确
```

---

## 5. 需求条目 → 用例追踪矩阵

| 需求条目（`business_require.md`） | 对应用例 |
| --- | --- |
| 任务 1 目标：构建/容器化/部署回归模型 | UT-ML-01~03、IT-ML-01~04 |
| `predict` 单条与批量 | CT-ML-01~03、BDD-ML、E2E-EST-02/06 |
| `model-info` 系数与性能指标 | UT-ML-04/06、CT-ML-06、BDD-ML |
| `health` | CT-ML-07、IT-OPS-01、BDD-OPS |
| Python 3.12+ / FastAPI / Scikit-learn | CI-01、IT-ML-03 |
| Dockerfile、Swagger 现场演示 | IT-ML-03、CT-ML-08、OPS-02 |
| GitHub 源码 | CI-01（仓库与流水线检查） |
| 门户 1a 共享布局与导航 | UT-WEB-05、E2E-WEB-01 |
| 1b App Router 路由 | IT-WEB-03、E2E-WEB-01 |
| 1c 一致设计系统 | UT-WEB-06 |
| 1d 布局级 loading / error | IT-WEB-02、E2E-WEB-03、BDD-OPS |
| 应用 1 前端 i 全字段表单 | UT-PY-01、E2E-EST-01 |
| 前端 ii 客户端校验与提示 | UT-WEB-07、E2E-EST-03、BDD-EST |
| 前端 iii 表格 + 图表 | UT-WEB-08、E2E-EST-01 |
| 前端 iv 历史记录 | UT-PY-03、IT-PY-03、E2E-EST-04 |
| 前端 v 并排对比 | UT-PY-04、E2E-EST-05 |
| 应用 1 后端 i 处理提交 | UT-PY-02、IT-PY-01 |
| 后端 ii 集成模型容器 | CT-PY-01、IT-PY-01/02 |
| 后端 iii 数据校验与错误处理 | UT-PY-05、IT-PY-02 |
| 应用 2 前端 i 交互式仪表板 | E2E-MKT-01、UT-WEB-08 |
| 前端 ii 细分市场筛选 | UT-JV-03/06、E2E-MKT-02 |
| 前端 iii what-if 工具 | IT-JV-02、E2E-MKT-03/04 |
| 前端 iv CSV / PDF 导出 | UT-JV-05、E2E-MKT-06 |
| 前端 v 响应式表格排序筛选 | UT-JV-06、E2E-MKT-05、E2E-WEB-02 |
| 应用 2 后端 i REST 端点 | CT-JV-01、IT-JV-01 |
| 后端 ii 聚合统计 | UT-JV-01~03、IT-JV-04、BDD-MKT |
| 后端 iii 集成模型容器 | IT-JV-02 |
| 后端 iv 缓存优化 | UT-JV-04、IT-JV-03 |
| 技术 1a App Router | IT-WEB-03 |
| 1b 服务端/客户端组件 | IT-WEB-05 |
| 1c RSC 初始数据加载 | IT-WEB-01 |
| 1d 数据获取策略 | IT-WEB-04、UT-WEB-01/02 |
| 1e 自定义 hooks | UT-WEB-01~04 |
| UI/UX 2a Tailwind 响应式 | E2E-WEB-02 |
| 2b WCAG 可访问组件 | A11Y-01/02、UT-WEB-07 |
| 2c 加载态与错误边界 | IT-WEB-02、E2E-WEB-03 |
| 2d 平滑过渡 | E2E-WEB-03 |
| 2e 现代统一 UI | UT-WEB-06 |
| 3a 客户端状态管理 | UT-WEB-01~03 |
| 3b 表单状态与校验 | UT-WEB-07、E2E-EST-03 |
| 3c 高效数据获取 | IT-WEB-01/04 |
| 3d API 通信与错误状态 | IT-WEB-04、IT-PY-02、UT-JV-07 |
| 4a 按 Next.js 最佳实践组织 | CI-01/03（结构与追踪门禁） |
| Java 21 / Spring Boot 3.4.4 / FastAPI 约束 | CI-01、IT-JV-01 |
| 任务 2 现场演示 | OPS-01、IT-OPS-01~04 |

> `CI-03` 会用脚本校验这张表：任一需求条目没有对应用例即让流水线失败，防止后续迭代漏测。

---

## 6. 执行环境与替身策略

| 层 | 真实服务 | 测试替身 | 数据 |
| --- | --- | --- | --- |
| 单元 | 无 | 全部 mock | `F-*` 夹具（内存） |
| 契约 | 被测服务自身 | 无 | `F-RANGE` / `F-ROW1` / `F-ROW6` |
| 集成（Python） | PY + 真实模型产物 | respx mock ML | `F-TRAIN` / `F-PREDICT` |
| 集成（Java） | JV + 真实 CSV | WireMock mock ML | `F-TRAIN` 全量 50 行 |
| 集成（容器） | 真实 ML 容器 | 无 | 容器内模型产物 |
| E2E | **ML + PY + JV + WEB 四个真实服务** | 无 | 两份 CSV 原始文件 |
| A11Y | 真实门户 | 无 | 同 E2E |

约定：单元测试不得启动网络或容器；集成测试可起真实容器但不得依赖外网；E2E 只在 CI 与本地一键脚本拉起全链路后运行。

---

## 7. CI 执行顺序与通过标准

1. `lint`（ruff / checkstyle / eslint）→
2. `UT-*`（三个语言栈并行）→
3. `CT-*`（OpenAPI + JSON Schema 校验、schemathesis 模糊测试）→
4. `IT-*`（compose 起 ML 容器，跑 Python/Java/门户集成）→
5. `BDD-*`（Gherkin 场景）→
6. `E2E-*` + `A11Y-*`（Playwright + axe，四种视口）→
7. `OPS-*`（一键启停与演示全链路）→
8. `CI-02` 覆盖率门禁、`CI-03` 追踪矩阵门禁。

**通过标准**：全部用例通过；无 critical/serious 无障碍违规；覆盖率达标；追踪矩阵无空缺；一键脚本从零启动可在无外网环境完成演示。未达标不得进入下一阶段开发。

---

## 8. 开发与测试的推进顺序（TDD 节奏）

1. 先落 `contracts/`（OpenAPI + `F-FIELDS` schema）→ 写 `CT-*` 失败用例。
2. 写 `UT-ML-*` / `IT-ML-*` 失败用例 → 实现模型服务与 Dockerfile → 转绿。
3. 写 `BDD-ML` / `BDD-EST` 与 `UT-PY-*` / `IT-PY-*` → 实现 Python BFF 与估算器页面。
4. 写 `BDD-MKT` 与 `UT-JV-*` / `IT-JV-*` → 实现 Java 后端与市场分析页面。
5. 写 `E2E-*` / `A11Y-*` / `OPS-*` → 打通四服务全链路并补齐错误态、加载态。
6. 接 CI 门禁与 `CI-03` 追踪校验，交付演示脚本与 README。

---

## 9. 仍需你确认的点

1. 用例清单与 5 个 Feature 文件的场景是否够覆盖你理解的「所有功能」？是否要补场景（例如性能、并发、国际化）？
2. 覆盖率阈值（行覆盖 ≥80%、核心逻辑 ≥90%）与「近邻量级仅作宽松合理性断言」是否接受？
3. PDF 导出方案（服务端生成 vs 浏览器打印）确定后，`UT-JV-05` / `E2E-MKT-06` 的实现断言会相应细化。
4. 这份测试计划确认后，是否按第 8 节顺序**正式开始开发**？

> 授权范围不变（推送仍需单独同意）。阶段 1 已创建独立 venv、安装依赖、生成模型产物并落地全部用例；
> 真实容器构建由 `scripts/verify-container.sh` 或 `RUN_CONTAINER_TESTS=1 pytest` 触发，
> 已于 2026-12-07 在 Colima + Docker 29.5.2 下实测通过，无遗留 skip。
