# 通用避坑

## 浏览器推荐不能用页面 JS 堆冒充浏览器内存

- 现象：浏览器池已真实运行且浏览器数正确，但推荐值一直显示保守的 512MB，recommendationSampled 为 false。
- 根因：performance.memory.usedJSHeapSize 只代表页面 JavaScript 堆；当前 Chromium 环境中该字段为 0 或不可用，不能代表浏览器进程内存。持久化上下文的 Patchright 客户端还可能不暴露所属 Browser 的进程 PID。
- 正确做法：按学生独立的 user-data-dir 从系统进程表定位 Chromium 根进程，汇总根进程及子进程 RSS；采样失败时保留未采样状态和保守回退值，不把 0 当成有效样本。
- 验证方式：node --experimental-strip-types tests/e2e-browser-pool.mjs 真实启动 3 个目标账号，输出账号并发 2、浏览器数 2、目标账号排队 1、recommendationSampled=true 和真实 browserAverage；npm run test:p0 与 npm run build 同时通过。
- 禁止事项：不要只读取页面 performance.memory；不要把 0、固定演示值或上一次样本伪装成当前浏览器样本；不要把排队账号纳入浏览器内存平均值。
- 相关文件或命令：electron/pool.ts、electron/core/machine.ts、tests/e2e-browser-pool.mjs。
- 适用范围：浏览器池占用、工作台本机状态和推荐账号/课程并发。
- 来源：2026-09-22 浏览器池真实 E2E 首次失败、RSS 根因修复与复测。

## 题库查看门禁测试必须提供标准输入

- 现象：直接运行题库查看 E2E 时，Node 报未收敛的顶层 await，测试没有进入题库页面。
- 根因：tests/e2e-bank.mjs 按顺序从标准输入读取三个门禁密码；无交互启动没有提供输入，Promise 一直等待。
- 正确做法：测试启动后通过 PTY 标准输入提供密码；密码只进入测试进程内存，不写命令输出、文档或日志。
- 验证方式：题库查看 E2E 输出密码数量、冻结持久化、冻结到期和删除回读结果，并以退出码 0 收口。
- 禁止事项：不要把门禁密码硬编码进测试脚本；不要把一次缺少 stdin 的测试基础设施失败记成产品功能失败。
- 相关文件或命令：tests/e2e-bank.mjs、npm run test:e2e:bank。
- 适用范围：需要真实查看题库密码门禁的 Electron 产品 E2E。
- 来源：2026-09-21 题库查看真机测试首次失败与提供标准输入后的复测。

## 历史状态探针不能写死作业名称

- 现象：真实历史探针已读取到候选状态，但点击历史成绩按钮时因固定作业名称不存在而超时退出。
- 根因：探针用演示作业名定位卡片，没有复用同一轮真实课程快照中已经发现的课程和作业对象。
- 正确做法：先从真实快照或历史读取结果获得课程名、作业名和状态，再用对应课程卡片内的历史成绩按钮完成 UI 断言；找不到候选时保持待测，不改写为通过。
- 验证方式：本轮探针输出 viewable 66 / unfinished 33 / no_view 19，但固定名称定位超时；工作台动态作业定位仍通过并完成 no_view disabled 断言。
- 禁止事项：禁止使用固定演示作业名代替真实快照；禁止把 API/IPC 读取成功当成页面按钮已点击；禁止因状态数据存在就提前标绿对应 UI 分支。
- 相关文件或命令：tests/e2e-workbench.mjs、electron/runner.ts、liran_docs/09-真机实测.md。
- 适用范围：历史成绩异常状态的真实页面复测。
- 来源：2026-09-22 真机探针失败与工作台动态定位复测。

## 课程选择 E2E 不能用 IPC 替代页面点击

- 现象：主进程快照显示已选课程和队列范围正确，但人工观察产品窗口仍停在“等待选择课程”，无法证明用户实际点击了课程卡片和开始按钮。
- 根因：测试直接调用 setSelectedCourses 和 startSelectedCourses，绕过了 HomeView 的学生切换、课程卡片和主按钮。
- 正确做法：使用产品内置 Patchright 点击学生切换菜单、课程卡片和“开始执行”，再用主进程快照断言队列和终态；IPC 只用于准备配置或读取权威结果。
- 验证方式：tests/e2e-course-selection.mjs 输出 independentSelections、multiSelect、unselectedExcluded、queueScoped、stoppedAndEditable、rescanClearsSelection 和 partialStudentSkipped 均为 true。
- 禁止事项：不要把直接 IPC 成功当作 UI 按钮已接线；不要在等待选课闸门处关闭应用后标记选课完成。
- 相关文件或命令：src/views/HomeView.vue、tests/e2e-course-selection.mjs。
- 适用范围：所有需要证明四页可见按钮真实动作的产品 E2E。
- 来源：2026-09-22 用户截图反馈、真实 UI E2E 补强与复测。

## 可选课程状态必须与选择结果同步，停止后才恢复编辑

- 现象：多学生已成功保存各自选中课程，但未选课程仍保留检测状态；任务停止后再次清空或调整本轮选择又被“当前不在课程选择阶段”拒绝。
- 根因：选课接口只更新 selectedCourseNames，没有同步课程行状态；编辑门禁又只接受 awaitingCourseSelection，漏掉任务完全停止后的可编辑状态。
- 正确做法：在主进程唯一选课入口同步未选课程为“本轮未选择”，重新选中时恢复为“已检测”；运行中继续拒绝修改，只有等待选课或全局任务已停止时允许编辑。
- 验证方式：构建后运行 node tests/e2e-course-selection.mjs，必须同时通过多学生独立选择、未选课程排除、选中课程队列范围和停止后恢复编辑；再运行 node tests/e2e-run-lock.mjs 确认运行中 UI 与 IPC 仍锁定。
- 禁止事项：禁止只在 Vue 中改颜色而不更新主进程权威快照；禁止为通过测试放宽运行中锁；禁止停止后仍要求旧的等待器存在。
- 相关文件或命令：electron/runner.ts、tests/e2e-course-selection.mjs、tests/e2e-run-lock.mjs。
- 适用范围：答题和提取题库的可选课程模式、多学生课程范围和停止恢复。
- 来源：2026-09-21 产品 Electron E2E 稳定复现、根因修复与复测。

## 多账号产品 E2E 不能持续打印完整状态树

