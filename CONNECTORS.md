# WhatHappen 社交平台连接器

本文档介绍两种机器人接入方式，按你的使用场景直接跳转对应章节即可：

- **接入 QQ（OneBot 11，普通玩家推荐）** → 见 [一、QQ 接入（OneBot 11）](#一qq-接入onebot-11)
- **对接 Discord / Oopz 等其他平台（开发者向）** → 见 [二、其他平台与自定义机器人](#二其他平台与自定义机器人)

---

## 一、QQ 接入（OneBot 11）

> OneBot 11 连接直接在桌面端界面内配置，**无需修改 `connectors.local.json`**。WhatHappen 不负责 QQ 登录。

### 1. 配置与连接步骤
1. **准备 OneBot 服务**：在同一台 Windows 电脑上启动并登录你信任的 OneBot 11 服务，开启**正向 WebSocket**（事件与 API 共用端点，仅监听本机即可），建议配置访问 Token。
2. **添加连接**：双击 `WhatHappen.exe`，先确认能正常读到 ACT 日志，再点击顶部「**设置**」→「**添加 OneBot**」，填写：
   - 备注与机器人本人的 QQ 号；
   - 正向 WebSocket 地址（例如 `ws://127.0.0.1:7998/`，请改为你实际监听的端口；可带路径，但**不能在地址里附带密钥或查询参数**，仅支持本机 `ws://` 正向连接）；
   - 访问 Token。
3. **保存并连接**：
   - 若服务端实际登录的 QQ 号与填写不符，会自动阻止收发。
   - 已启用的连接会在下次启动桌面服务时自动连接；断线后每隔 `2～30` 秒自动重连，断线期间不补发消息。
   - 关闭复盘页面后后台连接继续运行，右键系统托盘图标可彻底退出。

### 2. 群白名单与私聊授权
- **群白名单**：点击「获取群列表」或手填群号并保存。
  - 默认**仅允许群主和管理员**使用指令。
  - 可填写「限定管理员 QQ」（英文逗号分隔）进一步缩小范围；一旦填写，**群主也必须在名单内**；普通成员即使填入也无权使用。
  - 修改群授权会自动停止对应群正在运行的监听任务。
- **私聊白名单**：输入个人 QQ 号或拉取好友列表后点击「添加私聊」。
  - **默认关闭所有私聊**。授权好友可查询/监听本机战斗并获取回放，请仅授权可信好友；移除授权会立刻停止该私聊监听。
  - 仅处理**好友私聊**，不处理群临时会话；同一好友只能绑定一个连接。
- **多账号与隔离规则**：
  - 多账号需使用各自独立的端口或路径；同一 QQ 账号只允许本机一个实例持有连接；一个群只交给一个连接管理。
  - 群任务按机器人与群号隔离；重新保存连接、停用或删除账号均会结束该账号下全部群聊与私聊任务。

### 3. 验证与常用提醒
- 在授权群发送 `/复盘 状态` 验证连通性，也可在界面点击「**测试发送**」（确认后会真实向群发送一条不含日志的固定文本）。
- 验证通过后即可使用 `/复盘 监听 本地`、`/复盘 单把 本地`、`/复盘 回放 本地`、`/复盘 停止`（可将 `本地` 替换为 FFLogs 链接）。
- 默认监听时长为 **6 小时**。本地监听使用程序已保存的 ACT 日志目录，**在桌面端临时导入的历史日志文件不会自动成为群监听源**。

### 4. OneBot 11 服务端接口要求与排错

| 场景 | 服务端需开启 / 支持的能力 |
| --- | --- |
| 连接鉴权 | [OneBot 11 正向 WebSocket 查询参数鉴权](https://github.com/botuniverse/onebot-11/blob/master/communication/authorization.md) |
| 群聊基础收发 | 群消息事件、`get_login_info`、`get_group_member_info`、`send_group_msg` |
| 群列表与 HTML 附件 | `get_group_list`、`upload_group_file`（且服务端需具备同机本地文件读取权限） |
| 私聊与私聊附件 | 私聊消息事件、`get_friend_list`、`send_private_msg`、`upload_private_file` |

- **连接失败**：核对端口、路径、机器人 QQ 号与 Token，确认服务端支持上述查询参数鉴权。
- **指令无回应**：查看界面「**最近诊断**」（保留本次进程最近 80 条连接与指令结果，不记录聊天原文），核对群号、发送者群内角色及上表事件/接口是否开启。
- **配置与隐私安全**：配置保存在本机 `onebot.local.json`，Token 经 Windows 当前用户的 **DPAPI** 加密且界面不回显；更换 Windows 用户或迁移到其他电脑后需重新填写。**切勿外发任何 `*.local.json`、含密钥的服务端请求日志或整个已配置目录**。

---

## 二、其他平台与自定义机器人

> 本节面向外部平台（Discord、Oopz、微信、LINE 等）的机器人维护者。WhatHappen 仅提供通用本地接口，**不保存第三方平台令牌，不绑定真实账号**；账号登录、消息验签、权限校验、事件订阅与附件上传均由你的机器人适配器负责。

### 1. 接入前准备
1. **同机运行**：在装有 WhatHappen 的同一台电脑上运行你的平台机器人（无需另开 WhatHappen 桌面窗口）。
2. **创建授权配置**：将 `connectors.example.json` 复制为 **`connectors.local.json`**，填写授权信息（所有字段均为字符串，**未配置的房间或用户一律拒绝**）：
   - `platform`：适配器固定的平台标识名（多机器人请用不同 `platform` 或独立配置文件）；
   - `room`：实际频道 / 群 / 会话 ID；
   - `admins`：允许执行复盘指令的用户 ID 数组（仅授权可查看本机战斗的人员）。
   - **安全要求**：以上字段必须来自平台可信事件对象，**严禁把消息正文里的自称身份或群号当作字段传入**。
3. **联调验证**：按 [README.md](README.md) 配置好 ACT 或 FFLogs 后，运行 `node tests/test-bridge.mjs` 可在离线模拟群验证（追加 `--online` 会测试公开示例报告，需已配置 FFLogs 凭据）。

---

### 2. 方式 A：Node.js 直接对接（`adapters/connector.mjs`）

在你的机器人代码中引入 `connector`；收到消息后先过滤机器人自身消息、验证平台签名与当前权限，再转发指令（使用官方或平台允许的接入方式）：

```js
import { connector } from './adapters/connector.mjs'

const raid = connector({
  platform: 'discord',
  async deliver({ room, type, text, file }) {
    if (type === 'text' || type === 'roles') await sendText(room, text)
    else await upload(room, file) // image 为 PNG，replay 为 HTML
  },
  onError: err => console.error(err.message)
})

onMessage(event => {
  if (event.isBot || !event.isAdmin) return
  raid.command({
    room: String(event.channelId),
    user: String(event.authorId),
    messageId: String(event.messageId),
    text: event.content
  })
})

// 机器人退出时释放资源：
// raid.close()
```

支持的聊天指令与 QQ 完全一致：`/复盘 监听 <来源>`、`/复盘 单把 <来源>`、`/复盘 回放 [来源]`、`/复盘 状态`、`/复盘 停止`、`/复盘 职能`（来源支持 `本地` 或 FFLogs 链接；监听默认 6 小时并忽略 `fight`；单把与回放支持 `?fight=51`，默认取最新绝妖星战斗；省略来源时仅使用本会话当前监听的来源）。

---

### 3. 方式 B：其他语言接入（JSON Lines v1）

由可信机器人启动常驻子进程 `node bridge.mjs [可选本机配置文件路径]`，通过标准输入输出（UTF-8，每行一条 JSON）通信。

- **安全边界**：该协议不监听任何网络端口，也不接受传入任意本地文件路径或程序参数。每个请求 `id` 必须使用唯一消息 ID，**严禁将 `stdin` 原样暴露给聊天用户**。

#### 请求示例
```jsonl
{"v":1,"id":"101","platform":"discord","room":"CHANNEL_ID","user":"USER_ID","op":"render","source":"local","fight":22}
{"v":1,"id":"102","platform":"discord","room":"CHANNEL_ID","user":"USER_ID","op":"render","source":"fflogs","url":"https://cn.fflogs.com/reports/REPORT_CODE","fight":13}
{"v":1,"id":"103","platform":"discord","room":"CHANNEL_ID","user":"USER_ID","op":"replay"}
```

#### 支持的操作（`op`）
| `op` | 用途与参数说明 |
| --- | --- |
| `command` | 直接传入原始聊天指令，附加 `text` 字段 |
| `render` | 生成单把文字摘要与速览图（指定 `source: "local"` 或 `"fflogs"` + `url`，可选 `fight`） |
| `detail` | 生成单把文字、PNG 与整把匿名 HTML（聊天命令的「回放」使用此操作；可指定 `source`/`url`，省略则取当前监听来源） |
| `watch` | 开启持续监听（来源参数同 `render`，**不传 `fight`**；持续至 `stop`、超时或 `stdin` 关闭） |
| `stop` | 停止本房间监听 |
| `status` | 查询本会话监听状态 |
| `roles` | 不传 `code` 查看最近一把成员编号；同一用户再传 8 位排列字符串 `code` 保存分工 |
| `replay` | 兼容旧接口：返回本房间上一次成功复盘的短片（成功生成后 60 秒内去重） |

> 串行提示：请等待上一个单把任务返回 `done` 后再发送下一个请求。会话的最近战斗记录与请求去重状态仅保存在内存中，进程重启后清空。

#### 响应格式与错误处理
每条响应均携带 `v`、`id`、`platform`、`room` 及 `type`：

| `type` | 含义与处理方式 |
| --- | --- |
| `ready` | 进程初始化就绪 |
| `text` / `roles` | 读取 `text` 字段发送文本消息 |
| `image` / `replay` | 读取本机绝对路径 `file` 上传附件（PNG / HTML），**不要把路径文本直接发到聊天里** |
| `error` | 发生错误，读取 `code`（常见：`denied`、`duplicate`、`busy`、`no_fight`、`review_failed` 等）；入参被拒时**不会再发 `done`** |
| `done` | 当前请求处理结束 |

- **异步关联**：文字与图片可能交错到达，请按请求 `id` 和战斗 `start` 关联，并回复至对应的原会话。
- **维护提醒**：生成的文件保存在 `renders/` 目录，请定期清理；切勿公开任何本地配置、战斗日志或缓存目录。