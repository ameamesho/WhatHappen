# WhatHappen 维护指南（AGENTS.md）

## 本机开发、测试和分发

在本机 WhatHappen-2.0.0 仓库完成每次程序或插件修改后，先完成相关回归，再用 PowerShell 7 运行 `./tools/sync-test.ps1`，核对同步结果并告知用户。脚本从工作区单向更新同级 WhatHappen-Test，包含未提交的新程序文件。插件变更要先更新版本、按插件开发文档审核并签名、核对安装包。源码仓库的 packages 只保留当前插件和训练示例，已发布的历史包保存在发行目录。首次同步从同级 WhatHappen-Releases/2.0.0 的 UMAD Windows 包提取并校验运行时。

回归对照直接使用 WhatHappen-Releases/2.0.0 中的 UMAD 发行 ZIP，运行 `node --expose-gc tests/test-parity.mjs <样本路径>`。只保留源码、测试、发行三个 WhatHappen 目录，不另外建立常驻基线。

WhatHappen-Test 用于用户真实登录和手工测试。保留全部 *.local.json、state、cache、renders 及用户添加的文件，不从测试目录回拷配置，不使用整目录镜像。自动化测试依旧使用独立临时目录，不启动用户真实 OneBot。WhatHappen-Releases 只放干净分发包，禁止从已登录的测试目录打包。

2.0 插件维护先看 [Agent 开发指南](docs/Agent开发指南.md)、[插件开发](docs/插件开发.md) 和 [第四阶段对照报告](docs/回归对照.md)。安装入口在设置中的副本插件页。下一款计划为绝伊甸 FRU，尚未实现。README 由项目主人另行编写。


1.5.0 的水晶、洪水和混沌末世由 plugins/UMAD/mechanics/element-fields.mjs 生成时间区间，view.js 按回放时间绘制。保留 ACT 261、263、264、271 和 21/22，注意同一个助手的坐标可能仍是上次施法的位置。运行 node tests/test-fields.mjs，可附加完整通关 ACT 日志路径。

1.4.0 使用 game-icons.mjs 直接读取客户端图标，设置保存在 state/game-directory.json。运行 node tests/test-game.mjs 和 node tests/test-directory.mjs，末尾可加游戏目录测试。P2 按 BABE 的目标数量和目标记录展示每座塔，保留 BABF 作为炸塔依据。

1.3.0 默认使用 OneBot 11。桌面授权只读取 onebot.local.json，群聊和私聊分别授权，保持 JSON Lines 通用接口可用。

本文件供接手项目的开发者与 Agent 使用。先按「一、代码路由表」定位本次任务涉及的文件与测试命令，再按需阅读对应源码。日常使用、QQ 指令与用户参数见 [README.md](README.md)，社交平台协议见 [CONNECTORS.md](CONNECTORS.md)。

- **运行环境**：Windows 原生 Node.js ES 模块，**无 `npm install` 步骤**，独立程序不依赖 QQ。本机验证基准为 Node 26、PowerShell 7、Chrome 或 Edge。
- **兼容底线**：保留所有 `RAIDSCOPE_*` 环境变量、请求头及旧适配器安装标记，不破坏既有配置。主入口为 `Start.cmd`，FFLogs 分阶段调试直接使用下方 Node 命令。

---

## 一、代码路由表（改哪里、测什么）