- 现象：多账号真实提取测试运行一段时间后 Node 进程 CPU 为 0、没有新结果，误判为产品卡题。
- 根因：测试每轮把所有学生、课程、作业明细完整序列化输出，stdout 管道被填满后测试进程阻塞。
- 正确做法：断言继续使用完整内存状态，日志只输出学生序号、状态、动作、进度和五项汇总；只在状态摘要变化时打印。
- 验证方式：7 个唯一账号运行时输出持续可消费，最终能收到提取汇总，不因日志背压中断。
- 禁止事项：禁止在轮询日志中输出完整课程/作业树、账号标识或任何凭据。
- 相关文件或命令：\`tests/e2e-product.mjs\`。
- 适用范围：多账号 Electron 产品 E2E。
- 来源：2026-09-21 7 账号无头提取测试发现 stdout 背压。

## 题库导入真机脚本必须复用本机安全配置回退

- 现象：题库查看测试能读取本机 Supabase 配置，题库导入测试却在启动时提示配置缺失，尚未进入导入流程。
- 根因：导入测试脚本只读取环境变量和目标文件，没有复用 Electron `safeStorage` 中已保存的设置。
- 正确做法：按已有题库查看测试顺序读取环境变量/目标文件；缺失时短暂启动 Electron，在主进程解密本机设置后只把必要配置留在测试内存，随后关闭配置进程。
- 验证方式：不提供环境变量时运行 `npm run test:e2e:bank-import`，真实完成导入、去重、冲突、失败统计和批次清理回读。
- 禁止事项：禁止把 URL、Key 写入仓库、命令输出、日志或文档；禁止为测试复制一套明文配置文件。
- 相关文件或命令：`tests/e2e-bank.mjs`、`tests/e2e-bank-import.mjs`、`npm run test:e2e:bank-import`。
- 适用范围：所有依赖本机 Supabase 安全配置的 Electron 真机测试。
- 来源：2026-09-21 真实题库导入真机测试启动失败与修复后复测。

## macOS 无头显隐不能只靠 CDP 最小化或负坐标

> 历史废弃规则：本节记录旧方案及其失败背景。当前产品禁止用任何窗口显隐模拟无头，执行规则见“真实 headless 与 headed 必须分别启动”。

- 现象：界面显示“无头浏览器”，Chrome for Testing 仍有一部分窗口留在屏幕内；CDP 请求最小化无效，移到极大负坐标后又被 macOS 夹回可见区域。
- 根因：页面级 CDP 不能调用 `SystemInfo.getProcessInfo`，因此取不到浏览器根 PID；macOS 还会修正 Chrome 窗口边界，CDP 边界不能代表应用是否真正隐藏。
- 正确做法：从浏览器级 CDP 会话取得根 PID，使用 `System Events` 按 unix id 修改该进程的 `visible`，再读取真实隐藏结果；CDP 边界只作为非 macOS 或原生调用失败时的回退。
- 验证方式：一个账号分别完成无头和可视化全量提取，运行中真实显隐采样全部一致；同一根 PID 完成 `headless → visual → headless`，浏览器不重启。
- 禁止事项：禁止仅改变按钮文字；禁止按应用名隐藏所有 Chrome；禁止把排队账号计为浏览器窗口；禁止用页面级 CDP 查询浏览器进程。
- 相关文件或命令：`electron/core/native-window.ts`、`electron/core/window-bounds.ts`、`electron/pool.ts`、`tests/e2e-display-toggle.mjs`、`tests/e2e-product.mjs`。
- 适用范围：macOS 的持久化 Chrome for Testing 无头/可视化切换。
- 来源：2026-09-21 真实 Electron 产品 E2E、CDP 边界采样和同进程切换验证。

## Markdown 行尾续行符不能作为账号密码正文保存

- 现象：从 Goal 文档导入的账号和多数密码末尾多出一个反斜杠，所有账号均登录失败。
- 根因：Goal 文档使用反斜杠续行；测试入口以 `[^\s]+` 直接捕获字段，把换行前的反斜杠一并写入安全存储。
- 正确做法：解析前只清理紧邻换行的 Markdown 续行符，再解析账号块；兼容有无“密码：”标签，并按账号去重。
- 验证方式：P0 使用假账号覆盖行尾反斜杠、缺少密码标签和重复账号；真实产品 E2E 重新导入后不得再出现末尾反斜杠。
- 禁止事项：禁止直接用宽泛的 `[^\s]+` 把文档字段原样写入账号存储；禁止在日志中打印解析后的真实账号或密码。
- 相关文件或命令：`tests/helpers/goal-accounts.mjs`、`tests/e2e-product.mjs`、`npm run test:p0`。
- 适用范围：从 Markdown Goal 或需求文档读取真机测试凭据的测试入口。
- 来源：2026-09-21 多账号真实产品 E2E 登录失败与字符码点检查。

## Vue 响应式代理不能直接跨 Electron IPC

- 现象：题库单删或批删确认后一直停在“正在删除并回读”，主进程没有收到删除请求。
- 根因：渲染层把 Vue `ref` 中的响应式数组代理直接传给 `ipcRenderer.invoke`，Electron 结构化克隆抛出 `An object could not be cloned.`。
- 正确做法：跨 IPC 前复制成普通数组或普通对象，并在调用处使用 `try/catch/finally` 恢复忙碌状态和显示错误。
- 验证方式：真实 Electron 依次完成单删取消、单删确认、批删取消和批删确认；Supabase 删除后回读不存在，按钮不再永久忙碌。
- 禁止事项：不要把 Vue Proxy、Set、Map 或含不可克隆成员的响应式对象直接传给 Electron IPC。
- 相关文件或命令：`src/views/BankView.vue`、`tests/e2e-bank.mjs`、`npm run test:e2e:bank`。
- 适用范围：所有渲染进程到主进程的 IPC 参数。
- 来源：真实 Electron E2E 与错误复现。

## 待回写题干含替换字符不能猜测匹配

- 现象：当前账号的两条待回写候选题干包含 U+FFFD，真实历史页对应相近文本为正常汉字，精确 hash 无法匹配。另一个候选的题干选项可精确匹配，不能归为同一原因。
- 根因：已确认存储候选文本损坏导致身份不同；损坏最初发生在站点、浏览器读取还是保存前，信息不全，待进一步验证。
- 正确做法：作答前拦截缺失或含替换字符的题干选项，云端写入口同样拦截；旧候选保留待处理。
- 验证方式：2026-09-19 产品浏览器只读探针检查当前账号的三个残留项；离线回归覆盖题干、选项损坏及空文本。
- 禁止事项：不能删除替换字符再计算身份，不能按相似度或旧题号猜测后删库、入库或清除待回写。
- 相关文件或命令：electron/core/hash.ts、electron/answer.ts、electron/bank.ts、npm run test:p0。
- 适用范围：自动答题与题库写入；旧候选修复尚未完成。
- 来源：真实只读验证和代码检查。

## 批阅页单多选与判断选项容器不同

- 现象：历史读到 56 题，32 条待回写候选全部匹配失败。
- 根因：只查询 e-checking-a 判断容器，漏掉单选多选的 e-choice-a，选项集合为空导致 hash 不同。
- 正确做法：限定题目内部同时支持这两个已实测容器，所选仍用 checked。
- 验证方式：真实只读探针修正后同一试卷匹配 32/32；本地 DOM 测试覆盖两种容器。
- 禁止事项：不要把判断题样本结构推广成所有题型；不要以空选项计算有效题库身份。
- 相关文件或命令：electron/review.ts、electron/core/selectors.ts、tests/answer-writeback.mts。
- 适用范围：自动校对及独立提取。
- 来源：真实产品浏览器只读检查。

## 删除请求成功不代表错答案已消失

- 现象：HTTP 成功但旧行仍在时，原实现会把错答案删除记为成功，下一轮可能重复命中。
- 根因：deleteByHash 仅检查 res.ok，未读取数据库确认。此为已证实代码缺口，尚不能断言是用户 97.5 分的唯一原因。
- 正确做法：按 hash 与被判错答案版本删除后读回确认；网络异常保留待删除并禁用旧答案，其他学生已纠正版本不误删。
- 验证方式：P0 覆盖无效删除、读取失败、删除后不存在及并发纠正；真实云端删除闭环待测。
- 禁止事项：禁止仅凭 HTTP 2xx 解除待回写，或未经校对只因未满分删除题目。
- 相关文件或命令：electron/core/bank-delete.ts、electron/bank.ts、npm run test:p0。
- 适用范围：校对删错、待回写补偿。
- 来源：代码检查与离线回归。

## 新时间记录不一定是成功交卷

- 现象：历史列表新出现“未完成提交”或“未提交记录”，旧判定仅比较时间字符串即视为交卷成功。
- 根因：历史列表包含草稿，且同一时间可有斜杠/横线两种格式；校对还可能改读尚未刷新的预览页。
- 正确做法：排除续做和未交卷记录，比较解析后的时间，只用本次新提交记录校对，保留实际找到记录的页面引用。
- 验证方式：新增提交证据回归通过；真实站点新判定仍待新版运行。
- 禁止事项：禁止把新建草稿或日期格式变化当作成功提交。
- 相关文件或命令：electron/core/homework.ts、electron/submit.ts、electron/runner.ts、npm run test:p0。
- 适用范围：提交确认和批阅。
- 来源：页面结构、代码排查、离线回归。

## CDP 答案兜底需正确转义并释放会话

- 现象：主世界读取失败后，CDP 兜底仍读不到已填写的判断值 0。
- 根因：拼接选择器时双引号进入 JavaScript 字符串却未转义，Runtime.evaluate 表达式语法错误；每次还创建了未 detach 的 CDP 会话。
- 正确做法：选择器完整构建后以 JSON.stringify 转义嵌入表达式，finally 释放会话。
- 验证方式：tests/answer-writeback.mts 强制主读取返回空，修复前断言失败，修复后读取 0 通过；多选延迟、额外选项仍通过。
- 禁止事项：不要把 Runtime.evaluate 错误返回当作学生尚未作答的证据。
- 相关文件或命令：electron/page-tools.ts；node --experimental-strip-types tests/answer-writeback.mts。
- 适用范围：Patchright 与页面主世界答案读取。
- 来源：本地真实 Chromium DOM 集成回归，不替代站点 E2E。

## 并发回写不能保存旧全量队列

- 现象：两个账号并发补偿时，一个账号保存会覆盖另一个账号的新待回写项。
- 根因：flushWriteback 在网络操作前读取全量队列，异步结束后原样替换全量。
- 正确做法：保存前重读当前队列，只替换本账号的补偿结果；读取合并写入之间不 await。
- 验证方式：P0 交错账号更新回归通过，22/22；真实并发回写尚待实测。
- 禁止事项：禁止用网络操作前的跨账号快照覆盖当前存储。
- 相关文件或命令：electron/core/writeback.ts、electron/runner.ts、tests/p0.test.mts。
- 适用范围：多账号待回写补偿。
- 来源：代码检查和离线回归。

## AI 答案解析不能强制转字符串

- 现象：option_texts 含 null 时旧解析器返回字符串 null；夹带说明文字也被截取 JSON 接受。
- 根因：String 转换与截取首尾大括号掩盖了协议错误。
- 正确做法：严格解析完整 JSON，仅接受非空字符串数组；单选和判断只允许一个答案，非法结果继续模型降级。
- 验证方式：tests/p0.test.mts 的 T-J1 已先失败再通过，21/21。
- 禁止事项：不要把数字、对象或 null 强转成答案正文。
- 相关文件或命令：electron/core/ai-parse.ts、electron/ai.ts、npm run test:p0。
- 适用范围：硅基流动回答解析。
- 来源：离线复现与代码检查，尚未对更新后的解析器进行真实模型链路复测。

## 非空答案不能证明完整回填

- 现象：多选只写入部分选项或保留旧答案时，非空检查仍会宣布成功。
- 根因：answer.ts 只通过 waitAnswer 判断非空，未比较期望集合。
- 正确做法：按选项正文解析目标 index 集合；多选逐次等待写入，最终精确集合匹配；写入超时停止该份作业。
- 验证方式：P0 完整集合回归通过；真实站点复测仍待执行。
- 禁止事项：不要把点击失败当作模型失败而空过，也不要用非空值替代完整答案校验。
- 相关文件或命令：electron/answer.ts、electron/page-tools.ts、npm run test:p0。
- 适用范围：单选、多选、判断逐题回填。
- 来源：代码检查与离线测试。

## 补答后必须重建整卷复核计划

- 现象：提交前发现漏题并成功补答后，最终复核仍按补答前的空答案计划判失败。
- 根因：复核计划在补答前只构建一次，题目结果已更新但期望 index 集合没有同步重建。
- 正确做法：每轮补答后按最新选项正文和当前页面 data-index 重建复核计划，再核对隐藏答案与右侧 active。
- 验证方式：本地 Chromium 回归先构建空计划，再更新为 AI 答题正文，确认计划从空集合变为当前 index。
- 禁止事项：禁止补答后复用旧计划；禁止只检查答案非空而不核对完整集合。
- 相关文件或命令：electron/answer.ts、electron/page-tools.ts、tests/answer-writeback.mts。
- 适用范围：作答页提交前补答与整卷复核。
- 来源：代码检查与红绿回归。

## 未作答警告是拦截信号，不是第二次正常确认

- 现象：右侧题号仍有未提亮项时，站点弹出“部分题目没有作答”，旧流程继续点确定并提交漏题卷。
- 根因：把异常未作答警告误当成固定的第二次正常确认。
- 正确做法：提交前双检 `[name=answer]` 和 `a.e-item.active`；若警告仍出现，点绿色取消并返回补答，历史不得新增。
- 验证方式：P0 识别两种弹窗正文；产品 E2E 需验证警告场景取消后无历史新记录。
- 禁止事项：禁止在未作答警告上点确定；禁止只凭第一次本地复核就忽略站点警告。
- 相关文件或命令：electron/core/homework.ts、electron/submit.ts、liran_docs/09-真机实测.md。
- 适用范围：自动答题提交链路。
- 来源：用户真实站点截图、代码修复与离线测试。

## 回填说明

暂无历史坑。

原因：本项目在建立知识库时为空目录；无 git 仓库、无提交、无业务功能、无测试/部署记录、无开发文档；当前对话没有已验证的技术坑。禁止编造条目。后续新坑按 README 格式追加到本文件，或在出现明确模块后再拆文件并更新索引。

## 作业页没有原生 radio/checkbox

- 现象：用 `input[type=radio]` / `checkbox` 统计或勾选，结果是 0，点了也不保存。
- 根因：选项是自定义 `li.e-a`，点击后由 `previewnew.js` 写 `[name=answer]` 再 POST。
- 正确做法：点 `li.e-a[data-index]`，以该题 `form [name=answer]` 是否变成期望值判断成功。
- 验证方式：`document.querySelectorAll('input[type=radio]').length === 0`，且点击后 answer 有值。
- 禁止事项：不要自己改 class 冒充已选；不要编造接口字段。
- 相关文件或命令：`开大自动答题页面结构.md`；`/study/js/assignment/previewnew.js`
- 适用范围：`assignment/preview.aspx` 在线作业作答页
- 来源：验证

## course_parallel 不能只并发扫课

- 现象：课程检测使用 `Promise.all`，但检测完成后的作答循环仍逐份执行，同一账号无法按配置同时推进多门作业。
- 根因：答题循环使用嵌套 `for` 串行消费 `DetectedCourse.homeworks`，配置只影响检测阶段。
- 正确做法：把待做作业展平后用受限并发调度；同一账号共享扫码闸门和浏览器上下文，扫码期间仍占位。
- 验证方式：离线并发自检同时运行数不超过配置上限且结果保持输入顺序；真实运行需在扫码场景复测同号多作业。
- 禁止事项：不要为每份作业新开浏览器；不要让验证中的账号释放名额。
- 相关文件或命令：`electron/core/concurrency.ts`、`electron/runner.ts`、`npm run test:p0`
- 适用范围：同一学生账号的课程并发作答
- 来源：文件 / 验证

## history.aspx 的题目对错与标准答案要分开读取

- 现象：只读取用户当前选择，无法区分 AI 答错、题库答错，也无法可靠回写标准答案。
- 根因：批改页把用户选择放在 li.e-a.checked，题目对错放在 .e-q-right 或 .e-q-wrong，标准答案放在 .e-a-ans .e-ans-ref .e-a-g p.checked，三者不是同一个节点。
- 正确做法：按 .e-q-body 读取题型、题干、选项、用户选择、对错标记和标准答案；用题型+规范化题干+排序选项集合生成同一 content_hash，再按正文回填。
- 验证方式：真实产品 Playwright E2E 读取到 20、30、31、35、60 题页面；现场同时存在 .e-q-right 与 .e-q-wrong，判断题标准答案可读为「正确」或「错误」。
- 禁止事项：不要用题目 id 当题号主键；不要用颜色、分数、字母下标猜标准答案；缺对错或标准答案时必须待回写。
- 相关文件或命令：docs/page-structures/作答历史查看页.md、electron/review.ts、tests/e2e-scenter.mts
- 适用范围：TASK-L01、独立提取题库、AI 答题校对
- 来源：真实产品 Playwright E2E / 脱敏 DOM

## 已验证校对结果必须升级未验证导入题

- 现象：题库先导入了一条未验证答案，后续 AI 作答并在 history.aspx 校对正确后，旧答案仍保持未验证，下一轮继续按旧状态命中。
- 根因：去重 upsert 只合并 course_names，没有区分未验证稿与已批阅校对结果。
- 正确做法：已验证的 extract/ai_verified 结果可以升级未验证行的 answer_texts、source 和 verified；两个已验证答案不一致时保留旧答案并设置 conflict=true。
- 验证方式：npm run test:p0 的 T-I3、T-I4；确认旧答案不同的未验证行被升级，已验证冲突行不被覆盖。
- 禁止事项：不要让未验证导入题永久压住已批阅答案；不要用新未验证导入覆盖已验证答案。
- 相关文件或命令：electron/core/json-bank.ts、electron/bank.ts、tests/p0.test.mts
- 适用范围：JSON 导入、独立提取、自动答题后的 AI 校对
- 来源：文件 / 测试

## 主界面课程和作业不能继续使用静态演示数据

- 现象：学生卡已经更新，但左侧“我的课程”和中间作业栏仍显示固定演示课程或作业，用户无法判断真实检测进度。
- 根因：主进程快照已有学生状态，但课程检测完成后的课程/作业分组没有同步到快照，渲染层两栏仍读取静态演示数据；多课程交错更新时也可能把另一门课程的作业显示到当前选中课程。
- 正确做法：主进程维护课程、作业分组、作业状态、题目来源和当前活跃课程；状态变化时立即推送完整快照；渲染层按学生和课程 ID 读取对应数据，只有完全没有真实快照时才使用脱敏演示数据。
- 验证方式：npm run test:p0 20/20；npx vue-tsc --noEmit；npx vite build；git diff --check -- 。独立 Electron 冒烟未形成有效运行态证据，不能替代真实产品 Playwright E2E。
- 禁止事项：不要让静态课程或静态作业覆盖真实快照；不要用最近一次更新的课程代替当前选中课程；不要把未验证的独立冒烟结果写成真实 E2E 通过。
- 相关文件或命令：electron/core/live-view.ts、electron/runner.ts、src/useKaida.ts、src/views/HomeView.vue、src/types/shell.ts、tests/p0.test.mts。
- 适用范围：TASK-C01、TASK-C02、TASK-F01、TASK-T01；适用于所有主界面实时状态展示。
- 来源：本轮文件检查、P0 测试和运行态排查。

## 云端 questions 的 PATCH 失败必须进入待回写

- 现象：Supabase 已有题目时，课程名追加、已验证升级或 conflict 标记的 PATCH 失败，程序仍返回 merged/conflict，导致本机不再保留待回写候选。
- 根因：旧实现忽略 PATCH 的 HTTP 结果和网络异常。
- 正确做法：PATCH 必须返回成功标志；失败统一返回 failed，由自动校对或导入流程保留待回写/失败计数。
- 验证方式：检查 electron/bank.ts 的 patch 返回值分支；再用真实 Supabase 网络失败场景确认候选仍进入待回写。
- 禁止事项：不要把 HTTP 非 2xx 当成写入成功；不要在未确认云端写入时允许下一轮继续依赖该结果。
- 相关文件或命令：electron/bank.ts、electron/runner.ts、npm run test:p0
- 适用范围：题库去重、AI 校对入库、独立提取、待回写补偿
- 来源：文件 / 验证

## Electron UI 不能只依赖远程 Tailwind CDN

- 现象：题库导入页和设置页的 Vue 文本仍在，但卡片、按钮、间距、颜色和布局全部退化成无样式 HTML。
- 根因：页面模板使用 Tailwind 工具类，入口只加载 CDN；Electron 或网络受限时 CDN 未执行，项目没有本地工具类产物。
- 正确做法：把 Tailwind 配置和 PostCSS 放进项目，扫描 index.html 与 src/**/*.{vue,ts}，由 src/styles/tailwind.css 在构建时生成工具类；Stitch 局部动画样式继续单独加载。
- 验证方式：npm run build 通过；检查 dist/assets/*.css 含 .rounded-3xl、.grid-cols-4 等实际页面工具类；检查 index.html 不再包含 cdn.tailwindcss.com。
- 禁止事项：不要为了恢复样式删除真实 Vue 接线或退回静态演示页；不要重新把生产 UI 依赖远程 CDN；不要把真实 Key、账号密码或题库数据写入构建产物。
- 相关文件或命令：index.html、src/main.ts、src/styles/tailwind.css、tailwind.config.cjs、postcss.config.cjs、npm run build。
- 适用范围：Electron 四页真实前端，尤其题库导入页和设置页。
- 来源：文件 / 构建验证

## 逐题事件与界面快照必须一致

- 现象：事件显示正在答题，但课程行和作业列表一直不变，旧事件计数与新快照互相覆盖。
- 根因：answerPage 发事件时未更新 StudentView，main 立即广播旧快照；渲染层又混入旧计数。
- 正确做法：逐题确认后先更新权威课程/作业快照，再广播；渲染只订阅快照。
- 验证方式：逐题快照回归通过，真实站点界面仍待复测。
- 禁止事项：不要以渲染层保留非零旧值掩盖主进程数据不同步。
- 相关文件或命令：electron/runner.ts、electron/answer.ts、src/useKaida.ts、npm run test:p0。
- 适用范围：任务实时反馈。
- 来源：代码排查与离线回归。

## 独立提取复跑不能重复 PATCH

- 现象：同一批已批阅历史再次提取时，题目明明已经存在，进度却长时间停滞，云端请求数量持续增加。
- 根因：去重分支只比较答案，未比较合并后的课程名和验证状态；相同结果仍重复 PATCH，多个历史页并发时放大延迟。
- 正确做法：content_hash 命中后同时比较答案、去重后的 course_names 和 verified；三者都未变化时直接返回 merged，只有课程名或验证状态确实变化才 PATCH。独立提取结束还要用作业明细重新求和校验学生和运行总计。
- 验证方式：第二轮真实提取复跑新增保持 0，学生去重为 185/120，失败为 0；tests/e2e-product.mjs 的 extract-summary-verified 收口断言通过。
- 禁止事项：不要把重复请求速度当成数据变化；不要只看总计，必须核对每份作业明细之和；不要把去重的内部状态与新增混淆。
- 相关文件：electron/core/hash.ts、electron/bank.ts、tests/e2e-product.mjs。
- 适用范围：独立提取、自动答题校对、JSON 导入的题库去重写入。

## 批阅页富文本题干必须按可见文本读取

- 现象：待回写历史能读取 45 题，但同一候选始终匹配 0；题型、选项和已选答案实际一致。
- 根因：`.e-q-q` 内含多个块级富文本节点，`textContent` 会把相邻段落直接拼接，`innerText` 会保留可见分隔；两者规范化后的题干不同，导致 `content_hash` 不一致。
- 正确做法：history.aspx 的题干、选项、已选答案和标准答案优先使用 `innerText`，再折叠空白；只有没有可见文本时才回退 `textContent`。
- 验证方式：真实只读探针确认候选题题型、四个选项、已选答案一致，`textContent` 匹配 0、`innerText` 匹配 1；修复后产品补偿日志从“匹配 0”变为“匹配 1，对错可判定 1”，并继续扫课答题。
- 禁止事项：不要通过清空待回写队列绕过；不要把只差富文本空白的同题当新题；不要全局删除题干内部正常空格。
- 相关文件：`electron/review.ts`、`tests/e2e-product.mjs`。
- 适用范围：自动答题校对、待回写补偿、独立提取。
- 来源：真实产品 Playwright E2E / 只读历史探针。

## 提取模式的合法跳过状态也是作业终态

- 现象：所有可读取历史均已提取、学生已进入 `round_ended`，产品 E2E 仍报“有提取作业未完成”。
- 根因：业务状态机把 `extracting_done` 和 `skip_*` 都视为合法终态，测试收口却只接受 `extracting_done`，把主观题、权重为 0 等明确跳过项误判为未完成。
- 正确做法：提取收口统一使用同一个终态判断：`extracting_done` 或任意合法 `skip_*`；`extracting`、`todo` 等中间态仍必须阻止完成。
- 验证方式：P0 覆盖 `extracting_done`、`skip_non_objective`、`skip_weight0`、`extracting` 和 `todo`；真实 7 个唯一账号产品 E2E 输出 `extract-summary-verified`，104 份作业逐项收口。
- 禁止事项：不要在测试脚本里另写一套比业务状态机更窄的终态列表；不要把合法跳过计为写入失败。
- 相关文件或命令：`tests/helpers/extract-status.mjs`、`tests/e2e-product.mjs`、`tests/p0.test.mts`、`electron/runner.ts`、`npm run test:p0`。
- 适用范围：独立提取题库的课程完成、学生完成和整轮 E2E 收口。
- 来源：2026-09-21 多账号真实产品 E2E 与红绿回归。

## Electron 产品 E2E 会加载构建产物而不是刚修改的 TypeScript 源码

- 现象：TypeScript 类型检查通过且源码已加入停止检查，但产品 E2E 连续表现为完全相同的旧行为。
- 根因：`electron.launch({ args: ['.'] })` 按 `package.json` 入口加载 `dist-electron/main.js`；只改 `electron/*.ts` 而未重新构建时，真机进程仍运行旧产物。
- 正确做法：修改 Electron 主进程或 preload 后，先执行 `npm run build`，确认 `dist-electron` 重新生成，再运行产品 E2E。
- 验证方式：同一运行锁用例在旧构建中停止 45 秒仍未释放；重新构建后立即通过，输出 `stoppedAndUnlocked: true`。
- 禁止事项：禁止只运行 `tsc --noEmit` 后就声称产品 E2E 已加载修复；禁止把旧构建行为误判为新源码修复失败。
- 相关文件或命令：`package.json`、`dist-electron/main.js`、`npm run build`、`npm run test:e2e:run-lock`。
- 适用范围：所有通过项目入口启动 Electron 的产品 E2E。
- 来源：2026-09-21 运行锁真机复测与构建前后对照。

## 新一轮开始必须清空上一轮提取统计

- 现象：重新扫描后未选课程的学生已正确显示“本轮未选择课程”，但主界面仍显示上一轮的课程数、作业数或历史提取统计。
- 根因：提取统计只在进入提取分支后重置；未选学生在生成空队列时提前结束，沿用了上一轮快照。
- 正确做法：每轮进入 runOne() 时统一清空所有提取总计、课程/作业进度、历史页进度和当前历史记录，再执行登录、扫课和选课。
- 验证方式：node tests/e2e-course-selection.mjs 连续执行两轮；第二轮重新扫描清空选择，只给一个学生选课，未选学生进入“本轮未选择课程”且 extractTotalCourses=0；随后停止任务并确认恢复编辑。
- 禁止事项：不要只在 work_mode === extract 分支内重置；不要在渲染层用零值覆盖主进程残留。
- 相关文件或命令：electron/runner.ts、tests/e2e-course-selection.mjs、npm run build、npm run test:p0。
- 适用范围：重复扫描、重复运行、可选课程、部分学生未选、提取题库实时状态。
- 来源：2026-09-21 两轮真实产品 E2E 与根因修复复测。

## 历史方案：浏览器显隐切换必须回传并核对真实窗口状态

> 旧同一 PID show/hide 验收已作废。本节只用于解释旧失败证据，当前运行中禁止切换，停止后按新模式重新启动。

- 现象：工作台选择“无头浏览器”后按钮已经高亮并提示成功，但 Chrome 窗口仍可能留在前台。
- 根因：显隐 IPC 没有返回值，渲染层先改本地按钮并盲目提示成功；浏览器刚启动时若根进程 PID 尚未从 CDP 取得，macOS 原生隐藏会被跳过，失败结果也不会传回界面。
- 当前结论：不再用显隐 IPC 实现模式切换；工作台只保存下一次启动模式，主进程以真实 headless:true/headless:false 启动并在运行中锁定。
- 当前验证：tests/e2e-display-toggle.mjs 检查启动参数、运行中拒绝切换、停止后重启和 profile 复用。
- 禁止事项：禁止只改变按钮样式、禁止通过显隐切换冒充模式、禁止无头扫码时切成可视化。
- 相关文件或命令：`electron/pool.ts`、`electron/runner.ts`、`electron/main.ts`、`src/views/HomeView.vue`、`tests/e2e-display-toggle.mjs`。
- 适用范围：macOS 持久化浏览器的工作台显隐切换、无头提取和无头答题。
- 来源：2026-09-21 用户现场复现、失败测试和真实 Electron 工作台按钮复测。

## 真实 headless 与 headed 必须分别启动

- 现象：工作台选择“无头浏览器”后仍出现完整 Chrome 窗口。
- 根因：浏览器池固定使用 `headless:false`，再用 CDP 负坐标和 macOS 进程隐藏模拟无头；按钮和旧测试把窗口隐藏误当成 Playwright 无头。
- 正确做法：无头使用 `launchPersistentContext(..., { headless:true, channel:'chromium' })`；可视化使用 `headless:false`。模式在上下文生命周期内固定，运行中 UI 与主进程都拒绝切换；停止并释放后按新模式重启，继续复用该生 profile。
- 验证方式：检查浏览器根进程启动参数、工作台真实窗口状态和运行锁；无头命令含 headless 参数且无窗口，可视化命令不含 headless 参数且有窗口；运行中 IPC 切换失败，停止后 PID 改变但 userDataDir 不变。
- 禁止事项：禁止 CDP 移窗、最小化、macOS 隐藏或同一进程 show/hide 冒充模式；禁止无头扫码时临时转为可视化；禁止同时打开同一 profile 的两个上下文。
- 相关文件或命令：`electron/pool.ts`、`electron/runner.ts`、`src/views/HomeView.vue`、`tests/e2e-display-toggle.mjs`。
- 适用范围：答题、提取、扫码和所有学生持久化浏览器。
- 来源：2026-09-21 用户现场截图、标准纠正和失败测试。

## 真实答题二维码必须由可作业条件自然触发

- 现象：使用产品真实答题模式和已保存持久化 profile 等待 180 秒，学生未进入 occupying_verify，没有可供程序内二维码查看器读取的快照。
- 根因：信息不全，当前探针没有确认门户是否为该账号分配了需要作答的作业；提取模式能正常读取课程和历史，答题模式不应把“没有自然触发二维码”直接判成二维码实现失败。
- 正确做法：先用真实课程/作业探针确认存在未满分且可点击“做作业”的作业，再从产品答题入口触发二维码；只验证真实弹窗截图、内存 IPC、PNG 剪贴板、版本失效和验证前闸门，未出现真实二维码时保持待测。
- 验证方式：产品答题探针只输出脱敏状态、动作、名额和课程数；超时后调用停止并确认浏览器释放。不得生成测试二维码或直接写入二维码 data URL。
- 禁止事项：不要用固定图片、假 data URL、伪造主进程快照或手动改 needsVerify 冒充扫码前验收；不要因为提取通过就推断答题二维码已通过。
- 相关文件或命令：\`electron/core/qr.ts\`、\`electron/runner.ts\`、\`src/views/HomeView.vue\`、产品答题模式探针、\`tests/e2e-scenter.mts\`。
- 适用范围：TASK-G02、T15-G13 至 T15-G19，以及所有依赖真实作业二维码的答题 E2E。
- 来源：2026-09-21 两次真实产品答题模式探针，均 180 秒超时后安全停止；信息不全，待人工补充可作业账号或二维码条件。

## 真实二维码探针必须点击真实作业入口

- 现象：只运行课程扫描或提取模式时没有二维码，容易误以为程序内二维码不可用。
- 根因：二维码只在真实答题模式点击站点“做作业”后由站点验证弹窗触发；课程扫描完成或提取历史不会进入该状态。
- 正确做法：使用真实持久化账号启动答题模式，等待课程检测完成并点击真实作业入口；进入 `occupying_verify / needs_verify` 后再验证程序内快照、复制、刷新、旧版本失效、未确认阻塞和关闭弹窗。
- 验证方式：`KAIDA_PRODUCT_RUN=1 KAIDA_WORK_MODE=answer KAIDA_QR_PROBE=1 node tests/e2e-product.mjs` 分别以 `KAIDA_DISPLAY_MODE=headless` 和 `visual` 执行；两种模式均真实点击“做作业”并输出 `qr-probe-verified`。
- 禁止事项：不要用固定二维码图片、手写 data URL、伪造 `needsVerify` 快照或仅调用二维码 IPC 代替真实作业触发；不要因没有扫码协助而关闭任务并标记扫码后链路通过。
- 相关文件或命令：`tests/e2e-product.mjs`、`electron/runner.ts`、`electron/core/qr.ts`、`src/views/HomeView.vue`。
- 适用范围：T15-G13 至 T15-G19，以及所有依赖真实作业验证弹窗的扫码前测试。
- 来源：2026-09-22 无头和有头真实答题二维码探针。

## 浏览器上下文异常关闭必须清理池状态

- 现象：真实浏览器进程被终止后，进程已经消失，但浏览器名额仍可能停留在 occupied，后续排队任务无法及时启动。
- 根因：浏览器池只在业务正常收尾时调用 release，没有监听 BrowserContext 的 close 事件；崩溃路径不会同步清理持有表、内存样本和槽位。
- 正确做法：上下文创建后监听 close；仅当事件对应当前持有上下文时清理持有表、样本和槽位，再提升排队项；正常 release 先移除持有表，避免重复处理。
- 验证方式：`node tests/e2e-display-toggle.mjs` 真实启动无头浏览器，终止根进程，确认进程消失、机器快照浏览器数归零，再停止并以有头模式重启成功。
- 禁止事项：不要只检查 ps 进程消失就判定槽位释放；不要依赖业务 finally 才处理浏览器崩溃；不要清理其它学生当前持有的上下文。
- 相关文件或命令：`electron/pool.ts`、`tests/e2e-display-toggle.mjs`。
- 适用范围：无头/有头答题、题库提取、扫码占位和所有持久化浏览器上下文。
- 来源：2026-09-21 真实 Electron 浏览器终止回归先红后绿。

## 异步进程探针必须等待 Promise

- 现象：浏览器已经被终止，测试仍等待“进程释放”直到超时。
- 根因：测试把返回 Promise 的 browserProcess() 直接放进同步否定表达式，Promise 对象始终为真，导致`!browserProcess(profile)`永远为假。
- 正确做法：在轮询条件中使用 async callback 并 await browserProcess(profile)，再断言进程为空。
- 验证方式：修正后同一崩溃回归通过，并继续执行浏览器计数归零和有头重启断言。
- 禁止事项：不要把异步探针当同步布尔值；不要因测试超时直接修改产品释放逻辑。
- 相关文件或命令：`tests/e2e-display-toggle.mjs`。
- 适用范围：所有 Electron E2E 的进程、窗口和快照轮询。
- 来源：2026-09-21 浏览器崩溃回归测试基础设施排查。
## 学生主状态与当前动作必须分字段展示

- 现象：学生卡主状态显示“等待选择课程 · 课程检测完成，请选择本轮课程”，下方当前动作又显示同一动作，造成状态重复。
- 根因：StudentView.headline 把账号状态和 action 拼成一条字符串，渲染层同时展示 headline 与 action。
- 正确做法：headline 只使用 ACCOUNT_ZH 的主状态，action 单独用于当前动作，进度单独读取课程/作业统计。
- 验证方式：`node tests/e2e-workbench.mjs` 在真实课程扫描等待选课状态断言 `headline === "等待选择课程"`，并确认不等于主状态与 action 的拼接值。
- 相关文件：`electron/runner.ts`、`tests/e2e-workbench.mjs`。
- 适用范围：工作台状态胶囊、学生账号卡和所有实时快照消费方。
- 来源：2026-09-21 工作台真实 E2E 先红后绿。

## 共享账号工作台 E2E 必须按真实运行态收口

- 现象：工作台测试把两个学生同时送入等待选课后，只停止一个学生，最终全局 `running` 一直保持，测试在收口阶段超时。
- 根因：运行锁和浏览器池是全局状态；单学生测试扩展为多学生后，清理逻辑仍只覆盖原目标账号。
- 正确做法：多学生工作台用例必须等待所有目标学生进入预期状态，停止时逐个释放，并在 `snapshot().running === false` 后再断言设置恢复；共享账号 E2E 必须串行执行。
- 验证方式：修正后的 `node --experimental-strip-types tests/e2e-workbench.mjs`、`node tests/e2e-course-selection.mjs` 和 `node tests/e2e-browser-pool.mjs` 均退出码 0。
- 禁止事项：不要把全局运行态超时直接归因于浏览器或业务失败；不要并行启动复用同一持久化 profile 的产品 E2E。
- 相关文件：`tests/e2e-workbench.mjs`、`tests/e2e-course-selection.mjs`、`tests/e2e-browser-pool.mjs`。
- 适用范围：工作台学生切换、课程选择、浏览器池和所有共享本机账号的产品 E2E。
- 来源：2026-09-22 工作台真机 E2E 先红后绿与串行复测。

## 检测到课程不等于当前已选课程

- 现象：学生已完成课程检测但尚未选择本轮课程时，课程日志按钮仍可点击，日志门禁把检测到的第一门课程当成当前课程。
- 根因：渲染层 currentCourseName 为无显式选择状态回退到 courses[0]，日志按钮只检查该回退值是否存在。
- 正确做法：可选课程等待阶段必须单独判断 selectedCourseName；没有明确当前选择时禁用课程日志并提示先选择课程；已点选课程后再开放日志。
- 验证方式：工作台 E2E 先红后绿；第二学生进入 waiting_course_selection 且未选课时 `#tool-log` disabled，选择课程后课程日志可打开并按课程过滤。
- 禁止事项：不要把已检测、已选中、当前活动课程混为一个字段；不要只用课程数组非空判断日志是否可用。
- 相关文件或命令：src/views/HomeView.vue、tests/e2e-workbench.mjs。
- 适用范围：可选课程工作台、课程日志、历史成绩和所有依赖当前课程的按钮门禁。
- 来源：2026-09-22 工作台真实 E2E 先红后绿。

## 课程选择 IPC 必须回传主进程最终集合

- 现象：渲染层点击取消一门课程后，主进程快照已只剩另一门，但工作台标题和课程日志仍显示已取消的课程。
- 根因：课程选择 IPC 只返回选中数量；渲染层在异步快照到达前无法用主进程最终集合校正本地当前课程，且检测阶段的活动课程可能仍是上一门课程。
- 正确做法：主进程返回最终 selectedNames；渲染层优先显示仍在最终集合中的被点击课程，取消当前课程时回退到剩余集合首项或清空。
- 验证方式：重新构建后运行 node --experimental-strip-types tests/e2e-workbench.mjs，真实覆盖两门课程选择、取消回退、学生切换、课程日志和历史成绩；最终输出 courseLogScoped:true 且退出码 0。
- 禁止事项：不要只返回选中数量；不要用渲染层旧快照推测主进程最终课程；不要把检测到的活动课程当成用户本轮已选课程。
- 相关文件或命令：electron/runner.ts、src/types/bridge.d.ts、src/views/HomeView.vue、tests/e2e-workbench.mjs、npm run build。
- 适用范围：可选课程选择、工作台当前课程、课程日志、历史成绩和依赖当前课程的按钮。
- 来源：2026-09-22 工作台真实 E2E 先红后绿、构建类型检查和 Patchright 复测。

## Electron 产品 E2E 必须先构建当前源码

- 现象：源码修复后重复运行 Electron E2E，失败结果仍与旧逻辑一致。
- 根因：测试启动产品入口加载 dist/index.html 和 dist-electron/main.js，源码修改不会自动进入已生成产物。
- 正确做法：源码或测试涉及构建产物时先运行 npm run build，再运行 Patchright Electron E2E；构建失败先修复类型或产物问题。
- 验证方式：本轮先因旧产物重复失败，重新构建后工作台 E2E 通过，随后课程选择、运行锁和显示模式回归继续通过。
- 禁止事项：不要把未重建产物的 E2E 失败当成当前源码行为；不要用手工修改 dist 冒充构建。
- 相关文件或命令：package.json、dist/、dist-electron/、npm run build、node --experimental-strip-types tests/e2e-workbench.mjs。
- 适用范围：所有加载 Electron 构建产物的产品真机 E2E。
- 来源：2026-09-22 工作台真实 E2E 复测与构建输出。

## 快速变化的实时动作必须与同一帧快照比较

- 现象：工作台 E2E 已等待界面与主进程动作一致，但随后分别读取快照和 DOM 时，动作已推进到下一条，断言出现“实际作业一、期望作业二”的竞态失败。
- 根因：主进程持续广播实时动作；测试把快照读取、DOM 读取和断言拆成多个时间点，比较的不是同一时刻状态。
- 正确做法：在一次轮询中同时读取主进程快照和界面字段，只有两者一致时把这一对值保存下来，再用保存的同一对值继续断言。
- 验证方式：工作台测试在新增阶段性测验历史读取后先稳定复现竞态；改为同一轮捕获后重新运行，输出 \`ok:true\` 且阶段性测验历史 \`stageHistoryItems=1\`、\`stageHistoryStates=["no_view"]\`。
- 禁止事项：不要通过延长固定等待或放宽字符串断言掩盖实时状态竞态；不要把跨时刻读取结果拼成一帧证据。
- 相关文件或命令：\`tests/e2e-workbench.mjs\`、\`node --experimental-strip-types tests/e2e-workbench.mjs\`。
- 适用范围：Electron 实时工作台、日志、进度、状态和所有持续广播的产品 E2E。
- 来源：2026-09-22 工作台真实 E2E 失败复现、最小测试修复与复测。

## 共享持久化设置必须由 E2E 显式准备并恢复

- 现象：显示模式测试结束后，账号页新增学生继承了上一个测试留下的可视化默认值，账号 E2E 的默认无头断言失败。
- 根因：Electron 测试复用同一 userData，browser_visible_default 是产品级持久化设置；前一个测试修改设置后没有为后续测试恢复前置条件。
- 正确做法：测试开始时读取并设置所需默认值，测试结束在 finally 中恢复原值；产品逻辑继续保留“新增账号继承当前设置默认模式”的行为。
- 验证方式：node tests/e2e-accounts.mjs 在显示模式测试留下 visual 后仍通过，并输出新增、编辑取消、编辑保存、切换和删除均为 true。
- 禁止事项：不要把共享 userData 的历史状态当成测试默认值；不要为通过断言修改产品默认逻辑；不要在失败路径遗漏临时账号或设置恢复。
- 相关文件或命令：tests/e2e-accounts.mjs、electron/store.ts、node tests/e2e-accounts.mjs。
- 适用范围：所有复用 Electron userData、safeStorage 或持久化浏览器 profile 的产品 E2E。
- 来源：2026-09-22 当前工作区账号 E2E 失败、数据流追踪与修复后复测。

## 验证态必须晚于二维码快照准备

- 现象：答题页面已经进入 needs_verify，但立即读取程序内二维码偶发返回“二维码尚未生成或已失效”。
- 根因：主进程先发布 needs_verify 和占用验证名额，再异步截取真实二维码并写入内存快照；渲染层和 E2E 可能在快照写入前读取。
- 正确做法：先创建验证会话并占用验证名额，完成真实二维码截图和内存快照写入后，再发布 needs_verify；截图失败仍发布明确的刷新错误，绝不伪造快照。
- 验证方式：使用目标文件、单个真实账号、答题+全部课程分别以无头和有头运行 tests/e2e-product.mjs，两种模式均输出 qr-probe-verified。
- 禁止事项：不要通过固定 sleep 或放宽断言掩盖竞态；不要在没有真实二维码截图时构造 data URL 冒充二维码。
- 相关文件：electron/runner.ts、electron/core/qr.ts、tests/e2e-product.mjs。
- 适用范围：真实作业二维码、验证闸门、程序内二维码查看/复制/刷新和所有依赖 needs_verify 的 UI。
- 来源：2026-09-22 无头答题二维码探针先红后绿。

## 顺序账号 E2E 不要等待持续运行的 loginRefresh

- 现象：第一个顺序账号结束后，测试驱动等待第二个账号的 `loginRefresh()` Promise，Electron 界面仍有浏览器进程但测试不再轮询状态。
- 根因：`loginRefresh` 会启动持续的主进程运行流程，不能作为顺序切换的短完成 Promise 等待。
- 正确做法：用 `void window.kaida.loginRefresh(...)` 触发，再回到快照轮询；页面断言等待真实 DOM 文本，避免抢在 Vue 广播前读取。
- 相关文件：`tests/e2e-product.mjs`。
- 来源：2026-09-22 可选课程、无头、并发1顺序复测。

## 2026-09-22：测试入口不能绕过生产安全存储回退

- 现象：用户删除账号后，旧 `kaida-store.bin` 可能仍存在但无法由新的 Electron 测试进程解密；生产 `load()` 会安全回退为空，而测试探针直接调用 `safeStorage.decryptString` 会提前失败，导致账号无法通过产品 IPC 重导入。
- 处理：测试入口读取既有存储时使用与生产一致的“解密失败回退为空”语义，再调用正式 `saveSettings`/账号 IPC 重建安全存储；不读取、打印或写入明文凭据。
- 边界：重建账号会生成新的 local_id，旧 profile 不能凭目录名自动冒认复用；必须保留真实扫码条件，不能把网络中断或旧 profile 孤立误报为登录态通过。

## 2026-09-23：Supabase 只读可用不代表题库写权限可用

- 现象：题库导入 E2E 的测试批次清理请求在写入前收到 HTTP 401；同一公共配置的零行只读请求返回 HTTP 200。
- 根因：当前验证只证明公共配置可完成受控读取，不能证明题库表的删除或写入策略允许当前会话；本轮没有进一步猜测策略或修改题库规则。
- 正确做法：把只读探针和写入/删除门禁分开记录；写入门禁失败时停止测试批次，不创建测试题，也不把题库导入记为通过。
- 验证方式：`npm run test:e2e:bank-import` 在清理阶段复现 HTTP 401；零行只读请求返回 HTTP 200。
- 禁止事项：不要绕过 RLS、改用 Secret、把 HTTP 401 当成导入成功，或在失败清理后继续写入真实题库。
- 相关文件或命令：`tests/e2e-bank-import.mjs`、`electron/core/public-config.ts`、`npm run test:e2e:bank-import`。
- 适用范围：Supabase 题库导入、批量删除、测试数据清理和所有依赖公共客户端权限的 E2E。
- 来源：2026-09-23 真实门禁执行。

## 2026-09-23：同名更新按钮的 E2E 选择器必须限定区域

- 现象：顶部“检查更新”和设置页底部固定“检查更新”同时存在时，按可访问名称直接点击会触发严格模式冲突。
- 正确做法：顶部入口限定在 `header`；需要验证页面反馈时单独点击设置页固定按钮，避免把两个入口混成一个用例。
- 相关文件：`tests/e2e-chg026-ui.mjs`。
- 适用范围：Electron 自定义顶栏和页面内固定操作栏的同名按钮。
- 来源：2026-09-23 CHG-026 OTA 开发版检查 E2E 先红后绿。

## 2026-09-23：停止后须推送最终运行快照

- 现象：真实全部停止后主进程 `running=false`，但底部“全部停止”按钮短时间仍可点击。
- 根因：停止 IPC 在 `stopStudent` 完成时未主动推送快照，渲染层只能等周期采样；运行收尾与 UI 状态不同步。
- 正确做法：停止 IPC 完成后立即 `pushSnap()`；E2E 同时断言运行态释放、按钮禁用和窗口保留。
- 相关文件：`electron/main.ts`、`src/views/HomeView.vue`。
- 来源：2026-09-23 U01-04 三账号真实补位与全部停止复测。

## 2026-09-24：多选隐藏答案先变化不代表逐题保存完成

- 现象：多选点选后隐藏答案已出现目标集合，随后仍可能出现“多选答案与目标不一致，停止当前作业”。
- 根因：旧流程只等待 `[name=answer]` 更新就点击下一项；本地延迟保存复现了同一题的 POST 重叠。真实站点本次报错的唯一根因尚未由请求轨迹确认。
- 正确做法：保留原有点选作为首选，每项等待保存响应并检查答案；失败后按页面实际 `li.checked` 用 DOM 点击补齐，再核对隐藏答案完整集合和右侧 `active`。失败时仍禁止提交。
- 验证方式：`node tests/multiple-answer.mjs` 覆盖顺序保存、首次保存失败回退、原有错选纠正；`npm run test:p0`、`node --experimental-strip-types tests/answer-writeback.mts`、`npm run build` 通过。未进行学校站点真机复测。
- 禁止事项：不要把前端即时写入当作服务端保存成功；不要因一次回填失败直接放弃备用补齐；不要只凭 `li.checked` 认定已提交。
- 相关文件或命令：`electron/answer.ts`、`electron/page-tools.ts`、`tests/multiple-answer.mjs`。
- 适用范围：作答页多选题逐项回填、纠错和提交前复核。
- 来源：2026-09-24 用户截图、页面结构记录、本地红绿回归。

## 2026-09-24：多选最终复核还需核对勾选集合

- 现象：隐藏答案已是目标集合，右侧题号也已提亮，但部分选项的 `li.checked` 与目标不一致，旧回填函数仍返回成功。
- 根因：最终仅调用隐藏答案与题号复核；没有执行作答页结构文档第 10 节要求的多选勾选集合检查。
- 正确做法：多选点选结束后同时核对隐藏答案、右侧 `active` 和目标选项的完整 `checked` 集合；不一致时进入备用点选，仍不一致则停止。
- 验证方式：`node tests/multiple-answer.mjs` 在隐藏答案与题号已通过、勾选少一项的场景先失败再通过；未进行学校站点实测。
- 禁止事项：不要单凭 `checked` 当作已保存，也不要只凭隐藏答案与右侧提亮忽略可见勾选不一致。
- 相关文件或命令：`开大自动答题页面结构.md` 第 10、12 节，`electron/answer.ts`，`tests/multiple-answer.mjs`。
- 适用范围：作答页多选题回填与提交前确认。
- 来源：2026-09-24 页面结构对照及本地红绿回归。

## 批量同步课程模式不能无条件清空本轮选课

## 主按钮状态以活跃任务而非独立布尔标志判断
## 右侧题号提亮看 active 不是 notdo

- 现象：选中选项后右边题号变青底白字（截图里 1、2 同时亮），用 `.notdo` 统计已做永远是 0。
- 根因：60 个格子作答后仍带 `notdo`。保存成功后 `isDoWork()` 只加 `active`，背景 `#099` / `rgb(0,153,153)`。顶部 Tab 的 `active` 是当前题型，题号 `active` 才是已做。批改态 `.right` 本作答页没有。
- 正确做法：用户可见已做 = `a.e-item.active`。真正保存成功仍以该题 `[name=answer].value` 非空为准。
- 验证方式：已答 1、2 题后，`document.querySelectorAll('.e-selects-g a.e-item.active').length === 2`，且 `.notdo` 仍是 60。
- 禁止事项：不要用 `notdo` 计数；不要把题号 `active` 当成当前题；不要找 `.right` 当已做。
- 相关文件或命令：`开大自动答题页面结构.md` 第 5.3.1 节；`previewnew.js` 的 `isDoWork`
- 适用范围：作业作答页右侧答题卡
- 来源：验证

## 只读 Playwright evaluate 会读丢 answer.value

- 现象：页面上 1、2 已勾选且右侧已提亮，但 Playwright evaluate 读 `input[name=answer].value` 是空。
- 根因：只读 evaluate 看不到 jQuery `.val()` 写进去的真实 value。CDP `Runtime.evaluate` 读到的是 `"0"`。
- 正确做法：读答案用页面真实 DOM / CDP，不要只信只读 Playwright evaluate。
- 验证方式：同一页 Playwright 读空、CDP 读 `"0"`。
- 禁止事项：不要据此认定「有勾但没保存」。
- 相关文件或命令：`开大自动答题页面结构.md` 第 12.1 节
- 适用范围：本作业页自动化采集
- 来源：验证

## 判断题 A/B 与 data-index 反转

- 现象：按 A=0、B=1 去点，提交的对错与界面相反。
- 根因：判断题 `A) 正确` 的 `data-index="1"`，`B) 错误` 的 `data-index="0"`。
- 正确做法：点选和读答案都用 `li[data-index]`，不要用字母序号推 index。
- 验证方式：读 `.e-q-body[data-questiontype="3"] li.e-a` 的文本与 `data-index`。
- 禁止事项：不要把单选的 0=A 套到判断题。
- 相关文件或命令：`开大自动答题页面结构.md`
- 适用范围：判断题 `data-questiontype=3`
- 来源：验证

## li.checked 不能当已做

- 现象：第 1 题 A 带着 `checked` 勾，但题仍算未做。
- 根因：`checked` 只是 UI；权威答案在 `input[name=answer]`。样本页第 1 题 A 存在假阳性。
- 正确做法：已做 = 该题 `[name=answer]` 非空。`checked` 只作对照。
- 验证方式：对比第 1 题 `li.e-a.checked` 与空的 `[name=answer]`。
- 禁止事项：不要用 `aria-checked` 或题号 `active` 单独判断已做。
- 相关文件或命令：`开大自动答题页面结构.md`
- 适用范围：本作业作答页选项与答题卡
- 来源：验证
- 备注：本轮 CDP 复核时第 1、2 题 `answer` 已是 `"0"`。首屏「有勾但 answer 为空」无法回看，**信息不全，待人工补充**。多选题仍会在 POST 前就加 `checked`。

## 提交确认绿按钮是取消

- 现象：点提交作业后弹出「作业提交后将不可修改，您确定要提交作业吗？」；绿按钮看起来像确定。
- 根因：自定义 `xcConfirm`。`a.sgBtn.ok` 确定是深蓝 `#36367a`；`a.sgBtn.cancel` 取消是绿 `#5d9417`。不是浏览器原生 confirm。
- 正确做法：点 `.xcConfirm a.sgBtn.ok`。点绿按钮或 × 会中止。
- 验证方式：看弹窗里两个按钮的 class 与颜色。
- 禁止事项：不要按颜色猜；不要用 Playwright native dialog 去接这个框。
- 相关文件或命令：`开大自动答题页面结构.md` 第 13.2.1 节
- 适用范围：作业作答页提交
- 来源：验证

## 多选题必须多选

- 现象：多选题只点一个选项，或点完一个其它勾被清掉。
- 根因：type=2 用 `toggleClass`，不清兄弟；answer 是逗号串。role 仍是 radio，不能当单选。
- 正确做法：对每个目标 `data-index` 点一次，检查 `answer` 含全部 index。
- 验证方式：连续点两个选项后该题应有两个 `checked`，answer 形如 `"0,2"`。
- 禁止事项：不要套单选清兄弟；不要只点一项就算做完。
- 相关文件或命令：`开大自动答题页面结构.md` 第 10 节
- 适用范围：多项选择题 type=2
- 来源：验证

## 门户 URL 里的学号和 xhtoken 禁止入库

- 现象：学习中心地址带 xh、xhtoken，作业预览内联脚本还有 JWT/姓名。
- 根因：站点把登录态放在查询串和页面脚本里。
- 正确做法：文档和日志只写路径与参数名。题库、进度、截图文件名都不带这些值。
- 验证方式：仓库内搜索 xhtoken 不应出现真实令牌值。
- 禁止事项：不要把用户粘贴的完整门户 URL 原样写进仓库。
- 相关文件或命令：docs/page-structures/学习平台-我的课程.md
- 适用范围：全项目
- 来源：验证

## 预览页和作答页路径差一个斜杠

- 现象：点列表「查看」进了预览，以为已经在答题页。
- 根因：/study/assignment-preview.aspx 是详情+历史+做作业；/study/assignment/preview.aspx 才是作答。
- 正确做法：列表「查看」只进预览；预览「做作业」才进作答。
- 验证方式：对照两页 path。
- 禁止事项：不要用同一个 page object 当两页。
- 相关文件或命令：docs/page-structures/README.md
- 适用范围：形考列表到作答
- 来源：验证

## 做作业先走 doHomework，普通学生会出微信扫码

- 现象：点「做作业」不跳转，或无头卡住。
- 根因：onclick 调用 doHomework。非行业分校走 showQRCodeDialog，标题「微信扫码验证」。已验证过才打开作答页。
- 正确做法：跟点击走。出现扫码就暂停当前学生并保留占位；无头继续保持 headless:true 且不显示浏览器，只通过程序内二维码；可视化继续保持 headless:false 且窗口可见。用户点击「验证完毕」后由主进程复核页面状态再继续，不能临时改启动模式。
- 验证方式：样本 isIndustryCollege=False 会进扫码分支。
- 禁止事项：不要采集页面里的 token 自己调 faceapi；不要擅自 goto 作答页 href 绕过扫码，除非用户明确改口。
- 相关文件或命令：docs/page-structures/作业预览-作答历史.md
- 适用范围：assignment-preview.aspx 的「做作业」
- 来源：验证

## 形考列表的查看必须限定两个容器

- 现象：点到课程实践或其它面板的「查看」。
- 根因：HomeWorkNew.aspx 同一页还有论文、书面、实践、小组活动等。
- 正确做法：只扫 #onlineHomework 和 #phasedTest。无数据看标题是否含「：暂无数据」。
- 验证方式：实践「查看」指向 laboratoryInfo/preview.aspx，作业「查看」指向 assignment-preview.aspx。
- 禁止事项：不要全局按「查看」文本乱点。
- 相关文件或命令：docs/page-structures/形考作业列表.md
- 适用范围：HomeWorkNew.aspx
- 来源：用户 HTML + 验证

## npm 装完 Electron 仍缺二进制

- 现象：`npm run dev` 报 `Electron failed to install correctly, please delete node_modules/electron and try installing again`。
- 根因：electron 的 npm 包装上了，但 Chromium 二进制没下下来，`path.txt` 和 `dist/` 是空的。国内直连 GitHub 发布包经常失败。
- 正确做法：用镜像补装：`ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js`。验证 `node -e "console.log(require('electron'))"` 打出 `Electron.app/Contents/MacOS/Electron`。
- 验证方式：补装后 `npm run dev` 能开窗，不再抛 install 错。
- 禁止事项：不要把 `Electron.app` 或 `node_modules/electron/dist` 提交进 git。
 - 相关文件或命令：`node_modules/electron/install.js`；环境变量 `ELECTRON_MIRROR`
 - 适用范围：本机安装 Electron 桌面壳
 - 来源：验证

## Stitch 设置页 save-hint 默认可见

- 现象：Vue 给「已保存最新配置」绑 `opacity-0`，对照 HTML 打开设置页时这条提示是看得见的。
- 根因：把点击保存后的成功态当成了默认态。Stitch HTML 的 `#save-hint` 没有 `opacity-0`；脚本只在点击时加强可见。
- 正确做法：默认 class 与 HTML 一致，保持可见。课程并行 HTML `value=1` 时仍按 PRD 默认 2，不要改回 1。
- 验证方式：对比 `liran_docs/ui-shells/stitch-download/PC-P02-settings.html` 的 `#save-hint` 与 `src/views/SettingsView.vue` 默认渲染。
- 禁止事项：不要把 Stitch 默认可见控件改成 hidden；不要为了 1:1 把课程并行改回 1。
- 相关文件或命令：`src/views/SettingsView.vue`；`PC-P02-settings.html`
- 适用范围：UI 壳 Stitch 一比一
- 来源：验证

## 主界面日志按钮不要自造面板

- 现象：点学生卡「日志」后卡片被一块自定义面板撑高，底栏上移。
- 根因：Vue 加了 Stitch HTML 没有的 logOpen 日志列表。PC-P01-home.html 的 #tool-log 只 toast「实时引擎日志：0 报错 · 正常回填中」。
- 正确做法：日志按钮保留，点击只 toast，不另造面板。
- 验证方式：对比 liran_docs/ui-shells/stitch-download/PC-P01-home.html 的 #tool-log 后直接闭合 aside；src/views/HomeView.vue 无 logOpen 面板。
- 禁止事项：不要为了看进度在学生卡里加 HTML 没有的块。
- 相关文件或命令：src/views/HomeView.vue；PC-P01-home.html
- 适用范围：UI 壳 Stitch 一比一
- 来源：验证

## 历史方案：隐藏式无头不要用 headless:true

> 本节只保留旧方案和失败背景，禁止作为当前实现或验收规则。当前规则见“真实 headless 与 headed 必须分别启动”。

- 旧现象：曾用 headless:false 配合最小化或窗口显隐模拟无头，导致窗口状态与 Playwright 启动模式不一致。
- 旧根因：把“窗口不可见”误当成 headless:true，并尝试在同一上下文里动态切换 headed/headless。
- 当前结论：无头必须真实 headless:true；可视化必须真实 headless:false。两种模式停止后释放上下文，再按新模式重启并复用学生 profile。
- 当前验证：tests/e2e-display-toggle.mjs 检查真实启动参数、运行锁、停止后重启和 profile 复用。
- 禁止事项：禁止用最小化、CDP、负坐标、macOS 隐藏或同一进程 show/hide 冒充另一模式。
- 相关文件或命令：electron/pool.ts；tests/e2e-display-toggle.mjs
- 适用范围：学生浏览器池
- 来源：2026-09-21 标准纠正与复测

## Node strip-types 不支持参数属性

- 现象：`node --experimental-strip-types --test` 报 `TypeScript parameter property is not supported`。
- 根因：`constructor(public limit: number)` 会生成赋值，strip-only 不支持。
- 正确做法：写成字段 + 构造函数赋值。
- 验证方式：`npm run test:p0` 8 条通过。
- 禁止事项：不要在给 Node 直接跑的 TS 里用参数属性、enum、namespace。
- 相关文件或命令：electron/core/slot-pool.ts；tests/p0.test.mts
- 适用范围：离线 P0 自检
- 来源：验证

## 设置页回显不要把掩码写回仓库

- 现象：getSettings 把 Key 显示成 `********`，再点保存会把掩码当真实 Key。
- 根因：渲染进程拿不到明文，保存时原样提交。
- 正确做法：空串或 `********` 表示不改旧值。
- 验证方式：读 electron/store.ts 的 saveSettings。
- 禁止事项：不要把真实 Key 回填到输入框默认值。
- 相关文件或命令：electron/store.ts
- 适用范围：设置保存
- 来源：验证

## 不要直开无 lck 的 IAM 首页

- 现象：打开 `iam.shou.org.cn/ac/#/index?entityId=...`（没有 `lck`）再点登录，`authExecute` 返回 `code:500 操作失败!`。
- 根因：`getAuthMethodsInit()` 没跑，登录链没有 context。
- 正确做法：从 `learning.shou.org.cn/...` 进，让门户 302 到 IAM。此时 `lck` 前缀 `context_oaut`，长度 47。
- 验证方式：对比有无 `lck` 的 `authExecute` 响应码。
- 禁止事项：不要把上号器里硬编码的 CAS `lck=context_CAS_...` 当产品入口，未登录会被踢回 `l.shou.org.cn`。
- 相关文件或命令：electron/login.ts
- 适用范围：TASK-E01 登录
- 来源：验证

## IAM 必须调 submitLogin，只点按钮不够

- 现象：填好账密只点 `.content_submit`，请求发不出去或认证不成功。
- 根因：Vue 登录组件要走 `login-content.submitLogin()`，并先写 `login-model.content_input/content_password`。
- 正确做法：原生 input/change 填框，同步 Vue 字段，再 `submitLogin()`。
- 验证方式：`authExecute` HTTP 200，message 为「认证成功」。`authPara` 长度 15 是正常的。
- 禁止事项：不要因为 para 短就以为缺了公钥。
- 相关文件或命令：electron/login.ts
- 适用范围：IAM 账密登录
- 来源：验证

## 门户 /login?code 不要真实 GET

- 现象：IAM 成功后浏览器进 `learning.shou.org.cn/login?code&state`，文档响应 400，body 只有 `\r\n\r\n\r\n`（6 字节），没有 Set-Cookie。
- 根因：该路径被瑞数/网关拦住。剥掉 `z3XQF0XWodOoO` / `z3XQF0XWodOoP` / `enable_z3XQF0XWodOo` 后再 GET 仍 400。Playwright Chromium 与 Chrome channel 一样。
- 正确做法：拦截带 `code` 的 document，禁止 `route.fetch()` 真 GET；剥 WAF cookie 后 302 到 `/scenter`。
- 验证方式：e2e 日志出现 `GET 400 learning.shou.org.cn/login`；拦截后不再打这条。
- 禁止事项：不要用 `**/*` 全局 route，会打坏 IAM 静态资源。不要 `route.abort()` 文档导航，页面会变成 `chromewebdata`。
- 相关文件或命令：electron/login.ts
- 适用范围：OAuth 回调
- 来源：验证

## oauth-login 只收 {code} 仍会被网关 400

- 现象：页面 `XMLHttpRequest` POST `/api/auth/oauth-login` body `{"code"}`（code 长度 32），HTTP 400，body 空包，不是业务 JSON。SPA 约定成功后 `localStorage.token` + `META_USER__`，并跳 `l.shou.org.cn/...`。
- 根因：网关空包。即使三种 WAF cookie 都在，XHR/fetch 仍是 native，POST 仍 400。在暂停的 IAM 导航里发 XHR 会和 route handler 死锁。
- 正确做法：等文档在 `learning.shou.org.cn` 上再 POST；成功才写 token。当前 Playwright 会话里该接口仍 400，进不了 `#tab-courseList`。
- 禁止事项：不要把 code 打进日志；不要盲目重放 POST（code 只能用一次，网关 400 时可能未消费，但业务 200 后禁止重放）。
- 相关文件或命令：electron/login.ts；门户 `assets/index-e3a69e8f.js` 路由 `state=authLogin`
- 适用范围：学习门户换票
- 来源：验证

