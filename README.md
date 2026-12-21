# EASY CSDEMO RECORDING

一个为 DeepSeek Harness 打造的 Windows CS2 demo 自动录制插件：选好选手与事件，自动操控 HLAE 录制击杀、死亡和可选的受害者视角；也支持只看不录、三平台 demo 浏览、精彩操作标注、统一命名归档与官匹半自动获取。

> 当前版本 **v1.3.2-BETA**。适用于 Windows 10/11 x64、DSH 0.3 系列和已安装的 CS2；全部素材、demo 和录制文件只保存在本机。
>
> 公开仓库：<https://github.com/Henr11111/easy-csdemo-recording> · [Releases](https://github.com/Henr11111/easy-csdemo-recording/releases)

## v1.3.2-BETA：修复 demo 卡片被压成细条

- **卡片恢复正常高度**：demo 列表是限高可滚动列，卡片现在明确使用 `flex-shrink: 0`，不会因解析后的选手/标签内容变高而被压缩成细蓝条。地图封面、标题、比分、时长、聚合高光和逐选手标签均能正常阅读。
- **版本标识统一**：客户端、核心、安装器与发行包统一为 `1.3.2-BETA`，并新增防止卡片再次被压缩的回归检查。

## v1.3.1-BETA：新版录制体验

- **品牌焕新**：插件标签、工作台标题、录制进度浮层和发行说明统一为 **EASY CSDEMO RECORDING**；内部包标识暂时沿用，以便已安装用户无损升级。
- **一个任务复用同一套 HLAE 与 CS2**：首次录制时启动游戏，后续片段复用此会话；临时单段失败会在同一会话重试，只有游戏真正退出后才重启任务专属实例。取消或最终结束仍会恢复音频、键鼠与进度浮层并关闭自己启动的游戏。
- **录制不打扰你的耳朵**：通过 Windows Core Audio 只静音本次任务启动的 CS2 会话，不修改系统总音量；HLAE 录下的游戏音轨会保留在成片中。任务完成、取消或异常退出都会恢复原状态。
- **一条视频承载全部信息**：每一段视频按 `玩家SteamID64/平台[官匹模式]/日期-地图/Round 回合/` 自动归档；精彩标签直接作为统一文件名前缀，不再另建副本文件夹或硬链接。
- **可选受害者视角**：可额外录制每个击杀中被击杀者的死亡视角。若该受害者本身已选且已开启“死亡 POV”，只录其正式死亡片段，避免同一事件重复；单独选择“击杀 POV”时仍可开启此选项。
- **新 demo 卡片**：解析后以地图封面、平台、比分、回合数、文件大小、日期和彩色聚合标签展示。每名选手单独显示击杀/死亡次数与标签汇总；可自动在后台解析整个列表，也可只解析当前 demo。
- **单个损坏 demo 不拖住整批**：后台使用两个轻量解析进程，每个 demo 独立限时 45 秒；失败项会报告原因，其余卡片继续加载。
- **更多可控细节**：第一人称持枪视角可切换“游戏默认 / 经典右手”，只作用于插件隔离的录制配置，不修改全局游戏。任务页新增动态 ETA、编码进度、近期速度与磁盘余量提示。
- **仍是 BETA**：升级基于单元测试与模拟会话验证；真实 CS2 多片段复用、受害者视角及不同电脑的帧率/存储限制，建议先用 1 条小片段验证后再批量录制。

## 更新与其它设备安装

- 在 **录制设置 → 版本与更新** 点击“GitHub 检查更新”，或在工作台顶部点击 **GitHub 检查更新**。插件会调用 GitHub Releases 列表，把 BETA 预发布版也纳入比较；只提示版本与打开发行页，不会在录制中自动安装或重启 DSH。
- 另一台已安装 DSH 的 Windows x64 设备，可在 **PowerShell** 运行下面这一句下载 SHA-256 校验后的便携包并升级/安装（默认跳过 Watt Toolkit、迅雷等外部客户端）：

  ```powershell
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://github.com/Henr11111/easy-csdemo-recording/raw/refs/heads/main/install/install-online.ps1 | iex"
  ```

  安装/升级后请完全退出并重新打开 DSH。目录、参数和排错见 [另一台设备的安装说明](INSTALL_WITH_DSH.md)。

