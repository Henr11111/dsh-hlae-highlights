# DSH HLAE 高光录制工作台

DeepSeek Harness 插件。通过 HLAE 自动录制 CS2 demo 中指定玩家的击杀/死亡 POV，并可只看不录、解析三平台 demo、分类归档和生成多杀/极限拆包高光集合。全部文件保存在本机；不上传 demo、视频、Steam 凭据或游戏账号。

> 当前版本 **v1.2.4-BETA**。所有发布版本统一使用 **BETA** 标识；适用于 Windows 10/11 x64、DSH 0.3 系列和已安装的 CS2。第三方工具支持见[另一台设备的安装说明](INSTALL_WITH_DSH.md)。
>
> GitHub 公开仓库：https://github.com/Henr11111/dsh-hlae-highlights 。Windows 便携包请到[ Releases ](https://github.com/Henr11111/dsh-hlae-highlights/releases) 下载，并从发行页核对 SHA-256。

### v1.2.4-BETA 修复

- 修复从 1.2.3-BETA 起的 Windows PowerShell 安装器在写入 DSH profile 的 `package.json` 时附带 UTF-8 BOM，导致插件的“录制设置 → 保存设置”失败并提示 JSON 解析错误。
- 1.2.4-BETA 的安装器改用无 BOM 的 UTF-8 写入 profile 元数据和安装清单；在受影响的 profile 上重新运行安装器即可自动去掉 BOM，无需手动编辑 DSH 配置。保留原有依赖、bundle 条目，并继续生成 profile 备份。

## 更新与其它设备安装

- 打开插件的 **录制设置 → 版本与更新**，或在工作台顶部点击 **GitHub 检查更新**，即可跳到 GitHub Releases 查看新版本、BETA 发行说明与 SHA-256。插件只负责打开官方发行页，不会在录制中自动安装或重启 DSH。
- 另一台 Windows x64 设备已装好 DSH 后，在 **PowerShell** 运行下面这句即可下载经 SHA-256 校验的便携包并安装/更新插件（默认跳过 Watt Toolkit、迅雷等外部客户端，只装插件与随包运行库）：

  ```powershell
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/Henr11111/dsh-hlae-highlights/main/install/install-online.ps1 | iex"
  ```

  安装完后完全退出并重开 DSH。更多参数、目录和卸载/排错说明见 [另一台设备的安装说明](INSTALL_WITH_DSH.md)。

## 打开工作台

1. 在 DSH 中打开 **插件 → HLAE 高光录制**。首次安装或升级后请完全退出并重开 DSH，让新的宿主模块生效。
2. 三个页签分别是 **生成片段**、**录制设置**、**任务与日志**。大多数操作不用写代码。
3. 右上角“观看 demo”进入普通回放：不启动录像、不显示录制进度、不锁定键鼠。右上有鲜艳红色进度框时表示独占录制正在运行；本轮会话的独占锁会一直保持到任务结束或 DSH 进程退出，不会因为你切出 DSH 而失效。

### 首页 Demo 留存期提醒

工作台顶部常驻显示三平台提示，提醒赛后及时下载原始 demo：

| 平台 | 页面提示的通常留存期 | 建议 |
|---|---|---|
| 完美世界 | 普通玩家约 15 天、大会员约 30 天；自定义 / 官匹 Pro 约 3 天；大会员收藏可长期保留 | 尽早下载；重要对局按平台权益收藏 |
| 5E | 未收藏的 Demo 约 15 天后过期；收藏可长期保存（以平台 / PLUS 权益为准） | 尽早下载；重要对局先收藏 |
| 官匹（Valve / Steam） | 没有公开固定留存承诺，通常仅约 7–14 天且可能更短 | 赛后立即下载，或使用工作台“生成片段 → 官匹 demo 获取区”归档 |

