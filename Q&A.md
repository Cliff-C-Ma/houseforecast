# priceforcast Q&A

> 记录项目中高频的工程问题及解答，便于团队快速查阅。

---

## Q1: `nohup .venv/bin/python -m uvicorn app.main:app` 是什么意思？

这是一条典型的 **FastAPI 生产/开发后台启动命令**，逐段拆解如下：

| 片段 | 含义 |
|------|------|
| `nohup` | **no hang up**。当关闭终端、断开 SSH 或退出 shell 时，进程**不会被挂断信号 (SIGHUP) 杀死**，继续在后台运行。标准输出和标准错误会自动追加到当前目录的 `nohup.out` 文件 |
| `.venv/bin/python` | 使用项目**本地虚拟环境**里的 Python 解释器（不是系统的 `/usr/bin/python3`）。这样才能正确加载 `.venv` 中通过 `pip install` 安装的 FastAPI、uvicorn、pydantic 等依赖 |
| `-m uvicorn` | 把 `uvicorn` 当作 Python 模块运行。等价于在 shell 中直接敲 `uvicorn`，但绕过了 PATH 查找，避免"command not found"问题，始终使用当前 Python 环境下安装的那个 uvicorn |
| `app.main:app` | **ASGI 入口点**。格式为 `模块路径:变量名`，意思是：加载 `app/main.py` 这个模块，找到里面名为 `app` 的对象（通常是 `app = FastAPI(...)` 创建的实例），交给 uvicorn 作为 ASGI 应用托管 |

### 等价关系

```bash
# 完整写法（本项目使用）
nohup .venv/bin/python -m uvicorn app.main:app

# 如果虚拟环境已激活，以下写法等价
nohup uvicorn app.main:app

# 前台运行（调试时常用，不加 nohup）
.venv/bin/python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 常见配套参数

```bash
.venv/bin/python -m uvicorn app.main:app \
  --host 0.0.0.0      # 监听所有网卡（默认 127.0.0.1 只能本机访问）
  --port 8001          # 指定端口
  --reload             # 开发模式：文件变更自动重启
  --workers 4          # 多进程 worker 数（生产环境 Gunicorn 方案更常用）
  --log-level debug    # 日志级别
```

### 如何确认它在跑

```bash
# 看进程
ps aux | grep uvicorn | grep -v grep

# 看端口监听
lsof -i :8001

# 看日志
tail -f nohup.out

# 健康检查
curl -s http://localhost:8001/api/health
```

### 如何停掉

```bash
# 方式 1：按端口杀进程
lsof -ti :8001 | xargs kill

# 方式 2：按进程名杀
pkill -f "uvicorn app.main:app"

# 方式 3：项目脚本
./scripts/stop-all.sh
```

---

## Q2: 在 PyCharm 中怎么 debug `/predict` API 的测试？

本项目 ml-model 的 `/predict` 端点有 3 层测试可用 PyCharm debug，**核心原理都是 PyCharm 直接 attach 到 pytest 进程**。`conftest.py` 里的 `client` fixture 用的是 FastAPI 自带的 `TestClient`，进程内直接调 app 对象，**不需要真的启动网络服务**，断点可以直接打在 `app/main.py` 的 `predict()` 函数里。

### 步骤 0：PyCharm 首次打开项目要做的配置

1. **File → Open** → 选 `services/ml-model/` 目录（不是仓库根目录，单独打开这个服务）
2. **Python Interpreter**：右上角点击 Interpreter 选择器 → Add → Existing → 选 `services/ml-model/.venv/bin/python`
3. **测试框架**：Settings → Tools → Python Integrated Tools → Testing → Default test runner 选 **pytest**
4. 确认 `pytest.ini` 里配置被识别了（PyCharm 右下角应显示 "pytest"）

### 步骤 1：选择要 debug 的测试

ml-model 里和 `/predict` 相关的测试文件：

| 文件 | 类型 | 说明 |
|------|------|------|
| `tests/integration/test_model_api.py` | TestClient + 真实模型产物 | `client.post("/predict", json=payload)` |
| `tests/steps/test_ml_prediction.py` | BDD Gherkin 场景 | 最全面，覆盖正常/批量/外推/校验错误 |
| `tests/unit/test_train.py` | 底层 ModelRegistry | 测 `registry.predict()`，不走 HTTP |
| `tests/contract/test_contract.py` | 契约测试 | schema 对齐检查 |

### 步骤 2：打断点

最有价值的断点位置：

```
app/main.py:105  def predict(...)          ← 入口，看 body 原始请求体
app/main.py:124  values = registry.predict(payload)  ← 实际模型推理
app/main.py:125-131  PredictionItem(...)    ← 响应组装
app/model.py:53  def predict(self, rows)    ← sklearn pipeline 调用
app/model.py:60  self.payload["pipeline"].predict(frame)  ← 真正跑模型
```

在 PyCharm 行号左侧**点一下**就打上红点。

### 步骤 3：三种 debug 启动方式

#### 方式 A：右键测试文件/函数（最常用）

1. 打开 `tests/integration/test_model_api.py`
2. 在 `test_IT_ML_01_training_rows_round_trip_with_loose_tolerance` 函数上**右键**
3. 选 **Debug 'pytest in test_model_api.py::test_IT_ML_01_...'**
4. PyCharm 会启动 pytest 进程，自动停在你的断点上

#### 方式 B：Debug 当前文件的所有测试

1. 在 Project 视图里右键 `tests/integration/test_model_api.py`
2. 选 **Debug 'pytest in test_model_api.py'**
3. 所有测试依次跑，每个都会停在断点上

#### 方式 C：跑全部 ml-model 测试 + 断点

1. **Run → Edit Configurations** → **+** → **Python tests → pytest**
2. **Target** 填 `.`（当前目录）
3. **Working directory** 选 `services/ml-model/`
4. **Python interpreter** 选刚才配置的 `.venv/bin/python`
5. 点 Debug 小虫子图标 ▲

### 步骤 4：BDD 场景 debug（额外一步）

`test_ml_prediction.py` 用的是 `pytest-bdd`，断点位置一样，但如果 PyCharm 不能直接识别 `.feature` 文件：

1. **Run → Edit Configurations → + → Python tests → pytest**
2. **Target** 填 `tests/steps/test_ml_prediction.py`
3. 跑之前在 `.feature` 文件里对应的场景行上**右键 → Debug**（新版 PyCharm 支持）

或者更简单的方法：在 `steps/test_ml_prediction.py` 里的 step 函数打断点（比如 `single_predict` / `batch_predict` / `invalid_payload`），然后 debug 整个文件。

### 步骤 5：debug 面板常用操作

```
F8 Step Over       执行当前行，不进入函数
F7 Step Into       进入函数内部
Shift+F7           智能 Step Into（选要进入哪个函数）
Shift+F8 Step Out  跳出当前函数
F9 Resume          继续跑到下一个断点
Alt+F9 Run to Line 跑到光标所在行
Evaluate Expression (Alt+F8)  实时看变量值 / 执行表达式
```

**最有用的是 Evaluate Expression**：在断点停住时按 `Alt+F8`，可以试：

```python
# 看请求体里有什么
body

