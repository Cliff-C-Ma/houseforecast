# priceforcast 开工前设计与开发计划（待确认）

> 状态：**方案已确认；阶段 1（唯一契约源 + 任务 1 模型服务 + 容器化 + 自动化测试）已于 2026-12-07 落地**。本文件主体仍是开工前设计记录，第 11 节是当时的确认清单；第 9、10 章为性能与高可用预案，本次不实现。
> 依据：`docs/business_require.md`、`docs/my_require.txt`、`docs/business_require.pdf`、`docs/HousePriceDataset.csv`、`docs/TestDataForPrediction.csv`，以及 2026-12-07 对本机环境的实测结果。
> 说明：需求文档只给出技术约束与「按 Next.js 最佳实践组织代码库」这一条组织要求，并未逐字规定目录结构；下文的目录树是为满足这些要求而提出的**建议方案**，不是需求原文。
> <small>阅读提示：文中以小字出现的「小注」是对紧邻技术词汇的就地解释（是什么、在本项目里干什么、能否替换），不改变方案内容；同一术语通常在首次出现附近解释一次，个别高频词会在相关章节再补一句。</small>

---

## 0. 开工前必须处理的环境缺口（实测）

| 项 | 本机实测 | 需求 / 门槛 | 处理建议 |
| --- | --- | --- | --- |
| 默认 Java | OpenJDK 11.0.28-zulu（sdkman） | Java 21；Spring Boot 3.4.4 要求 Java 17+ | 已装有 JDK 21：`/opt/local/Library/Java/JavaVirtualMachines/jdk-21-macports.jdk/Contents/Home`（21.0.12.1）与 JBR 21.0.8。脚本与 IDEA 里显式设置 `JAVA_HOME` 指向 21 |
| Python | 3.13.12 | Python 3.12+ | 满足；但 `sklearn`、`fastapi`、`pandas` 尚未安装，需为每个 Python 服务建独立 venv |
| scikit-learn 与 3.13 | 未安装 | 需兼容 | 官方 1.8.0 起支持 Python 3.11–3.14，故锁定 `scikit-learn>=1.8` 即可，无需降级 Python |
| Node / npm | v22.23.4 / 10.9.9 | Next.js 16.x 要求 Node ≥ 20.9 | 满足，可用当前活跃 LTS 线 Next.js 16 + React 19 + App Router |
| Docker | CLI 29.7.2 已装，daemon 未运行（Colima socket 不存在） | 任务 1 必须容器化并有 Dockerfile | 演示前先 `colima start`；脚本需检测 daemon，未启动时给出明确报错而非静默失败 |
| Maven / Gradle | Maven 3.8.8（当前跑在 JDK 11 上）；Gradle 7.6.1 | Spring Boot 3.4.4 | 选 **Maven**（3.8+ 可用），并以 JDK 21 运行；Gradle 7.6.1 不支持 Java 21，若用 Gradle 需升到 8.4+ |
| IDE | IntelliJ IDEA CE、PyCharm、Postman 已装；根目录已有 `.idea` | 本机有 IDEA + PyCharm | IDEA 打开 `services/java-market`，PyCharm 分别打开 `services/ml-model` 与 `services/python-bff`，各自独立解释器/SDK，避免整仓索引混乱 |
| Git | `fatal: not a git repository` | 交付物要求「源代码放在 github」 | 待确认后 `git init` 并配置远端；**推送到远端属于外部动作，需你另行授权** |

<small>小注：JDK / OpenJDK = Java 开发工具包（含编译器与运行时），21 是版本号；sdkman 是管理多个 JDK 版本的命令行工具；`JAVA_HOME` 是告诉 Maven / IDEA 用哪个 JDK 的环境变量。JBR 是 JetBrains 自带的运行时。Spring Boot 3.4.4 是 Java 后端框架版本，需 Java 17 以上，本项目按需求用 21。</small>

<small>小注：venv = Python 虚拟环境，让每个服务有独立依赖、互不污染；`requirements.txt` 是依赖清单。sklearn（scikit-learn）= 机器学习算法库，FastAPI = 写 HTTP API 的 Python 框架，pandas = 读 CSV / 做表格计算的库。</small>

<small>小注：LTS = 长期支持版本；Node ≥20.9 是 Next.js 16 的最低运行版本，npm 是 Node 的包管理器。React 是构建界面的 UI 库，TypeScript 是带类型检查的 JavaScript；App Router 是 Next.js「目录即路由」的新一代路由机制。</small>

<small>小注：Docker daemon = 后台真正运行容器的服务，CLI 只是命令行客户端；Colima 在 macOS 上提供这个后台服务（轻量虚拟机），未启动时 `docker` 会连不上 socket（进程间通信文件）。Dockerfile = 「如何把服务打包成镜像」的脚本，镜像 = 容器的只读模板，容器 = 镜像跑起来的实例。</small>

<small>小注：Maven / Gradle 都是 Java 构建工具（下载依赖、编译、打包、跑测试），`pom.xml` 是 Maven 的配置文件；Gradle 7.6.1 太旧，识别不了 Java 21。IDE = 集成开发环境，IDEA 主攻 Java、PyCharm 主攻 Python；SDK / 解释器 是 IDE 用来编译运行代码的运行时。`git init` = 把目录初始化为本地仓库，「远端」是 GitHub 上的仓库地址，「推送」是把本地代码上传远端（对外动作）。</small>

---

## 1. 对需求的理解与业务汇总

### 1.1 一句话理解
这是一套**「单一模型能力 + 双技术栈消费端」**的面试演示系统：先把一份房价数据训练成可容器化的回归模型 API，再由一个统一的 Next.js 门户，分别用 Python 后端和 Java 后端以两种业务视角消费同一个模型。

<small>小注：回归模型 = 预测连续数值（这里是房价）的模型，区别于判断类别的分类模型；「模型 API」= 把模型包成可通过 HTTP 调用的接口。「消费端」= 调用这个模型能力的一方；「门户」= 一个统一入口网站，里面挂多个子应用。Next.js 是基于 React 的全栈 Web 框架，同时负责页面渲染和部分服务端逻辑；「双技术栈」指两个子应用分别用 Python 与 Java 写后端。</small>

### 1.2 业务主线
`数据集 → 训练与评估 → 模型服务（predict / model-info / health）→ 三类消费`：
1. **单处房产估值**：录入模型全部特征 → 校验 → 得到预测价 → 表格与图表展示 → 存入历史 → 多房产并排对比。
2. **市场层面分析**：对住房数据集做聚合统计与细分市场筛选 → 可视化仪表板 → 用模型做 what-if 假设分析 → 结果导出 CSV / PDF → 响应式表格排序筛选。
3. **模型自省与可用性**：model-info 提供系数与性能指标（用于解释模型、支撑 what-if 的口径），health 提供健康检查（用于门户与脚本判断演示是否就绪）。

<small>小注：`predict` / `model-info` / `health` 是三个 HTTP 端点（URL + 请求方法）：分别用于「给特征算价格」「查模型系数与指标」「告诉调用方服务是否就绪」。what-if 假设分析 = 改动某一个特征（如面积 +100、学区评分 +1）再看预测价变化，用来做敏感性分析。「聚合统计」= 对一组数据算均值、中位数、计数等汇总值；「响应式表格」= 在手机 / 平板 / 桌面不同宽度下都能用的表格。</small>

### 1.3 按能力域归纳需求条目（仅归类，不增删）
- **模型服务**：回归模型、容器化部署、3 个端点、单条与批量预测、模型系数与性能指标、健康检查、Swagger/OpenAPI 现场演示。
- **门户外壳**：共享布局与应用间导航、App Router 路由、跨应用一致设计系统、布局级 loading 与 error 状态。
- **应用 1**：全字段表单、客户端校验与错误提示、表格 + 图表双展示、历史记录、并排对比；Python 后端处理提交、集成模型容器、数据校验与错误处理。
- **应用 2**：交互式仪表板、细分市场筛选、what-if 工具、CSV/PDF 导出、可排序筛选的响应式表格；Java 后端提供 REST 端点、聚合统计、集成模型容器、缓存优化。
- **技术质量**：App Router、服务端/客户端组件划分、RSC 初始数据加载、数据获取策略、自定义 hooks；Tailwind CSS 响应式、WCAG 可访问组件、加载态与错误边界、平滑过渡、现代统一的 UI；客户端状态管理、表单状态与校验、高效数据获取、API 通信与错误状态；按 Next.js 最佳实践组织代码库。
- **交付**：任务 1 为 GitHub 源码 + Dockerfile + 面试现场 Swagger 演示；任务 2 为 GitHub 源码 + 面试现场演示。

<small>小注：Swagger / OpenAPI = 一套描述 HTTP 接口的标准，以及由它自动生成的网页版接口文档，可在浏览器里直接填参数点 Execute 试调用；任务 1 的现场演示就靠它。</small>

<small>小注：App Router = Next.js 的目录式路由；`loading.tsx` / `error.tsx` 是框架约定的两个文件，分别在页面加载中、出错时自动显示；「布局级」指这两个状态由共享外壳统一管理，而不是每页各写一份。RSC（React Server Components）= 在服务端渲染、不把代码下发浏览器的组件，适合首屏取数；`hooks` = React 里封装可复用状态逻辑的函数（约定以 use 开头）。「数据获取策略」= 决定哪些数据在服务端取、哪些在浏览器取、如何缓存与去重；「客户端状态管理」= 表单输入、筛选条件、历史列表这些浏览器内存里的数据如何存放与同步。</small>