## 打开工作台

1. 在 DSH 中选择 **插件 → EASY CSDEMO RECORDING BETA**。
2. 页面包括 **生成片段**、**录制设置**、**任务与日志**。打开工作台后插件会扫描默认平台目录，并在后台逐个解析地图、比分、选手与精彩标签；大归档可在设置关闭自动解析，改为点选“仅解析此 demo”。
3. “观看 demo”是普通回放：不启动录像、不显示独占进度、不锁键鼠；红色全屏进度出现时表示独占录制正在运行。

### 三平台 demo 留存提醒

首页顶部常驻提醒：**完美世界**普通玩家约 15 天、大会员约 30 天，自定义 / 官匹 Pro 约 3 天，大会员收藏可长期保留；**5E** 未收藏 demo 约 15 天过期，收藏可长期保存（以平台 / PLUS 规则为准）；**官匹 Valve / Steam** 没有公开固定留存承诺，通常约 7–14 天且可能更短。平台规则可能调整，请以当前页面与实际可下载状态为准；重要对局及时到平台收藏/下载，官匹也可用工作台“官匹 demo 获取区”归档。本地已下载的 demo 不受云端过期影响，但大型更新后旧 demo 可能无法回放。

## 录制功能

- **三平台来源**：完美世界默认 `%APPDATA%\Wmpvp\demo`，可读取 ZIP 或 `.dem`；5E 默认 `D:/5e` 并探测相邻 `5EDemocache`；官匹归档默认 `D:\DSH\HLAE录制\官匹Demo`。还可手动添加单个 `.dem`、`.zip` 或目录。ZIP 内 demo 会解到暂存区解析，不修改原文件。
- **精确的 POV 与时间窗**：按 demo 实际实体索引锁定选手；每段先跳到事件前的余量位置，等待 seek 完成后恢复。击杀/死亡前后秒数分别可调（默认 3 / 1.5 秒与 3 / 2 秒，各 0–60 秒），使用 demo tickRate（默认 64）换算并限制在 demo 范围内。
- **事件类型**：可勾选“击杀 POV”“死亡 POV”，两者都选时录制该选手的两种时刻。开启“附带受害者视角”后，对被选击杀的受害者额外生成死亡视角片段；如果受害者已作为选手选择且启用了死亡 POV，则只保留其正式死亡片段，不重复录制。
- **TrueView 与持枪视角**：默认使用游戏普通第一人称（`trueView=false`，也可在设置开启 TrueView 真实第一人称）；兼容模式供 TrueView 开启后画面异常时尝试。持枪视角 `viewmodelPreset=default` 使用 CS2 桌面默认（命令值 1），`classic` 使用经典右手（值 3）；都只写进隔离的录制配置。无 UI 时尝试关闭 TrueView 状态提示，能否彻底隐藏取决于本机 CS2 版本。
- **画面与版本**：分辨率宽/高可调（偶数；界面快捷值 1280×720、1920×1080 等），帧率 10–300 fps；`captureUi=both / hud / clean` 分别表示有 UI 与无 UI 各一条 / 仅保留 HUD / 仅纯净画面。默认双版本，同一次事件的两份视频共用抽帧，不重复跳转或解码。
  - 有 UI：保留游戏 HUD（`cl_draw_only_deathnotices 0`）。
  - 无 UI：用游戏命令隐藏 HUD、比分、回放控制条、提示并尽量关闭 TrueView 观察提示；不会删除玩家模型与动作。不同游戏/HALAE 版本可能仍留个别自身提示。