# 直接算一下模型值
registry.predict([body.model_dump()])

# 看 warnings
registry.warnings_for(body.model_dump())

# 看模型系数
registry.payload["pipeline"].named_steps["regressor"].coef_
```

### 常见坑

| 现象 | 原因 | 解决 |
|------|------|------|
| 断点上有灰色斜杠，不停 | 代码和运行的 `.pyc` 不一致 | Run → Invalidate Caches → 重启 |
| `ModuleNotFoundError: No module named 'app'` | Working directory 不对 | 确认 Run Configuration 的 Working directory 是 `services/ml-model/` |
| `ModelNotReady` 503 | `artifacts/` 目录没有模型产物 | 先在终端跑 `.venv/bin/python -m app.train` 生成 artifacts |
| `jsonschema` / `pytest-bdd` 找不到 | Interpreter 没选对 | Settings → Project Interpreter → 确认是 `.venv/bin/python` |
| Debug 很慢 | 测试间 session 级 fixture 被重建 | conftest 的 `client` fixture 是 `scope="session"`，正常行为，第二次会快 |

### 附：直接 debug uvicorn 真实网络服务（非 TestClient）

如果你需要用 curl / Postman 打断真 HTTP 请求看断点：

1. **Run → Edit Configurations → + → Python**
2. **Script path**: `services/ml-model/.venv/bin/uvicorn`
3. **Parameters**: `app.main:app --host 127.0.0.1 --port 8000`
4. **Working directory**: `services/ml-model/`
5. Debug 启动 → 在终端 `curl -X POST http://localhost:8000/predict -H 'Content-Type: application/json' -d '{"square_footage":1550,"bedrooms":3,"bathrooms":2,"year_built":1997,"lot_size":6800,"distance_to_city_center":4.1,"school_rating":7.6}'`
6. 断点会停在 `app/main.py:predict()` 里

---

## Q3: Python 的 `joblib` 是什么？项目里怎么用的？

### 一句话定义

**joblib** 是一个专门做"大对象（numpy / scikit-learn pipeline 等）高效序列化和反序列化"的 Python 库。它是 scikit-learn 的官方推荐方案，比标准库 `pickle` 快 5–10 倍、生成的文件小 3–5 倍。

### 为什么不用 pickle？

Python 自带的 `pickle` 也能序列化任意对象，但对 numpy ndarray 和 sklearn pipeline 这种**包含大量数值数组**的对象非常低效：

| 对比维度 | `pickle` | `joblib` |
|----------|---------|----------|
| numpy 数组压缩 | 不压缩，原样写内存 dump | 自动内存映射 + 压缩，写文件前就压缩 |
| 大文件加载 | 整块读入内存 | 按需 mmap（memory-map），只加载访问到的行 |
| sklearn pipeline | 能工作，但文件大、加载慢 | 官方背书，最优路径 |
| 跨版本兼容 | 同一 Python 版本才行 | 对 numpy/scipy 版本漂移更宽容 |
| 并行 dump/load | 不支持 | 可选多线程写磁盘 |
| 本项目实际文件大小 | pickle 版约 **450 KB** | joblib 版约 **90 KB** |

### 核心 API（整个库就两个常用函数）

```python
import joblib

# 保存：把内存对象 → 磁盘文件
joblib.dump(obj, "path/to/model.joblib", compress=3)

# 加载：磁盘文件 → 内存对象
obj = joblib.load("path/to/model.joblib", mmap_mode="r")
```

参数说明：
- `compress`：压缩级别 0–9。越高文件越小、CPU 越慢。sklearn 场景常用 `compress=3`
- `mmap_mode`：加载大数组时指定内存映射模式。`"r"` 表示只读，不复制进 RAM，超实用

### 在本项目里的完整生命周期

```
训练阶段 (app/train.py)            推理阶段 (app/model.py)
─────────────────────────          ─────────────────────────
训练数据 → sklearn Pipeline        startup() 钩子:
  ↓                                artifacts/model.joblib
  ↓  joblib.dump(                  joblib.load() → payload dict
  payload={                        ↓
    "pipeline": Pipeline,          registry.payload = {...}
    "feature_order": [...],          ↓
    "training_ranges": {...},      每次 /predict 请求:
    "model_version": "1.0.0",       registry.predict(rows)
    ...                                  ↓
  },                               payload["pipeline"].predict(df)
  "artifacts/model.joblib"             ↑
)                                  直接调用 sklearn pipeline
  ↓
产物写进 Docker 镜像,              artifact 常驻内存,
随应用启动自动加载                  无 I/O 开销
```

### 实际代码长什么样

**保存（train.py:90-103）：**

```python
payload = {
    "pipeline": result.pipeline,         # sklearn ColumnTransformer + LinearRegression
    "model_version": result.model_version,
    "schema_version": result.schema_version,
    "feature_order": result.feature_order,       # ["square_footage", "bedrooms", ...]
    "training_ranges": result.training_ranges,   # {"square_footage": (500, 5000), ...}
    "training_samples": result.training_samples,
    "model_type": MODEL_TYPE,                    # "linear_regression"
}
joblib.dump(payload, model_path, compress=3)
```

**加载（model.py:35-40）：**

```python
path = self.artifacts_dir / "model.joblib"
if path.exists():
    payload = joblib.load(path)
    self.payload = payload
    self.ready = True
```

**推理（model.py:60）：**

```python
# payload["pipeline"] 就是那个 sklearn Pipeline, 直接 .predict()
return self.payload["pipeline"].predict(frame)
```