### 1. 核心引擎、界面与数据流
| 职责 / 需求 | 核心文件 | 修改约束与重点验证 |
| --- | --- | --- |
| 日志目录选择、增量读取、轮换 | `source.mjs`、`app.mjs`（`directory` 接口） | 重点测跨行、半个 UTF-8 字符、启动不重发旧战斗；运行 `node tests/test-directory.mjs`（使用独立 `RAIDSCOPE_STATE`，**勿改用户实际日志路径**） |
| 分段、职业、坐标、Buff、事件白名单 | `core.mjs`（`Engine.line`、`review`） | 验证绝妖星跨阶段、通用本、重置后无空战斗 |
| 三种数据来源切换（本地 / 导入 / FFLogs） | `inputs.mjs`、`adapters/fflogs-fight.mjs`、`plugins/UMAD/fflogs.mjs`（`reportFight`）、`app.mjs` | 导入日志通过本机请求流交给 `Engine`；运行 `node tests/test.mjs --online` |
| 职能拖动、QQ 编号与历史分配 | `roles.mjs`、`player.js`、`bridge-engine.mjs` | 验证沿用老配置、换人、重复职业、会话隔离；运行 `node tests/test-roles.mjs` |
| 标点组 | `waymarks.mjs`、`core.mjs`（ACT 28）、`view.js`（`waymarksAt`）、`player.js` | 运行 `node tests/test-waymarks.mjs`，验证日志优先、撤标、匿名标点组、FFLogs 无标点回退 |
| 场地、头标、轨迹、截图 | `view.js`（`draw`、`point`、`spread`） | 确保地图、职业列表、图文摘要三者表达一致 |
| 播放、拖动、阶段跳转 | `player.js`、`index.html` | 桌面端与导出的离线 HTML 均需验证跳转、暂停、倒放查帧 |
| 离线分享、裁剪与匿名化 | `replay.mjs`（`clip`、`html`） | 短片与整把均可断网打开，**不得携带角色名与 ID** |
| 本地资源、地图、图标 | `resources.mjs`、`game-icons.mjs`、`assets/`、`maps/` | 冷缓存及无游戏客户端环境下也能正常打开 |
| 程序主入口、截图渲染、常驻监听 | `app.mjs`、`cdp-client.mjs` | `stdout` 保持逐行 JSON，用战斗开始时间关联结果；`app.mjs ui --tray` 通过 stdin 接收 `show` 与退出信号，父进程关闭管道也必须退出 |

### 2. 绝妖星（场景 553）专项模块
| 模块 | 核心文件 | 修改约束与重点验证 |
| --- | --- | --- |
| 阶段子菜单节点 | `plugins/UMAD/mechanics/umad-chapters.mjs`、`replay.mjs` | 从整把原始事件生成，保留整把轮次，再由 `replay.mjs` 筛选时间范围；新节点先对照 ACT/FFLogs 两种日志；运行 `node tests/test-chapters.mjs` |
| FFLogs 场地还原 | `plugins/UMAD/fflogs-fields.mjs`、`adapters/fflogs-fight.mjs`、`plugins/UMAD/fflogs.mjs`、`plugins/UMAD/mechanics/element-fields.mjs` | 先按来源、实例与技能配对读条和结算，重用来源时需核对时序。运行 `node tests/test-fflogs-fields.mjs`，可追加整场 JSON（完整通关基准或早期团灭） |
| P1 机制 | `plugins/UMAD/mechanics/umad-p1.mjs` | 保留绘图用的回避、空目标和假预兆记录；漏塔必须有 4 个明确原始激光点名，禁止由命中玩家反推；运行 `node tests/test-p1.mjs`（可追加 ACT 路径与 FFLogs 整场 JSON） |
| P2 塔与重复命中 | `plugins/UMAD/mechanics/umad.mjs` | 重点核对 257 生成、BABE 结算、技能序列去重；**勿覆盖其他维护者的 P1/P2 场景与技能绘制** |
| P3 黑洞顺时针接线 | `plugins/UMAD/solutions/blackholes.mjs`（`checkLines`） | 对照 `README.md` 接线表；分别检查额外命中和接线对象（详细断言见第四节） |
| P4 真假读条、鸳鸯锅、水雷与大十字 | `plugins/UMAD/mechanics/umad-p4.mjs`、`plugins/UMAD/mechanics/grandcross.mjs` | 大十字分组与后续异常抑制归 `plugins/UMAD/solutions/cross.mjs`；运行 `node tests/test-p4-magic.mjs <ACT基准> <FFLogs整场缓存>`，再跑 `tests/test-fflogs-p4.mjs` 与 `tests/test-umad.mjs` |
| P5 三星塔与环境异常 | `plugins/UMAD/mechanics/umad-p5.mjs` | 覆盖三星塔、洪水、龙卷、地震、地火、混沌涡旋；塔位从 ACT 21/22 或 FFLogs cast 读取，**空塔必须保留**；运行 `node tests/test-p5.mjs <ACT基准> <FFLogs整场缓存>` |
| 魔击、交响曲与其他专项机制 | `plugins/UMAD/mechanics/dancing.mjs`（`collect`、`analyze`） | 先核对原始事件，再对比失败局与通关局 |