<small>小注：Tailwind CSS = 一套「工具类」CSS 框架，直接在 JSX 里写 `flex`、`p-4`、`text-sm` 这类小类来排版，不用另写大量样式表；本项目用它做响应式布局与统一设计系统。WCAG = Web 内容无障碍指南，规定对比度、键盘可达、表单标签等要求。「错误边界」= 捕获子组件渲染错误并显示兜底界面的机制；「平滑过渡」= 页面/状态切换时的动画，不让界面突然跳动。</small>

<small>小注：REST 端点 = 按 HTTP 动词（GET / POST）+ URL 组织的接口；「集成模型容器」= 后端通过 HTTP 调用任务 1 的容器，不是把模型代码复制过来（详见第 2 节小注）；「缓存优化」= 把算过的结果暂存，下次相同条件直接返回，避免重复计算。</small>

### 1.4 建议明确的范围边界（非需求原文，待确认）
需求未提及登录/权限、多租户、真实房源数据库、在线学习、生产级监控与告警，建议本次**不实现**；历史记录用本机 SQLite、缓存用进程内 Caffeine，避免为演示引入额外中间件。若你希望覆盖，请在本轮确认时指出。

<small>小注：SQLite = 无需单独安装、直接读写本机文件的轻量数据库，这里存「估算历史」；Caffeine = 跑在 Java 进程内存里的高性能缓存库，这里缓存聚合统计结果。「进程内」意味着它们随服务一起启停，不占额外端口、不算独立服务。GitHub 源码交付 = 代码进仓库，不等于部署到云上。</small>

<small>小注（关于一键替换）：可以替换。设计上把两者都藏在接口后面——历史读写只经 `services/python-bff/app/db/` 的仓储接口，缓存只经 `services/java-market/.../cache/` 的缓存接口；业务代码与前端不直接依赖 SQLite / Caffeine 的 API。将来换 PostgreSQL / Redis 时，只需新增一个适配器实现、改配置（连接串 / 环境变量）与依赖，替换点集中在这两个目录，接口与调用方不动；这也是第 4.1 节「运行时依赖隔离」的目的。此为建议的实现约定，待确认后落地。</small>

---

## 2. 任务 1 与任务 2 的联系

| 维度 | 联系 | 依据 |
| --- | --- | --- |
| 依赖方向 | 任务 2 的两个后端**都**要调用任务 1 的模型容器；任务 1 不反向依赖任务 2 | 需求原文「与任务 1 的回归模型容器集成」在 App 1、App 2 后端各出现一次 |
| 唯一模型来源 | 模型只在任务 1 服务中训练与加载，两个后端只做编排、校验、聚合与展示，不复制模型 | 「回归模型容器」「ML 模型容器」「both capable of interacting with the ML model from Task 1」 |
| 接口契约 | `predict`（单条/批量）供估值表单与 what-if 使用；`model-info` 的系数与指标供解释与展示；`health` 供门户与脚本判断可用性 | 任务 1 的三个端点 |
| 字段契约 | 表单「包含模型的所有字段」意味着前端表单、Python BFF、Java 后端、模型输入必须**同一套字段名、顺序、类型与取值范围** | 应用 1 前端 i；应用 2 的 what-if 与聚合统计 |
| 数据契约 | 训练集产出模型与性能指标；另一份 CSV 作为演示输入，驱动单条/批量预测与批量 what-if | 数据集文件与 `model-info` 的性能指标要求 |
| 错误传导 | 模型服务不可用或返回校验错误时，两个应用都要在布局/页面级呈现错误状态，不能只靠控制台报错 | 「妥善处理加载与错误状态」「API 通信与错误状态」 |
| 部署耦合 | 任务 1 必须先就绪（容器 + health 通过），两个后端才能启动自检通过，门户最后启动 | 容器化交付物 + 依赖链 |

<small>小注：「回归模型容器」与「ML 模型容器」是需求原文对同一个东西的两种叫法：任务 1 用 Dockerfile 打出来的那个 Docker 容器，里面跑 FastAPI 服务并加载训练好的回归模型，对外提供 `predict` / `model-info` / `health`。两个后端都是它的调用方（客户端），负责校验、编排、聚合与展示，绝不自己再训练或加载一份模型——这样系数和指标只有一处来源。ML 是 Machine Learning（机器学习）的缩写。</small>

<small>小注：BFF（Backend For Frontend）= 为前端页面量身定做的后端层，负责校验请求、调用下游、组织响应；`python-bff` 即应用 1 的这一层。「契约」= 双方事先约定好的字段名、类型、顺序与错误格式；OpenAPI 描述 HTTP 接口，JSON Schema 描述数据形状，把两者写进 `contracts/` 后，Python / Java / TypeScript 三侧可并行开发、互不猜字段。「编排」= 按业务顺序串起多次下游调用。</small>

**关键结论**：任务 1 是共享的「能力底座」，任务 2 是两种「业务视角」；两者之间应通过 `contracts/` 下的 OpenAPI + JSON Schema 固化契约，而不是靠口头约定，这样双语言后端与前端能并行开发、互不猜字段。

---

## 3. 两个任务的难点与注意点

### 3.1 任务 1（模型 API）
1. **样本量与指标可信度**：实测仅 50 行带标签样本，且第 31–50 行是前 20 行的扰动副本（约 20 个独立模板），随机划分会造成数据泄漏、指标虚高；建议按模板分组划分 + KFold/LOOCV，并在 `model-info` 中如实标注评估口径与目标列双峰分布（详见第 8 节）。
2. **特征契约**：系数按特征顺序输出，必须把「字段名 → 顺序 → 类型 → 范围」固化成单一 schema；实测为 7 个 snake_case 全数值字段，两份 CSV 名称与顺序完全一致。单条与批量输入用同一校验器，避免两套逻辑。
3. **单条 / 批量双形态**：`predict` 需同时接受一个对象与一个对象数组，返回结构要保持可预期（建议统一为数组 + 明确索引），并在 OpenAPI 里写清楚。
4. **可复现性**：固定随机种子、锁定 `requirements.txt`、把 `model.joblib` 与 `metrics.json` 作为构建产物；容器启动时校验模型文件与 schema 版本一致。
5. **量纲与共线性**：`lot_size`≈10³、`price`≈10⁵、`year_built`≈2000，必须标准化；特征间强共线性会让线性系数不稳定，建议 Ridge，并在 `model-info` 注明系数不可作因果解读。
6. **容器化细节**：Python 3.13 基础镜像、依赖安装、非 root 用户、只暴露 8000、`health` 就绪判定；模型产物是打进镜像还是挂载，需要明确一种并写进 Dockerfile 与 compose。
7. **数据细节**：两文件均带 UTF-8 BOM，解析需 `utf-8-sig`；测试集存在 3 处略超训练边界的外推值，校验层应放行并给出 warning 而非硬拒；面积/距离/币种单位无文档，需在 OpenAPI 与 UI 显式写明假设。
8. **演示可操作性**：Swagger/OpenAPI 必须能直接填入示例值点「Execute」，示例值应取自 `TestDataForPrediction.csv`（10 行），避免面试现场手敲字段。

<small>小注：KFold / LOOCV = 交叉验证的两种切分方式（把 50 行轮流当验证集），小样本下比一次性 80/20 划分更稳；「数据泄漏」= 几乎相同的记录同时进训练和验证集，导致指标虚高；「双峰」= 价格集中在低、高两档，中间有空档。</small>

<small>小注：snake_case = 用下划线命名（如 `square_footage`）；schema = 对数据结构的正式定义；`model.joblib` 是用 joblib 库序列化保存的模型文件，`metrics.json` 存评估指标，`feature_schema.json` 存特征顺序，三者合称「模型产物」。随机种子决定随机过程能否复现，锁定依赖版本则保证换台机器结果一致。</small>

<small>小注：量纲 = 数值的数量级（10³ 与 10⁵ 混在一起会让系数不可比）；StandardScaler = 把各特征缩放到同一量纲的预处理器；Pipeline = 把预处理与模型串成一条可整体保存的流程；Ridge = 带正则化的线性回归，缓解「多重共线性」（多个特征同步变化导致系数不稳定）。</small>

<small>小注：非 root 用户 = 容器里不用管理员账号运行，降低风险；「只暴露 8000」= 仅把这一个端口映射给宿主机；「镜像里打包 vs 挂载」= 模型文件随镜像固化，还是启动时从宿主机目录挂进去，两种做法要选一种固定下来；compose = 用一份 YAML 文件定义容器怎么起。YAML 是一种以缩进表示层级的配置格式。</small>

<small>小注：UTF-8 BOM = 文件开头的隐藏字节 `\ufeff`，`utf-8-sig` 是能自动跳过它的编码名；「外推」= 输入超出训练数据见过的范围，模型仍会给出数值但可信度下降，因此放行并附 warning（告警提示）而不是硬拒；sqft / km / 币种 是数据集没写明的单位假设，要在接口描述和表单标签里写明，避免把「平方英尺」当成「平方米」。</small>

