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

*更多 Q&A 持续补充中…*