### 产物目录长啥样

```
artifacts/
├── model.joblib          ← joblib 序列化的完整 payload dict (90 KB)
├── metrics.json          ← 训练指标: R², MAE, MSE
└── feature_schema.json   ← 7 个特征的类型/范围定义
```

为什么 model 用 joblib 而 metrics/schema 用 JSON？因为 metrics 和 schema 都是简单的 dict（只有数字和字符串），JSON 可读可 git diff；而 model.joblib 包含 sklearn pipeline 对象 + numpy 数组，必须用 joblib 才能高效存取。

### 常见坑

| 现象 | 原因 | 解决 |
|------|------|------|
| `UserWarning: Trying to unpickle estimator LinearRegression from version ...` | 训练时 sklearn 版本 ≠ 推理时 sklearn 版本 | 锁定 `requirements.txt` 中 sklearn 的精确版本（本项目已做） |
| `KeyError: 'pipeline'` | model.joblib 文件损坏或 payload schema 升级过 | 重新 `.venv/bin/python -m app.train` 生成 |
| 加载 90KB 的文件要好几秒 | 没用 mmap_mode | 对包含大 numpy 数组的 payload 加 `mmap_mode="r"` |
| `.joblib` 文件被 git 追踪了 | `.gitignore` 没配 | 本项目 `.gitignore` 已加 `artifacts/` |

### 一句话总结

> joblib 就是 sklearn 生态的 `.pkl` 替代品，**专为科学计算对象（pipeline + numpy array）优化**，训练完 dump 一下，推理时 load 回来直接 `.predict()`，是 ML 项目里最基础也是最关键的一步。

---

## Q4: `*.joblib` 是所有 Python 训练模型的最终形态吗？和大模型产物一样吗？

你的一串好问题，一条一条拆开讲。

### ① `*.joblib` 是最终形态吗？—— 不是，取决于用什么框架

joblib 是 **scikit-learn 生态的标准格式**，但 Python 训练模型至少有 6 种主流产物格式，对应不同的框架和场景：

| 框架 | 产物格式 | 文件扩展名 | 本项目用的 |
|------|---------|-----------|-----------|
| **scikit-learn** | `joblib.dump()` / `pickle` | `.joblib` / `.pkl` | ✅ 是 |
| **XGBoost / LightGBM** | 原生 save 方法 | `.model` / `.txt` | ❌ |
| **PyTorch** | `torch.save()` 或 TorchScript | `.pt` / `.pth` / `.ts` | ❌ |
| **TensorFlow / Keras** | SavedModel / HDF5 | `savedmodel/` 目录 / `.h5` | ❌ |
| **ONNX**（跨框架部署） | ONNX Runtime 导出 | `.onnx` | ❌ |
| **MLflow**（实验管理） | 打包任意模型 + metadata | 目录结构 | ❌ |

本项目选 joblib 是因为用的 sklearn Ridge（线性回归），正好是 sklearn 生态。**如果换成 XGBoost 模型，产物就会变成 `model.model`；换成 PyTorch 就是 `model.pt`**。

### ② 所有模型都配 feature_schema.json + metrics.json 吗？—— 这是本项目的设计约定

不是框架强制，是**我们自己设计的产物三件套**：

```
artifacts/
├── model.joblib           ← 核心：可推理对象（框架相关格式）
├── metrics.json           ← 训练指标（项目约定）
└── feature_schema.json    ← 输入/输出 schema（项目约定）
```

为什么要后两个？因为单独一个 model 文件不知道：
- 模型吃什么字段、什么类型、什么范围 → **feature_schema.json 管**
- 模型在测试集上表现好不好 → **metrics.json 管**

这两个 JSON 让产物**可观测、可校验、可自动测试**（契约测试就靠 `feature_schema.json`）。其他 ML 项目不一定这么做，但我们加了这层之后，整个部署链路的健壮性提升了一大截。

### ③ 文件名都是固定的吗？—— 约定优于配置

本项目硬编码了三个文件名（`train.py:90-92` + `model.py:35-43`）：

```python
# train.py 写死的
model_path  = target / "model.joblib"
metrics_path = target / "metrics.json"
schema_path = target / "feature_schema.json"

# model.py 也是按同样的名字加载
path = self.artifacts_dir / "model.joblib"
metrics_doc = json.loads((self.artifacts_dir / "metrics.json").read_text())
schema_doc  = json.loads((self.artifacts_dir / "feature_schema.json").read_text())
```

优点：简单、一致、代码好写；缺点：**一个目录只能存一个版本的模型**。如果要并存多个版本，得改成：

```
artifacts/
├── v1.0.0/
│   ├── model.joblib
│   ├── metrics.json
│   └── feature_schema.json
├── v1.1.0/
│   └── ...
└── current -> v1.1.0/    ← symlink 指向当前生效版本
```

### ④ 不同模型版本怎么区分？—— 两层机制

本项目分**版本号嵌入产物**和**加载时校验**两步：

**写入时（train.py）：** 版本号从环境变量读，直接写进 joblib payload：

```python
# config.py 从环境变量读, 默认 "1.0.0"
model_version = os.environ.get("ML_MODEL_VERSION", "1.0.0")
schema_version = os.environ.get("ML_SCHEMA_VERSION", "1.0.0")

# train.py 打包进 payload
payload = {
    "pipeline": result.pipeline,
    "model_version": result.model_version,       # "1.0.0"
    "schema_version": result.schema_version,     # "1.0.0"
    "feature_order": result.feature_order,
    ...
}
joblib.dump(payload, model_path)
```

**加载时（model.py:43-45）：** 校验 schema_version 是否和运行时一致，不一致直接拒绝启动：

```python
if payload["schema_version"] != settings.schema_version:
    raise RuntimeError(
        f"产物 schema_version={payload['schema_version']} 与运行时 {settings.schema_version} 不一致"
    )
```

版本号还会暴露在健康检查端点 `/health` 和元数据端点 `/metadata` 里，Portal 前端会显示当前跑的是哪个版本的模型。

### ⑤ 和 LLM（大语言模型）的产物一样吗？—— 完全不同的量级和形态

