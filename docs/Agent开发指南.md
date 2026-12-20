# WhatHappen 插件开发交接

## 下一款计划为绝伊甸 FRU

第六阶段交付到模拟训练场示例为止。FRU 尚未接入。启动第七阶段前，先确认获得授权的 ACT 与 FFLogs 样本、版本、攻略和职能约定。不要沿用 UMAD 的场心、区域编号、阶段边界、头标偏移或优先级。不能从战斗名称推测 FFLogs 的 encounterID。

绝妖星 1.1.0 的默认解法与判错在 plugins/UMAD/solutions，补丁格式和两种模式的验收步骤见 [插件开发](插件开发.md#仅看机制和解法补丁)。

### 建议的第一次提交

1. 读根目录 AGENTS.md 和 [插件开发](插件开发.md)。运行 `.\runtime\node.exe tests/test-store.mjs --browser`，确认本机具备运行时、独立临时状态和浏览器。
2. 只读检查样本。按时序列出进场、开战、转场、清场、团灭与通关的证据。对每个阶段保存精简断言，至少包括时间范围、可见 BOSS、首末关键技能和可能的个人脱战间隔。记录 ACT 行号与字段进制，区分 FFLogs 的 actor ID、gameID 和 instance。
3. 先做副本识别和时间轴。若配置包能表达目标，复制 examples/Training 并更换 id、zone、fflogs 和规则。涉及复杂阶段、接线或分组时，独立建立 plugins/FRU，参考 UMAD 的接口，不导入 UMAD 的机制代码。当前内置目录只识别 UMAD，新增可信源目录需要显式扩展 plugin-store.mjs 中的内置列表及测试。不要自动执行用户拖入的脚本，也不要自动生成信任记录。
4. 每次只增加一个可验证机制。先录入读条、目标、命中、取消等事实，分开计算攻略期望。缺数据时明确标注未知。至少测试成功、失败、缺失和重复事件。手工更换职能后重新映射原始队员 ID，禁止采用角色名或职业唯一的假设。
5. 只有通过下列验收后才扩大覆盖面。遇到通用能力缺口，先写通用测试，再扩展主程序接口。副本专用 ID 与中文判断留在插件内部。

## 代码路径

| 修改目标 | 入口和注意事项 |
| --- | --- |
| 加载与默认顺序 | plugins.mjs、plugin-store.mjs。ACT 按 match，FFLogs 按 manifest.fflogs。始终保留 generic |
| 安装包与配置 | whp.mjs、plugin-signature.mjs、config-plugin.mjs、tools/pack-plugin.mjs、tools/sign-plugin.ps1。检查路径、内容、大小、API 与来源。审核前不授信 |
| 管理页面 | settings.js、plugin-panel.js、app.mjs。仅桌面挂载。元数据使用 textContent，不拼接 HTML |
| 数据读取 | source.mjs → core.mjs，inputs.mjs → adapters/fflogs-fight.mjs。比较两端标准化后的时间和坐标 |
| 副本专用分析 | plugins/UMAD/index.mjs、mechanics、fflogs.mjs、fflogs-fields.mjs 为参考。不要修改现有副本以迁就新副本 |
| 分享和绘图 | core.review → replay.clip → resources.assets → replay.viewScript。新增图层检查片头跨界状态、前一坐标、匿名化与资源内嵌 |

## 验收清单

- 通过 tests/test-plugins.mjs --browser、tests/test-store.mjs --browser、tests/test.mjs、tests/test-roles.mjs、tests/test-waymarks.mjs、tests/test-chapters.mjs 和受影响的阶段测试。浏览器测试使用独立临时目录。所有路径从项目根目录解析。
- 同一条记录分别测试启用、禁用、无插件，以及其他插件同时安装的情况。验证插件匹配、默认顺序、跨阶段回放与手工职能调整。
- 检查桌面、PNG、短片及整场 HTML。导出后禁用插件，断网打开 HTML，跳转、倒拖、暂停、放大并核查事件和图标。检查解压后的数据无个人标识。只要资源或协议变化，就重新导出。
- 回跑 [对照测试](回归对照.md)。若结果变化，记录具体差异、依据和新断言。不要通过忽略有差异的字段让测试通过。
- 只用本地模拟 QQ。不得把个人日志、密钥、授权、真实群号、缓存或历史成品放进脚本、文档或安装包。保留自带示例的虚构编号和测试日志。