## 登录后直跳学习站首页会 412/400

- 现象：OAuth 回调后 302 到 `l.shou.org.cn/...`，先 412 再 400，标题空，没有课程 Tab。
- 根因：学习站首页同样有挑战；没有门户 token 时不能当 scenter 替代入口。
- 正确做法：仍以 `/scenter` 为目标。SPA 自己成功换票后才会去 `l.shou.org.cn/` 再带回 `xh` 查询串。
- 验证方式：e2e 日志 `GET 412 l.shou.org.cn/`。
- 禁止事项：不要把完整 `xh` / `xhtoken` 写进仓库或日志。
- 相关文件或命令：electron/login.ts
- 适用范围：登录收尾跳转
- 来源：验证

## Playwright 原版过不了瑞数，要用 patchright

- 现象：捆绑 Chromium + stealth 仍只有 `z3XQF0XWodOoO/P`，没有 `enable_`；随后 `/login`、`/scenter`、`/assets`、`/api/study/learning-course-list` 都是 HTTP 400、body 约 6 字节。
- 根因：原版 Playwright 会 `Runtime.enable`，瑞数首屏判定为机器人。patchright 1.63 与当前 Playwright 同版本，首屏能拿到 `learning.shou.org.cn` 的 `enable_z3XQF0XWodOo`。
- 正确做法：`electron/pool.ts` 与 E2E 用 `import { chromium } from 'patchright'`；`headless: false`；locale `zh-CN`、timezone `Asia/Shanghai`。禁止 `channel: 'chrome'` 顶替产品浏览器。首屏有 `enable_` 后不要再拦 Fetch。
- 验证方式：`tests/_waf_probe.mts patchright` 的 cookies 含 `enable_`；`tests/e2e-scenter.mts` 登录后 `#tab-courseList` 在、课表 API JSON 200、`#pane-courseList .course-item` 至少一门。
- 禁止事项：不要用假 `{code:200,result:[]}` 糊弄课表；不要把 IAM `loginToken` / `xh` 写入日志或仓库。
- 相关文件或命令：electron/pool.ts；electron/login.ts；tests/e2e-scenter.mts
- 适用范围：TASK-E01 / TASK-T01
- 来源：验证