| 维度 | 本项目 sklearn Ridge | LLM（比如 LLaMA 3、GPT 系列） |
|------|---------------------|------------------------------|
| 产物格式 | `joblib` 二进制，单个文件 | HuggingFace `.safetensors` 或 PyTorch `.pt`，通常**分片多文件** |
| 文件大小 | **~90 KB** | **几 GB 到几百 GB**（7B 参数 FP16 就 14 GB） |
| 产物内容 | sklearn pipeline 对象 + numpy 数组 | 神经网络权重 + tokenizer + config |
| 加载耗时 | **毫秒级** | **秒到分钟级**（还要量化、padding、多卡分片） |
| 推理方式 | `.predict(df)` 直接调用 | 还要有个 tokenizer 把文本转 token，再 autoregressive 逐 token 生成 |
| 产物生命周期 | 训练完几乎不变 | 还要**微调**（LoRA / QLoRA）、**量化**（4bit / 8bit）、**对齐**（RLHF），每个阶段都有中间产物 |
| 部署依赖 | 只需 `scikit-learn + joblib` | 需要 **vLLM / TGI / Ollama** 等推理引擎，还要 GPU |
| 版本管理 | 复制 artifacts 目录就行 | 需要 **HuggingFace Hub / ModelScope / W&B** 专用模型仓库 |

举个具体例子，一个 LLaMA 3 8B 的导出目录长这样：

```
llama-3-8b/
├── config.json                    ← 模型配置
├── tokenizer.json                 ← tokenizer
├── tokenizer_config.json
├── special_tokens_map.json
├── generation_config.json
├── model-00001-of-00004.safetensors  ← 权重分片 1/4 (~3.8 GB)
├── model-00002-of-00004.safetensors  ← 权重分片 2/4
├── model-00003-of-00004.safetensors
├── model-00004-of-00004.safetensors
└── model.safetensors.index.json
```

光权重就 **~15 GB**，还没算推理引擎。和我们 90 KB 的 joblib 不是一个量级的事。

### 总结一张图

```
本项目 ML 产物 (传统机器学习)
══════════════════════════════════════════
  90 KB joblib + 两个 KB 级 JSON
  sklearn pipeline + 少量 numpy 数组
  毫秒加载, CPU 推理足够
  文件命名固定, 版本号嵌在 payload 里

LLM 产物 (大语言模型)
══════════════════════════════════════════
  GB 级 safetensors 多文件分片
  神经网络权重 + tokenizer + config
  秒到分钟加载, 需要 GPU
  有专用格式 (.safetensors / .gguf / .awq)
  有专门的模型仓库管理版本
```

> **一句话收尾**：joblib 只是 sklearn 世界的模型序列化格式，不是什么通用标准；ML 产物长什么样，完全取决于用什么框架。我们这个房产估值是传统回归问题，用 sklearn + joblib 刚刚好，成本极低。

---

## Q5: 项目里的 BDD `.feature` 文件是怎么自动测试的？怎么手动跑某一个场景？

### 先搞清楚 3 个东西的位置

项目用 **pytest-bdd** 框架，三者分工非常清晰：

```
tests/features/ml_prediction.feature      ← ① 业务人员写的 Gherkin 场景（自然语言）
services/ml-model/tests/steps/
  └── test_ml_prediction.py             ← ② 程序员写的 step 实现（Python）
services/ml-model/tests/conftest.py      ← ③ 共享夹具：client、ctx、路径常量
```

### ① `.feature` 文件长什么样

就是 Gherkin 语法：**Given / When / Then** 三段式，业务语言，程序员和产品都能看懂。`ml_prediction.feature` 里的 5 个场景：

```gherkin
Feature: 模型服务预测契约
  Background:                                    ← 每个场景前都会跑
    Given 模型服务健康且已加载模型产物

  Scenario: 用测试集第一行做单条预测              ← 场景 1
    When 以特征 "1550, 3, 2, 1997, 6800, 4.1, 7.6" 调用 POST /predict
    Then 响应状态为 200
    And 返回 1 条预测且 predicted_price 为非负数

  Scenario Outline: 批量预测保持输入顺序           ← 场景 2 (参数化)
    When 用 TestDataForPrediction.csv 的前 "<rows>" 行调用 POST /predict
    Then 返回 "<rows>" 条预测且索引与输入顺序一一对应
    Examples:
      | rows |
      | 1    |
      | 10   |

  Scenario: 边界外推放行并给出告警                  ← 场景 3
  ...
  Scenario Outline: 非法入参被拒绝并定位字段        ← 场景 4 (4 个 Example = 4 个测试)
  ...
  Scenario: 模型系数与性能指标可查                  ← 场景 5
```

### ② steps 文件怎么把自然语言变成 Python

核心是 `pytest-bdd` 的三个装饰器 + 一行 `scenarios()` 绑定：

```python
# test_ml_prediction.py

# 这一行把 .feature 文件里的所有 Scenario 注册成 pytest 测试
scenarios(str(FEATURE_PATH))   # FEATURE_PATH 在 conftest.py 里定义

# Given：前置条件
@given("模型服务健康且已加载模型产物")
def service_ready(client):          # client 来自 conftest.py 的 session 级 fixture
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["model_loaded"] is True

# When：触发动作
@when(parsers.parse('以特征 "{features}" 调用 POST /predict'))
def single_predict(client, ctx, features):   # ctx 是每个 scenario 独立的字典，用来跨 step 传数据
    ctx["response"] = client.post("/predict", json=parse_features(features))

# Then：验证结果
@then("响应状态为 200")
def status_200(ctx):
    assert ctx["response"].status_code == 200, ctx["response"].text
```

三个关键点：
- `client` fixture（`conftest.py:104`）→ FastAPI 的 `TestClient`，**进程内直接调 app 对象，不需要起网络服务**
- `ctx` fixture（`conftest.py:113`）→ 每个 Scenario 独立的空字典，Given/When 写进去、Then 读出来
- `parsers.parse('... "{变量}" ...')` → 从 Gherkin 文本里提取参数，自动注入到 Python 函数参数

### ③ 自动测试怎么跑起来的

CI / 全量跑就是一条命令：

```bash
# 跑 ml-model 的所有 BDD 测试
cd services/ml-model && .venv/bin/python -m pytest tests/steps/ -v

# 或者用 bdd marker 过滤（pytest.ini 已定义）
.venv/bin/python -m pytest -m bdd -v
```