### 3. FFLogs 直连与社交平台连接器
| 模块 | 核心文件 | 修改约束与重点验证 |
| --- | --- | --- |
| FFLogs 官方直连（整场 / P3 / P4） | `adapters/fflogs.mjs`、`adapters/fflogs-fight.mjs`、`plugins/UMAD/fflogs.mjs`、`fflogs.mjs` | 调试用 `node fflogs.mjs --interactive --phase 3` 或 `--phase 4`。运行 `node tests/test-fflogs.mjs`、`node tests/test-fflogs-p4.mjs` |
| 统一指令解析与三件套分发 | `adapters/commands.mjs`、`app.mjs`（`detail`） | 无来源回放只读取本会话活跃监听，不回退到上次单把；`detail` 复用同一份战斗输出三件套，去重按请求处理，允许 HTML 先于 PNG 到达；运行 `node tests/test-commands.mjs`、`node tests/test-bridge.mjs` |
| 独立 OneBot 与桌面连接管理 | `connections.js`、`adapters/manager.mjs`、`adapters/onebot.mjs`、`bridge-engine.mjs`、`bridge.mjs` | `connections.js` 仅在 `app.mjs ui` 模式启用；每账号独立创建 `bridge-engine.mjs`，按 `private:QQ号` 隔离私聊；`bridge.mjs` 保留 JSON Lines 接入；运行 `node tests/test-onebot.mjs`（默认模拟，传本机 `ws` 包绝对路径可回环实测） |

### 4. 便携版打包与启动器
| 模块 | 核心文件 | 修改约束与重点验证 |
| --- | --- | --- |
| 便携版 Node 运行时 | `tools/bundle-node.ps1` | 从干净发行目录构建；校验并复制 Windows x64 Node.js 与许可证；升级 Node 时须同步更新版本号与**两个 SHA256** |
| 目标环素材 | `tools/build-ring.mjs` | 需要重新绘制时运行 `node tools/build-ring.mjs`，生成 `assets/target-ring.png` |
| Windows 托盘启动器 | `tools/build-launcher.ps1` | 编译 `WhatHappen.exe` 托盘入口；测试时须从 `PATH` 移除系统 Node，直接用 `runtime/node.exe` 跑测试 |

---

## 二、核心开发规范与架构红线

1. **先查日志再写逻辑**：新增机制前先从日志确认触发、目标、结算、撤销分别对应哪些行类型；新增行类型先检查 `core.mjs` 中 `Engine.line` 的白名单。ACT 字段进制因类型而异，以实际样本为准。
2. **插件边界**：仅由 `plugins.mjs` 加载受信插件，按 ACT 区域或 FFLogs encounterID 匹配，保留 generic 兜底。专项数据、地图、职能、选帧与绘图扩展放入插件目录。桌面端、截图和离线 HTML 统一调用 `replay.mjs` 的 `viewScript`。运行 `node tests/test-plugins.mjs --browser` 检查有无插件两种模式。
3. **采集与职能解耦**：采集放在 `event` / `collect`，分析放在 `review` / `analyze`。采集阶段只存原始实体 ID，**不要提前绑定 MT/D1 等职能**；`p.hits` 的目标下标指向原始 `p.party`，须先还原 ID 再映射到调整后的队伍，禁止仅靠职业名找人。
4. **新增可视数据的逐层链路**：按 `collect → analyze → core.review → app 实时切片/离线导出 → replay.clip → view.draw` 逐层核对，每层均需为旧数据提供空值兜底。时间统一用 Unix 毫秒；短片须保留片头仍生效的状态与上一条坐标；新图标通过 `assets(p)` 按需内嵌，短片不携带全场素材。
5. **离线导出模板红线**：`player.js` 中 `poll` 到 `seek` 之间的桌面轮询代码，以及 `Desktop only` 注释之后的代码，在 `replay.mjs` 导出 HTML 时会被自动裁剪。改动函数名、声明顺序或 `index.html` 脚本标签时务必同步检查导出逻辑。修改源码后不会更新旧 HTML，需重新导出验证。
6. **判定与展示分离**：命中判定一律基于原始事件；地图平滑插值与图标避让只影响绘制（实际站位看脚下圆点与小队坐标）。拖动进度条时清空旧布局缓存，避免图标从上一时刻飞入。文字与图片并行产出，保持先完成先发送。
7. **保持客观与通用**：不将单个固定队的特定打法写死进通用底层；区分「日志记录的事实」与「按攻略推断的失误」；不补造日志缺失的头标，推断结果须显式标明，且禁止通过野队聊天记录猜测职能。