### 3.2 任务 2（门户与双后端）
1. **RSC / 客户端组件边界**：初始数据（模型字段、聚合统计、历史）用 Server Components 加载，表单、筛选、图表交互下沉为最小客户端组件；`use client` 不要打在页面根上。
2. **布局级状态**：`app/layout.tsx` 的共享导航必须配 `loading.tsx` 与 `error.tsx`，且两个应用切换时不能整页闪烁；错误边界要能恢复。
3. **设计系统一致性**：两个应用共用 `components/ui`、Tailwind token 与图表配色，不能各写一套；WCAG 要求表单标签、焦点态、对比度、键盘操作、图表文本替代。
4. **表单与状态**：全字段表单 + 客户端校验 + 服务端二次校验双重实现，错误提示要逐字段；历史记录需考虑持久化位置与刷新后仍在；对比视图要处理字段缺失与不同房产的归一化。
5. **Java 侧聚合与缓存口径**：聚合统计的分组维度、均值/中位数/计数口径要写死并测试；缓存键必须包含筛选条件，what-if 这类「每次输入都不同」的请求不应命中缓存；要有缓存命中率或至少命中断言的测试。
6. **导出功能**：CSV 容易，PDF 需选定方案（服务端生成或浏览器打印样式），且导出内容必须与当前筛选/排序结果一致；中文字体在 PDF 里是常见坑。
7. **双后端一致性**：两侧对模型超时、重试、错误映射、CORS、端口、字段名必须行为一致；建议在 `contracts/` 提供共享契约测试，两侧都跑同一组用例。
8. **演示稳定性**：面试现场通常无外网，依赖必须预装、镜像预构建；一键脚本要在启动后自动跑健康检查并打印四个可访问地址。

<small>小注：`use client` 是 Next.js 的标记，写了才把组件下发到浏览器执行；Server Components 默认只在服务端跑，适合取数；`app/layout.tsx` 是所有页面共享的外壳，配 `loading.tsx` / `error.tsx` 后就能在布局层统一显示加载中与出错态。「归一化」= 把不同量纲的字段换算到可比尺度，方便并排对比。</small>

<small>小注：设计系统 = 一套可复用的按钮、表单、表格、配色与间距规范；Tailwind token 指写在 `tailwind.config.ts` 里的颜色 / 字号 / 间距变量，两个应用共用同一份才不会各写一套。WCAG 落地到本项目就是：每个输入框有可见标签、键盘能走完流程、图表有文字替代、颜色对比度达标；「焦点态」= 键盘 Tab 到某元素时的可见高亮。</small>

<small>小注：缓存键 = 用来区分「哪次查询结果」的标识，必须把筛选条件算进去，否则不同筛选会串数据；what-if 每次输入都不同，缓存没意义。「错误映射」= 把下游的 500 / 超时 / 422 翻译成前端能展示的统一错误对象；CORS = 浏览器对「不同端口 / 域名」请求的限制，若前端直连不同端口的后端需要放行，改走服务端转发则不触发。「超时 / 重试」= 下游迟迟不回时等待多久、是否再试一次。</small>

<small>小注：PDF 中文乱码通常因为生成环境缺中文字体，需在选定方案后把字体一起打包；「浏览器打印样式」指用 CSS 的 `@media print` 让浏览器「另存为 PDF」，「服务端生成」指后端用库直接产出 PDF 文件。「健康检查」= 一个轻量 URL，脚本轮询它判断服务是否真正可用，而不只是进程活着。</small>

---

## 4. 代码架构与目录结构（适配 IDEA + PyCharm）

### 4.1 组织原则
- **单仓库多模块（monorepo）**：一个 GitHub 仓库承载全部交付物，但每个服务是**可独立打开、独立构建、独立测试**的工程，IDE 互不干扰。
- **契约先行**：`contracts/` 是唯一字段与接口来源，Python / Java / TypeScript 三侧从它生成或校验类型，避免三份手写 DTO 漂移。
- **运行时依赖隔离**：两个 Python 服务各有自己的 venv 与 `requirements.txt`；Java 用 Maven `pom.xml`；门户用 `package.json`；不共享运行时依赖。
- **门户遵守 App Router 约定**：路由即目录，共享布局与状态文件放在 `app/`，可复用 UI 在 `components/`，逻辑在 `hooks/` 与 `lib/`。

<small>小注：monorepo = 一个 Git 仓库放多个可独立构建的服务；「契约先行」= 先定接口再写实现；DTO = 各语言里表示请求 / 响应数据的对象，三侧手写容易不一致，所以从同一份 schema 生成或校验。</small>

<small>小注：`requirements.txt`（Python）、`pom.xml`（Maven / Java）、`package.json`（Node）分别是三种语言的依赖清单，互不共享，避免版本冲突；`app/` 放路由页面、`components/` 放可复用 UI、`hooks/` 放状态逻辑、`lib/` 放纯工具函数，是 App Router 项目的常见分层。把「依赖隔离」和「接口背后替换」结合起来，就是 1.4 节所说 SQLite / Caffeine 可一键换掉的原因。</small>

### 4.2 建议目录树
```text
priceforcast/
├── docs/                                  # 需求与数据（只读输入）
│   ├── business_require.pdf
│   ├── business_require.md
│   ├── HousePriceDataset.csv
│   ├── TestDataForPrediction.csv
│   ├── my_require.txt
│   └── project_design.md                  # 本文档
├── contracts/                             # 唯一契约源
│   ├── openapi/                           # ml-model / python-bff / java-market 的 OpenAPI 3.1
│   ├── schemas/                           # 特征字段 JSON Schema：名称、顺序、类型、范围、单位
│   └── README.md
├── services/
│   ├── ml-model/                          # 任务 1（PyCharm 工程根）
│   │   ├── app/                           # main.py、schemas.py、model.py、train.py、metrics.py、config.py
│   │   ├── artifacts/                     # model.joblib、metrics.json、feature_schema.json
│   │   ├── tests/{unit,integration,features,steps}/
│   │   ├── Dockerfile                     # 任务 1 明确要求的交付物
│   │   ├── requirements.txt
│   │   └── README.md
│   ├── python-bff/                        # 应用 1 Python 后端（PyCharm 工程根）
│   │   ├── app/                           # main.py、routers/、schemas.py、clients/ml_client.py、
│   │   │                                 # db/（SQLite 历史）、services/（对比聚合）
│   │   ├── tests/{unit,integration,features,steps}/
│   │   └── requirements.txt
│   └── java-market/                       # 应用 2 Java 后端（IDEA 工程根）
│       ├── pom.xml                        # Spring Boot 3.4.4、Java 21、Caffeine、Cucumber、WireMock
│       ├── src/main/java/.../              # controller / service / client / cache / dto / config
│       ├── src/main/resources/application.yml
│       └── src/test/{java,resources/features}
├── portal/                                # Next.js 16 App Router
│   ├── app/
│   │   ├── layout.tsx / loading.tsx / error.tsx / globals.css / page.tsx
│   │   ├── (portal)/estimator/             # 表单、结果、历史、对比
│   │   └── (portal)/market/                # 仪表板、筛选、what-if、导出、数据表
│   ├── components/{ui,charts,tables,forms}/ # 共享设计系统
│   ├── hooks/                              # usePrediction、useHistory、useMarketFilters、useExport
│   ├── lib/                                # API client、schema 校验、格式化
│   ├── tests/{unit,e2e,a11y}/
│   └── package.json / tailwind.config.ts / next.config.ts
├── tests/
│   ├── features/                           # 跨服务共享的 Gherkin 场景
│   └── e2e/                                # Playwright 全链路用例
├── infra/docker-compose.yml                # 至少编排 ml-model；可选全量编排
├── scripts/                                # start-all.sh、stop-all.sh、health-check.sh、train.sh
├── .github/workflows/ci.yml
└── README.md                               # 架构、端口、启停、演示步骤
```

<small>小注：`(portal)/estimator` 里的括号是 App Router 的「路由组」，只用来组织目录、不出现在 URL 里；`layout.tsx` / `loading.tsx` / `error.tsx` 是框架约定文件名；`tailwind.config.ts` 管设计 token，`next.config.ts` 管框架配置，`globals.css` 放全局样式。`routers/` 放接口入口、`clients/` 放调用下游的 HTTP 客户端、`services/` 放业务逻辑、`db/` 放历史读写（替换 SQLite 只动这里）、`cache/` 放缓存适配（替换 Caffeine 只动这里）、`dto/` 放请求响应对象。</small>

<small>小注：`contracts/openapi/` 放接口描述文件（OpenAPI 3.1 是该规范的版本号），`contracts/schemas/` 放字段定义（JSON Schema），二者是「唯一契约源」；`artifacts/` 放模型与指标产物；`tests/features/` 放 Gherkin 行为场景，`steps/` 放场景对应的胶水代码；`infra/docker-compose.yml` 是容器编排文件，`.github/workflows/ci.yml` 是 CI 流水线定义。Playwright 驱动真实浏览器做端到端测试，`a11y` 是 accessibility（无障碍）的缩写，`e2e` 是 end-to-end（端到端）。</small>

### 4.3 IDE 与工程对应
| IDE | 打开的目录 | SDK / 解释器 |
| --- | --- | --- |
| PyCharm | `services/ml-model` | 独立 venv（Python 3.13） |
| PyCharm | `services/python-bff` | 独立 venv（Python 3.13） |
| IntelliJ IDEA CE | `services/java-market` | Project SDK = JDK 21，Maven 3.8+ |
| IDEA（JS 支持）或 VS Code | `portal` | Node 22 |

<small>小注：「SDK / 解释器」在这里指 IDE 选哪个运行时来编译和运行代码；IDEA CE 是免费社区版，原生支持 Java / Maven，写 TypeScript 需插件或改用 VS Code；PyCharm 每个工程可单独指定一个 venv，所以两个 Python 服务各开一个窗口最省事。根目录已有的 `.idea` 是 IDEA 的项目配置目录，保留即可。</small>

---

## 5. 服务数量与启停方案