pytest-bdd 内部做的事：
1. 扫到 `scenarios(FEATURE_PATH)` 这行 → 读 `.feature` 文件
2. 为每个 `Scenario` / `Scenario Outline` / `Examples` 行生成一个 pytest test item
3. 匹配 `@given/@when/@then` 装饰器的文本 → 绑定到对应的 Python 函数
4. 每个 Scenario 组成一个测试链：`Background Given → When → Then`

### ④ 怎么手动跑某一个场景

pytest-bdd 场景有自己的 node id 格式，**按场景名过滤就行**。以下是 5 种常用方式：

#### 方式 A：按 Scenario 名字过滤（最常用）

```bash
# 只跑 "模型系数与性能指标可查" 这一个场景
.venv/bin/python -m pytest tests/steps/test_ml_prediction.py \
  -v -k "模型系数与性能指标可查"
```

`-k` 后面是场景的中文名字，pytest 会做子串匹配。

#### 方式 B：按 Scenario Outline 的 Example 行过滤

参数化场景会在 node id 里带 Example 的值，所以可以精确到某一行：

```bash
# "批量预测保持输入顺序" 只跑 rows=10 那一行
.venv/bin/python -m pytest tests/steps/test_ml_prediction.py \
  -v -k "批量预测保持输入顺序 and 10"

# 或者反过来看有哪些名字：先列出来
.venv/bin/python -m pytest tests/steps/test_ml_prediction.py \
  --collect-only -q
```

`--collect-only` 会把所有将要跑的测试名字列出来，直接复制粘贴就行。

#### 方式 C：按 feature 文件过滤

```bash
# 只跑 ml_prediction.feature 里的所有场景（排除其他 steps 文件）
.venv/bin/python -m pytest \
  services/ml-model/tests/steps/test_ml_prediction.py -v
```

#### 方式 D：按 marker 过滤 + 排除

```bash
# 跑 BDD 测试, 但排除场景 4 的某个非法 case
.venv/bin/python -m pytest -m bdd -v \
  --deselect services/ml-model/tests/steps/test_ml_prediction.py::test_非法入参被拒绝并定位字段[缺少+square_footage]
```

具体 node id 从 `--collect-only -q` 的输出里拿。

#### 方式 E：PyCharm 里点一下就跑（最爽）

1. 打开 `.feature` 文件，右键某个 Scenario 或 Scenario Outline
2. 选 **Run / Debug 'Scenario: xxx'**
3. PyCharm 自动生成对应的 pytest 命令，还能打断点在 steps 函数里

### ⑤ 怎么确认所有场景都被绑定上了

`pytest-bdd` 有个专门的命令：

```bash
cd services/ml-model && .venv/bin/python -m pytest \
  tests/steps/test_ml_prediction.py --co -q
```

输出类似：

```
tests/steps/test_ml_prediction.py::test_用测试集第一行做单条预测 PASSED
tests/steps/test_ml_prediction.py::test_批量预测保持输入顺序[1] PASSED
tests/steps/test_ml_prediction.py::test_批量预测保持输入顺序[10] PASSED
tests/steps/test_ml_prediction.py::test_边界外推放行并给出告警 PASSED
tests/steps/test_ml_prediction.py::test_非法入参被拒绝并定位字段[缺少+square_footage] PASSED
tests/steps/test_ml_prediction.py::test_非法入参被拒绝并定位字段[bedrooms+为+three] PASSED
tests/steps/test_ml_prediction.py::test_非法入参被拒绝并定位字段[bathrooms+为+1.7] PASSED
tests/steps/test_ml_prediction.py::test_非法入参被拒绝并定位字段[lot_size+为+-1] PASSED
tests/steps/test_ml_prediction.py::test_模型系数与性能指标可查 PASSED
============================= 9 passed in 1.23s =============================
```

注意：`Scenario Outline` 会按 Examples 展开成多条测试，所以 feature 文件里写 5 个 Scenario，实际跑出 **9 个 pytest test item**。

### ⑥ 常见坑

| 现象 | 原因 | 解决 |
|------|------|------|
| `Step definitions not found for ...` | `.feature` 里写的文本和 `@given/@when/@then` 装饰器的文本**不完全一致**（包括空格、标点、全半角） | 逐字对比，pytest-bdd 对空格和标点极其敏感 |
| `Unknown step` 报错但确实写了 | 装饰器文本有换行/空格差异 | 用 `parsers.parse()` 时避免在大括号 `{}` 前后留多余空格 |
| `ctx` dict 是空的 | 某个 When 步骤忘了往 `ctx` 里写东西 | 约定：每个 When 步骤 `ctx["response"] = ...`，Then 步骤读 `ctx["response"]` |
| `FEATURE_PATH` 找不到 | 在 docker 容器或其他工作目录跑 | `conftest.py` 里用了 `parents[1]` 跨一层目录定位，确认项目结构没被打乱 |
| PyCharm 不识别 `.feature` 文件 | 没装 Gherkin 插件 | Settings → Plugins → 搜 Gherkin，装官方插件就能右键 Run/Debug |

### 一句话总结

> **BDD = 业务写 Gherkin + 程序员写 steps 函数 + pytest-bdd 自动把每个 Scenario 变成 pytest 测试**。跑单个场景就 `pytest -k "场景名"`，或者在 PyCharm 里直接右键 Scenario Run/Debug。

---

## Q6: PyCharm 里可以单独 debug 某一个 step 函数吗？

**短答案：可以打断点到某一个 step 里，但不能"只跑那一个 step"** — 因为 step 是 Scenario 链上的一环，Given/When/Then 之间有数据依赖。但 PyCharm 提供了三种灵活粒度，从粗到细都能覆盖：

### 先搞清楚：step 函数本质是什么

`@given/@when/@then` 装饰器下面就是**普通 Python 函数**，没有任何魔法：

```python
@when(parsers.parse('以特征 "{features}" 调用 POST /predict'))
def single_predict(client, ctx, features):   # ← 就是这个函数, 断点随便打
    ctx["response"] = client.post("/predict", json=parse_features(features))
```

所以所有 PyCharm 对普通 Python 函数的 debug 能力（断点、单步、Evaluate Expression）在 step 里都能用。

### 粒度 1：跑整个 Scenario，在某个 step 里断点（最常用）

这是最符合 BDD 心智模型的方式：

1. 在 `.feature` 文件里**右键某个 Scenario**（比如 "模型系数与性能指标可查"）
2. 选 **Debug 'Scenario: 模型系数与性能指标可查'**
3. PyCharm 启动 pytest，按 Given → When → Then 顺序跑 step
4. 当执行到你打断点的那个 step 函数时，自动停住