---

## 三、绝妖星（场景 553）已验证技术约定

### 通用与职业 / 头标编码
- **基准样本**：场景 `553`。本机 12 把基准日志中，前 11 把团灭，第 12 把 `18:24` 零阵亡通关。
- **跨阶段边界**：P2 转 P3 存在约 `9.5s` 个人脱战，**不得切分成两把**；P5 凯夫卡可能提前隐藏生成，判定阶段切换时需检查可见性。
- **职业编码与索引**：ACT 03 `x[4]` 为十六进制职业号：`0x14` 武僧 MNK 简称「僧」，`0x22` 武士 SAM 简称「盘」。`core.jobs` 数组下标同时作为职业图标索引，**禁止重排**；`roles.mjs` 的 `storedJob` 保留对旧哈希中「武」「侍」的兼容（仅用于历史兼容）。
- **麻将与头标分离**：ACT 27 麻将点名（`0150～0153`、`01B5～01B8` 对应 1～8）与 ACT 29 队员头标相互独立。麻将素材位于 `assets/mahjong/Mj-1.webp`～`Mj-8.webp`（无损压缩透明，奇蓝偶红）。地图优先展示麻将，小队列表保留手动头标。

### P3 麻将方位与黑洞接线
- **巨大凯夫卡八方位**：`BAE6`、`BAE7`、`BAEC`、`BAED` 的 ACT 20 读条 `x[12]` 为弧度；凯夫卡面向场中，取反方向作为场边相对 12 点。地图东为 X+、南为 Y+，方位向量为 `(-sin θ, -cos θ)`；按 `π/4` 对齐八方位，偏离超过 `1°` 不强行匹配（基准日志共 33 次读条，可用同实体最近一次 ACT 261 Heading 复核；图标绘制半径仅为排版）。
- **头标分组映射**：1 麻＝攻 1～3（ACT 29 编号 `0～2`），2 麻＝链 1～3（`5～7`），3 麻＝禁 1～2（`8～9`），按 Add/Delete 实际时间绘制。
- **缺标推断规则**：仅当全队**恰好缺 1 个头标**且同麻组状态明确唯一时才注明推断人选；**缺 2 个及以上禁止推断**。`35` 连线与 `BAFC` 结算分开分析。
- **已核对断言**：
  - 基准第 3 把：`10:22` 北线实接骑士；`10:51` 西线实接武僧，且武僧被两个不同黑洞同时命中后于 `10:54` 阵亡（该轮仅录得 7 个头标、缺锁链 3，不得据此定责谁漏标或抢线）。
  - 基准第 12 把：44 个黑洞实体、30 次连线、24 次实际命中。
  - FFLogs 公开报告 `ExampleReport001`：Fight 13 应有 8 个麻将号、29 次黑洞连线、24 次结算命中、10 组判定；Fight 2 在麻将后团灭。

### P4 大十字与真假机制（ACT & FFLogs）
- **ACT 判定约定（`plugins/UMAD/mechanics/grandcross.mjs`、`plugins/UMAD/mechanics/umad-p4.mjs`）**：
  - `BB14` 前同源 `808` 参数：`462` 为真、`461` 为假。
  - 水雷按 `15A8/15A9` 到期时间区分（一轮约首次大十字命中后 `51s`，二轮约 `76s`）；分散站位按确认配图：TN 东 B、DPS 西 D。
  - 鸳鸯锅直接使用 `C394/C395` 的实际技能侧，**勿重复翻转**。
  - 石化以 `BBF` 命中为准，`15A7` 移除与 `BB16/17` 仅列出同期候选；勿将提前触发归入正常轮次。
  - 基准断言：`#6` 武僧 `BB15`，`#7` 骑士 `BB23 ×8`，`#1/#4/#5/#12` 过 P4 零警告；`tests/test-umad.mjs` 另覆盖模拟错位、错侧与缺真假场景。