### 5.1 共 4 个服务
| # | 服务 | 运行形态 | 端口 | 依赖 | 健康检查 |
| --- | --- | --- | --- | --- | --- |
| 1 | `ml-model`（任务 1） | **Docker 容器**（Dockerfile 交付物） | 8000 | 无（最底层） | `GET /health`、`/docs` |
| 2 | `python-bff`（应用 1 后端） | 本机进程 uvicorn | 8001 | ml-model | `GET /health` |
| 3 | `java-market`（应用 2 后端） | 本机进程 Spring Boot | 8080 | ml-model | `GET /actuator/health` 或自定义 |
| 4 | `portal`（统一门户） | 本机进程 Next.js | 3000 | 2、3 | `GET /` |

- SQLite（估算历史）与 Caffeine（缓存）都是**进程内/本机文件**，不是独立服务，因此不计入部署数量。
- 若把 2、3、4 也容器化，服务数量仍是 4，只是运行形态变为 4 个容器；若额外引入 Postgres + Redis，则变成 6 个，**不建议**用于面试演示。

<small>小注：表格第 1 行 `ml-model` 就是「回归模型容器 / ML 模型容器」的实体：一个 Docker 容器，内含 FastAPI + 训练好的模型，只开 8000 端口，另外三个服务都通过 `ML_MODEL_URL` 找到它；`/docs` 是它自动生成的 Swagger 页面。uvicorn 是运行 FastAPI 的 Python 服务器；`mvn spring-boot:run` 是启动 Spring Boot 的 Maven 命令；`/actuator/health` 是 Spring Boot 自带健康检查地址（Actuator 是它的运维监控模块），也可以自定义一个 `/health`。「端口」= 服务在本机监听的门牌号，四个服务各占一个避免冲突。</small>

<small>小注：SQLite / Caffeine 随进程启停、不占端口，所以是 4 个服务而不是 6 个；Postgres（PostgreSQL）是独立部署的关系型数据库，Redis 是独立部署的内存缓存服务，只有把历史或缓存换成它们时才会多出 2 个需要单独启停、配置连接串的服务。替换方式见 1.4 节的小注：改适配器 + 配置，不动业务代码。</small>

### 5.2 启动顺序（依赖自底向上）
1. `colima start`（确保 Docker daemon 就绪）。
2. `docker compose -f infra/docker-compose.yml up -d ml-model`（或 `docker build -t priceforcast/ml-model services/ml-model && docker run ...`）。
3. 轮询 `http://localhost:8000/health` 直到通过；未通过则中止后续启动。
4. 启动 `python-bff`：`venv/bin/uvicorn app.main:app --port 8001`。
5. 启动 `java-market`：`JAVA_HOME=<JDK21> mvn spring-boot:run`（或 `java -jar target/*.jar`）。
6. 启动 `portal`：`npm run dev`（演示可用 `npm run build && npm run start`）。
7. `scripts/health-check.sh` 汇总四个地址并打印，供面试直接打开。

<small>小注：`colima start` 启动 macOS 上的容器运行时；`docker compose up -d` 按 YAML 后台启动容器（`-d` = detached 后台运行）；`docker build -t` 按 Dockerfile 生成镜像并打标签，`docker run` 手动起容器；`venv/bin/uvicorn` 用虚拟环境里的服务器启动 FastAPI（`app.main:app` 指模块里的 FastAPI 实例）；`mvn spring-boot:run` 直接运行源码，`java -jar` 运行打好的 jar 包（Java 的可执行压缩包）；`npm run dev` 是开发模式（改代码即时刷新），`build + start` 是先编译再启动的生产模式，演示更稳。「轮询 health」= 每隔一小段时间请求健康检查，通过才继续下一步。</small>

### 5.3 停止顺序（反向）
`portal` → `java-market` → `python-bff` → `ml-model` 容器 → 可选 `colima stop`。

### 5.4 一键与单独操作
- 一键：`scripts/start-all.sh` / `scripts/stop-all.sh`，内部按上述顺序、记录 PID、失败即回滚并打印日志位置。
- 单独：每个服务 README 给出各自的 `uvicorn` / `mvn` / `npm` / `docker compose` 命令，便于只改一个模块时快速重启。
- 环境变量集中约定：`ML_MODEL_URL=http://localhost:8000`、`PYTHON_BFF_URL`、`JAVA_MARKET_URL`、`JAVA_HOME`、各服务 `PORT`；门户通过 Route Handlers 或服务端环境变量访问后端，避免浏览器侧 CORS 混乱。

<small>小注：环境变量 = 不写死在代码里的配置，换端口 / 换地址只改它；Route Handlers 是 Next.js 里写在 `app/api/` 下的服务端接口，可替浏览器转发后端请求；CORS 是浏览器对不同端口 / 域名请求的限制，走服务端转发就不触发；PID 是进程编号，脚本靠它精确停止对应服务；「回滚」= 启动时某步失败就把已启动的服务按反序停掉，不留半套环境。</small>

---

## 6. 三张架构图

> 对话中已给出内联可视图；此处保留 Mermaid 源码，便于 GitHub 直接渲染。

<small>小注：Mermaid = 用文本描述流程图的语法，GitHub 会把这段代码块直接渲染成图；`flowchart TB` 表示自上而下（Top-Bottom）布局，`-->` 是普通调用，`-.->` 是管理 / 编排关系。三张图分别回答「业务上谁用谁」「技术上怎么分层」「部署时跑在哪、什么端口」。</small>

### 6.1 业务逻辑架构图
```mermaid
flowchart TB
  U["业务用户 / 面试演示"] --> P["统一 Next.js 门户"]
  P --> A1["应用 1 · 房产价值估算器<br/>表单校验 / 结果图表 / 历史 / 对比"]
  P --> A2["应用 2 · 房产市场分析<br/>仪表板 / 筛选 / what-if / 导出"]
  A1 --> M["任务 1 · 房价预测模型服务<br/>predict / model-info / health"]
  A2 --> M
  D1["HousePriceDataset.csv<br/>训练与评估"] --> M
  D2["TestDataForPrediction.csv<br/>演示输入"] --> M
```

### 6.2 技术架构图
```mermaid
flowchart TB
  B["浏览器 · Next.js 16 App Router<br/>RSC / Tailwind / hooks / loading / error"] --> R["路由与数据获取<br/>estimator · market · Route Handlers"]
  R --> PY["Python FastAPI<br/>Pydantic / SQLite / 模型客户端"]
  R --> JV["Java 21 Spring Boot 3.4.4<br/>REST / 聚合 / Caffeine 缓存"]
  PY --> ML["FastAPI + Scikit-learn<br/>OpenAPI / Swagger / joblib"]
  JV --> ML
  DATA["CSV 数据集 · SQLite · model.joblib"] --> ML
```

### 6.3 部署架构图
```mermaid
flowchart TB
  U["浏览器 :3000"] --> P["portal :3000<br/>npm run dev / start"]
  P --> PY["python-bff :8001<br/>uvicorn 本机进程"]
  P --> JV["java-market :8080<br/>Maven + JDK 21 本机进程"]
  PY --> ML["ml-model :8000<br/>Docker 容器 · Dockerfile"]
  JV --> ML
  S["scripts/start-all.sh · stop-all.sh<br/>infra/docker-compose.yml"] -.-> ML
  S -.-> PY
  S -.-> JV
  S -.-> P
```

---

## 7. 基于 TDD 与 BDD 的开发方式

> 细化到具体用例编号、Gherkin 场景与需求→用例追踪矩阵的版本见 `docs/test_plan.md`。

### 7.1 执行节奏
每个功能点按固定顺序推进，不先写实现：
1. **BDD 场景**：先在 `tests/features/*.feature` 用 Gherkin 写清「给定 / 当 / 那么」，作为验收标准。
2. **Red**：写单元测试 / 契约测试 / step definitions，运行并确认**失败**。
3. **Green**：写最小实现让测试通过。
4. **Refactor**：重构并保持全绿；补充集成与 E2E 用例。
5. 每个服务提交前跑本服务全套测试，主线合并跑 CI 全链路。

<small>小注：TDD = 测试驱动开发（先写失败测试再写实现）；BDD = 行为驱动开发（先用自然语言写验收场景）；Gherkin 是 BDD 的 `Feature / Scenario / Given / When / Then` 语法；Red-Green-Refactor 是 TDD 的「失败 → 通过 → 重构」三步；step definitions 是把 Gherkin 句子接到真实代码上的胶水层。CI（Continuous Integration）= 每次提交自动跑测试的流水线；`.feature` 是 Gherkin 文件的扩展名。</small>

### 7.2 分层测试与工具矩阵
| 层 | ML 模型服务 | Python BFF | Java 后端 | 门户 |
| --- | --- | --- | --- | --- |
| 单元 | pytest | pytest | JUnit 5 + Mockito | Vitest + React Testing Library |
| BDD | pytest-bdd | pytest-bdd | Cucumber-JVM | Playwright（可接 playwright-bdd） |
| 契约 | schemathesis（按 OpenAPI 模糊测试） | 共享 JSON Schema 校验 | 同一份 schema + Spring Cloud Contract 风格断言 | 由契约生成的 TS 类型 |
| 集成 | TestClient + 真实模型产物 | respx mock ML / 临时 SQLite | MockMvc + WireMock mock ML / 缓存命中断言 | MSW mock 后端 |
| 端到端 | — | — | — | Playwright 全链路（真实四服务） |
| 无障碍 / 质量 | — | — | — | axe-core（WCAG）、Lighthouse（可选） |