## fulfill /scenter 后不要 unrouteAll

- 现象：缓存 HTML fulfill 完立刻 `ctx.unrouteAll`，`/assets/index-*.js|css` 变 400，标题还在但 `#tab-courseList` 没了，登录超时。
- 根因：登录后带 O/P 的真 GET 资源也会被瑞数 400；资源要靠登录前缓存。拆掉拦截等于拆掉资源。
- 正确做法：有 `enable_` 就别拦；没有才兜底 fulfill 文档和 `/assets/`。不要在 handler 里 `unrouteAll`，也不要随后 `page.reload()`（真 GET `/scenter` 400 会丢 Tab）。
- 验证方式：unrouteAll 当次 e2e 出现 `GET 400 .../assets/index-` 且 `hasTab: false`。
- 禁止事项：不要把瑞数 `/4Hh5DXW6X5Uf/*.js` 当普通 JS 用无 cookie 的 `fetchBare` 喂回去。
- 相关文件或命令：electron/login.ts
- 适用范围：门户文档拦截
- 来源：验证

## 满分已批阅不要点做作业去测扫码

- 现象：测试号预览历史全是 100 分已批阅，仍点「做作业」会新开卷。
- 根因：扫码闸门只在第一次点做作业时出现；满分卷按 PRD 必须跳过，拿它刷扫码会浪费次数且不是 4.x 合法前置。
- 正确做法：skip_full_score；4.1 必须等 needDo（客观题权重>0 且不是 100 分已批阅）。本机号都满分时在 09 写明缺待做作业，不得伪造勾。
- 验证方式：预览历史已批阅且 score===100 → 不出现 doHomework 点击、不点续做。
- 禁止事项：不要为了扫码去点已满分作业。
- 相关文件或命令：electron/detect.ts；tests/e2e-scenter.mts；09 第 3.3/4.1 步
- 适用范围：TASK-F01 / TASK-G01 / TASK-T01
- 来源：验证

## 排队号不能 acquire 失败就 return

- 现象：账号并行 2、第三号 request 得到 queued 后，runOne 直接结束，名额释放后第三人永远不启动。
- 根因：acquire 满员返回 ok:false；loginAndRefresh 虽 Promise.all 全号，但 queued 那路没有等待 promoteQueued。
- 正确做法：queued 时卡片写排队中，循环再 acquire，直到 launching 或用户停止。occupying_verify 仍占名额，promoteQueued 不得把第三人插进去。
- 验证方式：npm run test:p0 的 T-D2 / T-D2b。
- 禁止事项：不要把 queued 当成本轮结束；不要在扫码暂停时给排队号补位。
- 相关文件或命令：electron/runner.ts；electron/core/slot-pool.ts；electron/pool.ts
- 适用范围：TASK-D01 / TASK-C02
- 来源：代码审查后已修，待 8.1 真机复测

## 硅基流动 fetch 必须带超时

- 现象：已进入 `assignment/preview.aspx`，学生卡长时间停在「自动开答」且题库答题 0 / AI 答题 0。
- 根因：`askAi` 的 `fetch` 没有 AbortController。Clash 或上游卡住时 Promise 永不返回，整份作业不会点选也不会提交。
- 正确做法：每个模型 12 秒 abort，失败换下一个；选项正文先 `normalizeOption` 再和当前页选项比对。
- 验证方式：本机直连硅基流动约 3 秒内 200；卡住时应在 12 秒内换模型而不是无限等。
- 禁止事项：不要把对话里的 Key 写进源码或 git。
- 相关文件或命令：electron/ai.ts
- 适用范围：TASK-J01 / TASK-H01
- 来源：验证

## 改 electron/*.ts 会杀产品浏览器

- 现象：改主进程后出现多个 Electron 窗，Chrome for Testing 的 History 锁库，新 `launchPersistentContext` 打不开同一 userDataDir。
- 根因：vite-plugin-electron 重启主进程，不一定关掉旧的 persistent Chromium；profile 目录被占。
- 正确做法：改主进程前先结束本项目 Electron 和 `kaida-auto-quiz/pw-profiles` 里的 Chrome for Testing，再 `npm run dev`。扫码会话在 profile 里，2 小时内通常不用再扫。
- 验证方式：只留一个 Vite、一个 Electron、每账号一个 Chrome for Testing。
- 禁止事项：不要用 @电脑 或本机 Chrome 顶替这些窗口。
- 相关文件或命令：electron/pool.ts；vite-plugin-electron
- 适用范围：TASK-A01 / TASK-T01
- 来源：验证

## 作答点选必须等 no-click，并用元素 click

- 现象：已经打开 `/study/assignment/preview.aspx`，但 8 秒内 `[name=answer]` 仍空，题库/AI 计数一直是 0。
- 根因：`previewnew.js` 点一次会给整组 `li` 加 `no-click` 并 POST；Playwright `locator.click()` 不一定进 jQuery 处理函数。多选连点会被 `no-click` 丢掉。
- 正确做法：对目标 `li.e-a[data-index]` 用 DOM `element.click()`；每次点击前后等到没有 `li.e-a.no-click`；再用 CDP 读 `[name=answer]`。
- 验证方式：点完后 CDP 读到非空 answer，右侧 `a.e-item.active` 增加。
- 禁止事项：不要自己改 class 冒充已选；不要连点不等待。
- 相关文件或命令：electron/answer.ts；开大自动答题页面结构.md 第 9–10 节
- 适用范围：TASK-H01
- 来源：验证（页面结构）+ 本轮作答页停留过久

## 读已选答案不要每次 newCDPSession

- 现象：已点 `li.e-a`，进度却一直「AI 失败空过」，题库/AI 计数停在 0，每题空等约 8 秒。
- 根因：`waitAnswer` 每 200ms `context().newCDPSession(page)`，会话建失败就当没选上。
- 正确做法：先 `page.evaluate` 读该题 `[name=answer]`；空了再 CDP 兜底。
- 验证方式：`/tmp/kaida-answer-cdp.jsonl` 连续 `ok:true`；进度出现「AI 回填」且 AI 答题 > 0。
- 禁止事项：不要只靠新建 CDP 会话轮询。
- 相关文件或命令：electron/page-tools.ts
- 适用范围：TASK-H01 / TASK-T01
- 来源：验证

## 全答完时提交只有一次确认

- 现象：60 题都写进 `[name=answer]` 后点提交，进度出现 1 次「确认提交」再报「提交弹窗未出现」。
- 根因：第二次 xcConfirm 只在还有空题时出现。全答完点第一次深蓝确定就会 `saveOnlineWork`，没有第二次弹窗。原先必须点两次 ok，第二次 8 秒超时被当成失败。
- 正确做法：第一次确定必须点到；第二次确定最多等几秒，没有就算成功路径；最终以作答历史出现新提交时间为准。
- 验证方式：对照作答页结构 13.2；看 `/tmp/kaida-submit.jsonl` 的 `no-second-ok` 与随后是否 `navigated-preview`。
- 禁止事项：不要把第二次弹窗超时当成提交失败再点一次提交；不要点绿取消。
- 相关文件或命令：electron/submit.ts；开大自动答题页面结构.md 第 13.2 节
- 适用范围：TASK-K01 / TASK-T01
- 来源：验证

## 工作台学生切换只显示当前一人

- 现象：右侧切换条挤两颗胶囊，姓名被裁成「可扫...」，10 并发时点不到其他人。
- 根因：两颗 `flex-1 min-w-0 overflow-hidden` 胶囊平分宽度。
- 正确做法：只渲染当前学生一颗胶囊，其余进 `⋯ N` 列表。
- 验证方式：三个号时可见 1 颗胶囊 + `⋯ 2`；点三点能看到另外两人全名。
- 禁止事项：不要为了多显示几个号把名字裁到看不清。
- 相关文件或命令：src/views/HomeView.vue；src/student-switcher.ts
- 适用范围：TASK-C01
- 来源：验证

## 空壳 #dl_qrCodeCheck 不算扫码

- 现象：预览页没有「微信扫码验证」，进度却停在需验证；Chromium「要恢复页面吗」气泡被当成码。
- 根因：只判断 `#dl_qrCodeCheck` 有宽高。页面常驻空壳对话框，标题和 `#qrCode` 都没有。
- 正确做法：可见对话框里要有「微信扫码验证」或可见 `#qrCode`。弹窗消失或进入作答页再继续。不要用 `body.innerText` 搜标题。
- 验证方式：空壳 vis+无标题 → false；有标题或 qrVisible → true。真码出现时暂停等人扫。
- 禁止事项：不要在可见真码时自动点验证完毕。
- 相关文件或命令：electron/page-tools.ts；electron/runner.ts
- 适用范围：TASK-G01
- 来源：验证

## 真码标题是微信扫码验证，正文还有未扫码

- 现象：只按文档标题搜「微信扫码验证」时曾经漏检；后来用 body 全文又把登录页「验证码」误判成扫码。
- 根因：真弹窗标题就是「微信扫码验证」。正文是「请使用微信扫码进行验证，感谢您的配合。」加红字「未扫码」，中间有 `#qrCode`。
- 正确做法：对可见 `#dl_qrCodeCheck` 认标题「微信扫码验证」或正文「请使用微信扫码」，或「未扫码」且 `#qrCode` 可见。不要用整页 `body.innerText`。
- 验证方式：真弹窗截图标题为「微信扫码验证」，红字「未扫码」。
- 禁止事项：不要在红字仍是「未扫码」时自动点验证完毕。
- 相关文件或命令：electron/core/qr.ts
- 适用范围：TASK-G01 / TASK-T01
- 来源：验证

## 扫码弹窗会停在后台标签

- 现象：工作台显示需验证，前台 Chrome 标签只是预览页，看不见码。
- 根因：一生一 persistent context 里同号多门课各开标签。点「做作业」出码的那页没 `bringToFront`，用户对着另一张预览页扫不到。
- 正确做法：检测到真码后把该页提到前台。未验证时同一账号只允许一份点「做作业」。
- 验证方式：把后台标签切到带「微信扫码验证」的那页，码就在。
- 禁止事项：不要因为前台页没有码就当成已扫过。
- 相关文件或命令：electron/runner.ts
- 适用范围：TASK-G01 / REQ-010
- 来源：验证

## 未验证时课程并行会点出多张码

- 现象：同一学生多个标签同时弹出「微信扫码验证」，作答次数被点上去，历史里一串「未提交记录」。
- 根因：课程并行先开多门课，每门课的 needDo 都会点「做作业」，没有「未验证只点一份」闸门。
- 正确做法：该号 verified=false 时只允许一份点「做作业」；扫完并刷新其余预览后再点下一份。
- 验证方式：未扫码时数该号带码的标签应为一。
- 禁止事项：不要用多标签出码来加快未验证账号。
- 相关文件或命令：electron/runner.ts
- 适用范围：TASK-G01 / 09 的 4.1
- 来源：验证

## 扫码成功后二维码容器可能仍保持可见

- 现象：真实二维码完成扫码后，#dl_qrCodeCheck 仍是可见容器，正文变为「微信扫码验证成功！进入作答」；如果只按容器可见或标题判断，账号会一直停在「需验证」。
- 根因：站点先更新弹窗正文，再异步关闭弹窗或跳转，成功态与未扫码态共用同一个 DOM 容器。
- 正确做法：在二维码弹窗文本判断中优先识别「微信扫码验证成功」或同时包含「验证成功」和「进入作答」，成功态立即结束扫码等待并执行账号状态收口；仍为「未扫码」时继续占用名额等待人工处理。
- 验证方式：真实 /tmp/kaida-qr.jsonl 出现成功正文；产品实时快照随后从「需验证」进入「自动开答」，并继续产生三类题型的 [name=answer] 写入与提交日志。
- 禁止事项：不要因为 #qrCode 仍有宽高就重复扫码、重复点击做作业或把成功账号判为阻塞。
- 相关文件或命令：electron/core/qr.ts、electron/page-tools.ts、electron/runner.ts、npm run test:p0
- 适用范围：TASK-G01 / TASK-H01 / TASK-K01 / TASK-T01
- 来源：验证

## Node 直接运行 E2E 时本地 TypeScript import 需要扩展名

- 现象：`node --experimental-strip-types tests/e2e-scenter.mts` 在进入登录前报 `ERR_MODULE_NOT_FOUND`，找不到 `electron/core/selectors`。
- 根因：Node 原生 ESM 不像 Vite 一样自动补 .ts 扩展名，E2E 入口的间接依赖仍使用无扩展名相对导入。
- 正确做法：被 Node 原生 ESM 直接加载的本地模块使用显式 .ts 扩展名；本轮先修复 `electron/page-tools.ts` 的直接依赖。
- 验证方式：同一条 E2E 命令能够进入 IAM 登录并输出课程检测结果。
- 禁止事项：不要通过猜测或全局改写模块解析参数掩盖导入问题。
- 相关文件或命令：`electron/page-tools.ts`；`KAIDA_E2E_INDEX=3 KAIDA_E2E_DO=0 node --experimental-strip-types tests/e2e-scenter.mts`
- 适用范围：产品 Playwright E2E 的 Node 原生入口
- 来源：验证

## 历史页参考答案节点因题型而异

- 现象：历史页明示单选／多选参考答案，但当前读取结果可能为空；判断题虽然可读，仍没有“参考答案优先”分支。
- 根因：当前 `electron/review.ts` 只查 `.e-ans-ref .e-a-g p.checked`；Chrome 实页单选／多选答案为 `.e-ans-ref > span.e-ans-r`，判断为 `.e-ans-ref > div.e-ans-r > .e-a-g p.checked`。
- 正确做法：按题型读取本题参考答案；单／多选字母逐项映射本题选项正文，判断映射正确／错误；不要把可读到判断题文字误当成新分支已实现。
- 验证方式：2026-09-27 用户已打开的 Chrome 历史页只读 DOM 核对三种结构；功能回归待开发后执行。
- 禁止事项：不要把学生选项的 `li.checked`、题目解析文字或答案字母直接当成可入库的选项正文。
- 相关文件或命令：`docs/page-structures/作答历史查看页.md`、`electron/review.ts`。
- 适用范围：答题后校对回写与历史题库提取。
- 来源：2026-09-27 Chrome 真实页面只读 DOM 与代码选择器核对。

## 大学英语复合题不能按顶层题目数和普通单题选项处理

- 现象：同一作答页的听力／完型／阅读各把多个小题装在一个顶层 `.e-q-body`；词汇匹配在一个表单中放多个下拉。只数顶层题或抓取其全部 `li.e-a` 会把小题漏掉或混在一起。
- 根因：Chrome 实页题型码 11/9/8 的子题各有 `subanswer` 表单，题型码 7 用一个 `match` 表单；现有 `qtypeFromPage` 只认 1/2/3。
- 正确做法：先区分栏目码与题型码，按父级共享材料和子题／匹配槽位建立映射；保存与批阅证据按实际子表单核对。匹配下拉默认 A 且没有空选项，不能把默认显示当成已作答。
- 验证方式：2026-09-27 用户已打开大学英语作答页只读 DOM 核对；实际保存和历史回写功能未测试，待开发阶段验证。
- 禁止事项：不要用 15 个顶层容器代替本样本 45 个作答位；不要猜测参考答案或把默认下拉值入库。
- 相关文件或命令：`docs/page-structures/大学英语新题型和专属题型页面结构.md`、`electron/answer.ts`、`electron/core/hash.ts`。
- 适用范围：大学英语复合题作答、提取与校对回写。
- 来源：2026-09-27 Chrome 真实作答页只读 DOM 与代码检查。

## Chrome 自动化不能打开本地 file 页面进行快照对照

- 现象：脱敏 HTML 案例生成后，Chrome 浏览器控制拒绝访问 `file://`，提示仅允许 `http:` 与 `https:`。
- 根因：浏览器控制的 URL 安全策略禁止本地文件协议；这不是页面 HTML 自身的加载错误。
- 正确做法：做离线结构、脚本语法和敏感字段静态检查；由用户手动打开本地 HTML 做视觉对照。不得借别的浏览器入口或协议包装绕过同一阻止。
- 验证方式：`node tests/fixture-english-page.mjs` 通过；浏览器视觉对照仍需人工验证。
- 禁止事项：未真正打开并比对时，不声称已像素级复刻或浏览器交互验收通过。
- 相关文件或命令：`tests/fixtures/大学英语当前试卷/README.md`、`tests/fixture-english-page.mjs`。
- 适用范围：从登录态 Chrome 页面制作脱敏离线测试案例。
- 来源：2026-09-27 Chrome 浏览器控制安全策略响应与静态验证。

## 正式 PRD 转换校验要求独立字段

- 现象：T003 正式 PRD 已有七项验收和五维评分，但转换校验仍报告 AC 映射、关联索引和评分字段缺失。
- 根因：校验器按独立行的固定字段名读取 AC 和评分；叙述句及 Markdown 表格中的同义内容不满足该格式。
- 正确做法：每项 AC 分别写“对应需求、验收步骤、预期结果、失败条件”；关联索引使用“文件类型、文件路径、文件作用、当前状态、关联需求”表头；评分使用独立的五维分数、总分和流程字段。
- 验证方式：运行 `python3 /Users/liran/.codex/skills/liran-plan/scripts/check_adaptive_flow_docs.py --prd-file liran_docs/requirements/T003-工作台切换分页与扫码授权标识-PRD.md --prd-status formal --prd-source-file liran_docs/requirements/T003-工作台切换分页与扫码授权标识-需求整理.md --score-file liran_docs/requirements/T003-评分记录.md`，输出 `Adaptive workflow docs check passed.`
- 禁止事项：不要只凭文档内容看似完整就宣布正式 PRD 转换审计通过。
- 相关文件或命令：`liran_docs/requirements/T003-工作台切换分页与扫码授权标识-PRD.md`、`liran_docs/requirements/T003-评分记录.md`、上述校验命令。
- 适用范围：`liran-plan` 正式 PRD 转换与评分。
- 来源：2026-09-28 T003 转换校验失败与修正后复验。

## PRD 新增 CHG 编号后需完整变更字段与影响映射

- 现象：T003 只写 CHG-001 文字说明后，正式 PRD 转换校验报变更编号、用户原话、原需求、新需求、等级、状态和完整影响矩阵缺失。
- 根因：校验器发现 CHG 编号后，会核对第 19 节独立字段和第 21 节的 REQ、AC、页面/UI、模块/微观任务、04、08、09、Goal 映射；叙述段落不足。
- 正确做法：需求变更记录逐字段写明差异、影响和状态，并在变更影响矩阵建立同编号的全路径映射；0 级验收澄清也按此记录。
- 验证方式：对 T003 PRD、需求整理和评分运行 `check_adaptive_flow_docs.py --prd-status formal`，返回 `Adaptive workflow docs check passed.`。
- 禁止事项：不要只增加 CHG 编号就声称转换审计通过，也不要借澄清重排已有 REQ/AC。
- 相关文件或命令：`liran_docs/requirements/T003-工作台切换分页与扫码授权标识-PRD.md`、`liran_docs/requirements/T003-评分记录.md`、`/Users/liran/Documents/codex 相关项目/plan-docs/scripts/check_adaptive_flow_docs.py`。
- 适用范围：`liran-plan` 正式 PRD 的用户确认后变更与验收口径澄清。
- 来源：2026-09-28 T003 CHG-001 首次校验失败、补齐字段后复验通过。

## 无 hash 的历史待证题仍须保持提取待处理