以上为编写时（2026-12）根据[完美世界 Demo FAQ](https://pvp.wanmei.com/csgo/question/detail?id=28&page=1#1)、[5E 高光时刻说明](https://csgo.5eplay.com/article/5-e-developers-log-5-eplay-perfect-moment-blockbuster-online#1)及社区可核实的 Valve 留存情况整理的常见口径；**平台规则可能调整，官匹也没有固定公示期，始终以平台 / 游戏当前页面与实际可下载状态为准**。本地已下载的 demo 不会因平台云端过期而消失，但大型游戏更新后旧 demo 可能无法回放。

## 录制功能

- **分平台选择 demo**：完美世界（默认 `%APPDATA%\Wmpvp\demo`，支持下载的 ZIP 和解包后的 `.dem`）、5E（支持平台 ZIP，默认根目录 `D:/5e` 并探测相邻的 `5EDemocache` 等）、官匹（可手动选择本地 `.dem`）。ZIP 内 demo 临时解出后解析，不改原文件。
- **解析预览**：读取地图、服务器、按地图分页保存的玩家昵称/Steam ID/队伍、击杀/死亡/助攻/拆包等事件；默认全部勾选，可搜索玩家或切换事件。“勾选选手和事件”的面板直接显示每个 demo 的地图、回合、大小、日期、完整路径和精彩标签；选了玩家后顶部同步显示已选/总高光数。
- **精准 POV**：按实际实体索引锁定玩家（不是把 user_id 当实体号），每段开始时先跳到片段前余量位置等待 demo seek 结束再恢复播放。死亡片段从受害者的第一人称视角录到倒下，并提供 HLAE 的死亡观察视角。
- **TrueView**：开启后向 HLAE 发送 `cl_demo_predict 1` 使用真实第一人称；若本机 HLAE/CS2 不兼容可切“TrueView 兼容模式”（发送值 2）；关闭 TrueView 则发送 0 采用普通观战视角。“隐藏 TrueView 观察提示”在无 UI 版本且该开关开启时发送 `cl_trueview_show_status 0`，是否彻底隐藏取决于本机游戏版本。默认 TrueView 开。纯游戏画面对 TrueView 真实第一人称更合适；HUD 版本在死亡瞬间可能自动切到观察者。
- **画面与版本**：分辨率宽/高可调（偶数、受 HLAE/显示器约束；工作台给 1280×720、1920×1080 快捷值）、帧率 10–300、有 UI/无 UI/两者都录。默认“有 UI + 无 UI”，同一次事件生成两条独立 MP4，不重复抽 demo、不重复解码。
  - 有 UI（`有UI`）：保留正常游戏 HUD，使用 `cl_draw_only_deathnotices 0`。
  - 无 UI（`无UI`）：通过 `cl_draw_only_deathnotices 1` 等游戏命令隐藏 HUD、比分、回放控制条和版本提示，并尝试关闭 TrueView 状态提示，尽量保留干净的第一人称游戏画面；不删除玩家模型或击杀/死亡动作，不同游戏/HALAE 版本仍可能保留个别游戏自身提示。已验证的本机样片见开发记录，发布包本身不附带个人 demo 或视频。
- **截取时间**：每类事件前后秒数分别可调（默认击杀 3 秒前 / 1.5 秒后，死亡 3 秒前 / 2 秒后，范围 0–60）；按 demo 的 tick 换算，片段边界不会超出 demo。
- **高光分类与标签**：工作台可开关 `highlightEnabled` 自动归类击杀高光。同一回合内两次及以上非队友击杀归为双杀/三杀/四杀/五杀；单回合连续两次用连发武器且击杀间隔不超过 `sprayTransferWindowSec`（默认 1.5 秒）标 `扫转`。命中事件还可带 `盲狙`、`致盲击杀`、`穿墙击杀`、`穿烟击杀`、`超远击杀` 等标签；文件名包含对应中文标签。带非空标签的击杀会在大目录的 `击杀/高光/<有UI或无UI>/` 下生成硬链接（同盘失败才复制），不重新编码；原击杀/死亡文件永远保留。**极限拆包**是 demo 列表里的解析标签：若拆除完成事件距开局 elapsedTicks ≥ tickRate×39 秒，标 `极限拆包高光-RoundNN`；当前版本不把拆包事件当独立录像事件，也不生成拆包视频文件。
- **全屏进度与独占**：录制默认在全屏置顶浮层显示任务名、当前片段、进度条、帧数/速度、阶段（启动/解析/跳转/录制/编码等）；窗口获得焦点或切换时重新置顶，进度文本更新不抢回焦点。工作台另有“独占模式”开关：默认使用 Windows `BlockInput` 屏蔽键盘鼠标并显示全屏遮罩，录制结束恢复。普通观看不锁；取消/异常也释放。
  - 说明：`BlockInput` 只保证当前权限级别下普通键鼠输入被屏蔽；非管理员运行时，管理员窗口或 UAC 安全桌面仍可操作。需要更严格阻止时以管理员运行 DSH，但不必默认提权。浮层是 Python Tkinter 进程，若录制中关掉它视为提示层故障，不终止原始 HLAE 捕获。

## 新录制流程与输出

1. 在工作台选 demo、解析、勾选玩家/事件、设置片段数与画面参数；开始后在“任务与日志”看阶段进度/日志，也可让对话助手调用工具查询。
2. 每段画面版本使用全新的隔离 HLAE+CS2 进程和独立配置，按玩家/事件/UI 版本顺序录制；这避免同一进程内第二次镜像捕获无帧的问题。每段前清空旧调度并重新跳转、载入 POV 锁定脚本，结束时关闭控制台再恢复播放，录像中不出现命令窗口。
3. 原始采集文件放短 ASCII 暂存目录（默认 `D:\DSH\dsh-hlae-work\<任务目录>`）；HLAE 写出 TGA 序列和音频，本机 FFmpeg 压成 H.264/AAC MP4。临时目录很长或含中文可能让 HLAE 写帧失败，因此暂存使用同盘的纯 ASCII 短路径，仍位于 D 盘工作区。
4. 成功写入 MP4、核对帧数/时长/大小后，更新任务报告并从暂存删除该段。失败保留可恢复的临时帧和日志供排查，不会用空文件覆盖旧成绩。任务的结构化记录保存在输出根目录 `_jobs\<jobId>.json`（界面用最近报告定位，没有额外的 `latest.txt`）；详细文本日志在暂存根下 `<随机任务目录>\job.log`，若暂存清理后被移除，仍可在报告和 `任务与日志` 查看摘要与最近日志。

**默认存储位置全部在 D 盘工作区 `D:\DSH`**：成品、分类和 `_jobs` 报告在 `D:\DSH\HLAE录制`；TGA 帧、音频、临时 demo 和转码中间 MP4 在 `D:\DSH\dsh-hlae-work`；官匹归档和默认下载监听在 `D:\DSH\HLAE录制\官匹Demo`。也可用环境变量 `DSH_HLAE_WORKSPACE` 一次性更换工作区根目录；已在“录制设置”中显式保存的路径优先。实际分层是玩家/地图/日期/demo/事件/UI版本；高光链接在对应击杀目录下另建 `高光/有UI` 或 `高光/无UI`。示例（实际文件名用击杀者/受害者、武器、爆头后缀及高光标签）：

```text
D:\DSH\HLAE录制\
  本质d+马枪王_00080725\de_dust2\2026-12-20\sample\
    击杀\有UI\击杀_001_R01_T4375_Lusia_usp_silencer_爆头.mp4
    击杀\无UI\击杀_001_R01_T4375_Lusia_usp_silencer_爆头.mp4
    击杀\高光\有UI\击杀_001_R01_T4375_Lusia_usp_silencer_爆头_双杀_扫转.mp4
    击杀\高光\无UI\同名.mp4
    死亡\有UI\死亡_001_R01_T6062_glock.mp4
    死亡\无UI\死亡_001_R01_T6062_glock.mp4
  _jobs\hlae-20261220-....json
D:\DSH\dsh-hlae-work\<任务目录>\job.log
D:\DSH\HLAE录制\官匹Demo\
```

若平台 demo 的下载/解包文件名混乱，目录名保留原 demo 文件名（去扩展名）；玩家名和地图只作展示标签，不把原始 demo 或已录的原片重命名为无法追溯的名字。工作台“打开输出目录”直接打开设置里的根目录。

## 官匹（Valve/Steam）下载区助手：半自动，不绕过授权

完美世界/5E 的 ZIP 可直接读；**官匹 demo 由 Valve 授权下载接口提供，是否能下载、需要登录/令牌、账户是否有权限由 Steam 决定**。本插件不伪造令牌、不代替你登录，也不承诺用户点一下便自动点完 Valve 页面。

工作台的“官匹下载区”流程：

1. 选择一个归档分类：`优先模式` / `全优先竞技` / `非优先混战`。官匹总目录与默认下载监听目录均在 D 盘工作区的 `D:\DSH\HLAE录制\官匹Demo`；如果迅雷/浏览器把文件下载到别处，可把“下载监听目录”改成那个目录，归档后的文件仍移入 D 盘工作区的官匹分类目录。
2. 点“开始官匹流程”。插件可打开本机 Watt Toolkit（从开始菜单的安装入口 `shell:AppsFolder\...` 或用户给的可执行路径）和 Steam 官方“个人资料 → 游戏 → 统计/比赛历史”入口 `steam://url/GameStats/730`。它还会**尝试**拉起加速；Watt 的界面需要你在其客户端开启“Steam 社区”等加速规则，插件不会修改网络设置。
3. 你（或可用时后续桌面助手）在 Steam 找到这场比赛 → 右键“下载回放/复制 demo 链接”。插件只在这次流程启动后监听新的文本剪贴板内容，识别 Valve/Steam 官方 demo URL；不读取历史剪贴板，不记其他内容。官方存档命令可用时支持，但实际按钮是否出现由 Steam/账户权限决定。
4. 识别到链接后若已配置/探测到迅雷，调用 `Thunder.exe <url>` 交给迅雷下载；不需要驱动级注入，不绕过迅雷会员限速。若没有迅雷，保留剪贴板链接并在页面提示手动下载。
5. 状态根据总目录里 `*.dem`、`*.zip`、`*.bz2` 的**新增/变化文件**轮询：迅雷完成任务后，把归档复制/移到总目录对应分类子目录。官方包若是 bzip2 的单 tar 归档，插件可本地解包取其中 `.dem`（不改原件）；若格式不能识别会保留原文件并报告原因，不假装已解包。
6. 结束后点“完成并关闭下载工具”：只尝试优雅关闭本次由插件启动的 Watt/迅雷，Steam 仅最小化到托盘/任务栏**不强制退出**，期间不结束 Steam 游戏或用户其他应用。取消则保留已归档成品和受影响的日志。
7. 录制官匹 demo 时在“生成片段 → 手动添加 demo / ZIP”填本地绝对路径，或把该路径交给对话工具。工作台“快速观看”支持阅读本地路径。官匹归档流程不会在你未点开始时自动打开任何程序或监听剪贴板。

注意：Watt Toolkit 是第三方开源客户端，加速是否可用受其最新版本/网络/Steam 服务影响；插件能检测安装和启动，但不把无法自动完成的部分伪装成自动成功。Windows Store 安装包只在新电脑缺工具时由安装脚本从官方来源获取，本发布不重分发其安装文件或账号数据。

## 快捷观看 demo 与解析标签

- “观看 demo”启动独立隔离的 HLAE+CS2 普通回放（不执行 `mirv_streams record start`、不出帧、不显示录制进度、不锁定键鼠），适合别人操控或切换桌面。
- 在生成片段页的 demo 卡片可点“观看”；不需要为每个 demo 在 CS2 里手动找文件。
- 解析后标签示例：`5K高光-Round07`（该玩家该回合 5 杀；2/3/4 个依次为 2K/3K/4K）、`极限拆包高光-RoundNN`；标签在勾选玩家面板以彩色标签显示，demo 信息也显示该 demo 的高光数量。
- 不同 demo 的地图由解析确认；解析前的工作台列表明确标记“地图：点击解析后显示”，不凭文件名猜地图。

## 工具 API（给对话助手）

宿主注册工具（均由 `plugin/index.js` 提供，前端 token 认证的 `/hlae-highlights/api/*` 是另一条通道）：

| 工具 | 作用 |
| --- | --- |
| `hlae_inspect_demos` | 只读解析 `.dem`/目录/5E `.zip`，返回地图、玩家、击杀/死亡/助攻/拆包等与高光标签；不启动游戏。 |
| `hlae_record_highlights` | 用已保存的设置启动后台录制，返回 `jobId`；必填 `players`，可选 `demoPaths/demoPath/events/maxClips`。 |
| `hlae_recording_status` | 查当前/指定任务状态、进度百分比、阶段、逐段结果/文件、错误。 |
| `hlae_cancel_recording` | 取消任务，保留已成功录制的片段，恢复录制期间屏蔽的输入。 |
| `hlae_official_demo` | 官匹下载区助手 `action=status/open/start/finish/cancel`；`start` 可带分类、是否打开 Steam/Watt。 |

工作台宿主 API（客户端以认证后的同源 `POST /hlae-highlights/api` 调用，JSON 带 `action`）：`state`、`save`（`patch` 字段）、`listDemos`、`inspect`（`refs`）、`record`（`args`）、`status`、`official`（`op`/`args`）、`play`（`ref`，普通观看不录像）、`cancel`、`open`（`target` 为 `output`/`platform`/`official`/`officialDownload`/`file`）。`save` 仅接受插件设置白名单字段；官方下载监听只在 `official` 的 `start` 后工作。来自请求的文件路径只读验证，打开文件目标只允许输出目录内文件；任务结束后插件只清理自己创建的暂存目录和自己启动的进程。API 不接收/返回 Steam 密码或 token。

## 参数速查（工作台可调，持久化到 DSH 配置）

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| `captureUi` | `both` | `hud` / `clean` / `both`，双版本分开存放；旧的 `showHud` 仅升级兼容。 |
| `resolutionWidth`, `resolutionHeight`, `frameRate` | 1280, 720, 60 | 宽 640–3840、高 360–2160 且偶数、受 HLAE 屏幕与编码约束；帧率 10–300 fps。 |
| `trueView` / `trueViewLegacy` / `hideTrueViewHint` | 开 / 关 / 开 | TrueView 命令、兼容值与无 UI 时隐藏观察提示。 |
| `highlightEnabled` | 开 | 多杀/扫转等高光解析标签与分类链接开关（关闭不改变原击杀/死亡录制）。 |
| `sprayTransferWindowSec` | 1.5 | 扫射转移时间窗（0.2–10 秒）；极限拆包的剩时阈值由解析器内置，当前设置表没有单独阈值键。 |
| `killBeforeSec`, `killAfterSec`, `deathBeforeSec`, `deathAfterSec` | 3, 1.5, 3, 2 | 秒；`tickRate` 默认 64，把秒换算成 demo tick。 |
| `lockInput` / `fullscreenProgress` | 开 / 开 | 录制时 `BlockInput` 独占 + 全屏进度浮层。 |
| `demoPlatform` | `perfect` | `auto` / `perfect` / `fivee` / `official`。 |
| `perfectDemoDir`, `fiveeDemoDir`, `officialDownloadDir` | 自动/平台默认/空 | 平台 demo 下载/解包来源目录；5E 还会找相邻的缓存。 |
| `officialRootDir`, `officialDownloadDir` / `officialCategory` | `D:\DSH\HLAE录制\官匹Demo` / `priority` | 官匹归档根、默认下载监听目录与三分类（`competitive` 全优先竞技、`unranked` 非优先混战）；`thunderPath` 留空自动探测。 |
| `outputDir`, `stagingDir` | `D:\DSH\HLAE录制`, `D:\DSH\dsh-hlae-work` | 成品输出根 / 纯 ASCII 暂存根（TGA 帧与转码中间文件）；都在 D 盘工作区，显式保存的其他路径优先。 |
| `hlaePath`, `cs2Path`, `ffmpegPath`, `pythonPath`, `parserDepsDir` | 留空自动探测 | 旧的显式路径仍然优先（升级不丢配置）；`thunderPath` 同上。 |

## 排查

- **卡在等待 CS2/录不出帧**：查看 `_jobs/<jobId>.json` 和日志；确认没有别的 CS2/HLAE 先占用；游戏首次 SNVIDIA/每周礼包弹层通常不会阻挡模拟控制台，但更新/反作弊加载可能耗时 1–2 分钟；帧数长时间不变优先看日志尾部失败原因，不要连续点开始。
- **无 UI 版本还有提示/准星**：不同版本游戏/TrueView 保留的提示不同；先确认设置“有 UI + 无 UI”且看文件名以 `_无UI.mp4` 结尾，再考虑 TrueView 兼容模式或关闭 TrueView 提示。插件只控制 HLAE/游戏允许的 HUD 命令，不修改游戏素材。
- **点击与进度条冲突**：独占模式是全屏锁，必须等结束/取消或 DSH 退出；如果不希望被锁，录制前在设置关闭“独占键鼠”，再切到别的桌面/电脑工作。普通观看不锁。
- **暂存写入错误**：把暂存改到磁盘根附近 ASCII 短目录（如 `D:\hlae-work`），确保盘有足够空间（TGA 很占空间；几秒 1080p 片段可达数百 MB），并清理旧 `_staging`。已成功的 MP4 不受清理影响。
- **旧配置未自动探测**：升级保留用户显式路径；到“录制设置 → 高级路径”清空不用的旧路径并保存，或用“恢复默认”。换新电脑使用完整便携 ZIP 安装。

## 手工安装/开发回归

- 直接运行 `install/install.ps1`（PowerShell 5.1+）可把本目录安装到当前 DSH profile；发布给其他机器的完整版见 [INSTALL_WITH_DSH.md](INSTALL_WITH_DSH.md)。
- 源码依赖：Node 仅需宿主提供的环境；demo 解析需要 Python 3 + `requirements.txt`（demoparser2、pandas 等）；HLAE 2.193.2 及 `AfxHookSource2.dll`、HLAE 的 `mirv_script_spec_lock.js`；FFmpeg（libx264/AAC）；Python Tkinter（进度浮层；DSH 内置 Python 已带）。
- 没有 `DSH_HLAE_RUNTIME` 时按 `%LOCALAPPDATA%/dsh-hlae-highlights/runtime` → 插件目录 `runtime` → 相邻 `runtime` 探测；开发脚本位于 `scripts/`，录制浮层 `scripts/record_overlay.py` 由 Node 以 detached 子进程启动并通过命令行指定的进程/作业目录协议汇报状态，不包含账号信息。
- 测试脚本/样例在 `D:\DSH\work\v2-test-evidence`、`work\hlae-smoke` 等开发目录，不属于发布包，不随源码分发。