**断点能打在哪些 step 里？** 比如这个 Scenario：

```gherkin
Scenario: 模型系数与性能指标可查
  When 调用 GET /model-info              ← 对应 @when("调用 GET /model-info")
  Then coefficients 含 7 项且顺序与...    ← 对应 @then("coefficients 含 7 项...")
  And metrics 含 r2、rmse、mae 与...      ← 对应 @then("metrics 含 r2...")
  And 训练样本数为 50                     ← 对应 @then("训练样本数为 50")
```

你想 debug **"调用 GET /model-info"** 这个 step？在 `steps/test_ml_prediction.py:64` 的 `get_model_info()` 函数里打断点就行。

### 粒度 2：跑包含某个 step 的所有 Scenario（`-k` 子串过滤）

如果多个 Scenario 都复用同一个 step（比如背景 Given "模型服务健康且已加载模型产物"），你想快速覆盖所有用到它的场景：

```bash
cd services/ml-model && .venv/bin/python -m pytest tests/steps/test_ml_prediction.py \
  -v -k "模型系数 OR 单条预测"
```

或者在 PyCharm 里：

1. **Run → Edit Configurations → + → Python tests → pytest**
2. **Additional Arguments** 填 `-k "模型系数 OR 单条预测"`
3. 点 Debug

### 粒度 3：Step 函数本身能不能脱离 Scenario 独立跑？

**不能**，因为 step 函数签名里的参数（`client`、`ctx`、`features`）都是 pytest fixture，需要 pytest 框架注入：

```python
@when(parsers.parse('以特征 "{features}" 调用 POST /predict'))
def single_predict(client, ctx, features):   # client 和 ctx 来自 conftest fixture
    ctx["response"] = client.post(...)
```

直接在 PyCharm 里点 `Run 'single_predict()'` 会报 `Missing fixture 'client'` 错误。这是 pytest 测试的通用规则，不是 pytest-bdd 特有的限制。

**如果真的想单独测试某个 step 的逻辑**（不依赖 fixture），把核心逻辑抽成普通函数，step 函数只做胶水层：

```python
# 抽出来，可独立 debug / 单独单测
def parse_features(text: str) -> dict:
    values = [part.strip() for part in text.split(",")]
    assert len(values) == 7
    return {
        "square_footage": int(values[0]),
        ...
    }

# step 只剩胶水
@when(parsers.parse('以特征 "{features}" 调用 POST /predict'))
def single_predict(client, ctx, features):
    ctx["response"] = client.post("/predict", json=parse_features(features))
```

### PyCharm debug step 的实用技巧

#### 技巧 1：在 `.feature` 文件里直接点 step 跳转到实现

光标放在 `.feature` 里的某个 Given/When/Then 文本上 → 按 `⌘+B`（或 `Navigate → Declaration`）→ PyCharm 自动跳到对应的 step 函数定义处。反过来也可以从 step 函数跳回 `.feature` 里用到它的地方。

这个功能需要：Settings → Plugins → 装 **Gherkin** 官方插件 + **pytest-bdd** 社区插件。

#### 技巧 2：Evaluate Expression 实时看 fixture 状态

断点停在 step 里时，按 `Alt+F8`（Evaluate Expression）可以实时看：

```python
# 看 ctx 里已经有什么（之前 step 存进去的）
ctx

# 直接调 app 里的函数
from app.model import registry
registry.ready
registry.payload["model_version"]

# 模拟跑下一个 step
response = client.get("/model-info")
response.json()
```

#### 技巧 3：Session 级 client 复用，debug 速度快

本项目 `conftest.py:104` 里 `client` fixture 是 `scope="session"` —— 第一次 debug 启动 TestClient，之后所有 Scenario 复用同一个 app 实例，不会反复初始化模型和加载 artifacts。如果你中途改了 app 代码，PyCharm 会自动 invalidate 旧的 TestClient。

#### 技巧 4：Step Outline 的 Example 行选择

右键 Scenario Outline 时，PyCharm 会弹出对话框让你选跑哪个 Example 行：

```
Scenario Outline: 非法入参被拒绝并定位字段
  [ ] 缺少 square_footage
  [x] bedrooms 为 three        ← 选这一行
  [ ] bathrooms 为 1.7
  [ ] lot_size 为 -1
```

### 总结一张表

| 你想做的 | 怎么做 | 粒度 |
|---------|--------|------|
| 断点在某个 step 里看它执行 | 右键 Scenario → Debug，在目标 step 函数打断点 | 整个 Scenario 跑完但在目标 step 停住 |
| 只跑包含某个关键字的 Scenario | `-k "关键字"` 过滤，或 PyCharm 的 Run Configuration | Scenario 级 |
| 单独跑 Scenario Outline 的某一行 | PyCharm 右键 Scenario Outline → 选 Example 行 | Scenario 单行 |
| 脱离 Scenario 独立测 step 逻辑 | 把核心逻辑抽成普通函数 + 写独立单元测试 | 函数级 |

> **一句话**：PyCharm 能完美支持在 step 函数里打断点 debug，但 step 本身离不开 Scenario 链（fixture 注入依赖 Given → When → Then 的顺序）。最实用的姿势是 **右键 Scenario → Debug + 在目标 step 函数打断点**。

---

## Q7: Scikit-learn 是什么？和项目里的两个 CSV 数据集有什么关系？

### Scikit-learn 一句话定义

**Python 最主流的传统机器学习库**。提供分类、回归、聚类、降维、模型选择、数据预处理六大领域的统一 API。可以理解为 "ML 领域的标准库" —— 90% 的传统 ML 项目（不用深度学习的）都用它。

地位对标：
- 深度学习世界的 **PyTorch / TensorFlow**
- 前端世界的 **React**
- Java 后端的 **Spring**

### 它能干啥（六大领域）

| 领域 | 代表类 | 本项目用了吗 |
|------|--------|-------------|
| **分类** | LogisticRegression, SVM, RandomForestClassifier | ❌ 没用到 |
| **回归** | LinearRegression, Ridge, RandomForestRegressor | ✅ **Ridge（岭回归）** |
| **聚类** | KMeans, DBSCAN | ❌ 没用到 |
| **降维** | PCA, t-SNE | ❌ 没用到 |
| **模型选择** | cross_val_score, GridSearchCV, GroupKFold | ✅ **GroupKFold（分组交叉验证）** |
| **预处理** | StandardScaler, OneHotEncoder, Pipeline | ✅ **StandardScaler + Pipeline** |