<small>小注（后端测试）：pytest 是 Python 测试框架，pytest-bdd 让它执行 Gherkin；JUnit 5 是 Java 测试框架，Mockito 造「假对象」隔离依赖，Cucumber-JVM 是 Java 侧的 BDD 运行器。schemathesis 会按 OpenAPI 自动生成大量边界请求做「模糊测试」（fuzzing）；TestClient 不启网络就能测 FastAPI；respx / WireMock / MSW 分别拦截 Python、Java、前端发出的 HTTP 请求，用假响应替代真实下游（统称 mock）；MockMvc 不启服务器就能测 Spring 控制器。Spring Cloud Contract 风格断言 = 用同一份契约同时校验服务提供方与消费方。</small>

<small>小注（前端测试）：Vitest 是跑得快的单元测试器，React Testing Library（RTL）按「用户看得见的元素」断言组件；Playwright 驱动真实浏览器做端到端（E2E）测试，playwright-bdd 让它也能跑 Gherkin；axe-core 自动扫描 WCAG 违规；Lighthouse 评估性能 / 可访问性等指标。「由契约生成的 TS 类型」= 前端的 TypeScript 类型不必手写，从 schema 生成即可，字段改了会编译报错。</small>

### 7.3 首批 Gherkin 场景草案（待确认后落地）

<small>小注：这段是 Gherkin 草案。`Feature` = 一个能力，`Scenario` = 一条验收场景，`Given / When / Then` = 前置条件 / 动作 / 期望结果；`Scenario Outline + Examples` 是用多组数据跑同一场景；`Background` 是各场景共用的前置条件。它先于实现存在，用来判定「做完了没有」。</small>

```gherkin
Feature: 单条与批量房价预测
  Scenario: 用测试集的一行做单条预测
    Given 模型服务健康且已加载 model.joblib
    When 用 TestDataForPrediction.csv 的第 1 行调用 POST /predict
    Then 返回 200 且包含一条非负预测价格
  Scenario: 批量预测保持输入顺序
    When 用测试集全部行调用 POST /predict
    Then 返回条数与输入一致且顺序一一对应
  Scenario: 非法特征被拒绝
    When 提交缺少必填字段的请求
    Then 返回 422 且错误信息指明缺失字段

Feature: 模型信息与可解释性
  Scenario: 系数与指标可查
    When 调用 GET /model-info
    Then 返回每个特征的系数、截距、评估指标与训练口径

Feature: 估值器业务流
  Scenario: 估算结果可展示、留存、对比
    Given 打开 /estimator 并填完所有模型字段
    When 提交表单
    Then 同时看到表格与图表结果、历史记录新增一条、且可加入对比视图

Feature: 市场分析业务流
  Scenario: 筛选、what-if 与导出一致
    Given 打开 /market 并选择细分市场筛选条件
    When 运行 what-if 并导出 CSV
    Then 表格、图表、what-if 结果与导出内容使用同一筛选口径
  Scenario: 模型不可用时门户给出错误状态
    Given 模型容器已停止
    When 打开任一应用
    Then 布局级错误状态可见且不出现未捕获异常
```

<small>小注：场景里的 `200` / `422` 是 HTTP 状态码（成功 / 参数校验失败）；`POST /predict`、`GET /model-info` 指请求方法与路径；「模型容器已停止」是故意制造的故障场景，用来验证两个应用的错误态，属于第 9 条「自动化测试所有功能」的一部分。</small>

### 7.4 「自动化测试所有功能」的覆盖矩阵
| 需求能力 | 单元 | 契约 | 集成 | E2E | 无障碍 |
| --- | --- | --- | --- | --- | --- |
| predict 单条 / 批量、入参校验 | ✓ | ✓ | ✓ | ✓ | — |
| model-info 系数与指标、health | ✓ | ✓ | ✓ | ✓（health 汇总页） | — |
| Dockerfile 构建与容器启动 | — | — | ✓（构建并跑 health） | ✓ | — |
| 门户统一导航 / 布局 / loading / error | ✓ | — | ✓ | ✓ | ✓ |
| 全字段表单 + 客户端校验 + 提示 | ✓ | ✓ | ✓ | ✓ | ✓ |
| 表格 + 图表双展示 | ✓ | — | ✓ | ✓ | ✓ |
| 历史记录、并排对比 | ✓ | — | ✓ | ✓ | ✓ |
| 仪表板 / 细分筛选 / 排序筛选表格 | ✓ | — | ✓ | ✓ | ✓ |
| what-if、缓存命中与失效 | ✓ | ✓ | ✓ | ✓ | — |
| CSV / PDF 导出 | ✓ | — | ✓ | ✓ | — |
| App Router / RSC / hooks / 数据获取策略 | ✓ | — | ✓ | ✓ | — |
| 响应式布局、WCAG、平滑过渡 | ✓ | — | — | ✓ | ✓ |
| 双后端错误映射、超时、CORS | ✓ | ✓ | ✓ | ✓ | — |
| BOM 解析、边界外推 warning、聚合 `count` 与样本量提示 | ✓ | ✓ | ✓ | ✓ | — |
| 训练/评估口径、近似重复不泄漏、系数与特征顺序一致 | ✓ | — | ✓ | — | — |

CI（`.github/workflows/ci.yml`）：按 Python 3.13 / JDK 21 / Node 22 三个 job 并行跑单元与契约测试，再用 compose 起真实 `ml-model` 跑集成，最后跑 Playwright E2E 与 axe；覆盖率设阈值，未达标阻断合并。

<small>小注：覆盖矩阵里的「单元 / 契约 / 集成 / E2E / 无障碍」是五个测试层次，越往右越接近真实用户、跑得越慢；「✓」表示该能力在该层有用例，「—」表示该层不适用。覆盖率 = 被测试执行到的代码比例，设阈值是为了防止新功能不带测试就合并；job = CI 里一个独立并行执行的任务。</small>

---

## 8. 两份 CSV 的实测分析与项目用途

> 以下数据来自对两份 CSV 的完整读取与逐格核对（含 BOM 检查），未修改任何数据文件。

### 8.1 文件角色与结构

| 文件 | 角色 | 数据行 | 列数 | 标签列 |
| --- | --- | --- | --- | --- |
| `HousePriceDataset.csv` | 带标签训练数据集，即任务 1 所说「随附数据集」 | 50 | 9（`id` + 7 特征 + `price`） | 有 `price` |
| `TestDataForPrediction.csv` | 无标签待预测输入，即批量预测 / 演示样本 | 10 | 7（仅特征） | 无 |

**关键结论**：训练文件去掉首列 `id` 与末列 `price` 后，B:H 的 7 个字段与测试文件 A:G 在**名称、顺序、类型上完全一致**，因此 `/predict` 请求体可直接按这 7 个字段定义，无需任何字段映射。

7 个模型特征：`square_footage`、`bedrooms`、`bathrooms`、`year_built`、`lot_size`、`distance_to_city_center`、`school_rating`（全 snake_case、全数值、无类别字段）。`id` 是训练专用主键（非特征，请求体不得出现），`price` 是回归目标 y。

<small>小注：「标签列」= 训练时要预测的标准答案（这里是真实 `price`）；「特征」= 输入模型的自变量；「目标 y」是机器学习里对标签的称呼；「主键」= 唯一标识一行的编号。「B:H / A:G」是表格按列字母表示的范围（B 到 H 列、A 到 G 列）。「请求体」= POST 请求里携带的 JSON 数据；`predicted_price` 是我们建议给预测值起的名字，用来和真实的 `price` 区分（见 8.3 小注）。</small>

### 8.2 取值范围与数据质量（训练集 50 行）

| 字段 | 类型 | 最小 | 最大 | 均值 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `square_footage` | 整数 | 980 | 2400 | 1690.2 | 面积，量纲 10³ |
| `bedrooms` | 整数 | 2 | 4 | 2.94 | 仅 {2,3,4} |
| `bathrooms` | 浮点 | 1 | 3 | 1.85 | 仅 {1, 1.5, 2, 2.5, 3} |
| `year_built` | 整数 | 1978 | 2012 | 1996.26 | 建议派生 `age` |
| `lot_size` | 整数 | 4400 | 10500 | 7232 | 量纲 10³ |
| `distance_to_city_center` | 浮点 | 2.1 | 8.2 | 4.638 | **单位未标注** |
| `school_rating` | 浮点 | 6.5 | 9.1 | 7.774 | 疑似 0–10 评分 |
| `price`（目标） | 整数 | 160000 | 410000 | 264600 | 中位 245000 |

- 目标列呈**双峰**：约 35 行在 16–29 万、15 行在 33.5–41 万，中间 29.5–33 万有空档（3 房 → 4 房档位跃迁）；与 `square_footage` 近似线性。
- 质量：450 个单元格**无缺失、无占位符**，无完全重复行，IQR 判定无统计异常值，无逻辑矛盾。
- ⚠️ **近似重复**：第 31–50 行几乎是第 1–20 行加小幅扰动的副本，有效独立「房源模板」约 20 个；随机划分会让近似样本同时进训练与验证集，造成数据泄漏、指标虚高。
- ⚠️ **强多重共线性**：面积、卧室、浴室、地块、评分、距离几乎同步上升；`distance_to_city_center` 在本数据中与价格**正相关**（与常识相反，属合成数据伪影）。
- ⚠️ **量纲差异极大且单位无文档**：`lot_size`≈10³、`price`≈10⁵、`year_built`≈2000，必须标准化。
- ⚠️ 两文件均含 **UTF-8 BOM**（`\ufeff`）：Python 用 `encoding='utf-8-sig'`，Java 侧 CSV 解析也要处理 BOM，否则首列名变成 `\ufeffid` / `\ufeffsquare_footage` 导致按名取列失败。
- 测试集 10 行无缺失/重复，分布与训练集吻合，但 `year_built=2013`、`school_rating=9.2`、`distance_to_city_center=2.0` 略超训练边界：第 6 行 `2300,4,3,2013,10300,8,9.2` 触发 year_built 与 school_rating 两处**边界外推**（其 `distance=8.0` 仍在训练 [2.1, 8.2] 内，不外推），第 8 行 `1020,2,1,1979,4400,2,6.5` 触发 distance 低于下界 2.1 的外推；10 行都不是训练行的精确拷贝，因此**无法用于计算准确率**，只能用于演示预测。