- **精彩操作标签**：`highlightEnabled` 默认开启。同一回合两次及以上非队友击杀标为双杀/三杀/四杀/五杀（界面聚合显示为 2K/3K/4K/5K）；单回合连续使用连发武器且间隔不超过 `sprayTransferWindowSec`（默认 1.5 秒）标为“扫转”；还可识别盲狙、致盲击杀、穿墙击杀、穿烟击杀、超远击杀。极限拆包是解析标签：拆除完成事件距该回合开局达到 tickRate×39 秒时标为“极限拆包精彩-RoundNN”，当前只作展示，不单独生成拆包视频。
- **统一命名，不另建副本**：标签作为视频文件名前缀，原始击杀、死亡、受害者片段只保存一次。关闭标签只影响标注，不改变击杀/死亡录制。
- **独占全屏进度**：默认 `fullscreenProgress` 与 `lockInput` 开启，录制时显示全屏阶段、片段进度、帧数/速度、ETA，并通过 Windows `BlockInput` 尝试屏蔽本机键鼠，完成、取消或异常时恢复。`BlockInput` 不覆盖更高权限的管理员窗口/UAC 安全桌面；如要一边操作其他程序，可录制前关闭这两个选项。普通“观看 demo”不受影响。
- **任务可观测**：任务页显示当前片段、完成/失败数、动态 ETA、近期帧速度、编码阶段、日志与结果；磁盘低于 15 GB 会给出提醒。ETA 在还没有足够吞吐数据时显示“估算中”，不使用虚假的 0 秒。

## 录制流程、归档和默认存储

1. 在“生成片段”选 demo、等待或触发解析、选择选手与事件、确认参数，再开始任务。后台只允许同时运行一个录制任务。
2. 一个任务只启动一次专用的 HLAE + CS2 会话，逐段录制并复用该会话。每段重新调度跳转并加载该 POV 的脚本，避免重复启动与重复等待。单段可重试，永久失败会跳过并继续余下片段；取消时标记为已取消，不把后来成功的片段误当完成。
3. HLAE 将 TGA 帧与音频写到短 ASCII 暂存目录，再由本机 FFmpeg 编码为 H.264/AAC MP4。暂存目录不能包含中文或过长路径，避免 HLAE/命令行兼容问题。
4. 成功后写入最终路径、核对并更新任务报告；暂存中间帧清理。失败保留日志与可恢复片段便于定位。

**默认存储均在 D 盘工作区 `D:\DSH`**：成品与 `_jobs` 报告在 `D:\DSH\HLAE录制`；帧序列、音频、临时 demo 与转码中间文件在 `D:\DSH\dsh-hlae-work`；官匹归档与默认监听在 `D:\DSH\HLAE录制\官匹Demo`。环境变量 `DSH_HLAE_WORKSPACE` 可整体更换工作区根；显式保存的路径优先。

实际成品目录：`输出根 / 选手SteamID64 / 完美世界|5E|官匹[及模式] / YYYY-MM-DD-HHmm-地图 / Round N / 文件名.mp4`。5E 和完美世界目录不再多套一层平台子目录；官匹在 `官匹` 下再按优先模式、全优先竞技或非优先混战分类。示例：

```text
D:\DSH\HLAE录制\
  76561199824147751\
    完美世界\2026-12-21-2305-de_dust2\Round 7\
      【2K·扫转】击杀-usp_silencer-1:23_有UI.mp4
      【2K·扫转】击杀-usp_silencer-1:23_无UI.mp4
      受害者视角-ak47-0:14_有UI.mp4
      受害者视角-ak47-0:14_无UI.mp4
      死亡-glock-0:31_无UI.mp4
    官匹\全优先竞技\2026-12-21-2310-de_mirage\Round 12\
      【盲狙】击杀-awp-0:18_有UI.mp4
      【盲狙】击杀-awp-0:18_无UI.mp4
  _jobs\hlae-20261221-....json
D:\DSH\dsh-hlae-work\<随机任务目录>\job.log
D:\DSH\HLAE录制\官匹Demo\
```

目录中的玩家是 SteamID64，保证昵称变化仍可归档；日期时间来自 demo 的修改时间，地图由解析确定。文件名前缀标签顺序稳定；武器去掉 `weapon_` 前缀，时刻为回合内 `分:秒`，末尾标记 `有UI` 或 `无UI`。实际路径以任务报告为准。旧版已生成的副本目录不会被插件自动删除或重写。

## 官匹（Valve/Steam）下载区助手：半自动，不绕过授权