- **FFLogs 直连 P4 约定（`node fflogs.mjs --interactive --phase 4`）**：
  - `adapters/fflogs-fight.mjs`、`plugins/UMAD/fflogs.mjs` 共用 `phaseReview`。
  - `808` 对应 `abilityGameID = 1002056`，`extraInfo` 为十进制，按 NPC `targetID` 对齐 `BB14` 的 `sourceID`，**注意过滤卡奥斯参数**；小怪按 `sourceInstance` 拆分；伤害优先取 `calculateddamage`，缺失时回退 `damage`。
  - `node tests/test-fflogs-p4.mjs` 验证 Fight 13 的 28 个标签与 24 人次核对（该样本三次大十字均为假，真机制、缺参与异常通过模拟事件覆盖）。

---

## 四、低上下文消耗的本地复现方法

历史数据分析一律指定单个文件，不修改默认监听目录。以下 `$log` 需替换为本机基准日志路径（无同一基准日志时，场次号与断言不可直接套用）：

```powershell
$log = 'F:\下载\Network_example.log'
node app.mjs list --source $log
node app.mjs replay --source $log --fight 3
node app.mjs replay --source $log --fight 12 --full
node app.mjs render --source $log --fight 3
```

定位具体机制时，优先本地运行过滤脚本，**不要将整份日志、长轨迹、图片编码或大量无关事件直接塞进对话上下文**。示例（只输出第 3 把黑洞附近 ±8 秒事件与头标）：

```powershell
$env:RAID_SAMPLE = $log
@'
import { Source } from './source.mjs'
import { review, fmt } from './core.mjs'
const src = new Source(process.env.RAID_SAMPLE)
src.read()
const fight = src.engine.history.find(p => p.no === 3)
const r = review(fight, true)
for (const e of r.events.filter(e => Math.abs(e.t - r.at) < 8000))
  console.log(fmt(e.t - r.start), e.title, e.detail)
console.log(r.signs.filter(s => s.start <= r.at && r.at < s.end).map(s => [s.role, s.n]))
'@ | node --input-type=module -
```

> 底层排查可从 `core.mjs` 导入 `recorded(fight)` 按行号、时间窗与技能 ID 过滤。`events` / `json` 导出及 `review(p, true)` 的内部对象仍可能含角色标识符，仅供本地调试；对外可分享数据必须经由 `replay.mjs` 的 `clip` 字段白名单生成。

---

## 五、提交前验证与发布红线

### 常用测试命令
```powershell
# 核心回归（无外部依赖）
node tests/test.mjs
node tests/test-roles.mjs
node tests/test-waymarks.mjs
node tests/test-chapters.mjs
node tests/test-directory.mjs
node tests/test-commands.mjs
node tests/test-bridge.mjs
node tests/test-onebot.mjs

# 依赖本机样本 / 在线数据（按需执行）
node tests/test-umad.mjs $log
node tests/test-p1.mjs
node tests/test-p4-magic.mjs
node tests/test-p5.mjs
node tests/test-fflogs.mjs
node tests/test-fflogs-p4.mjs
node tests/test.mjs --real
node tests/test.mjs --online
```

- **界面修改必测项**：打开新导出的短片与整把 HTML，人工核查阶段跳转、连续播放、前后拖动、角色重叠避让、图标显示与匿名化；自动截图通过程序自身的 `render` 流程验证。
- **在线测试样本**：发行包测试中仅保留示例报告编号；执行在线测试前在测试文件内替换为已获授权的报告编号并核对断言，平时优先使用本机数据。
- **测试隔离原则**：自动化测试须使用独立临时目录设置 `RAIDSCOPE_STATE` / `RAIDSCOPE_CONNECTOR_DIR`。调试 QQ 时默认走本地模拟，**除非用户明确授权本次发送，禁止向真实群发测试消息**。

### 打包与隐私红线
- **严禁写入源码或随包发布**：个人群号、密钥、角色名、ACT 原始数据、游戏缓存、`cache/`、`renders/`、`state/`（含诊断日志）、个人日志、备份文件，以及**任何 `*.local.json`**（`fflogs.local.json`、`onebot.local.json`、`connectors.local.json`）。
- **发布需保留**：发行模板中的示例编号、`assets/` 下随项目使用的资源（公开发布前确认素材分发许可）。