- 现象：英语历史里无可靠听力转写或词汇配对依据的题被计入 `referenceStats.retry`，但作业被标成 `extracting_done`。
- 根因：runner 只按 `pendingReferenceHashes.length` 判断待处理；身份未确认的题没有 hash，待重试计数因此被忽略。
- 正确做法：以本次历史的待重试计数保持作业 `pending_writeback`，不把无 hash 项伪装成入库成功。
- 验证方式：`node tests/t003-runner-extract.mjs` 先断言失败为 `extracting_done`，修复后通过；`node tests/t003-review-flow.mjs` 验证听力和匹配题留在待证。
- 禁止事项：不要因为没有 hash 就宣称全部提取完成，也不要借父题得分猜出待证项的答案。
- 相关文件或命令：`electron/runner.ts`、`electron/review.ts`、`tests/t003-runner-extract.mjs`。
- 适用范围：英语复合题历史提取与题库待回写状态。
- 来源：2026-09-28 T003 失败断言、最小修复和复测。

## 本地英语整卷回写需区分可匹配子题与无配对匹配题

- 现象：本地脱敏英语卷的 45 位答案都保存并提交后，产品持续停在 `pending_writeback`，不会自然进入 `round_ended`。
- 根因：本地批阅页经生产解析为 36 行，35 行有可匹配身份；词汇匹配只剩父题，缺 10 个槽位的标准配对，不能与作答结果逐槽匹配。
- 正确做法：内部产品 E2E 分别断言 45 位保存读回、提交、本次批阅和 35 行可靠回写；匹配题保留待证与待回写，受控停止测试进程。再次命中用新的隔离产品用户目录和同一隔离题库验证。
- 验证方式：`node tests/t003-local-product.mjs` 与 `KAIDA_DISPLAY_MODE=visual node tests/t003-local-product.mjs` 各完成两轮；均观察到 45 位保存、2 次提交及更正答案再次命中，匹配题仍待证。
- 禁止事项：不要把父题得分推断为 10 个匹配答案，也不要把 `pending_writeback` 写成整卷回写完成或学校真实提交成功。
- 相关文件或命令：`tests/t003-local-product.mjs`、`electron/review.ts`、`electron/runner.ts`。
- 适用范围：大学英语匹配题历史校对、内部端到端验收。
- 来源：2026-09-28 T003 本地产品 E2E 首次超时、批阅解析预检查及双模式复测。

## T003 产品 E2E 必须先构建并区分本地与真实批阅证据

- 现象：源码新增词汇逐槽参考分支后，产品 E2E 仍得到旧版 36 行、35 行回写结果；重建后本地两轮进入 `round_ended`。真实站点点击“做作业”仍停在预览页。
- 根因：Electron 产品加载 `dist-electron`，旧构建不会自动包含源码修改。真实入口无动作的根因未确定；只读探针发现页面有 `doHomework` 定义文本，但运行时函数未定义。
- 正确做法：源码变更后先运行 `npm run build` 再跑产品 E2E；本地批阅仅在显式提供十槽参考标记时逐槽回写，真实历史缺该标记则保持待证。真实入口继续从页面按钮调查与复测。
- 验证方式：英语及置顶课程各在无头、可视化运行本地产品两轮，每组 45 位、65 次保存、2 次提交、2 次批阅、225 次隔离题库 GET、45 次 PATCH，终态 `round_ended`；真实产品两模式点击后为 `submit_failed`，无二维码或作答页，授权 false、题库写入 0。
- 禁止事项：不要用旧构建结果判断新源码；不要把合成词汇配对或听力转写当成真实学校证据；不要直接导航作答页绕过真实入口。
- 相关文件或命令：`electron/review.ts`、`tests/t003-local-product.mjs`、`tests/t003-real-product.mjs`、`tests/t003-preview-probe.mts`、`npm run build`。
- 适用范围：T003 英语批阅、扫码前真实入口与 Electron 产品验收。
- 来源：2026-09-28 T003 新构建、本地四组产品 E2E 与真实入口只读诊断。前条“本地英语整卷回写”记录的是修复前阶段，不能作为当前本地产品结论。

## Patchright evaluate 的隔离世界不能证明页面函数不存在

- 现象：T003 预览页中 `page.evaluate` 返回 `doHomework` 未定义，DOM 内联脚本有顶层声明，但点击“做作业”仍无请求或弹窗。
- 根因：CDP 主世界读取确认 `doHomework` 是函数；先前“页面脚本未执行”的判断来自 Patchright `page.evaluate` 的隔离世界，已被主世界证据推翻。按钮无动作的真正原因仍未确定。
- 正确做法：页面全局变量或 jQuery 值出现矛盾时，用只读 CDP 主世界复核；继续观察真实按钮调用链，不猜测学校站点根因。
- 验证方式：`tests/t003-preview-probe.mts` 可视化有效账号探针输出隔离世界 `undefined`、CDP 主世界 `function`，按钮点击后仍无请求、弹窗或新页面；脚本语法和顶层声明检查通过。
- 禁止事项：不要仅凭 `page.evaluate` 的未定义结果宣称页面函数缺失或直接导航作答页；不要把本条诊断写成真实入口已通过。
- 相关文件或命令：`tests/t003-preview-probe.mts`、`electron/page-tools.ts`、`electron/runner.ts`。
- 适用范围：Patchright 与真实站点页面主世界的读取、T003 扫码前入口排障。
- 来源：2026-09-28 T003 可视化探针与只读 CDP 复核；更正上一条对真实入口的函数未定义判断。

## T003 真实扫码前入口须区分站点前置提示与正常作业

- 现象：首选置顶测验列为 todo，但点击后停在预览页；同账号普通作业可正常弹码。
- 根因：置顶测验的 `doHomework` 有非空前置提示，站点 alert 后返回；普通作业没有此前置提示。此前用隔离世界判断函数未定义和概括为所有作业入口失败均不成立。
- 正确做法：从产品页面选合法可作答的普通作业，实际点击“做作业”；置顶测验保持受当前样本限制，不绕过站点提示。
- 验证方式：`tests/t003-preview-probe.mts` 在主世界确认函数和前置提示；`tests/t003-real-product.mjs` 无头／可视化均进入 `needs_verify`，程序内二维码图片加载，提前确认被拒绝，授权 false、隔离题库写入 0。
- 禁止事项：不要把当前置顶测验的站点限制推广为所有作业失败；不要把弹码写成已扫码或已真实提交。
- 相关文件或命令：`tests/t003-preview-probe.mts`、`tests/t003-real-product.mjs`、`liran_docs/09-真机实测.md`。
- 适用范围：T003 真实站点扫码前产品 E2E。
- 来源：2026-09-28 有效账号主世界诊断及普通作业双模式产品复测；更正前两条真实入口结论。

## 置顶课提取用例须先确认账号有可查看批阅历史

- 现象：产品提取测试选到置顶课并到达终态，但断言“没有读取已批阅历史”失败。
- 根因：该测试账号的置顶课没有可查看批阅历史，不满足提取用例前置；另一已确认有历史的账号可正常提取。
- 正确做法：真实只读提取选有可查看批阅历史的合法账号；无历史账号仅用于扫描或无历史边界，不把无数据写成产品提取失败。
- 验证方式：`KAIDA_E2E_INDEX=0 KAIDA_WORK_MODE=extract KAIDA_REAL_COURSE=pinned node tests/t003-real-product.mjs` 读取 1 条历史、隔离题库 25 行；无历史账号原断言失败。
- 禁止事项：不要为凑提取结果伪造学校历史或放宽必须读到批阅历史的断言。
- 相关文件或命令：`tests/t003-real-product.mjs`、`liran_docs/09-真机实测.md`。
- 适用范围：T003 置顶课真实只读提取 E2E 的账号样本选择。
- 来源：2026-09-28 两账号置顶课只读提取对照复测。

## 工作台课程分页 E2E 先确认当前页

- 现象：改为 7 门／页后，真实 8 门账号的第一页容量断言得到 1 门而不是 7 门。
- 根因：工作台会按当前执行课程自动定位页码，产品测试进入时可能已经在第 2 页。
- 正确做法：逐页核对前先用页面“上一页课程”按钮回到第一页，再验证 7+1 顺序、无漏重及后台继续运行。
- 验证方式：`tests/t003-real-workbench.mjs` 旧起点假设失败 1≠7；调整后无头／可视化真实产品 E2E 均退出码 0，账号课程数为 8／7。
- 禁止事项：不要假定切换学生后必定停在第一页；不要以主进程课程数替代页面翻页。
- 相关文件或命令：`src/views/HomeView.vue`、`tests/t003-real-workbench.mjs`。
- 适用范围：工作台课程分页的真实产品 E2E。
- 来源：2026-09-28 T003 7 门分页失败断言与双模式复测。

## 听力媒体后缀不能证明可用音频

- 现象：四条英语批阅历史均有同站点 `.mp3` 形式的媒体入口，但没有转写节点；首条直接请求未得到音频。
- 根因：目前只确认直接 HEAD／GET 返回 `text/html`、点击后两秒内未观察到音频响应；站点为何返回 HTML 尚未确定。
- 正确做法：只在取得可验证的音频内容或可靠转写时处理听力子题；媒体后缀、父题得分和学生选项均不算听力依据。
- 验证方式：`tests/t003-real-history.mts` 只读输出四条媒体入口结构、首条请求类型与点击响应数量；36 行中 30 行可识别、6 行待证。
- 禁止事项：不要把 `.mp3` 路径直接当成音频已读取，也不要把无转写听力题猜答或入库。
- 相关文件或命令：`tests/t003-real-history.mts`、`electron/answer.ts`、`electron/review.ts`。
- 适用范围：T003 大学英语真实历史与听力输入验收。
- 来源：2026-09-28 登录会话只读复核；未记录媒体地址或音频内容。

## 提取并发会覆盖实时题号反馈

- 现象：多个历史页并行提取时，工作台动作文本在不同历史之间跳转，用户看不到连续的“第 x/y 题”；单个历史读取失败还会把整份作业标成待回写。
- 根因：历史任务并发争抢同一个学生动作字段，且失败分支按整份作业扩大待处理范围。
- 正确做法：同一学生的提取作业和历史页按顺序处理；历史页单独失败只记录该历史失败并继续其它历史，只有实际候选写入失败才保留待回写。
- 验证方式：`node tests/t003-runner-extract.mjs`；真实 `KAIDA_WORK_MODE=extract KAIDA_COURSE_SCOPE=selected|all node tests/t003-real-product.mjs`，检查课程行不持续停在 `pending_writeback`。
- 禁止事项：不要用固定数字伪造实时进度；不要把待证参考答案或单页读取失败扩大成整份作业待回写。
- 相关文件或命令：`electron/runner.ts`、`tests/t003-runner-extract.mjs`、`tests/t003-real-product.mjs`。
- 适用范围：所有学生的题库提取工作流。
- 来源：2026-09-28 真实全部课程提取复测与本地回归。

## 题库查看不能让课程分类请求阻塞题目首屏

- 现象：进入查看题库后先显示 0 题，等待远端课程分类结束才开始读取题目；连续搜索时旧响应还可能覆盖新结果。
- 根因：解锁后串行执行课程分类和题目查询，前端没有丢弃过期查询结果。
- 正确做法：课程分类和题目查询并行；查询请求设置递增序号，只应用最新响应，失败时保留已有题目并显示错误。
- 验证方式：`npm run build`；`npm run test:e2e:bank`（提供测试所需门禁输入）检查进入后出现“正在读取云端题库…”并最终显示数据或明确错误。
- 禁止事项：不要把加载中的 0 题当成空题库；不要让旧搜索响应覆盖当前筛选。
- 相关文件或命令：`src/views/BankView.vue`、`electron/bank.ts`。
- 适用范围：题库查看、筛选、搜索和分页。
- 来源：2026-09-28 用户截图与本地产品链路复核。

## 题库 E2E 不要等待原生 option 可见

- 现象：课程选项已经出现在原生 `<select>` 的 DOM 中，但 `option.waitFor()` 默认等待可见会超时；原生下拉未展开时 option 本来不可见。
- 正确做法：对选项等待 `state: 'attached'`，再使用 `selectOption`；长文本截断断言必须先于点击整行展开，因为当前展开状态作用于整行。
- 验证方式：`npm run test:e2e:bank`；真实题库查看 E2E 已通过三组门禁输入，测试批次清理回读为零。
- 相关文件：`tests/e2e-bank.mjs`。
- 来源：2026-09-28 题库真实查看 E2E 复测。

## 提交异常继续下一份时课程 key 必须回退到课程名

- 现象：提交函数抛错后，后续作业继续并完成，但失败作业行仍显示“提交中”。
- 根因：调度层异常分支把可能为空的课程 key 直接传给作业视图同步函数，未命中以课程名建立的行。
- 正确做法：异常及待回写跳过分支均使用 `course.key || course.name` 定位课程；作业失败状态涵盖进入、作答和提交阶段，界面统一称“作业失败”，具体原因留在动作日志。
- 验证方式：`node tests/t002-post-scan.mjs` 分别模拟提交返回失败、提交抛错，确认本份失败、后一份满分、中文原因和浏览器名额释放；`node tests/t002-scheduler.mjs` 覆盖停止与补位。
- 禁止事项：不要只用课程 key 更新状态，也不要把作答阶段的失败统称为“提交失败”。
- 相关文件或命令：`electron/runner.ts`、`src/views/HomeView.vue`、`tests/t002-post-scan.mjs`。
- 适用范围：自动作答的失败隔离与工作台作业状态。
- 来源：2026-09-29 提交抛错内部回归先失败、修复后通过。

## 选项正文自带字母序号时不得重复剥离

- 现象：英语作业选项显示为 `C) C.as intelligent as`，云端已有正确答案正文，但作答阶段点选失败并转向 AI。
- 根因：解析页面选项时已去掉外层 `C)`；后续正文匹配再次去掉 `C.`，使正确题库答案无法匹配页面选项。
- 正确做法：内容 hash 保持兼容已有题库，匹配时只处理页面外层序号，保留正文中的 `A.`、`B.`、`C.`。
- 验证方式：`node tests/t003-bank-click.mjs`、`npm run test:p0`；此前真实大学英语（1）记分作业2验收为 35/35 题库命中、AI 0、空过 0、批阅 100 分。
- 禁止事项：不要凭题号猜答案，不要反复剥离正文前缀或改写既有 hash。
- 相关文件或命令：`electron/core/hash.ts`、`electron/answer.ts`、`electron/page-tools.ts`、`electron/core/ai-parse.ts`。
- 适用范围：页面选项、题库命中、AI 答案校验与整卷复核。
- 来源：2026-09-29 真实英语作业与先红后绿回归；真实验收属于此前运行记录。

## 英语整组提示词不能重复共享材料或叠加选项序号

- 现象：整组 AI 提示词里每个子题重复包含父题材料，选项形如 `0. 1 :: 答案`，编号含义混乱。
- 根因：子题 stem 为计算题库身份而包含共享材料，传给整组 AI 时未去掉；通用 AI 提示词又给已带子题编号的选项加外层列表号。
- 正确做法：题库 hash 继续使用完整子题 stem，仅在整组提示词中去掉重复的共享材料；已带编号的组选项直接展示。
- 验证方式：`node tests/t003-english-answer.mjs` 两条断言先失败，分别修复后整组求解及子题保存回归通过。
- 禁止事项：不要为优化提示词改写既有题库 hash，也不要放宽模型返回的选项正文校验。
- 相关文件或命令：`electron/ai.ts`、`electron/answer.ts`、`tests/t003-english-answer.mjs`。
- 适用范围：英语阅读、完型等复合题的整组 AI 补答。
- 来源：2026-09-29 第 5 项收尾测试发现的既有红灯。

## 新旧学习中心必须并存，新版右栏为空不代表没有形考作业

- 现象：部分账号进入 `aiedu.shou.org.cn` 的未来学习空间，新版没有旧版课程 Tab；右栏「记分作业」显示暂无作业，但从课程形考任务跳转后，旧站作业列表仍有作业。
- 根因：新版课程入口改为左侧课程卡按钮 + 中栏课程任务，形考「去完成」通过新标签打开旧站 `HomeWorkNew.aspx`；两处展示数据不能相互替代。
- 正确做法：保留旧版页面契约，新增新版识别与课程入口流程；先点学习，按课程切换后等待对应任务列表，再点 `aria-label="去完成：完成课程形考作业"` 并接住 popup。作业判定仍以旧站实际形考列表为准。
- 验证方式：2026-10-11 Chrome 现场：首页进入学习，核对左侧课程卡、切课加载态和中栏任务；中国近现代史纲要右栏为空，但准确形考入口打开旧站网上记分作业两行。形势与政策也有相同形考任务。仅页面取证，兼容代码未开发。
- 禁止事项：不要删除旧版分支；不要只等 `#tab-courseList`；不要点「我已完成」代替跳转；不要按视觉短文案「去完成」或按钮位置定位；不要按右栏为空跳过课程；不要把新版 course-ref 当旧站课程 ID。
- 相关文件或命令：`docs/page-structures/新版学习中心.md`、`docs/page-structures/学习平台-我的课程.md`、`electron/login.ts`、`electron/detect.ts`。
- 适用范围：新旧学习中心登录收尾、课程扫描和形考入口兼容。
- 来源：2026-10-11 用户截图及已登录 Chrome 页面现场核对；用户要求本轮仅整理文档，统一开发留待后续。

## 新版任务筛选的无障碍角色不等于真实 DOM，空态也没有任务 list

- 现象：Chrome 原生无障碍树把「已完成」筛选显示为 checkbox，但按该角色定位无匹配；空态等待 role=list 也无法匹配。
- 根因：实际筛选是 `button[type="button"][aria-pressed]`；有任务时才渲染内部 role=list，空态只保留无 role 的课程名外层 div。
- 正确做法：中栏限定 `button[data-figma-segmented-tab-key="active|completed|overdue"]`（三个独立 key，不把竖线作为属性值），用 aria-pressed 判断选中；切课等加载完成及对应课程外层容器，允许内部空列表不存在。
- 验证方式：2026-10-11 Chrome 只读属性核对，并实际切换已完成和已逾期筛选，两组均显示对应暂无任务文案，role=list 数量为 0，外层课程名容器仍存在。
- 禁止事项：不要仅凭原生 AX 角色生成 DOM 选择器；不要把空态没有 role=list 当成切课失败。
- 相关文件或命令：`docs/page-structures/新版学习中心.md`。
- 适用范围：新版学习中心任务状态筛选与异步切课。
- 来源：2026-10-11 Chrome 页面筛选定位失败后的 DOM 核对及空态取证。

## 本地依赖含空字节时不能当成功能回归失败

- 现象：准备新版页面本地回归时，加载 Patchright 在 `utilsBundle.js` 抛出 SyntaxError，浏览器测试尚未启动；本地 `tests/e2e-scenter.mts` 也全部为空字节。
- 根因：已确认本地依赖文件含空字节、旧测试文件内容损坏；损坏来源尚未确定，不推断硬盘或拷贝原因。
- 正确做法：开发前先核对本地文件与 Git 版本，并校验依赖完整性。依赖恢复后再运行浏览器回归，不把启动错误记成新版兼容逻辑失败。
- 验证方式：2026-10-11 只读字节检查：`node_modules/patchright-core/lib/utilsBundle.js` 含 159744 个空字节；本地 `tests/e2e-scenter.mts` 的 26718 字节全部为空，其 Git HEAD 版本为空字节 0，可区分本地损坏与已提交源码。`npm run test:p0` 的 77 项测试通过，只证明该测试集可运行。
- 禁止事项：不要未核对来源就覆盖用户文件，不要把 P0 通过写成真实浏览器链路通过，不要输出凭据。
- 相关文件或命令：`node_modules/patchright-core/lib/utilsBundle.js`、`tests/e2e-scenter.mts`、`npm run test:p0`。
- 适用范围：当前本地工作区的后续浏览器验证；本轮按用户要求不修复依赖或测试源码。
- 来源：2026-10-11 本地测试启动错误及文件字节只读检查。

## 全仓 diff 检查可能受 Git 对象损坏阻断

- 现象：2026-10-11 整理需求时，全仓 `git diff --check` 报 inflate 解压错误及 unable to read；本次文档的定向检查可以通过。
- 根因：至少一个被读取的 Git 对象无法解压；损坏原因及影响范围尚未查明，不能推断所有提交或源码已损坏。
- 正确做法：区分定向文档检查与全仓检查。后续开发提交前检查对象完整性，核对本地修改并保留可用副本，再确定恢复方式。
- 验证方式：全仓 `git diff --check` 退出码 128；针对本次索引、原话、模块索引、页面索引和避坑文件的 `git diff --check -- <路径>` 退出码 0。
- 禁止事项：不要声称全仓检查通过，不要未经核对覆盖工作区或删除 Git 对象，不要为恢复执行历史重写。
- 相关文件或命令：`.git/`、`git diff --check`；本轮未执行对象恢复。
- 适用范围：当前工作区后续验证、提交与推送前的环境准备。
- 来源：2026-10-11 需求文档收尾的真实命令结果。

## 工作文件和 HEAD 可能同时损坏，恢复必须逐文件核对

- 现象：T004文档准备只读核对252个跟踪文件，234个仅执行位差异、9个内容不同、9个HEAD不可读。e2e-product全33221字节为NUL；t003-detect有4096个NUL且其HEAD对象也无法解压。
- 根因：已证实工作副本与部分Git对象各有损坏；最初来源未确定。对象不可读不代表对应工作文件均损坏，模式差异也不等于内容变化。
- 正确做法：先保存本项目内可用副本和hash，区分权限、内容、NUL及对象读取失败；可读HEAD只用于核对对应文件，不可读对象须找可信同提交副本并验证对象ID。文档局部插入可用插入前工作副本hash证明原文保护，但不能声称与HEAD一致。
- 验证方式：本轮e2e-scenter与e2e-product的HEAD正文可读；t003-detect对象25e1be3f1a67112839182c33e8ef079e939593fe不可解压；全仓diff退出128，首个失败对象对应electron/review.ts。详细清单见T004目标1执行记录。
- 禁止事项：不批量reset、覆盖用户文件、删除对象、重写历史；不把二进制中的普通NUL误报损坏；不把定向检查当全仓健康。
- 相关文件或命令：tests/e2e-scenter.mts、tests/e2e-product.mjs、tests/t003-detect.mjs、git cat-file、git diff --check。
- 适用范围：当前环境恢复及源码交付前的变更保护。
- 来源：2026-10-11 T004目标1只读字节、HEAD及hash核对；本阶段未恢复。

## 扫码前验收不能直接复用会放行验证的旧测试

- 现象：t003-real-product默认extract且answer分支点击btn-verify-done；openDoHomework在已有授权、直接到作答页时会返回并标已验证。外部只等待needsVerify不能保证停在扫码前。
- 根因：旧harness的验收终点不同；产品允许已有授权会话直接继续原有作答流程。
- 正确做法：T004独立harness仅复用隔离配置和产品按钮片段。用新profile、空回写队列、只读本地题库；执行前只读确认合法样本仍需扫码，无法确认则换样本或记录受限。真实二维码出现后用产品停止按钮结束，不点验证完毕。
- 验证方式：本轮只读核对t003-real-product、runner刷新前回写及openDoHomework/waitForVerify路径；六组真实二维码验收留到目标2，不声称已测试。
- 禁止事项：不直接运行旧harness，不以监听到状态后再停止保护已授权样本；不实际答题、保存、提交、批阅或写真实题库；不mock学校响应来伪造真机。
- 相关文件或命令：tests/t003-real-product.mjs、electron/runner.ts、liran_docs/T004-实施计划.md。
- 适用范围：止于真实二维码／等待扫码的产品E2E和真机验收。
- 来源：2026-10-11 T004目标1代码与测试入口调查。

## 空的工具入口可能退出成功，构建必须核对实际输出