<small>小注：中位 / P25 / P75 是分位数（把数据排序后处于 50% / 25% / 75% 位置的值）；IQR = 中间 50% 数据的跨度，常用它判定「统计异常值」；「双峰」= 直方图有两个高峰；「多重共线性」= 多个特征一起变化，会让单个系数不稳定；「合成数据伪影」= 人造数据集里出现的、与现实常识不符的统计现象；「近似重复」= 两行只差一点扰动、本质像同一套房。「派生 `age`」= 用当前年份减 `year_built` 得到房龄，比直接用年份更好解释系数。</small>

### 8.3 在项目里能用来做什么（逐条映射需求）

| 用途 | 用哪份文件 | 对应需求条目 |
| --- | --- | --- |
| 训练 `LinearRegression` / `Ridge`，产出 `model.joblib` | 训练集 50 × 7 + `price` | 任务 1 目标：构建回归模型 |
| `/model-info` 的系数、截距、R² / RMSE / MAE、样本数、特征名与评估口径 | 训练集 | 任务 1 `model-info` |
| Swagger 现场演示的示例值、单条预测输入 | 测试集任意一行 | 任务 1 `predict` 单条、面试现场演示 |
| 批量预测的现成请求体（10 行） | 测试集全部行 | 任务 1 `predict` 批量 |
| Pydantic / Bean Validation / 前端表单的 7 个字段与 min-max 约束、离散枚举 | 训练集取值范围 | 应用 1「包含模型的所有字段」+ 客户端校验 |
| 历史记录的种子数据、多房产并排对比的默认对比集 | 测试集 10 行 | 应用 1 历史记录、对比视图 |
| 聚合统计：总量 / 均价 / 中位 / 极值 / 每平方英尺单价，按 `bedrooms`、`bathrooms`、年代、`school_rating` 分档、距离分段分组，特征–价格相关性 | **训练集（唯一含真实 `price` 的来源）** | 应用 2「从住房数据集生成汇总统计数据」 |
| 仪表板表格数据 50 行、筛选器分组、可排序筛选表格 | 训练集 | 应用 2 仪表板、筛选器、响应式表格 |
| what-if 基线 + 单特征扰动（+100 sqft、`school_rating`+1、`bathrooms`+0.5）后调 `/predict` 得 Δprice / 弹性曲线 | 测试集某行 + 模型 | 应用 2 what-if 分析工具 |
| 导出内容模板：原始 50 行、聚合结果表、what-if 结果集 | 两份文件 | 应用 2 CSV / PDF 导出 |
| 自动化测试：带标签行的 round-trip 断言、批量响应条数 = 10、边界外推与 BOM 解析的负向用例 | 两份文件 | 第 7、9 条 TDD / BDD 与自动化测试 |

**重要限制**：测试集**没有 `price`**，不能直接做聚合图表；若要在仪表板展示这 10 套房产，必须先用模型生成 `predicted_price`，并明确标注为**预测值**，与训练集中的真实 `price` 区分。筛选后每段样本量很小，聚合接口必须同时返回 `count` 并在 UI 提示样本不足。

近邻参考量级（仅用于 demo 结果合理性校验，不是模型输出）：测试第 1 行 ≈ 23–25 万，第 6 行 ≈ 39–40 万（含外推），第 8 行 ≈ 16–17 万。

<small>小注：LinearRegression = 普通线性回归，Ridge = 加了正则化的线性回归；R²（拟合优度）、RMSE（均方根误差）、MAE（平均绝对误差）是三个常用回归指标，含义不同，`model-info` 里要写清用哪个口径；「截距」= 模型里不随特征变化的常数项。Pydantic（Python）与 Bean Validation（Java）都是「按 schema 自动校验入参」的库；min-max 约束 = 把上表最小 / 最大值写成校验规则；「离散枚举」= 只允许 {2,3,4} 这类有限取值。Δprice = 扰动前后的预测价差额，「弹性曲线」= 连续扰动某特征时差额的变化曲线；round-trip 断言 = 用已知数据走一遍完整链路再检查输出合理；`count` = 该分组的样本数，用来提示「样本太少，均值别当结论」；demo = 现场演示。</small>

### 8.4 对设计与测试的直接影响

1. **契约**：7 个 snake_case 字段直接作为 `contracts/schemas` 的唯一来源；`id` / `price` 不进请求体；API 输出命名 `predicted_price`。
2. **建模**：`Pipeline(StandardScaler, Ridge/LinearRegression)`；用 KFold / LOOCV 交叉验证，按「房源模板」分组划分以避免泄漏；`model-info` 标注评估口径、分档指标，并注明「系数仅用于预测、不可作因果解读」。
3. **校验**：略超训练边界的值**放行并返回 warning**，不要硬拒（否则测试集第 6 行无法演示）；BOM 必须在两侧解析层处理。
4. **文档与 UI**：sqft / km / 币种等单位假设写进 OpenAPI `description` 与表单标签；聚合结果带 `count` 与样本量说明；不把 50 行静态小数据宣传成真实市场大数据。
5. **测试**：把「50 行 / 10 行」「BOM」「边界外推」「近似重复导致泄漏」「目标双峰」纳入 BDD 场景与契约测试。

<small>小注：`Pipeline(StandardScaler, …)` 表示把标准化与模型串成一条流程后整体保存，预测时会自动做同样的标准化，避免训练 / 推理口径不一致；「系数不可作因果解读」是因为共线性下系数只反映统计关联，不代表「多一间房一定涨多少钱」；`description` 是 OpenAPI 里给字段写说明文字的位置。</small>

以上强化了第 3.1 节的样本量、特征契约与可复现性三点，并使第 7.3 节引用测试集行号的场景成立；第 5.1 节的 SQLite + Caffeine 方案依然成立（数据静态且极小，缓存收益明确）。

---

## 9. 可能的性能问题与「后续好解决」的预留设计

> 本章与第 10 章都是**设计预案，本轮与本次开发均不实现**。唯一目的：现在就把「将来要改的地方」收敛到少数几个点，避免以后为了加缓存、换数据库、加副本，把 Python / Java / TypeScript 三侧业务代码重写一遍。与第 1.4 节的范围边界一致，不引入任何额外中间件，也不改变第 5.1 节「4 个服务」的结论。

### 9.1 先说结论：当前规模下瓶颈在哪、不在哪

实测是 50 行训练集、10 行演示输入、7 个数值特征、线性模型，面试演示通常是单人、个位数并发。这个量级下，模型推理、聚合统计、50 行表格渲染**都不会**先撑不住；真正会先出问题的是四类与数据量无关的结构性因素：**链路串行、重复调用、输入无上限、无状态与无观测**。它们在单机演示时无害，一旦并发上升或多副本部署就会立刻暴露。所以本章不写任何性能代码，只固定「可插拔点」与「契约里要先占位的字段」。

<small>小注：QPS = 每秒请求数；「瓶颈」= 整条链路里最先撑不住、拖慢全局的一环。线性模型的预测只是几个乘法加法，单次耗时在微秒级，远小于一次 HTTP 往返，所以慢的通常是网络与编排而不是算得慢。「结构性因素」指架构写法本身带来的开销，换更快的机器解决不了。「并发」= 同时在处理中的请求数，「副本」= 同一服务同时跑的多个实例。</small>

### 9.2 潜在性能问题清单