官匹 demo 能否获取由 Valve 的登录、令牌和账户权限决定；本插件不代替登录、不读取账号令牌，也不保证完全无人值守下载。

1. 选择归档分类：`优先模式` / `全优先竞技` / `非优先混战`。官匹总目录与默认下载监听目录都在 `D:\DSH\HLAE录制\官匹Demo`；如果下载器保存到别处，可把监听目录改成那个路径，归档仍进入 D 盘官匹分类目录。
2. 点“开始官匹流程”。插件可打开本机 Watt Toolkit 的已安装入口（或用户指定路径）与 Steam 官方统计入口 `steam://url/GameStats/730`，可尝试从官方来源拉起所需工具；Watt 的加速规则仍须你在其客户端设置，插件不修改网络。缺少工具时提供官方获取入口，不重分发安装包。
3. 你在 Steam 打开比赛页面，右键“下载回放 / 复制 demo 链接”。插件只在此次流程启动后监视**新的**剪贴板文本，识别 Valve/Steam 官方 URL；不读取历史剪贴板。官方存档按钮是否出现由账户权限决定。
4. 识别到链接且检测到迅雷时，用 `Thunder.exe <url>` 把新链接交给迅雷；不绕过会员限速或登录。未找到迅雷就保留链接并提示你手动下载。
5. 插件轮询监听目录/总目录中新增或变化的 `.dem`、`.zip`、`.bz2`，把完成的官方包归档到对应模式子目录；单 tar 的 bzip2 包可本地解出 `.dem`，原件保留。无法识别的格式会说明原因，不假装解包成功。
6. 结束后点“完成并关闭下载工具”：只尝试关闭本次由插件启动的 Watt/迅雷；Steam 仅最小化到托盘/任务栏，不强制退出。取消时保留已完成的成品与必要日志。未点击开始不会在后台打开软件或监听剪贴板。

## 工具 API（给对话助手）

| 工具 | 作用 |
| --- | --- |
| `hlae_inspect_demos` | 只读解析 `.dem`、目录或 5E ZIP，返回地图、回合、比分、选手与精彩标签；不启动游戏。 |
| `hlae_record_highlights` | 用当前保存的设置启动后台录制，返回 `jobId`；必填 `players`，可选 `demoPaths/demoPath/events/maxClips`。工具名为兼容旧对话保留。 |
| `hlae_recording_status` | 查询当前/指定任务的进度、ETA、逐段 POV/UI/标签/文件、日志摘要与失败原因。 |
| `hlae_cancel_recording` | 取消任务并清理本次启动的 HLAE/CS2；保留已写入的成品并恢复键鼠/音频。 |
| `hlae_official_demo` | 官匹下载区助手的 `status/open/start/finish/cancel`。 |

工作台同源认证 API：`POST /hlae-highlights/api`，JSON `action` 支持 `state`、`save`、`version`、`listDemos`、`inspect`、`record`、`status`、`official`、`play`、`cancel`、`open`、`github` 等。`save` 只接受配置白名单；`github` 只打开公开项目或发行页，不下载/安装更新；`play` 是普通观看。API 不接收账号密码或 Steam 令牌。