- 现象：T004首次`npm run build`退出0，却没有Vite模块或产物输出；`.bin/vue-tsc`、`tsc`、`vite`均是零字节普通文件，vue-tsc正文全NUL。
- 正确做法：核对入口字节及真实版本输出，从同锁定官方包验证完整性后只恢复确认损坏的文件，保留原副本；必须看到真实类型检查执行及前端/main/preload构建输出。保护已有产物时使用`npm run build -- --no-emptyOutDir --configLoader runner`。
- 验证：恢复后的实际构建输出前端32、main46、preload1模块，退出0；假成功一轮不计通过。Electron框架链接损坏另行核对，构建通过不能证明产品可启动。
- 禁止：不只凭exit0填写通过，不覆盖未损坏差异或删除备份。
- 来源：2026-10-11 T004目标2环境恢复。

## 内部学校跨主机302可能绕过下一层路由

- 现象：模块夹具302跳到新版主机时出现真实匿名页面壳，后续route未接到期望请求。
- 正确做法：内部夹具用200页面脚本触发独立导航，并拒绝未知学校请求；真实验收不使用此夹具或任何学校网络mock。
- 验证：T004模块新版入口回归改为独立导航；二维码产品夹具沿用相同边界。
- 禁止：不把意外真实匿名壳算作夹具或真机成功，不在内部夹具中使用真实凭据。
- 来源：2026-10-11 T004模块测试发现并修正。

## 扫码前只读核对不能只匹配函数关键词

- 现象：测试中的预检只查showQRCodeDialog等关键词，会误接受关键词在字符串中但实际直达的函数；全局标志也可能被局部同名变量遮蔽。
- 正确做法：核对完整已审查函数结构、实际作用域和缓存路径；未知结构拒绝启动，整课每份可能执行的作业都要核对。
- 禁止：不调用学校函数试探，不改函数或缓存绕过验证，不用已监听needsVerify代替执行前证明。
- 来源：2026-10-11 T004目标2预检纯Node反例，真实执行前修正。

## 新版切课辅助按钮可能没有可视面积

- 现象：真实新版卡片是 ARTICLE，卡片内切课 button 存在且未禁用，但物理点击持续报不可见。
- 根因：学校使用零可视面积的辅助按钮，不能按可见按钮等待。
- 正确做法：在实际 ref 对应卡片内核对唯一 HTMLButtonElement、完整 aria-label 与 disabled，再触发其 click；形考“去完成”仍按可见按钮点击。
- 验证方式：内部零面积夹具 RED/GREEN；真实新版前四门已依次切换并打开形考入口。
- 禁止事项：不使用宽泛页面点击，不修改学校按钮样式或触发完成确认。
- 相关文件或命令：electron/detect.ts、tests/t004-learning-center.mjs。
- 适用范围：新版学习中心课程展示切换。
- 来源：T004 2026-10-11～12真实扫描及脱敏浏览器回归。

## 对应课程容器出现不代表任务内容已经就绪

- 现象：无加载文案且课程名外层容器已出现，随后扫描误报缺少形考入口；实际任务内容稍后才到。
- 根因：此前仅以外层容器存在判断就绪，异步子内容尚未渲染。
- 正确做法：同时核对 active ref、课程容器、当前筛选和非空 listitem；无任务时必须匹配当前筛选的明确空态，空白容器与上一筛选空态继续等待。
- 验证方式：延迟400ms任务内容和残留上一筛选空态夹具 RED/GREEN，25组回归通过；真实新版前四门入口可读。
- 禁止事项：不靠固定长 sleep、不宽泛匹配“暂无”或返回半份课表冒充成功。
- 相关文件或命令：electron/detect.ts、tests/helpers/t004-school.mjs。
- 适用范围：新版异步任务区域；其它嵌入入口不能按任务区域冒充就绪。
- 来源：T004 实际缺入口报错、延迟内容复现与修复复测。

## 停止和二维码刷新后，晚到的异步结果不能恢复旧状态

- 现象：最终检测关页期间停止可能重新创建选课等待；截图晚到可能恢复已停止状态或覆盖刷新后的新二维码。
- 根因：等待/截图完成后没有再次核对停止状态、当前 session 和二维码版本。
- 正确做法：每个恢复点检查停止状态；缓存写入再核对当前 session 与 qrVersions，停止后清理本次资源。
- 验证方式：tests/t004-runner-stop.mjs 四场景覆盖截图成功/失败晚到、二维码刷新旧结果晚到与最后检测关闭期间停止。
- 禁止事项：不把截图开始时的状态当作完成时仍有效，不让停止唤醒授权作答。
- 相关文件或命令：electron/runner.ts、tests/t004-runner-stop.mjs。
- 适用范围：课程检测收尾、扫码等待和截图缓存。
- 来源：T004 停止边界复现及生产 runner RED/GREEN。

## 新版第三方嵌入课程不能把整份扫描卡住

- 现象：新版第五门《招聘与人才测评》不渲染原站课程任务region，原等待逻辑超时，后续课程未扫描。
- 根因：该课使用HTTPS第三方统一认证iframe，结构与原站形考入口不同；实际外链没有aria-label。
- 正确做法：在当前ref卡片active、无任务region、无加载／错误时核对唯一iframe的title及唯一外链文本／target／完整同URL，排除学校主域／子域和带用户名密码的URL。仅此明确结构返回独立不支持行，保留指定提示，runner检测与执行跳过且其它课继续。选课／空作业收口不能覆写提示，提取不虚增完成数。
- 验证方式：真实Chrome只读属性取证；29组扫描及3组生产runner回归覆盖同名不同ref、另一第三方host、未知壳／加载／错误反例、all／selected答题与all提取正常课程继续至二维码并停止。
- 禁止事项：不按课程名或当前域名白名单跳课，不将普通缺入口误判不支持，不猜外链aria-label，不打开第三方认证／答题。
- 相关文件或命令：electron/detect.ts、electron/runner.ts、tests/t004-learning-center.mjs、tests/t004-external-course.mjs。
- 适用范围：新学习中心的明确第三方嵌入答题课程。
- 来源：2026-10-12 T004真实第五门结构、用户CHG-001确认与RED/GREEN及独立复审。

## 产品真机提示断言须先翻到课程所在页

- 现象：主进程八课扫描及第三方状态正确，getByText指定提示仍不可见超时。
- 根因：工作台随扫描的当前课程定位到第二页，第三方第五课位于第一页；harness未翻页。
- 正确做法：用产品学生切换和上一页按钮回到实际课程页，再核对提示；不能用IPC状态代替可见提示，不因测试页码准备遗漏改UI。
- 验证方式：修正harness后NEW-01八课完整扫描、指定提示可见、扫码条件只读核对已执行。该INSPECT只证明扫描及预检，不计正式二维码通过。
- 禁止事项：不把界面断言失败直接视为生产状态丢失，不跳过可见产品按钮。
- 相关文件或命令：tests/t004-real-preqr.mjs、src/views/HomeView.vue。
- 适用范围：课程分页后的真实产品状态断言。
- 来源：2026-10-12 T004扫码前INSPECT的首轮超时与翻页修复复测。

## 当前第三方嵌入加载失败不能阻断其它课程

- 现象：第五门第三方嵌入已经属于当前课程，但仍显示加载文案或加载失败；先处理错误／加载会让整份扫描失败或超时，后续正常课程无法继续。
- 根因：原判定要求没有加载／错误才返回unsupported，将第三方内容加载状态错误地纳入原站任务就绪条件。
- 正确做法：按PRD 1.3／CHG-001，当前ref已active且无task region，唯一title为课程学习空间的iframe与唯一target=_blank、文案在新窗口打开的同URL外链构成明确HTTPS第三方结构，确认嵌入属于本课后直接保留不支持行及指定提示；无需第三方加载或认证成功。排除学校主域／子域、HTTP、带用户名密码及证据不完整结构，普通任务错误仍失败。本条纠正前文“无加载／错误才跳过”的旧边界，保留旧条目作为历史证据。
- 验证方式：内部生产扫描新增本次第三方iframe与加载提示／加载失败并存两例，均保留unsupported行并继续前后支持课；缺iframe的错误壳仍明确失败。root独立33组扫描exit0。此为内部回归，不计新版／混合真机通过。
- 禁止事项：不等待第三方认证，不点击第三方外链，不以任何错误壳或普通缺入口冒充第三方跳过，不删除不支持课程行或覆写提示。
- 相关文件或命令：electron/detect.ts、tests/t004-learning-center.mjs、docs/page-structures/新版学习中心.md；node tests/t004-learning-center.mjs。
- 适用范围：新版学习中心明确第三方嵌入答题课程的入口采集。
- 来源：2026-10-12 PRD 1.3／CHG-001实现澄清、生产扫描分支与root独立33组内部回归结果。

## 旧iframe残留与active课程重复点击会造成双响应竞态

- 现象：第三方切到普通课程时，新卡片已经active，学习空间仍暂留旧iframe；重复点击已经active的课程又触发请求，两个异步响应交错，可能用旧第三方内容误跳新课。
- 根因：active变化早于学习空间内容更新，active本身不能证明iframe属于本课；重复切课会引入多条尚未结束的响应链。
- 正确做法：切课前用临时JSHandle记录iframe节点、src及当时active ref。当前目标课已active时不重复点击；新iframe节点／新src可证明已更换嵌入。上一课同节点同src仍有加载／错误时先等待，不能立即unsupported或把旧错误归给新课。学校正常复用同iframe及同src时，加载／错误消失后可按严格第三方结构判断。临时handle在finally释放，不保存完整URL。
- 验证方式：生产扫描夹具切到普通课100ms后仍有旧iframe、目标课已active，最终必须返回普通课真实href/key；另覆盖第三方同iframe／同src加载完成后的复用及加载／错误并存。root独立33组exit0，正式新版／混合结果另记录。
- 禁止事项：不以active单条件判断旧iframe归属，不对active课重复触发切课，不强行移除学校节点或改CSS，不把同iframe复用一概判失败。
- 相关文件或命令：electron/detect.ts的listNewCourses／waitNewTasks、tests/helpers/t004-school.mjs、tests/t004-learning-center.mjs。
- 适用范围：新版串行切课、异步嵌入更新及前课残留的入口采集。
- 来源：2026-10-12 active重复点击双响应竞态复现、源码最小修复与root独立33组扫描回归。

## 行业人脸分支必须完整证明仍停在二维码等待

- 现象：预览存在行业人脸逻辑时，学生标志、无缓存和关键词命中不足以证明做作业必停在扫码；未知静态分支应拒绝真实执行。
- 根因：学校按钮链还依赖行业条件、人脸记录、摄像头与缓存、二维码刷新及导航函数，局部样本无法覆盖整门待做作业链。
- 正确做法：仅只读核对整门待做预览，完整21份已审查静态source一致且safe／cameraDenied／noFaceRecord／noCache／noOldQr／bound全满足后，才通过真实产品按钮进入二维码等待。摄像头deny只设在独立测试profile／harness，不改生产camera行为，不修改或调用学校函数试探；未知结构继续拒绝。
- 验证方式：独立13组预检正反例通过、21模板一致，NEW-01两启动模式真实QR naturalWidth>0且needs_verify，未扫码；重新GET学校预览history完全不变，关闭弹窗及产品全部停止释放，保存提交作答批阅／AI／faceUploads／faceConsents／bankWrites全0，R01／R02各两工作模式整组exit0。
- 禁止事项：不只看函数关键词、不只预检课程中任意一份作业、不放行验证、不记录源码正文／token／URL参数／二维码图／账号，不把隔离测试camera设置写成生产行为修改。
- 相关文件或命令：tests/helpers/t004-qr-preflight.mjs、tests/t004-qr-preflight.mjs、tests/t004-real-preqr.mjs；T004目标2验收执行记录与T004-R01／R02矩阵。
- 适用范围：真实学校作业的扫码前只读安全核对与授权范围内二维码等待验收。
- 来源：2026-10-12 T004真实行业分支调查、静态审查独立质量检查与两启动模式正式二维码等待停止结果。

## 本地安装包构建不能复用已损坏的工具入口或删除项目外临时目录

- 现象：2.4本地打包前发现原node_modules/.bin/electron-builder为0字节，electron-builder/cli.js为90个空字节；package-local和prepare-browsers还会在os.tmpdir创建目录并在finally删除。
- 根因：本地依赖字节损坏已实证，损坏来源未知；现有打包脚本的临时目录清理策略与当前禁止删除项目外文件的约定冲突。
- 正确做法：在项目内忽略的.playwright目录创建独立构建副本，用同一锁文件npm ci --ignore-scripts恢复干净依赖。TMPDIR、npm缓存、Electron缓存及builder缓存均指向项目内；本次副本中的两个显式rm仅改为保留生成目录，源码构建加--no-emptyOutDir --configLoader runner，仓库脚本和原依赖不改。使用npm run package，builder必须--publish never。
- 验证方式：70份产品／图标文件和锁文件与已交付源码逐字一致；实际双类型、32／46／1模块构建及mac-arm64／win-x64打包exit0。codesign严格深度检查、DMG校验、ZIP完整性、Mac成品与包内Chromium启动、两平台asar代码和清单大小／SHA-512均通过，8份分发文件复制后SHA-256一致。
- 禁止事项：不得把空CLI退出0当打包成功；不得直接执行项目外临时目录删除；不得提交副本、依赖、缓存、安装包或日志；不得以交叉构建冒充Windows真机安装。
- 相关文件或命令：scripts/package-local.mjs、scripts/prepare-browsers.mjs、npm run package、release/2.4/、liran_docs/targets/T004-目标2-开发验收-执行记录.md。
- 适用范围：当前本机2.4双平台本地分发构建；后续仍须先核对工具完整性及删除边界。
- 来源：2026-10-12用户续指令、本轮依赖字节检查、独立构建和成品验证。

## 两段式分发版本的UI展示与安装器元数据应分别核对

- 现象：2.4成品首次冒烟脚本错误等待“当前版本2.4.0”，导致定位超时；页面实际显示v2.4，应用运行正常。
- 根因：前端在package-local规范化之前构建，App.vue从package.json静态读取2.4；builder临时使用合规的2.4.0，故成品app.getVersion为2.4.0，产物名称恢复为2.4。
- 正确做法：按实际层次验证：源码package／lock与UI为2.4，成品app.getVersion及asar元数据为2.4.0，分发文件名为2.4。测试应读取真实展示，不能先假定两层字符串完全相同。
- 验证方式：修正测试期望后Mac成品启动exit0，isPackaged=true、app.getVersion=2.4.0、界面v2.4、preload桥接成立；两平台asar版本与已构建代码一致。
- 禁止事项：不得把测试期望错误当产品白屏或修改成品源码；不得将本地清单检查称为OTA验收；不因打包成功宣称Developer ID签名／公证或Windows真机验证。
- 相关文件或命令：scripts/package-local.mjs、src/App.vue、electron-builder.yml。
- 适用范围：两段式版本号的本地安装包验证。
- 来源：2026-10-12成品冒烟的初次失败、页面查证与修正后复测。

## 入口失败或二维码延迟不能污染后续作业的扫码闸门

- 现象：界面显示等待扫码，但作业立刻失败，后续多份同秒失败；晚于3.2秒生成的二维码也可能漏检。
- 根因：入口异步点击前累加未验证计数，入口失败后未释放；会话不存在时所谓等待实际返回undefined，且二维码只检查首8次。
- 正确做法：入口按学生队列等待，finally释放；在整个20秒入口响应窗口检查真实二维码/作答页，停止可中断，不凭计数制造扫码状态。
- 验证方式：t002-post-scan首点击抛错后下一份仍弹码、延迟第12次检查弹码及扫码停止用例；真实BUG-01四份英语作业交卷批阅满分。
- 禁止事项：不要把没有二维码的入口失败变成永久未验证闸门；不要将等待状态等同submit_failed。
- 相关文件或命令：electron/runner.ts；node tests/t002-post-scan.mjs。
- 适用范围：新旧中心共用作业入口。
- 来源：源码、失败回归及2026-10-12用户检查真机。

## 行业分校提交扫码不能当作入口扫码已覆盖

- 现象：入口扫码通过，50题已作答，提交正常确认后再次出现微信码。旧程序随后误记失败或未跳转仍返回成功。
- 根因：学校入口使用validateResult_，行业提交原生data.showQRCodeDialog使用qrcode_validateResult_；两缓存独立。旧submit没有扫码等待回调，且超时仍返回ok。
- 正确做法：保留真实持久化profile及答案，提交二维码进入现有等待/复核流程；学校自动保存未跳转才恢复一次正常提交，成功仍核对新有效历史。提交刷新无原生按钮时明确拒绝重载，保留当前快照。
- 验证方式：真实BUG-02 data-iscollege=True、只有入口缓存；同一已答页按正常按钮流程仍弹码且50题不变；本地submit及runner提交扫码停止/刷新回归。真实提交扫码后的交卷尚待用户扫码，不能算已通过。
- 禁止事项：不得伪造或复制验证标记以让学校免扫码；不得重载已答页丢答案；不得把二维码关闭或未跳转视为交卷成功。
- 相关文件或命令：electron/submit.ts、electron/runner.ts；node tests/t002-submit-flow.mjs；node tests/t004-runner-stop.mjs。
- 适用范围：新旧中心共用行业分校原生提交。
- 来源：2026-10-12学校原生脚本、同页按钮对照及本地回归；用户日常Chrome缓存未直接核验。

## 异步二维码检查与确认读取后的停止必须再次复核

- 现象：停止发生在hasQr的evaluate或确认文案innerText期间，返回后旧提交代码仍建扫码等待或点确定；停止先清理后建的新会话无法被唤醒。
- 根因：仅在循环顶部检查停止，异步返回与下一次副作用之间没有保护；waitForVerify入口未拒绝已停止学生。
- 正确做法：二维码检查/确认读取返回后、创建验证等待或确认交卷前复核AbortSignal；waitForVerify同步拒绝stopFlag，避免清理后的晚到等待。
- 验证方式：真实Chromium包装对应异步读取触发abort，RED确认发生晚到回调/交卷，GREEN回调0且确认框仍在；runner-stop已停止账号再次waitForVerify立刻结束、无二维码会话。
- 禁止事项：不得只在循环顶部检查停止；不通过伪造认证缓存修复扫码等待。
- 相关文件或命令：electron/submit.ts、electron/runner.ts；tests/t002-submit-flow.mjs、tests/t004-runner-stop.mjs。
- 适用范围：入口/提交二维码等待、异步停止及确认交卷。
- 来源：2026-10-12独立审查、三条RED/GREEN和纯内存独立复现。

## 本地打包的node_modules软链接可能漏收运行时依赖

- 现象：2.5首次副本把node_modules软链接到已校验依赖，builder返回0但日志提示cannot find path，Mac包缺patchright-core/playwright-core/builder-util-runtime。
- 根因：本机electron-builder依赖收集未能沿跨项目node_modules链接完整解析间接依赖；CLI退出0不保证asar可运行。
- 正确做法：项目内独立副本使用完整物理依赖目录；检查两平台asar必要依赖及最新构建代码一致，再启动Mac成品和随包Chromium。初次缺依赖产物不分发，保留副本不执行删除。
- 验证方式：初次asar三依赖检查均false；完整目录重建两平台检查均true，源码逐字匹配，Mac成品桥接/版本/浏览器及依赖require冒烟exit0。
- 禁止事项：不得把打包退出0当成品通过，不交付缺依赖包，不把Windows静态架构核对称为真机安装。
- 相关文件或命令：npm run package；asar依赖清单、Mac成品启动与Chromium1243冒烟。
- 适用范围：本机跨目录依赖链接的Electron本地打包；不因此改业务代码或新增依赖。
- 来源：2026-10-12 2.5打包失败产物检查与完整副本修复、成品验收。

## 页面已经推进后不能继续等待非必需的 loadingFinished

- 现象：T005 英语答题页点击“下一题”后，页面已进入下一题，HTTP 200 和业务成功响应也已出现，但观察脚本仍继续等待 `Network.loadingFinished`，最长空等到 300 秒后才超时；最后一题保存成功时页面本来就不会换题，也容易被误判为没有点击或没有保存。
- 根因：把 CDP `Network.loadingFinished` 当成必需的完成事件，而该事件在当前 ego-browser/页面链路中并不保证会被观察器收到；同时把“必须换题”错误地当成所有保存成功条件，没有覆盖最后一题只显示“已是最后一题”的正常分支。
- 正确做法：点击前记录当前题目身份和请求计数；点击后先捕获新的 `HomeWorkStudent/SubmitJsonAsync` 或 `SubmitAllJsonAsync`，等待 XHR `readyState=4`/真实响应，校验 HTTP 2xx、`success:true`、`result.status="success"`，再检查题号/答题卡是否推进或最后一题提示。交卷则等待 `FinishJsonAsync` 成功、“交卷成功!”和交卷按钮禁用。`loadingFinished` 只能作为可选补充，不能作为唯一条件。
- 验证方式：真实英语作业中，语法题保存请求约 60.5 秒后成功并推进；另一次语法保存约 70 秒后出现 HTTP 200 和下一题，脚本因继续等待 `loadingFinished` 又空等到 300 秒；听力整组保存成功后实际进入语法 1/10，脚本因错误等待语法 2/10 空等；最后一题保存请求 200 后只显示“已是最后一题”；最终 `FinishJsonAsync` 返回 200、`success:true` 并显示“交卷成功!”。
- 禁止事项：不要在页面已经推进后继续空等非必需事件；不要因最后一题不换题而重复点击；不要只用 toast、遮罩、固定秒数或 `loadingFinished` 判定成功；不要在答题页刷新或重建会话。
- 相关文件或命令：`无码答题模式页面结构.md`、`liran_docs/requirements/T005-无码答题模式-需求整理.md`；ego-browser 真实 XHR/CDP 观察。
- 适用范围：T005 无码答题模式的登录、单题保存、整组保存、最后一题和交卷状态判定。
- 来源：2026-11-01 真实英语答题页取证、用户指出脚本在页面已推进后仍运行时修正。

## 真机侦察的预检参数必须在启动浏览器前提前退出

- 现象：给只读侦察脚本传入 `--preflight` 后，旧实现仍继续进入浏览器启动和登录主流程，测试只能靠外层超时终止。
- 根因：参数没有在入口处分流，预检只停留在调用意图，没有形成“解析凭据后立即结束”的硬门禁。
- 正确做法：入口先解析参数和最新目标文件；预检分支只做内存解析与脱敏计数，随后退出。真实分支才允许启动浏览器。AI Key 只从目标文件运行时读取，通过进程环境在内存中注入，并在退出或 finally 恢复。
- 验证方式：假数据测试覆盖 Key 解析、环境注入/恢复、普通和英语别名、冲突拒绝及零泄漏；真实目标文件只运行 `--preflight`，普通与英语别名均可选择，未产生新的浏览器 profile，进程表无残留侦察浏览器。
- 禁止事项：不得把“带预检参数”当作已验证离线；不得在预检中启动浏览器、登录或访问学校站点；不得输出账号、密码、AI Key、题干或真实 ID。
- 相关文件或命令：`tests/t005-real-recon.mjs`、`tests/helpers/t005-credentials.mjs`、`tests/t005-credentials.test.mts`；`node --experimental-strip-types tests/t005-real-recon.mjs --preflight`。
- 适用范围：所有从私密目标文件装载真机凭据的侦察与 E2E 入口。
- 来源：2026-11-01 T005 真机准备离线预检缺口、测试进程中止与修复后验证。

## 真实产品 E2E 不能绕过 renderer bridge、真实按钮和终止诊断