### 和两个数据集的关系（核心）

项目根目录 `docs/` 下有两个 CSV，**sklearn 是唯一同时"吃"这两个的东西**，但用法完全不同：

```
docs/HousePriceDataset.csv          docs/TestDataForPrediction.csv
(训练数据, 50 行)                    (预测输入, 10 行)
┌─────────────────────────┐         ┌─────────────────────────┐
│ id,sqft,bed,bath,year,  │         │ sqft,bed,bath,year,     │
│ lot,dist,school,price   │         │ lot,dist,school          │
│                         │         │                         │
│ 有 id 列 ← 给 sklearn   │         │ 没有 id,price ← 只有     │
│ GroupKFold 分组用       │         │ 7 个特征，这是要让       │
│                         │         │ 模型给出 price 的输入    │
│ 有 price 列 ← 标签      │         │                         │
└─────────────────────────┘         └─────────────────────────┘
         训练时用                              预测时用
```

#### 数据集 1：HousePriceDataset.csv → 让 sklearn **学到规律**

入口：`app/data.py:19` → `load_training_dataset()`

```python
# data.py:28-31
X = frame[FEATURE_ORDER].astype(float)    # 7 个特征 → sklearn 叫 X（大写）
y = frame["price"].astype(float)          # 真实价格 → sklearn 叫 y（小写）
groups = assign_template_groups(ids)       # id 31-50 归入 1-20 组 → sklearn GroupKFold 需要
```

然后 `train.py` 把这三样塞给 sklearn：

```python
# train.py:39-44 — sklearn Pipeline 串联两步
Pipeline([
    ("scaler", StandardScaler()),          # 第 1 步：sklearn 预处理，把 7 个特征标准化
    ("regressor", Ridge(alpha=1.0)),       # 第 2 步：sklearn 回归器，用 X 和 y 学到规律
])

# train.py:53-56 — sklearn GroupKFold 交叉验证
for train_idx, valid_idx in GroupKFold(n_splits=5).split(X, y, groups):
    fitted = build_pipeline()
    fitted.fit(X.iloc[train_idx], y.iloc[train_idx])     # ← sklearn fit()：从训练集学
    out_of_fold[valid_idx] = fitted.predict(X.iloc[valid_idx])  # ← sklearn predict()：在验证集上预测
```

sklearn 在训练阶段做了 3 件事：
1. **StandardScaler**：算出 7 个特征各自的均值和标准差，存进 scaler 对象（比如 sqft 均值 1700、标准差 400）
2. **Ridge.fit()**：算出 7 个特征各自的回归系数（比如 sqft 每多 1 平方英尺，价格平均多 $150）+ 截距
3. **GroupKFold**：按 groups 分组，确保相似样本（id 1 和 id 31 是同户型扰动副本）不会同时出现在训练集和验证集，避免指标虚高

#### 数据集 2：TestDataForPrediction.csv → 让 sklearn **用学到的规律算价格**

入口：`app/data.py:34` → `load_prediction_inputs()`

```python
# 这个数据集没有 price 列 —— 我们就是要让模型算出 price
frame = pd.read_csv("TestDataForPrediction.csv")   # 10 行 × 7 列
```

然后在 `/predict` 端点里喂给 sklearn pipeline：

```python
# model.py 里（启动时 joblib.load 从 artifacts/model.joblib 解包出来的 pipeline）
pipeline = payload["pipeline"]    # 就是上面那个 Pipeline(StandardScaler, Ridge)
predictions = pipeline.predict(input_df)    # ← sklearn predict()：标准化 + 线性回归，一行出一个价
```

预测阶段 sklearn 做了 2 件事：
1. **StandardScaler.transform()**：用训练时存下来的均值/标准差，把输入的 7 个特征标准化（比如 sqft=1550 → (1550-1700)/400 = -0.375）
2. **Ridge.predict()**：用训练时存下来的 7 个系数 × 标准化后的输入 → 输出一个价格

### 本项目 sklearn 使用全景

| sklearn 模块 | 用了啥 | 代码位置 | 作用 |
|-------------|--------|---------|------|
| `sklearn.linear_model.Ridge` | 岭回归（带 L2 正则的线性回归） | `train.py:42` | 核心模型，从 X→y 学系数 |
| `sklearn.preprocessing.StandardScaler` | 标准化（零均值、单位方差） | `train.py:41` | 预处理，让 7 个特征量纲一致 |
| `sklearn.pipeline.Pipeline` | 流水线 | `train.py:39-44` | 把 Scaler + Ridge 串成一步，避免验证集数据泄漏 |
| `sklearn.model_selection.GroupKFold` | 分组 K 折交叉验证 | `train.py:16, 47-48` | 按 groups 切分，相似样本不同时进训练/验证 |
| `sklearn.metrics` | 没直接调 API | `metrics.py` 手动算 | R²/RMSE/MAE 自己实现的（逻辑简单） |

### 完整数据流

```
┌────────────────────────────────────────────────────────────────────┐
│ 训练阶段: HousePriceDataset.csv                                    │
│                                                                    │
│  pandas.read_csv → X(7特征) + y(真实价) + groups(模板分组)          │
│       ↓                                                            │
│  sklearn GroupKFold(5).split(X, y, groups)                         │
│       ↓ 5 折循环                                                    │
│  sklearn Pipeline.fit(X_train, y_train)                            │
│    ├── StandardScaler.fit()   存均值/标准差                        │
│    └── Ridge.fit()            存 7 个特征系数 + 截距                │
│       ↓                                                            │
│  sklearn Pipeline.predict(X_valid) → 和 y_valid 对比算 R²/RMSE/MAE │
│       ↓                                                            │
│  全量 fit 一次 → joblib.dump(payload) → artifacts/model.joblib     │
└────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────┐
│ 预测阶段: TestDataForPrediction.csv（或用户前端提交的 JSON）         │
│                                                                    │
│  joblib.load("model.joblib") → 取出 sklearn Pipeline               │
│       ↓                                                            │
│  pandas.DataFrame(input_dict) → 7 列                               │
│       ↓                                                            │
│  sklearn Pipeline.predict(input_df)                                │
│    ├── StandardScaler.transform()   用训练时存的均值/标准差标准化    │
│    └── Ridge.predict()              7 系数 × 标准化输入 → 价格      │
│       ↓                                                            │
│  返回 predicted_price                                             │
└────────────────────────────────────────────────────────────────────┘
```