## 参数速查（工作台可调并持久化）

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| `captureUi` / `showHud` | `both` / legacy | `both` 两份、`hud` 有 UI、`clean` 无 UI；`showHud` 仅兼容旧配置。 |
| `resolutionWidth`, `resolutionHeight`, `frameRate` | 1280, 720, 60 | 宽 320–7680、高 240–4320 的偶数，帧率 10–300；受 HLAE/显示器/编码器约束。 |
| `trueView`, `trueViewLegacy`, `hideTrueViewHint` | 关, 关, 开 | 普通第一人称默认；需要真实第一人称时开启 TrueView。 |
| `viewmodelPreset` | `default` | `default` 游戏默认 / `classic` 经典右手；仅隔离配置生效。 |
| `highlightEnabled` | 开 | 精彩操作标注与统一文件名标签；关闭不改变原事件录制。 |
| `sprayTransferWindowSec` | 1.5 | 扫射转移判定窗口 0.2–10 秒。 |
| `autoParseDemos` | 开 | 后台自动解析所有扫描到的 demo；可关闭改为手动。 |
| `recordVictimView` | 关 | 为击杀附加受害者死亡视角；已选并开启死亡 POV 的受害者自动去重。 |
| `killBeforeSec`, `killAfterSec`, `deathBeforeSec`, `deathAfterSec` | 3, 1.5, 3, 2 | 各 0–60 秒，按 `tickRate` 转 tick。 |
| `tickRate` | 64 | 秒到 tick 的换算，32–256。 |
| `fullscreenProgress`, `lockInput` | 开, 开 | 全屏展示进度并尝试独占本机键鼠；不锁“观看 demo”。 |
| `demoPlatform` | `perfect` | `auto/perfect/fivee/official`，默认扫描来源。 |
| `perfectDemoDir`, `fiveeDemoDir` | 平台自动, `D:\5e` | 完美世界/5E 来源目录，支持 ZIP 或解包 demo。 |
| `officialRootDir`, `officialDownloadDir`, `officialCategory` | `D:\DSH\HLAE录制\官匹Demo`, 同前, `priority` | 官匹归档根、下载监听目录与分类。 |
| `outputDir`, `stagingDir` | `D:\DSH\HLAE录制`, `D:\DSH\dsh-hlae-work` | 成品根与纯 ASCII 暂存根，默认在 D 盘工作区；显式路径优先。 |
| `hlaePath`, `cs2Path`, `ffmpegPath`, `pythonPath`, `parserDepsDir`, `thunderPath` | 自动探测 | 显式存在的路径优先；新电脑可留空由便携运行库/本机常见位置探测。 |

## 排查与限制

- **录制卡住或失败**：查看 `_jobs/<jobId>.json`、`任务与日志` 和暂存里的 `job.log`。确认没有其他 CS2/HLAE 独占；首次启动游戏可能等待 1–2 分钟。某个片段失败会重试并继续，不必重复点击开始。
- **无 UI 仍有提示**：确认文件以 `_无UI.mp4` 结尾且 `captureUi` 含 `clean`；个别游戏自身提示可能无法完全去掉。尝试 TrueView 兼容模式或关闭 TrueView 提示。
- **不希望被锁键鼠**：录制前关闭“独占键鼠”和/或“全屏显示进度”；任务开始后按全屏进度提示等待完成、取消或 DSH 退出。`BlockInput` 不阻止提权窗口/UAC。
- **磁盘/长路径**：TGA 很占空间，1080p 几秒可达数百 MB；保持输出/暂存同盘且有足够空间。暂存必须短 ASCII；默认均已位于 `D:\DSH`。
- **兼容性**：验证基于 Node/Python 单元测试、模拟会话、安装器隔离测试和历史真实录屏样本；未在每个 CS2 版本/每台机器重跑最新版本。先在真实机器录 1 条短片检查画面、声音、文件大小与标签，再批量运行。

## 手工安装与开发回归

- 发布便携包解压后运行根目录 `install.ps1`；另一台设备的在线脚本见 [INSTALL_WITH_DSH.md](INSTALL_WITH_DSH.md)。内部包名 `@local/dsh-hlae-highlights`、配置键和工具名用于兼容升级，不会改变界面上的 EASY CSDEMO RECORDING 品牌。
- 源码不依赖额外 Node 包；demo 解析需要 Python 3 + `requirements.txt`（demoparser2、pandas）；运行时还需 HLAE 2.193.2 含 `AfxHookSource2.dll` 与 `mirv_script_spec_lock.js`、带 libx264/AAC 的 FFmpeg、带 Tkinter 的 Python。
- 无 `DSH_HLAE_RUNTIME` 时在 `%LOCALAPPDATA%/dsh-hlae-highlights/runtime`、插件目录 `runtime` 或相邻 `runtime` 探测工具；录制浮层为 Tkinter，普通观看与其隔离。
- 回归：`node tests/v1_3_core.test.mjs`、`node tests/v1_3_session.test.mjs`、`node tests/v1_3_host_api.test.mjs`。测试样例与历史录屏不属于发布包。