| 编号 | 问题与触发条件 | 典型现象 | 现有设计已具备的缓解 | 将来只改哪里（业务代码不动） |
| --- | --- | --- | --- | --- |
| P-01 | 模型服务单实例、单 worker，并发上来后同步推理排队 | P99 抬升、单核 CPU 打满、请求排队 | `ml-model` 无状态、镜像可复制，`/predict` 已支持批量 | 加 uvicorn worker 或多副本 + 负载均衡：纯启动参数 / 编排配置 |
| P-02 | what-if 曲线若逐个扰动点串行调用模型（如 20–50 个点） | 一次点击等 N 次 HTTP 往返，页面长时间 loading | 契约已有批量 `predict`；下游调用集中在各自的 `clients/` | 改为一次批量提交或客户端并行：只动编排层与 `clients/` |
| P-03 | 聚合统计在每次筛选 / 刷新时重读 CSV、重算分组 | 高频筛选下重复计算，缓存命中率低 | Caffeine 缓存且缓存键含筛选条件；50 行静态数据 | 换 Redis / 调 TTL / 预计算结果：只动 `cache/` 适配器 + 配置 |
| P-04 | 估算历史增长后 SQLite 写锁与全表扫描；多副本下文件不共享 | 写入互斥、查询变慢、副本间历史不一致 | 历史读写只经 `db/` 仓储接口，业务层不碰 SQLite API | 换 PostgreSQL + 索引 + WAL：只新增一个 `db/` 适配器实现 |
| P-05 | 历史 / 表格一次拉全量、无分页 | 响应体变大、前端渲染卡顿 | 契约层先预留 `limit` / `cursor` 字段（本次只定不实现） | 服务端游标分页 + 前端虚拟滚动：接口与列表组件 |
| P-06 | CSV / PDF 导出同步生成，行数和中文字体一大就占住请求线程 | 内存峰值、请求超时、导出期间其他请求变慢 | 导出内容与当前筛选 / 排序口径已统一 | 异步任务 + 流式写出 + 对象存储：新增一层任务接口 |
| P-07 | 批量预测没有条数上限，误传超大数组 | 内存暴涨，拖垮模型服务 | Pydantic 入参校验 + 统一错误结构 | 契约加 `maxBatchSize` 与 413：只改 schema 与校验器 |
| P-08 | 下游调用没有连接池、没有超时；模型服务变慢或挂起 | 线程耗尽、上游级联雪崩 | URL 走环境变量；所有下游调用集中在 `clients/` | 在 `clients/` 加连接池 / 超时 / 重试 / 熔断：调用方一行不改 |
| P-09 | 浏览器 → 门户 → BFF → 模型共 3 跳串行，延迟叠加 | 端到端延迟明显高于单次推理 | 门户走 Route Handlers 服务端转发，RSC 承担首屏取数 | 并发扇出、减跳、同机部署：只调整编排与部署 |
| P-10 | 交互组件放得太靠上、图表库全量下发到浏览器 | 首屏慢、移动端卡顿、hydration 成本高 | RSC 初始取数、`use client` 最小化、共享设计系统 | 图表动态导入、虚拟滚动、分段渲染：只动 `portal/` 组件层 |
| P-11 | 冷启动：容器加载 joblib、Spring Boot 启动、Next.js dev 首次编译 | 第一个请求明显慢 | `start-all.sh` 已轮询 health 通过才放行后续启动 | 预热端点 + 生产 build + 镜像预构建：脚本与构建配置 |
| P-12 | 用户双击 / 超时重试导致重复提交 | 历史重复、模型重复调用、结果对不上 | 契约预留 `request_id` 字段（本次只定不实现） | 幂等键去重 + 唯一索引：仓储层与写入口 |
| P-13 | 没有请求级耗时与标识，出问题只能翻日志 | 定位不了「慢在哪一跳」，无法验证优化效果 | 统一错误格式 + 契约预留 `X-Request-Id` | 结构化日志 + 计时中间件 + 指标端点：中间件层，不接监控系统 |

<small>小注：worker = 服务里真正处理请求的进程 / 线程数，单 worker 一次只能吃下一个 CPU 核；P99 / P95 = 把请求耗时排序后，99% / 95% 位置的耗时，比平均值更能反映最慢的用户体验。「级联雪崩」= 下游变慢拖住上游线程，上游又拖住更上游，最后整条链路一起挂。「熔断」= 下游连续失败时暂时不再调用它、直接返回降级结果，给它恢复时间。</small>

<small>小注：TTL = 缓存结果保活时长；「缓存键」已在 3.2 节解释，必须含筛选条件；WAL 是 SQLite / PostgreSQL 的一种写日志模式，能让读写不互相阻塞。「游标分页」= 用「上一页最后一条的位置」取下一页，比页码翻页在大数据量下更稳；「虚拟滚动」= 只渲染看得见的几行表格，不把上万行都塞进页面。「流式写出」= 边生成边把文件发给浏览器，不先在内存里攒完整文件；「对象存储」= 存放生成文件 / 模型产物的独立存储服务。413 是 HTTP 状态码「请求体过大」。</small>

<small>小注：「连接池」= 复用已建立的 HTTP / 数据库连接，避免每次新建；「幂等」= 同一请求重试多次，效果与执行一次相同（不重复插入历史）；`request_id` / `X-Request-Id` 是贯穿全链路的请求编号，日志和计时都靠它把 3 跳串起来。「hydration」= 浏览器把服务端渲染好的页面接上交互能力的过程，客户端组件越多越慢；「结构化日志」= 输出可被程序检索的字段化日志，而不是一整段文字；「指标端点」= 对外暴露耗时 / 命中率等数字的接口。「预热」= 服务就绪后先自己跑一次请求，把模型加载和编译的开销提前花掉。</small>

### 9.3 现在必须锁定、否则将来要改三侧的东西（零实现成本）

性能代码可以以后写，但**契约和配置约定不能以后再加**：契约一旦发布，新增字段要同步 Python、Java、TypeScript 三侧 DTO 与测试。以下 10 条本次只写进 `contracts/README.md` 的约定清单，代码里仅体现 4.1 节已有的「配置化 + 接口隔离」两个原则。

| # | 约定 | 为什么必须现在定 | 落点 | 本次写代码吗 |
| --- | --- | --- | --- | --- |
| 1 | 契约预留字段：`request_id`、`model_version`、`warnings`、`count`、`schema_version`、`limit` / `cursor`，以及统一 `error` 结构 | 事后加字段要改三侧 DTO、三套测试与 OpenAPI | `contracts/schemas/` + OpenAPI `description` | 否，只写契约文本 |
| 2 | 所有下游调用只走各自 `clients/` 一个入口 | 超时 / 重试 / 熔断 / 连接池将来只加一处 | `services/*/clients/`（4.2 目录已含） | 否，目录已在 |
| 3 | 地址、端口、超时、批量上限、缓存 TTL、开关全部环境变量化 | 加副本 / 换数据库 / 调阈值不改代码、不重打镜像 | `config.py`、`application.yml`、`.env` 约定 | 否，只约定命名 |
| 4 | 健康检查分三级语义：liveness（进程活着）/ readiness（模型已加载、下游可达）/ startup（启动中） | 多副本时负载均衡靠它决定要不要给流量 | `health` 契约 + compose `healthcheck` | 否，本次仍只实现一个 `/health` |
| 5 | 服务无状态：会话 / 临时状态不放进程内存 | 有状态就无法水平扩容 | 架构约束；SQLite / Caffeine 是唯一例外且已隔离 | 否，是约束不是代码 |
| 6 | 模型产物版本化，与 `feature_schema.json` 绑定校验 | 多副本版本不一致会给出不同预测值 | `artifacts/`（3.1 第 4 点已有） | 否 |
| 7 | 结构化日志 + 请求 ID 贯穿 + 计时中间件接口占位 | 没有埋点就无法定位瓶颈、无法验证优化效果 | 各服务中间件层，仅留接口 | 否，不接监控系统 |
| 8 | 写操作（历史新增、导出任务）先定幂等键规则 | 重试不产生脏数据，是高可用重试的前提 | 仓储层与写入口设计约定 | 否 |
| 9 | 前端不直连后端端口，统一经服务端转发 | 加负载均衡 / 换域名时前端零改动 | 5.4 节 Route Handlers 方案 | 否，已有方案 |
| 10 | 错误码与超时码结构统一、可机读 | 熔断 / 降级逻辑靠它判断「该不该切」 | `contracts/` 错误 schema | 否，只定结构 |

<small>小注：DTO = 各语言里承载请求 / 响应数据的对象，三侧手写最容易漂移，所以 4.1 节才定「契约先行」。「契约字段先占位」= 先在 OpenAPI / JSON Schema 里声明这些字段是可选、暂不产生行为，将来启用时不用改字段名和类型；`warnings` 与 `count` 已在 8.4 / 8.3 节用到，`model_version` 用于灰度，`schema_version` 用于模型与特征顺序的一致性校验。liveness / readiness / startup 是容器平台三类探针：分别决定「要不要重启」「要不要给流量」「启动是否完成」，三者混为一谈是多副本部署最常见的坑。「水平扩容」= 多开几个相同实例分担流量。「环境变量化」= 配置不写死在代码里，换环境只改变量。</small>

### 9.4 什么情况下才真正动手（建议观察线，非本次目标）

以下阈值是「以后看到这些信号再做对应动作」的建议线，**不是本次实现内容，也不是本次测试验收标准**；不到线就不动，避免把面试演示做成过度工程。

| 触发信号 | 建议阈值 | 对应动作 | 改动范围 |
| --- | --- | --- | --- |
| 模型服务 P95 延迟 / 并发 | P95 > 200 ms 或 > 50 QPS | 加 worker 或 `ml-model` 多副本 | 启动参数 / 编排 |
| 历史记录量、写冲突 | > 5 万行或出现写锁报错 | SQLite → PostgreSQL | 仅 `db/` 适配器 + 配置 |
| 缓存需跨副本共享、重启后仍需保留 | 上多副本时 | Caffeine → Redis | 仅 `cache/` 适配器 + 配置 |
| 单批预测条数 | > 1000 行 | 启用 `maxBatchSize` + 异步批量 | schema + `clients/` |
| 导出体积 / 耗时 | > 5 MB 或 > 2 s | 异步任务 + 流式写出 | 新增任务层 |
| 首屏体验 | 首屏 > 2 s 或移动端明显卡顿 | 图表动态导入 + 虚拟滚动 | `portal/` 组件层 |
| 可用性要求 | 需要持续可用 / 多机部署 | 进入第 10 章阶段 C | 编排 + 适配器 |

---

## 10. 高可用设计与演进路径（本次不实现）

### 10.1 现状必须说清：现在没有高可用

当前是**单机、4 个服务各 1 个实例**：`ml-model` 是共享单点，它停了，两个应用同时不可用；`python-bff` / `java-market` / `portal` 各自挂了对应页面就不可用；SQLite 是本机文件、Caffeine 在进程内存，重启即丢、多副本之间不共享；没有负载均衡、没有故障转移、没有监控告警。这对面试演示是可接受的（第 1.4 节已把生产级监控、多租户列为不实现），但文档里要如实写明，不能把「一键启动」表述成「高可用」。