- 现象：真实产品 harness 直接用 `page.evaluate` 调用 `window.kaida` 时返回 bridge_missing；登录后进入 unsupported/released 时只报笼统的 phase_ended_before_target，无法判断真实终止原因。
- 根因：preload bridge 存在于产品 BrowserWindow 的 renderer，而不是测试侧 Page；同时启动、选课和开始执行若直接走 IPC，会绕过用户实际点击链路；轮询只识别 login_failed/needs_user，漏掉 unsupported、stopped、round_ended。
- 正确做法：通过 `app.evaluate(BrowserWindow...executeJavaScript)` 调用产品 bridge；启动与“开始执行”点击主按钮，课程选择点击真实课程卡，停止点击产品停止按钮。目标前终止时必须输出稳定错误码和脱敏 `lastAction`/`lastLogs`，不得输出账号、课程名、作业名、题干、URL 或真实 ID。
- 验证方式：离线单测覆盖 renderer 入口、三类 UI 选择器、GET-only 题库、终止诊断和日志零泄漏；真实产品 login 阶段到达 scanning_courses 后通过产品停止按钮释放，未进入答题或交卷。
- 禁止事项：不得用测试 Page 冒充产品 renderer；不得用全 IPC 代替关键用户操作；不得在终止诊断中回显原始 action/log；不得为了通过测试放宽 onlineWork/stageExam 白名单。
- 相关文件或命令：`tests/t005-real-product.mjs`、`tests/t005-real-product.test.mts`；`KAIDA_T005_PHASE=login node --experimental-strip-types tests/t005-real-product.mjs`。
- 适用范围：T005 真实 Electron 产品 E2E 和后续真机验收 harness。
- 来源：2026-11-01 主对话真实产品试跑、基础设施修复、login 阶段复测和离线回归。

## 课程菜单默认语言/切换项不能当课程

- 现象：真实账号课程数比首页预期多 3；菜单中的“中文”“English”“切换课程”被送进课程检测、选课和并发统计，可能造成错课、空白课程和整轮 `not_full`。
- 根因：`.van-popover__action.top-pop-item` 同时承载课程项与语言/操作默认项，旧实现把选择器命中的全部节点都当作课程。
- 正确做法：按规范化文本排除“中文”“English”“切换课程”，再形成课程快照；保留真实课程原始 DOM 序号用于点击，不能压缩序号。
- 验证方式：页面 I/O 夹具包含三个默认项并验证真实课程序号仍为 4/5/6；`NOQR-04` 真实菜单 10 项过滤后为 7 门课程。
- 禁止事项：不要按固定前三个位置盲删、不要重排序号、不要把默认项计入课程并发或完成率。
- 相关文件或命令：`electron/noqr/course.ts`、`tests/fixtures/t005-page-io/course-work.html`、`tests/t005-page-io.test.mts`。
- 适用范围：新站形考作业课程菜单读取和切课。
- 来源：2026-11-01 用户截图确认、真实 `NOQR-04` 菜单计数和红绿回归。

## 复合题答题卡题位数不能等同于父题数

- 现象：英语答题卡真实显示 15 个逻辑答题组，但保存子项按 45 个题位/槽位累计；若直接要求 45 个 `.sub-question`，会误报答题卡未加载或禁止交卷。
- 根因：阅读、完型等题型的题号可能合并在同一答题卡组中，父题 DOM 数量、逻辑组数和保存子项数不是同一单位。
- 正确做法：答题卡审计按本轮成功保存的逻辑组键验证，同时兼容合并题号和同题型独立大题；复合题耗时按实际子题位数均摊，不按父题数计。
- 验证方式：运行时测试覆盖合并题号与独立同题型大题；英语真实快照保留五类计数；E3 复合统计单测验证 10 题位组按 10 道均摊。
- 禁止事项：不要用父题数替代子题数、不要要求答题卡拆出未展示的 45 个节点、不要把整组耗时算成一道题。
- 相关文件或命令：`electron/noqr/submit.ts`、`electron/noqr/timing.ts`、`tests/t005-runtime.test.mts`、`tests/t005-timing.test.mts`。
- 适用范围：英语阅读/完型/听力/Picker 的答题卡审计和作业时长统计。
- 来源：2026-11-01 英语答题卡结构诊断、逻辑组键修复和 E3 回归。

## 保存请求总数不能直接等同于成功题位数

- 现象：真实无头主链记录 `progressCount=25`，网络汇总却出现 26 个成功 `SubmitJsonAsync`；起初无法判断是否重复点击。
- 根因：当前证据不足以证明额外请求来自状态化重试、页面重进或站点自动保存；只用请求总数或答题页请求数无法完成归因。
- 正确做法：对请求体和题目身份生成不可逆安全指纹，分别统计重复请求体、重复题 ID 和补答日志；同题重复请求必须硬失败，额外唯一请求保留为来源审计项，不能直接写成重复点击。
- 验证方式：最新真实无头 25 题主链 `duplicateBody=0`、`duplicateQuestion=0`、`repairLogCount=0`，但仍 `submit_one=26`；因此只证明未观察到同题重复，不能把 26 当成 25。
- 禁止事项：不要用 `answerPageRequests` 解释保存请求数；不要把“请求已接受”推断成“无额外请求”；不要在日志输出原始请求体、题 ID、答案、账号或完整 URL。
- 相关文件或命令：`tests/t005-real-product.mjs`、`tests/t005-real-product.test.mts`、`/tmp/t005-new-noqr01-question-fingerprint-final.log`。
- 适用范围：T005 真实产品保存请求验收和重复点击排查。
- 来源：2026-11-01 真实 25 题主链请求计数异常、请求体/题 ID 指纹复核和测试门禁补强。

## 站点每个作答尝试的末题重复不能误判为程序重复点击

- 本条修正上一条“保存请求总数不能直接等同于成功题位数”的初步结论：站点可在每个真实作答尝试末尾额外发送一次同类保存请求。
- 现象：真实普通题 25 题主链出现 25 个唯一题位和 26 个成功 `SubmitJsonAsync`；英语低分重答轮出现 3 个尝试，每个尝试 16 请求/15 唯一题位/1 个相邻 `submit_all` 末题重复；若只看请求总数或只允许全局一次重复都会误报。
- 根因：产品点击次数与唯一题位数一致且程序保存重试为 0，额外请求由站点页面自身在尝试末尾发出；现有 DOM 证据不足以在请求发出前阻止。
- 正确做法：保存账本按“上下文+尝试作用域+安全题 ID”记录；每尝试最多允许一个按 `monitorOffsetMs` 排序的真实最后请求重复，并要求同 context/page/attempt、同端点、全部 accepted、重复请求体为 0、点击数等于唯一题位数、程序重试为 0。其它重复仍硬失败。
- 验证方式：`NOQR-EN` 真实低分重答轮为 48 请求/45 唯一题位/3 尝试，3 个严格站点末题重复全部 accepted，`saveClickAttempts=45`、`saveRequestRetries=0`；修复后退出码 0，3 次 Finish accepted、pending/failed/uncertain 0、题库写 0。
- 禁止事项：不得用该例外放过非末题重复、单尝试多重复、跨页面/尝试重复、点击数不匹配、程序重试或任何失败/不确定请求；不得把站点重复写成产品成功去重。
- 相关文件或命令：`tests/t005-real-product.mjs`、`tests/t005-real-product.test.mts`、`/tmp/t005-noqr-en-reanswer-round2-20261101-165223.log`、`/tmp/t005-noqr-en-reanswer-score3-20261101-172020.log`。
- 适用范围：T005 真实保存请求审计、慢站点复测和最终真机证据。
- 来源：2026-11-01 强制重答、英语低分重答真实主链与请求账本复核。

## 真机轮询先判终态会把同时达成的目标误报失败

- 现象：真实答题已经取得100分、停止后槽位已释放，但测试退出码为1并报告 `product_round_ended`；产品日志同时出现 `finish_success_evidence_missing`，看起来像交卷失败。
- 根因：测试轮询在同一个快照上先检查终态、后检查目标，目标已达成时仍被终态抢先判定；正常“等待交卷成功页面证据”文本又被安全诊断映射成失败码。
- 正确做法：同一快照先执行目标断言，目标已达成时不再按终态失败；正常等待交卷证据映射为 `finish_success_wait`，只有“交卷响应成功但成功提示或按钮禁用证据不完整”才映射为 `finish_success_evidence_missing`。
- 验证方式：先补 `T005-RP-10b` 目标优先于终态的红绿回归，再重跑真实25题；退出码0、100分、Finish请求1次、失败/不确定0、三格时长UI通过。
- 禁止事项：不要通过放宽终态检查或忽略失败日志来让测试变绿；不要在目标未达成时允许 `round_ended` 通过。
- 相关文件或命令：`tests/t005-real-product.mjs`、`tests/t005-real-product.test.mts`、`/tmp/t005-all-unit-sequential-20261101.log`。
- 适用范围：真实 Electron 产品门禁、终态竞态和脱敏诊断码。
- 来源：2026-11-01 真实25题运行退出码1排查、红绿回归和复测。

## 真实 mutation 审计不能只按题 ID 和请求总数收口

- 现象：同一题 ID 在低分重答的下一轮会再次出现，若只按“上下文+题 ID”去重会把合法重答判成重复点击；只要求至少一次 Finish 也会放过两次成功交卷。
- 根因：不同作答轮次共享 workId 和题 ID，但具有不同的 `homeWorkUniqueFlag`；请求账本按页面排序后直接取最后两项，也不等于按真实发生时间；mutation 请求仍处于 pending 时，原有失败/不确定计数不会增加。
- 正确做法：用 workId 与作业/试卷唯一标记生成不可逆的尝试作用域指纹，重复键使用“上下文+尝试作用域+安全题 ID”；站点末题例外按 `monitorOffsetMs` 排序并限定同一页面/尝试/端点；score 门禁按实际完成分数轮次要求对应数量的 accepted Finish、ledger 数量与请求计数一致、全部 mutation accepted，并用每尝试的请求间隔下界防止批量等待假通过。
- 验证方式：`T005-RP-12c/12d/12f/19/20/21/21b` 红绿通过；真实普通25题和英语低分重答 `91→91` 均成功退出；低分轮为3次Finish accepted、48保存请求/45唯一题位、每尝试一个严格站点重复、pending/failed/uncertain 0、题库写0。
- 禁止事项：不得跨作答轮次按题 ID 直接判重；不得按页面排序冒充真实时间；不得允许 pending/rejected/uncertain ledger 或第二次成功 Finish 通过。
- 相关文件或命令：`tests/t005-real-product.mjs`、`tests/t005-real-product.test.mts`、`/tmp/t005-noqr01-pacing-final-gate-20261101.log`、`/tmp/t005-noqr-en-reanswer-score3-20261101-172020.log`。
- 适用范围：真实产品保存/交卷请求账本、低分重答、并发页面和最终门禁。
- 来源：2026-11-01 独立代码审查、红绿门禁补强和真实复测。

## 停止后不能无限等待永不结束的保存/交卷响应

- 现象：保存或交卷请求已经发出，但响应体永不结束；用户停止后任务仍卡在 `waitForResult`，无法按“结果不确定”收口和释放浏览器。
- 根因：结果等待只监听网络变化与 observer dispose，不读取 AbortSignal；停止路径又要等学生任务结束后才释放 observer/page，形成互相等待。
- 正确做法：结果等待接收停止信号并做有界轮询；停止后不再等待未完成响应，返回带 `stopped` 的结果不确定状态，由上层记录 `submitted_uncertain` 并释放页面。保存和交卷调用点必须显式传入同一停止信号。
- 验证方式：先以永不产生响应事件的请求制造 RED，确认旧实现超时；修复后 `T005-RT15` 在约一个 250ms 轮询周期内返回“任务已停止，请求结果不确定”，并继续跑全量 T005/E3/构建。
- 禁止事项：不要用固定业务超时判定学校请求失败；不要停止后继续等待无响应的响应体；不要把未确认请求写成成功；不要绕过保存/交卷真实成功证据。
- 相关文件或命令：`electron/noqr/network.ts`、`electron/noqr/answer.ts`、`electron/noqr/submit.ts`、`tests/t005-runtime.test.mts`；`T005-RT15`。
- 适用范围：T005 登录外的原子保存、整组保存、最终交卷、停止竞态和资源释放。
- 来源：2026-11-01 最终独立安全审计发现、RED/GREEN 回归和修复。

## 答题卡和题目读取必须先过滤隐藏节点

- 现象：真实英语页出现答题卡等待数百秒；离线夹具中隐藏的完整答题卡还能补齐可见答题卡缺失题位，隐藏的 `.question-info` 会让首个可见题被误判为未加载。
- 根因：Playwright `.first()` 和无条件 `evaluateAll` 读取了预渲染模板、旧弹层或隐藏节点，隐藏节点提供了错误的“已答/已加载”证据。
- 正确做法：答题卡组、组内题号、题目根节点统一按可见性过滤；答题卡结构、已答状态和跳转点击都只使用可见节点；无可见结构且无业务请求时走无进展预算，不能零超时永久等待。
- 验证方式：`T005-RT05i/05i2/10c` 红绿通过；真实英语答题卡 45 个逻辑题位后成功进入交卷，不再卡在“等待答题卡完整加载”。
- 禁止事项：不要用隐藏模板补齐题位、不要把不可见答题卡当成已打开、不要用 `.first()` 直接读取隐藏题目。
- 相关文件或命令：`electron/noqr/submit.ts`、`electron/noqr/answer.ts`、`electron/noqr/question.ts`、`tests/t005-runtime.test.mts`。
- 适用范围：T005 答题卡审计、题目读取、漏题补答和交卷。
- 来源：2026-11-02 用户截图卡死、独立审计和红绿复测。

## 复合题答题卡要支持多种等效键集合

- 现象：英语保存了 45 个逻辑题位，但答题卡只展示父题、局部题号或合并题号中的一种；旧审计把所有候选键并集当成“全部必须出现”，因此静态卡在等待完整加载。
- 根因：复合题答题卡的 DOM 表示不唯一，父题、局部子题序列、合并题号序列是互斥的等效结构，不能把备选键全部要求出现。
- 正确做法：每个逻辑答题组保存多组候选键集合，审计时只要求每组命中一种完整结构；逻辑组数和实际题位计数分开，隐藏节点不参与任何一组。
- 验证方式：`T005-RT00d` 覆盖父题、局部题号和合并题号；真实英语作业 `10/5/10/10/10` 五类 45 题位完成后取得分数并交卷成功。
- 禁止事项：不要把备选键全部当作必需键，不要用父题数替代实际题位数，不要以少量已加载行提前交卷。
- 相关文件或命令：`electron/noqr/submit.ts`、`electron/noqr/run.ts`、`tests/t005-runtime.test.mts`。
- 适用范围：T005 英语听力、Picker、完型和阅读答题卡审计。
- 来源：2026-11-02 真实英语答题卡 342 秒停滞分析和修复。

## 旧记录 DOM 不能证明本次历史请求已经完成

- 现象：记录页保留上一轮 `.record-item`，但本次 `GetAnswerHistoryListJsonAsync` 没有发出；旧实现因 DOM 有记录卡提前返回，外层永久等待新请求。
- 根因：DOM 记录数量和本次 API 响应完成不是同一证据，旧记录可能是路由缓存或重进页面残留。
- 正确做法：要求新记录时必须等待本次 history GET 响应，或至少经过活动/静默宽限后有限刷新收口；旧记录卡只能作为 DOM 交叉证据，不能单独证明本次数据已到。
- 验证方式：`T005-RT05d2/05d2b` 验证旧记录不冒充新分、无本次请求时有界失败并保留失败日志。
- 禁止事项：不要用旧记录补本次分数，不要在记录页无请求时无限等待，不要把记录卡数量当 API 成功。
- 相关文件或命令：`electron/noqr/history.ts`、`tests/t005-runtime.test.mts`。
- 适用范围：T005 交卷后取分、重答和多轮记录页。
- 来源：2026-11-02 独立代码审计和红绿复测。

## 慢请求完成后必须重新开始空白静默计时

- 现象：空白页活动请求持续超过心跳上限，请求刚完成且新的 DOM 尚未渲染时就被立即刷新，可能打断课程或记录页渲染。
- 根因：心跳上限复用了最初空白起点，把“活动转空闲”误认为旧的持续空白，没有为慢响应完成后的渲染保留完整静默宽限。
- 正确做法：区分持续短心跳和真实慢请求；只要观察到 `active=true → false`，就从完成时刻重新计算完整 `graceMs`，慢响应完成前绝不刷新。
- 验证方式：`T005-BLANK08` 覆盖超过心跳上限的慢请求完成后仍等待完整宽限再刷新。
- 禁止事项：不要用固定超时取消正在进行的业务请求，不要把长请求刚完成当成旧空白，不要在答题已有进度页面刷新。
- 相关文件或命令：`electron/noqr/blank-recovery.ts`、`tests/t005-blank-recovery.test.mts`。
- 适用范围：T005 登录、课程、作业、记录等非答题页空白恢复。
- 来源：2026-11-02 空白恢复独立审计与慢响应复测。

## 排队补位不能只靠排队任务自己轮询

- 现象：账号并发 2 时，前两个账号结束后，第三个账号长时间保持“排队中”；单独看槽位状态像是已经释放，但没有可靠证据证明排队任务会被唤醒。
- 根因：`SlotPool.promoteQueued()` 只修改状态，真正的无码排队任务仍依赖自己的 400ms `acquire()` 轮询；释放、上下文关闭和异常 finally 没有统一的中央唤醒通知，选课闸门还会把 queued 账号算作正在扫描。
- 正确做法：浏览器池明确释放/关闭/启动失败时发出一次释放事件，调度器事件唤醒排队账号；保留轮询只作兜底。选课启动按当前实际扫描的 occupied 学生判断，并按学生或批次隔离“已开始”状态。
- 验证方式：`node tests/t006-scheduler.test.mts` 覆盖并发 2、单并发、3 账号 selected 和释放延迟；真实可视化日志 `/tmp/t006-real-visual-queue-flow.log` 观察到第三账号自动补位登录，最终 3/3 released。
- 禁止事项：不得把 `promoteQueued()` 改状态当成启动；不得让排队账号阻塞当前批次选课；不得用降低并发或刷新页面掩盖队列死锁。
- 相关文件或命令：`electron/pool.ts`、`electron/noqr/run.ts`、`tests/t006-scheduler.test.mts`。
- 适用范围：无码答题多账号并发、浏览器池释放和选课闸门。
- 来源：2026-11-03 用户真机报告、代码审计和真实可视化队列复测。

## 登录 goto 不能绕过空白恢复观察

- 现象：第二个可视化浏览器进入空白页后长时间没有恢复，第一个浏览器正常；页面没有到达登录/首页业务标记。
- 根因：登录入口直接等待 `page.goto` 的 DOM 加载，首次文档请求失败或迟迟不返回时，执行流没有进入空白恢复 gate，无法按非答题页规则刷新。
- 正确做法：首次导航使用 commit 级启动并把页面/请求活动置于同一观察循环；空白且无活动请求时走既有静默宽限和刷新预算，有活动请求继续等待，答题页仍禁止刷新。
- 验证方式：`T006-NAV01` 首次登录文档失败后恢复通过；真实可视化双并发 R01 两个账号均完成登录，未出现长时间空白。
- 禁止事项：不得给答题保存设置固定超时刷新；不得用页面 URL 代替登录业务标记；不得忽略第一文档失败直接重提账密。
- 相关文件或命令：`electron/noqr/session.ts`、`tests/t005-page-io.test.mts`、`/tmp/t006-real-visual-login-queue.log`。
- 适用范围：无码登录、首页导航和非答题空白恢复。
- 来源：2026-11-03 用户报告、T006-NAV01 和真实可视化双并发复测。

## 输入框里有文本不等于答案已经保存

> CHG-004 状态：已废弃。无码模式不再支持文本题；出现输入框时整份作业隔离，不填写、不保存、不交卷。本条仅保留为历史排障记录。


- 现象：主观题填写后页面仍有文本、保存按钮点击过或出现 toast，但保存请求被 HTTP/业务拒绝、请求结果不确定或页面没有推进，流程可能误报成功。
- 根因：页面控件值、点击次数、toast 和 `progressCount` 都只是中间证据，不是站点接收答案的证据。
- 当前正确做法：无码模式不填写文本题；发现可见文本控件时整份作业隔离，不生成答案、不保存、不交卷。历史文本题的 mutation/HTTP/readback 细节不得恢复为当前路径。
- 验证方式：历史保存失败定向覆盖 HTTP/业务失败、未保存文本和只请求一次；当前以 `T005-RT08`、`T005-RT08a` 和客观题真实 released 收口为准。
- 禁止事项：不要把输入框有值、保存点击、toast、`progressCount` 或单次 HTTP 200 当成主观题已保存。
- 相关文件或命令：`electron/noqr/save.ts`、`electron/noqr/answer.ts`、`tests/t005-runtime.test.mts`、`/tmp/t007-save-rejection-runtime-suite.log`。
- 适用范围：T007 无码主观题、客观题保存、交卷和分数确认。
- 来源：2026-11-06 T007 保存失败定向和机械真实轮部分证据。

## HTTP 500 与业务失败必须收口为结果不确定

- 现象：保存端点返回 500，或返回 2xx 但业务 `success/status` 不是接受；旧测试/流程可能把请求已发出或页面未变化混成“未保存”或“可重试”。
- 根因：只检查 HTTP 状态或只检查业务字段，无法区分“请求确实未发出”“站点已接收但结果不确定”和“站点明确拒绝”。
- 正确做法：请求未发出且页面未推进按等待/失败处理；请求已发出但网络、HTTP 500、响应体缺失或业务不接受时统一进入 `submitted_uncertain`，不自动重试、不刷新答题页、不重复提交，并允许上层释放容量。
- 验证方式：`T005-RT08`、`T005-RT08a` 当前仍覆盖 HTTP/业务失败与网络不确定；旧主观题保存定向仅作历史。
- 禁止事项：不要对不确定 mutation 自动重发；不要把 HTTP 200 当业务成功；不要为失败请求刷新已有进度答题页。
- 相关文件或命令：`electron/noqr/save.ts`、`electron/noqr/answer.ts`、`tests/t005-runtime.test.mts`、`/tmp/t007-save-rejection-runtime-suite.log`。
- 适用范围：无码保存、整组保存、交卷和重答前确认。
- 来源：2026-11-06 T007 保存失败定向。

## 多字段主观题必须同时匹配父题答题卡与逻辑字段

> CHG-004 状态：已废弃。多字段主观题、文本字段和父题文本卡均不在当前支持范围。


- 现象：一张简答题答题卡里有多行父题节点，而一个主观题逻辑组有多个文本字段；按“题号对题号”会漏组或错配。
- 根因：答题卡行是页面展示结构，文本字段是保存结构，两者数量不保证一一相等；父题行可能代表整个多字段题组。
- 当前正确做法：不进入多字段主观题、父题文本卡和字段匹配；整份作业隔离。该历史匹配方案不得恢复。
- 验证方式：旧多字段主观题专项已删除，仅保留为历史；当前以 `T007-Q05b` 的 textarea/contenteditable/文本 input/文件 input 整份隔离为准。
- 禁止事项：不要把父题行数量硬编码为 1，不要用字段总数直接填答题卡，不要把未匹配的父题行当已保存。
- 相关文件或命令：`electron/noqr/submit.ts`、`tests/t005-runtime.test.mts`。
- 适用范围：T007 主观题答题卡审计、整组保存和交卷。
- 来源：2026-11-06 机械主观题历史页面；2026-11-07 CHG-004 已废弃。

## 检测 lane 关闭必须有界并确认物理退出