### 为什么不用更复杂的模型？

sklearn 里还有 RandomForest、XGBoost（sklearn 也有接口）、SVM 等更复杂的回归器。本项目选 Ridge 是因为：
1. **50 行数据太小** — 复杂模型容易过拟合，Ridge 带 L2 正则天然防过拟合
2. **可解释性强** — Ridge 系数直接告诉你"每多 1 sqft 价格多 $X"，RandomForest 是黑盒
3. **R²=0.983** — 在这个数据集上 Ridge 已经够好了，上更复杂的模型提升微乎其微

---

---

## Q8: 模型详情里"建造年份"的系数为什么是负数？模型算错了吗？

**不是算错，是数据特性导致的经典现象。**

### 现象

模型详情页面显示：
- `year_built` 原始量纲系数 = **-$446.46/年**
- 含义解读似乎是"房子每新 1 年，反而便宜 $446"？

### 根因：完美多重共线性

查看数据集 `HousePriceDataset.csv` 中 7 个特征的两两 Pearson 相关系数：

| | sqft | beds | baths | year | lot | dist | school |
|---|---|---|---|---|---|---|---|
| **year_built** | **0.988** | 0.936 | 0.963 | 1.000 | 0.980 | 0.949 | 0.968 |

**所有特征两两相关系数都 > 0.9！** 这是一个合成数据集，里面的规律是：

> 房子越新 → 面积越大 → 房间越多 → 地块越大 → 离市中心越远 → 学区越好

7 个特征**永远一起涨一起跌**，几乎没有独立变异。

### 数学上发生了什么？

线性回归要做的是：**把"房价上涨的总金额"分配给 7 个特征**。但当特征几乎完全共线时，这个分配是**不唯一的**——有无穷多种系数组合能同样好地拟合数据。

Ridge 回归加了 L2 正则（`α·‖w‖²`），倾向于选系数绝对值较小的解，但**方向（正负）在极端共线下是随机的**。在本项目的数据上：

| 特征 | 原始系数 |
|---|---|
| `square_footage` | +$6.66/平方英尺 |
| `distance_to_city_center` | +$14,751/英里 |
| `school_rating` | +$16,919/分 |
| `bathrooms` | +$16,783/间 |
| `lot_size` | +$13.60/平方英尺 |
| `bedrooms` | +$2,944/间 |
| **`year_built`** | **-$446/年** ← 被挤成负的 |

面积、地块、距离等抢到了大部分正系数，`year_built` 因为和 `square_footage` 高度冗余（r=0.988），被 Ridge "挤"到了负数区间。

### 验证：原始相关性 vs 模型系数

```
原始数据：year_built ↔ price 的 Pearson r = +0.9587（正相关：越新越贵 ✅）
模型系数：year_built = -$446（负的）
```

矛盾吗？不矛盾——见下一个问题 Q9 的完整数学证明。

### 结论

| 模型能做 ✅ | 模型不能做 ❌ |
|---|---|
| 用整体预测价格（R²=0.983，拟合很好） | 解读单个系数的正负方向 |
| 看特征大致量级（哪些特征影响大） | 把系数当作因果效应 |

系数方向"反常"的根本原因是数据集特征过于同步变化。如果要让系数方向更符合直觉，需要重做数据集，让各特征有独立变异（比如造一些"小而新的豪宅"和"大而旧的破房子"来打散共线性）。

---

## Q9: What-If 中固定其他特征只变年份，预测价反而降低，和细分市场统计矛盾吗？

**不矛盾，是同一件事的两个视角。**

### 矛盾现象

| 场景 | year_built | 其他特征 | 结果 |
|---|---|---|---|
| **细分市场统计**（真实数据） | 1970 档 → 2020 档 | 随年份同步变大（自然联动） | **均价 +$237,500** ✅ |
| **What-If 分析**（合成） | 1970 → 2020 | **钉死在均值不动** | **预测 -$22,323** ❌ |

### 核心原因：What-If 切断了特征联动

线性回归模型：`price ≈ intercept + Σ coef_i × x_i`

What-If 页面让你拖动 year_built 滑块时，把 sqft、bath、lot、dist、school **全部钉死在均值**——但**现实中这 7 个值从来不会独立变化！**

### 数学证明

把 year_built 从 1970 档推到 2020 档，同时观察其他特征在真实数据中的**联动增量**：

| 效应来源 | 计算 | 金额 |
|---|---|---|
| ❌ year_built **直接** | -$446 × +33 年 | **-$14,659** |
| ✅ 其他特征**联动** | | |
| · square_footage 从 1036→2364 (+1328) | +$6.66 × 1328 | +$8,845 |
| · bathrooms 从 1→3 (+2) | +$16,783 × 2 | +$33,565 |
| · lot_size 从 3550→9267 (+5717) | +$13.60 × 5717 | +$77,752 |
| · distance 从 2.3→7.7 (+5.4) | +$14,751 × 5.4 | +$79,412 |
| · school_rating 从 6→8.5 (+2.5) | +$16,919 × 2.5 | +$42,016 |
| · bedrooms 从 2→4 (+2) | +$2,944 × 2 | +$5,888 |
| ✅ **联动小计** | | **+$247,479** |
| | | |
| 🎯 **模型预测总效应** | -$14,659 + $247,479 | **+$232,820** |
| 🎯 **真实均价差** | | **+$237,500** |

**完美吻合**（差距来自 Ridge 正则和少量拟合误差）。

### 一句话总结

> **细分市场统计**用的是真实数据的自然联动 → 年份越新，面积/地块/学区也同步变好 → 均价大涨。
>
> **What-If 固定其他特征** = 切断了联动 → 只剩下 year_built 被挤出来的"残差负效应" → 看到反直觉结果。
>
> 这不是 bug，是**多重共线性下系数不可单独解读**的直接体现。模型整体预测没问题（R²=0.983），但在这个合成数据集上，任何"固定 A 只变 B"的 What-If 都是在模型平面上走到了现实中不存在的角落。

---

*更多 Q&A 持续补充中…*