<small>小注：「单点」= 整个系统里唯一一份、挂了就没有替代的部件；「故障转移」= 某个实例挂掉后流量自动切到其他实例；「多副本」= 同一服务跑多份，任何一份挂了其余继续服务。「高可用」指通过冗余与自动切换，把不可用时间压到很短，通常用「几个 9」（如 99.9%）描述年度可用比例。</small>

### 10.2 未来目标拓扑（非本次实现）

```mermaid
flowchart TB
  U["浏览器"] --> LB["反向代理 / 负载均衡<br/>CDN 静态资源"]
  LB --> PN["portal 多副本<br/>Next.js"]
  PN --> PY["python-bff 多副本"]
  PN --> JV["java-market 多副本"]
  PY --> MLB["内部负载均衡 / 服务发现"]
  JV --> MLB
  MLB --> ML["ml-model 多副本<br/>镜像带模型版本标签"]
  PG["PostgreSQL 主从<br/>估算历史"] --> PY
  RD["Redis 集群<br/>共享缓存"] --> JV
  OS["对象存储 / 镜像仓库<br/>模型产物"] -.-> ML
  OB["指标 / 日志 / 链路追踪 + 告警"] -.-> PN
  OB -.-> PY
  OB -.-> JV
  OB -.-> ML
```

<small>小注：负载均衡（LB）= 把请求分摊到多个实例，并按健康检查结果摘掉坏实例；反向代理 = 站在服务前面的统一入口；CDN = 把静态资源缓存到离用户更近的节点；「服务发现」= 让调用方按服务名找到当前可用的实例地址，不写死 IP。PostgreSQL 主从 = 一台主库负责写、从库负责读并可切换；Redis 集群 = 多份缓存互为冗余；镜像仓库 = 存放打好标签的容器镜像；「链路追踪」= 用同一个请求 ID 把跨服务的每一跳耗时串成一条时间线。</small>

### 10.3 关键机制清单

| 机制 | 解决什么 | 实现方式 | 依赖第 9 章的哪个约定 |
| --- | --- | --- | --- |
| 无状态服务 + 多副本 | 单进程故障导致整体不可用 | 每个服务 ≥ 2 副本，状态外置 | 约定 5、3 |
| 三级健康探针 | 「进程活着」不等于「能正确预测」 | liveness / readiness / startup 分别判定 | 约定 4 |
| 负载均衡 + 服务发现 | 流量分配与故障实例摘除 | 反向代理 / DNS / 容器平台 Service | 约定 3、4 |
| 优雅停机 | 发布 / 重启时中断在途请求 | 先摘流量，等在途请求完成再退出 | 约定 3、4 |
| 超时 / 重试 + 幂等 | 下游抖动时的重复请求与脏数据 | `clients/` 层 + 幂等键 + 唯一索引 | 约定 2、8、10 |
| 熔断 / 降级 | `ml-model` 故障不拖垮两个后端与门户 | 连续失败后短路；降级为「明确的错误态 + 上次缓存结果」 | 约定 2、10；7.3 已有「模型不可用」场景 |
| 限流 / 批量上限 | 突发流量或超大请求打垮服务 | 网关限流 + `maxBatchSize` | P-07、约定 1 |
| 数据层高可用 | SQLite 单点、Caffeine 不共享 | PostgreSQL 主从 + 定期备份；Redis 集群 | 1.4 小注的适配器隔离、约定 3 |
| 模型产物一致性 | 多副本加载了不同版本，预测值不一致 | 镜像内固化带版本标签的 artifacts，或启动时从对象存储统一拉取并校验 schema 版本 | 约定 6、3.1 第 4 点 |
| 发布策略 | 上线期间服务不中断 | 滚动 / 蓝绿 / 金丝雀，配合 readiness | 约定 4 |
| 可观测与告警 | 故障发现慢、瓶颈定位不了 | 指标 + 结构化日志 + 链路追踪 + 告警规则 + SLO | 约定 7 |
| 容量弹性 | 高峰时人工扩容来不及 | 按 QPS / 延迟自动扩缩副本 | 约定 5、约定 7 |
| 备份与恢复目标 | 数据丢失后能恢复到什么程度 | 先定义 RPO / RTO，再定备份频率与演练 | 需你日后给定目标 |

<small>小注：「优雅停机」= 收到停止信号后不再接新请求、把手上请求处理完再退出；「在途请求」= 已经收到但还没返回结果的请求。滚动发布 = 一批一批替换实例；蓝绿 = 准备两套环境整体切换；金丝雀 = 先放少量流量到新版本观察。「降级」= 下游不可用时退而求其次给出可用但功能减弱的结果，本项目最自然的降级是 7.3 节已写的「布局级错误状态」，以及用 Caffeine 里上一次的聚合结果兜底。「限流」= 超过阈值就拒绝多余请求，保护服务不被压垮。SLO = 服务可用性 / 延迟的目标值；RPO = 最多能容忍丢多久的数据，RTO = 最多能容忍停机多久，两者都由业务方定，不是技术能单方面决定的。</small>

### 10.4 三阶段演进路线：每阶段「改什么、不改什么」

| 阶段 | 目标与形态 | 具体动作 | 改动范围 | 业务代码 |
| --- | --- | --- | --- | --- |
| A · 本次交付 | 单机演示，一键启停、结果可复现 | 即第 5 章的 4 服务方案：容器 `ml-model` + 三个本机进程 + SQLite / Caffeine | 现状 | 无额外成本 |
| B · 单机加固 | 「挂了能自动拉起、慢了能看出来」 | 4 服务全容器化；compose 加 healthcheck 与自动重启；补超时 / 连接池 / 幂等 / 批量上限；生产 build；结构化日志 | `infra/`、启动脚本、`clients/` 配置、契约校验器 | **不动** |
| C · 多副本高可用 | 「任一实例挂掉仍可用」 | 换 PostgreSQL + Redis；每服务 ≥ 2 副本；前置负载均衡；三级探针、优雅停机、限流、熔断降级、监控告警、滚动发布 | 新增两个适配器实现 + 配置 + 编排；第 9.3 节约定直接生效 | **不动** |
| D · 云 / 容器平台（可选） | 弹性与跨机容灾 | 自动扩缩副本、Ingress、配置与密钥分离、跨可用区、灾备演练 | 平台层 YAML | 不动 |

阶段 C 正是第 9 章预留的收益兑现点：因为历史只经 `db/`、缓存只经 `cache/`、下游只经 `clients/`、配置全在环境变量、契约字段已占位，所以「换数据库 + 加副本」不需要回头改控制器、服务层或前端页面。阶段 C 才会让服务数量从 4 变为 6（新增 PostgreSQL 与 Redis），且属于未来动作，不影响第 5.1 节当前结论。

<small>小注：compose 的 healthcheck = 按健康检查自动判断容器是否可用，配合自动重启策略实现「挂了自愈」。Ingress = 容器平台里统一管理外部入口的规则；「配置与密钥分离」= 普通配置放 ConfigMap、密码类放 Secret，都不打进镜像；「跨可用区」= 把副本分散到不同机房，避免一个机房故障全挂；「灾备演练」= 定期真的断一次，验证备份和恢复流程能跑通。自动扩缩副本常写作 HPA，是按 CPU / QPS / 延迟自动增减实例数的机制。</small>

### 10.5 与范围边界、测试计划的衔接

- **范围**：两章均为预案，不改变第 1.4 节「不实现」清单，不新增中间件，不增加当前部署的服务数量；若你希望本次就做阶段 B（例如把 4 个服务全部容器化），需另行确认并调整范围。
- **测试计划**：本轮**不修改** `docs/test_plan.md`。建议后续补两组用例编号，作为阶段 B / C 的验收依据：`P-*` 性能基线（批量 10 / 1000 行耗时、what-if 20 个扰动点、聚合缓存命中率、5 MB 导出耗时、首屏指标）与 `HA-*` 故障注入（停掉一个 `ml-model` 副本后仍可用、下游超时触发降级、切换 `db/` / `cache/` 适配器后行为一致、优雅停机不丢在途请求）。7.3 节的「模型容器已停止」场景已能覆盖最基础的故障态。
- **一句话**：现在多写的只有文档里的约定，换来的的是以后「改适配器 + 改配置 + 改编排」就能解决性能与可用性问题，而不是重写业务逻辑。

---

## 11. 需要你确认的事项（确认后我才开始开发）

1. **架构与服务数量**：是否采用「4 个服务 + 进程内 SQLite/Caffeine」的方案？或希望 4 个服务全部容器化？
2. **技术版本**：Next.js 16（当前活跃 LTS，需 Node ≥20.9，本机满足）还是保守选 15（维护 LTS）？Python 3.13 + scikit-learn ≥1.8 是否可接受？
3. **范围**：第 1.4 节列出的「不实现」边界是否认可？PDF 导出采用服务端生成还是浏览器打印？
4. **仓库**：是否现在 `git init` 并配置 GitHub 远端（推送动作会另行征得你同意）？
5. **环境动作**：是否允许我安装 Python/Node/Java 依赖、执行 `colima start`、构建镜像？
6. **测试策略**：第 7 节的 TDD/BDD 分层与工具矩阵是否认可？是否有必须纳入的额外验收项？

<small>小注：上面各条里的 LTS、容器、Colima、`git init` / 远端、镜像、TDD / BDD、SQLite / Caffeine 均已在对应章节的小注中解释；如需进一步展开某个词，可指出位置继续补。</small>

> 你确认后，我会按「契约 → 失败测试 → 实现 → 集成 → E2E」的顺序分阶段推进，每阶段可验收。