- 现象：检测页面关闭挂起时，学生槽位长期保持 closing，后续账号不补位；重复停止又可能触发并行关闭或提前释放。
- 根因：页面 close 只有业务级 Promise，未区分“已请求关闭”“进程仍未退出”和“容量可释放”；旧重试还有固定上限，超过后留下 closing 残留。
- 正确做法：检测 lane page 使用有界 close，closing 阶段继续占容量；物理进程退出确认后才 release/补位；重复 release 幂等，关闭未确认时继续有限重试，timer unref 不阻止进程退出。
- 验证方式：`T007-close-lane` 定向通过，pool 当前输出 `closingKeepsCapacity=true`、`closingRetryContinuesUntilConfirmed=true`；真实 8x8 日志 exit 0、最终上下文归零。
- 禁止事项：不要在 close Promise 返回但进程仍活时补位；不要并行启动多个关闭扫描；不要无限占用浏览器进程。
- 相关文件或命令：`electron/pool.ts`、`electron/noqr/run.ts`、`tests/t006-pool.test.mts`。
- 适用范围：T007 检测失败、停止、并发槽位和浏览器关闭。
- 来源：2026-11-06 pool/lane closing 审计和 8x8 复测。

## 当前 Picker 题库缺行不能伪造题库命中

- 现象：英语真实轮 Picker 10 个题位全部走 AI，容易被误写成“五类题库全部命中”。
- 根因：当前云端题库只读扫描没有 `[匹配槽]`、10 options 或对应父题型行；页面可以稳定识别 10 个槽位，但题库没有可安全返回的答案。
- 正确做法：有可靠 Picker 行时按共享材料、槽序号、左侧词条和候选正文命中；当前无行时按既有规则转 AI 或安全隔离，并记录条件性缺口。
- 验证方式：最终源码两英语账号各 45/45、100 分、GET45/写 0；Picker 无可靠题库行时按规则走 AI。Picker 历史轮日志只能作历史，不把 AI 结果写成题库命中。
- 禁止事项：不要为了全命中伪造 Picker 行、按字母猜答案、把 AI 结果写成题库来源或改变 GET-only 边界。
- 相关文件或命令：`electron/noqr/question.ts`、`electron/noqr/answer.ts`、`electron/noqr/bank-readonly.ts`、`.playwright/t007-fillblank-final-20261106/noqr-en02-fillblank-regression.log`。
- 适用范围：T007 英语 Picker、题库只读和验收口径。
- 来源：2026-11-06 英语真实轮与当前题库只读扫描。

## 文件上传历史实现已废弃，出现文件控件只能隔离

> CHG-004 状态：已废弃。无码模式不再支持文件上传题，出现文件控件直接隔离整份作业。


- 现象：机械历史页面曾出现 `input[type=file]`；CHG-003 历史轮曾尝试上传实现，但该实现已删除。
- 根因：历史方案把文件上传、AI 文本、回调和 `answerContent` 混入无码主链，扩大故障面；用户最终明确只做客观题，文件题不再属于范围。
- 当前正确做法：文件控件只作为非客观题证据；不调用上传、不等待回调、不写地址，整份作业隔离并继续后续对象。
- 验证方式：旧主观题/文件题专项不再作为当前证据；当前以 `T007-Q05b` 的整份隔离断言为准。
- 禁止事项：不要沿用不可上传的旧结论；也不要把 E2 夹具通过写成真实文件题通过，不要伪造上传响应或把上传失败的旧地址写入 `answerContent`。
- 相关文件或命令：`electron/noqr/question.ts`、`electron/noqr/answer.ts`、`tests/t005-question.test.mts`、`tests/t005-runtime.test.mts`。
- 适用范围：T007 文件上传、延迟回调、`answerContent` 保存和失败隔离。
- 来源：2026-11-06 文件上传历史实现与后续 CHG-004 废弃。

## CHG-004 后非客观题必须整份作业隔离

- 现象：页面出现普通填空题、简答题、问答/论述题、主观题、contenteditable、富文本或 `input[type=file]` 时，旧主观题链路可能尝试读取字段、生成 AI 文本、填写、保存、上传或等待教师批阅。
- 根因：用户最终明确取消机电主观新题型及所有主观题，无码模式只做客观题；继续保留任何文本/文件分支都会扩大状态机和验收范围。
- 正确做法：只解析客观选项控件；发现可见文本控件、可编辑控件、文件控件或未知主观结构时，返回“仅支持客观题”，隔离整份作业，不保存、不交卷。英语完型保持 `english_cloze`；选择填空题只有 radio/checkbox 角色一致时才按单选/多选。每张可见答题卡至少要有一个可点击题位；目标题位必须有明确数字题号并与当前题目位置正向匹配，点击后不能只凭“点击成功”放行。扫描当前题型时必须排除已展开答题卡的标题子树，避免“单选题/综合题”卡面文字污染题型判断。
- 验证方式：当前 `tests/t005-question.test.mts` 为 `32/32`，`T007-Q05b` 覆盖 textarea、contenteditable、文本 input 和文件 input 的整份隔离，`T007-Q05b-outer` 覆盖题面外层控件；`T007-RT18b4` 覆盖空壳答题卡，`T007-RT18f` 覆盖标题伪装客观题但实际含 textarea 的逐题位预检，`T007-RT18g` 覆盖复合题局部题号，`T007-RT18h` 覆盖选项已选但答题卡未标记已答，`T007-RT05g6/05g6b` 覆盖目标卡当前态和第一篇第 2 行页面题号到达，`T007-RT18i` 覆盖真实 `group.position`，`T007-RT14c5` 覆盖短暂遮罩；完整 T005 为 `330/330`，真实非客观作业仍应记录保存 0、交卷 0、题库写 0。
- 禁止事项：不要恢复 AI 文本、`answerContent`、文件上传、多字段主观答题卡或“主观题分数待确认”；不要为通过测试而把主观题误判成客观题。
- 相关文件或命令：`electron/noqr/question.ts`、`electron/noqr/answer.ts`、`electron/noqr/submit.ts`、`electron/noqr/run.ts`、`tests/t005-*.test.mts`。
- 适用范围：T007 无码模式及后续只做客观题的所有回归。
- 来源：2026-11-07 用户 CHG-004 决策与代码清理。

## 冲突字段缺失也必须 fail-closed

- 现象：题库行没有 `conflict` 字段或字段不是布尔值时，若默认按 false，可能把损坏/不唯一行当成正常答案。
- 根因：只处理 `conflict=true`，没有把缺失、字符串、空值和行结构损坏纳入同一不可信结局。
- 正确做法：`conflict` 必须是显式布尔值；缺失、非布尔、损坏、多行、qtype 不匹配或答案字段为空均返回不可用结果，不生成 `bankTexts`，仍只发 GET。
- 验证方式：T007 题库定向、T007-Q03/Q04 通过，当前 `bank-readonly.ts` 明确要求 `typeof row.conflict === 'boolean'`。
- 禁止事项：不要默认缺失为 false；不要把冲突修复写入无码流程；不要因无码命中失败改变旧模式题库读写语义。
- 相关文件或命令：`electron/noqr/bank-readonly.ts`、`tests/t007-*.test.mts`。
- 适用范围：T007 只读题库、冲突命中、损坏行和英语/普通题兜底。
- 来源：2026-11-06 T007 题库 fail-closed 审计。

## browser_error 收口不能冒充主观题闭环

> CHG-004 状态：仅为历史记录。主观题闭环要求已撤销，不能作为当前验收依据。


- 现象：机械主观题真实轮已经产生部分 AI 填写、保存点击、进度和等待出分记录，但进程最后返回 `harness_failed` / `safeFailureCode=browser_error`，没有 `phase=complete`、完整 Finish 或分数。
- 根因：当前日志只保留安全失败码，未证明是产品业务失败、浏览器上下文异常、页面关闭竞态还是测试 harness 收口；不能根据中间进度猜成产品通过或单一源码缺陷。
- 当前正确做法：保留原始失败日志和中间进度作为“部分证据”；主观题已不属于当前范围，出现文本/文件控件时整份作业隔离。只有客观题才按保存、答题卡、Finish、取分和 released 收口；不得恢复“主观题分数待确认”路径。
- 验证方式：`current-mechanical-score.log` 的 `harness_failed`/`browser_error` 继续保留为历史；主观题历史轮不再作为当前验收证据。当前非客观题已由 `T007-Q05b` 整份隔离和机械自然样本 14 个作业 `skip_non_objective`、answerPageRequests=2、submit/Finish/题库写均为 0、账号 released 验证；不表示每个文本/文件子类型都有独立题级计数。
- 禁止事项：不要把 `progressCount`、AI 填写、保存点击、等待出分或 browser_error 前的页面状态写成完整成功；不要删除失败历史。
- 相关文件或命令：`.playwright/t007-final-20261106/current-mechanical-score.log`、`tests/t005-real-product.mjs`、`tests/t005-question.test.mts`。
- 适用范围：T007 主观题历史排障、浏览器错误、进程收口；不再适用于当前能力验收。
- 来源：2026-11-06 机械主观题历史失败轮与后续 NOQR-01 单账号 E4 复测。

## 教师批阅填空题不能继续等待自动分数

> CHG-004 状态：已废弃。无码模式不支持填空题、简答题、主观题和教师批阅分数待确认；出现这些题目整份作业隔离。


- 现象：普通新题型“填空题”交卷后页面不会立即出分；旧逻辑继续等待作答记录或自动分数，最终可能把正常教师批阅题判成失败。
- 根因：题型分类只识别简答/问答/论述/主观，遗漏普通“填空题”；完成路径也没有区分纯主观题和混合客观题。
- 当前正确做法：只有英语“完型/完形”仍归 `english_cloze` 客观题；其他普通填空、简答、问答、论述、主观题均不支持，出现文本/文件控件时整份作业隔离，不保存、不交卷、不等待教师批阅分数。不得把“选择填空题”仅按标题归为主观题。
- 验证方式：旧 `T007-SUBJ-*` 已删除，仅保留为历史；当前以 `T007-Q05b` 的整份隔离、`T007-Q04` 的选择填空客观判型和真实人工批阅作业跳过/隔离为准。主观题专项和旧日志不再计入当前测试总数。
- 禁止事项：不要继续等待老师批阅或自动出分后才把纯主观题标完成；不要把“完型填空/完形填空”归普通填空题；不要用“分数待确认”吞掉混合客观题；不要把专项结果写成全量或真机通过。
- 相关文件或命令：`electron/noqr/question.ts`、`electron/noqr/run.ts`、`tests/t005-question.test.mts`。
- 适用范围：T007 普通填空题、简答题、主观题、Finish 后分数确认和混合客观题回归。
- 来源：2026-11-06 用户确认与 CHG-003 源码审计。

## 答题卡标题不能替代控件判型

- 现象：答题卡标题“填空题”和“选择填空题”看起来都像文本题，但“选择填空题”可能实际使用 radio/checkbox；只看标题会把客观题误送进简答题分支。
- 根因：标题只是分区标签，不能告诉代码控件是 textarea、radio 还是 checkbox。
- 正确做法：普通填空题不再支持。`选择填空题`标题本身不用于主观判型，必须由页面真实控件判型：全部 radio 判 single，全部 checkbox 判 multiple，混合或未知时隔离。
- 验证方式：当前验证只保留选择填空题的 radio/checkbox 一致判型、混合控件隔离和真实答题卡跳转；旧 `T007-SUBJ-Q01e/Q01f` 已删除，不再作为当前证据。
- 禁止事项：不要按标题包含“填空”就进入文本控件；不要用题位数量推断英语听力或完型。
- 相关文件或命令：`electron/noqr/submit.ts`、`electron/noqr/question.ts`、`tests/t005-runtime.test.mts`、`tests/t005-question.test.mts`。
- 适用范围：T007 答题卡标题归一、选择填空题和混合题组。
- 来源：2026-11-06 T005-RT00c；2026-11-07 CHG-004 后只保留选择填空客观判型。

## 客观题题库空 options 不能冒充命中

- 现象：页面明确是单选/多选/判断，但题库行 `options=[]`；如果沿用了“主观题可空 options”的放宽，就会缺少选项正文校验却返回题库答案。
- 根因：空 options 对主观文本题合法，对客观题不合法，必须结合当前页面题型分流。
- 正确做法：客观题页面遇题库行 `options=[]` 时必须 fail-closed，转 AI 或安全跳过；不再存在“主观题可空 options”的合法分支。
- 验证方式：`T007-Q03c2` 定向通过；主观题旧 `T007-Q03e` 已删除。
- 禁止事项：不要全局放宽空 options；不要把客观题 AI 结果写成题库命中；不要发题库写请求。
- 相关文件或命令：`electron/noqr/bank-readonly.ts`、`electron/noqr/answer.ts`、`tests/t005-question.test.mts`。
- 适用范围：T007 只读题库和客观题空 options。
- 来源：2026-11-06 T007-Q03c2；2026-11-07 CHG-004 删除主观题空 options 分支。

## 主观题人工批阅统计口径已废弃

> CHG-004/CHG-005 状态：历史记录。当前无码模式不支持主观题、普通填空题、文本/富文本或文件上传题，不能再用主观题库空 `options` 或 `score_unavailable` 作为当前主观题能力依据。

- 历史现象：旧轮次曾把人工批阅作业计入 terminal/timing，并尝试区分自动取分和“分数待确认”；该路径已随主观题链路删除。
- 当前正确做法：客观题作业只按真实保存、Finish、取分和 released 收口；发现 textarea、文本 input、contenteditable、文件控件或未知主观结构时整份作业隔离，不保存、不交卷、不等待教师评分。
- 当前验证方式：`T007-Q05b`、`T007-Q05b-outer`、`T007-RT18f` 和完整 T005 `330/330` 通过；不再引用已删除的主观题专项或旧日志作为当前证据。
- 禁止事项：不要恢复主观题库空 `options` 命中、教师批阅等待、`score_unavailable` 主观完成路径或已删除的主观题专项。
- 相关文件或命令：`electron/noqr/question.ts`、`electron/noqr/submit.ts`、`electron/noqr/run.ts`、`tests/t005-question.test.mts`、`tests/t005-runtime.test.mts`。
- 适用范围：无码模式只做客观题的当前验收。
- 来源：2026-11-06 历史人工批阅轮；2026-11-07 CHG-004/005 废弃主观题统计口径。

## 英语复合题答题卡不能用全局卡片序号代替题目位置

- 现象：英语第 3 张答题卡是“词汇匹配 1/1”，旧代码拿全局 `cardIndex=3` 与题组位置 `group.position=1` 比较，误判为非法位置并隔离整张英语卷。
- 根因：答题卡 DOM 顺序包含前面题型卡，不能代表当前复合题内部的逻辑题号；全局卡片序号和题目位置不是同一维度。
- 正确做法：答题卡定位和预检使用逻辑题组真实 `group.position`；第一篇复合题允许页面题号 `1 -> 2` 到达，第二篇答题卡当前态不能冒充第一篇目标行；全局 `cardIndex` 只可保留为 DOM 查找序号，不得参与题目位置判断。
- 验证方式：`T007-RT18i` 覆盖英语复合题 `group.position` 与全局卡片序号不同；`T007-RT05g6b` 覆盖第一篇第 2 行页面题号到达；完整 T005 `330/330` 通过。
- 禁止事项：不得用页面第几张卡、题号文本或当前态 class 猜题目位置；不得因英语复合题顺序变化把合法卷隔离。
- 相关文件或命令：`electron/noqr/submit.ts`、`tests/t005-runtime.test.mts`。
- 适用范围：英语语法、Picker、完型、阅读及所有复合题答题卡定位。
- 来源：2026-11-07 英语真实轮失败、修复和红绿复测；最终两英语账号各 45 题位/100 分已通过。

## 答题卡入口短暂遮罩不能直接判永久阻塞

- 现象：点击答题卡后动画/遮罩仍短暂存在，旧代码在 `elementFromPoint` 命中遮罩时立即失败，导致合法答题卡被误判；永久遮罩又必须有界失败，不能无限等待。
- 根因：遮罩出现与消失是异步动画状态，把一次命中结果当成最终状态，既会误杀短暂遮罩，也可能诱发或掩盖绕过命中测试的错误做法。
- 正确做法：在答题卡总时限内保持当前页面不点选项，等待遮罩消失后重新读取命中点；永久遮罩按总时限失败并保留页面，不使用 JavaScript 强制点击绕过真实命中测试。
- 验证方式：`T007-RT14c5` 覆盖短暂遮罩最终可点击和永久遮罩有界失败；完整 T005 `330/330` 通过；最终 9/9 真机和三账号 selected 真机完成答题卡、交卷和取分，两英语账号各 45 题位、100 分。
- 禁止事项：不要在遮罩出现时立即隔离；不要无限等待；不要用程序化点击绕过 `elementFromPoint` 的遮挡判断。
- 相关文件或命令：`electron/noqr/submit.ts`、`tests/t005-runtime.test.mts`。
- 适用范围：无码答题卡入口、弹层动画、遮罩和总时限收口。
- 来源：2026-11-07 英语真实轮、最终 9/9 真机、selected 三账号和答题卡红绿回归。

## 同卡多复合逻辑组不能借用第一组唯一行

- 现象：同一答题卡里有两个复合逻辑组，唯一行都是 1、2；旧实现把第二组的行绑定到第一组，第二组未导航也可能被当成已通过。
- 根因：定位只按同卡局部题号或单一 `cardIndex`，没有把逻辑组、唯一行、`rowIndex` 和实际导航状态拆开。
- 正确做法：同卡多逻辑组按逻辑组和唯一行分别绑定；重复局部题号必须结合 `rowIndex`、页面题组和导航证据唯一绑定；第二组未导航、缺页面题号 x/y 或不唯一时 fail-closed。`goTo` 接收并使用行元数据，错误归因统一保留到后续流程。
- 验证方式：`T007-RT18g2`、`g3`、`g4`、`g5`、`g6`、`g7`、`g8`、`g9` 和 `T007-RT18h2` 纳入完整 T005，最终 `330/330`；缺页面 x/y 返回 `skip_non_objective`，不误报 `submit_failed`。
- 禁止事项：不要用显示题号、父题位置或全局卡片序号猜逻辑组；不要让隐藏预渲染卡参与可见结构；不要把未导航的第二组补成第一组。
- 相关文件或命令：`electron/noqr/submit-surface.ts`、`electron/noqr/submit.ts`、`tests/t005-runtime.test.mts`。
- 适用范围：英语复合题、同卡多逻辑组、重复题号和答题卡跳转。
- 来源：2026-11-07 CHG-007 最终源码真实轮与红绿复测。

## 课程并发 8 不能用自然样本不足冒充通过

- 现象：课程并发 8 的自然 selected 样本不足，早期尝试可能只在少量课程上运行；如果把旧的 6/6 或 8/8 候选结果直接写成当前最终通过，会掩盖实际课程页并发不足。
- 根因：并发配置通过不等于本轮实际活动课程页达到配置；自然账号课程数量、选择范围和 forceretry 样本会随账号变化。
- 正确做法：只有同一最终源码下出现 `candidateCount=8`、`maxActiveCoursePages=8`、`active=0`、`released`，并有对应日志时，才标记课程并发 8 通过。自然不足或 scope-all 未达峰的日志保留为历史，不能覆盖或用旧候选替代。
- 验证方式：最终 `NOQR-07` selected forceretry 全课程样本通过；日志 `.playwright/t007-final-live-20261107/matrix-courses-8-selected-forceretry-NOQR-07-20261107-142709.log`。账号并发 visual2 另有 `visualLoginObserved=true`、32 个可见采样。
- 禁止事项：不要把配置值当实际峰值；不要把自然样本不足、scope-all 失败或旧候选结果写成当前通过。
- 相关文件或命令：`tests/t005-real-product.mjs`、`tests/t006-*.test.mts`、`electron/noqr/run.ts`。
- 适用范围：T007 账号/课程并发和最终交付门禁。
- 来源：2026-11-07 最终课程并发 8 selected forceretry 真机轮。

## Electron E2E 不能并行共享默认用户数据目录

- 现象：并行运行 `e2e-settings`、`run-lock` 和 `e2e-accounts` 时，账号测试等待 `#student-more` 30 秒超时；单独运行 `e2e-accounts` 立即通过。
- 根因：多个 Electron 产品 E2E 同时打开同一应用数据和窗口状态，后启动实例可能复用/覆盖前一个实例的页面生命周期，测试选择器尚未出现就被并发运行干扰。
- 正确做法：Electron 产品 E2E 默认串行执行；确需并行时使用彼此隔离的数据目录、profile 和临时状态，并在启动前清理本测试专属的窗口锁。
- 验证方式：并行失败日志保留；按隔离串行重跑 `node tests/e2e-accounts.mjs` 输出 `ok=true`，同时 settings、run-lock、T002 和 CHG-026 分别单独 exit 0。
- 禁止事项：不要因为并行 E2E 超时就修改产品选择器或生产数据；不要把共享窗口的多实例竞争记成业务回归。
- 相关文件或命令：`tests/e2e-settings.mjs`、`tests/e2e-run-lock.mjs`、`tests/e2e-accounts.mjs`、`tests/e2e-chg026-ui.mjs`。
- 适用范围：本仓库所有启动 Electron 窗口的产品级 E2E。
- 来源：2026-11-07 T007 最终旧模式回归并行运行失败、串行复测通过。

## 历史成绩 E2E 不能只按尝试次数定位行

- 现象：工作台历史成绩探针先取得“第 205 次”的 `no_view` 候选，随后打开同一作业的历史成绩弹窗，页面动态刷新后按尝试次数找不到该行；改用提交时间后通过。
- 根因：站点历史记录的尝试次数会随新记录或页面刷新重新计算，而提交时间是记录身份的一部分。
- 正确做法：探针同时保存 `submittedAt`，优先按提交时间定位历史行；提交时间缺失时才回退尝试次数。
- 验证方式：隔离账号 profile 运行 `npm run test:e2e:workbench` 输出 `ok=true`，覆盖 viewable/unfinished/no_view 历史状态和课程日志范围。
- 禁止事项：不要把尝试次数当作稳定主键；不要为了测试通过修改产品历史状态映射。
- 相关文件或命令：`tests/e2e-workbench.mjs`、`src/views/HomeView.vue`、`electron/runner.ts`。
- 适用范围：真实站点历史成绩、工作台历史抽屉和 E2E 定位。
- 来源：2026-11-07 T007 最终旧模式工作台回归。

## SheetJS CE 不直接写出单元格样式

- 现象：在 `xlsx@0.18.5`（SheetJS CE）里给单元格设置 `cell.s` 的字体、底色或 `wrapText` 后生成 `xlsx`，再用读取器检查时样式丢失，中文表头和长题干看起来挤在一起。
- 根因：当前项目使用的 SheetJS CE 写入器不落盘 `cell.s` 样式；只写入工作表数据和列宽、自动筛选等原生属性，`cell.s` 不会自动进入 `xl/styles.xml`。
- 正确做法：复用现有 `xlsx` 生成工作簿后，保持数据内容不变，在 ZIP 包内用 XML 补丁把加粗/底色/`wrapText` 样式写入 `xl/styles.xml`，并给题库工作表的单元格加上对应样式索引；不要把样式逻辑改成新依赖或引入外部视觉库。
- 验证方式：用 `unzip -t` 检查生成的 XLSX ZIP 完整；用 `XLSX.read(buffer, { type: 'buffer', cellStyles: true })` 回读并断言表头/正文的 `wrapText`；直接检查 `xl/styles.xml` 存在 `wrapText="1"`，同时确认题库单元格 `s` 指向新增样式。
- 禁止事项：不要假设设置 `cell.s` 就会在 CE 写入器生效；不要为了样式新增第三方依赖；不要用补丁改动题干、选项、答案或隐藏公式数据。
- 相关文件或命令：`electron/core/bank-xlsx.ts`、`tests/t009-bank-xlsx.test.mts`、`npm run test:t009`。
- 适用范围：本项目题库 XLSX 导出、中文表头可读性和工作簿样式断言。
- 来源：2026-12-18 T009 导出可读性实现与工作簿回读验证。
