# 在其他电脑上用 DSH 一键安装

适用：Windows 10/11 x64、已安装可用的 DeepSeek Harness（DSH）、已通过 Steam 安装 CS2。Windows 用户名建议使用 ASCII（录制暂存路径要求纯 ASCII）。

## 给另一台电脑上的 DSH 的指令

另一台 Windows x64 设备已经装好 DSH 后，在 **PowerShell** 中运行这一句即可。在线脚本会从本仓库的 GitHub Releases 下载 `SHA256SUMS.txt` 和便携包，校验 SHA-256 后再解压并调用随包安装器：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://github.com/Henr11111/easy-csdemo-recording/raw/refs/heads/main/install/install-online.ps1 | iex"
```

这是给另一台设备上的 **DSH 对话助手**的一句话版本：

> 请为我安装 EASY CSDEMO RECORDING BETA：在 PowerShell 运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://github.com/Henr11111/easy-csdemo-recording/raw/refs/heads/main/install/install-online.ps1 | iex"`；它会从官方 GitHub Release 下载并校验插件，安装后提醒我完全退出并重开 DSH，再打开“插件 → EASY CSDEMO RECORDING BETA”核对运行环境。不要修改 demo 原文件，也不要替我登录 Steam/Watt Toolkit 或上传任何文件。

在线脚本的默认行为是**只安装/更新插件与随包运行库**（`-SkipTools`），不会自动安装 Watt Toolkit、迅雷等外部图形客户端。HLAE、FFmpeg、便携 Python 和 demo 解析依赖均在便携包内。缺少的公开可选工具可在之后通过 winget 或对应客户端安装；需要在线脚本也尝试补装时，可保存脚本或以参数 `-IncludeOptionalTools` 调用。

在线脚本也支持参数 `-ProfileDir "<DSH profile 目录>"`、`-InstallDir "<安装目录>"`、`-SkipRuntime`、`-IncludeOptionalTools`。直接使用已下载/解压的便携包时，可在解压目录运行（原随包安装器默认自动检测并通过 winget 尝试缺少的公开工具）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

可选参数：`-ProfileDir "<DSH profile 目录>"`、`-InstallDir "<安装目录>"`、`-SkipTools`（仅装插件和随包运行库）、`-SkipRuntime`（仅装插件）。

## 发布包内容

```text
easy-csdemo-recording-1.3.0-BETA-portable-win64.zip
  install.ps1                       # 安装/更新插件，检测并补齐工具
  install.cmd                       # 双击包装（可选）
  README_INSTALL.md                 # 本说明
  SHA256SUMS.txt
  plugin/                           # 插件源码（无平台 demo、无密钥、无个人配置）
    index.js, client.js, lib/, scripts/, assets/, install/
    README.md, INSTALL_WITH_DSH.md, package.json, requirements.txt
  runtime/
    hlae/                           # HLAE 2.193.2 及 hook/DLL，含原 LICENSES
    ffmpeg/ffmpeg.exe, ffprobe.exe  # 用于编码和验证
    python/                         # 便携 Python 3.12
    pydeps/                         # pandas、demoparser2 等解析依赖
```

Watt Toolkit 和迅雷是第三方图形客户端，发布包不分发其安装程序或账号数据；安装脚本先用 `winget`/Microsoft Store 检测并安装，失败时会给出明确待办，不假装成功。HLAE、FFmpeg、Python 和 Python 包按各自许可证随包提供；本项目不是 Valve、完美世界、5E、HLAE 或迅雷的官方产品。

## 脚本实际执行的工作

1. 把 `plugin/` 复制到 `%LOCALAPPDATA%\dsh-hlae-highlights\plugin`，把 `runtime/` 复制到同级 `runtime`。
2. 查找 `%USERPROFILE%\.dsh\profiles\desktop`（或唯一/指定的 DSH profile）。先把原 `package.json` 备份为 `package.json.hlae-backup-时间`。
3. 复制插件到 profile 的 `node_modules\@local\dsh-hlae-highlights`，在 `dependencies` 写入 `file:` 本地依赖，并把 `@local/dsh-hlae-highlights` 加入 `dsh.profile.bundles`。
4. 用 `Get-AppxPackage`/已知路径检查 Watt Toolkit、迅雷；缺失时调用 `winget install`（Watt Toolkit 为 msstore `9MTCFHS560NG`，迅雷为 `Thunder.Thunder`，HLAE 为 `advancedfx.HLAE`）。HLAE、FFmpeg、Python 和解析依赖已随完整包携带，无需联网安装 Python 包。
5. 写 `install-manifest.json`，列出检测结果、安装目录与 profile 备份路径。**脚本不会修改 CS2 游戏文件或原 demo。**

安装后请**完全退出并重新打开 DSH**（不是仅关掉插件页），然后打开“插件 → EASY CSDEMO RECORDING”。首次使用建议在“录制设置”确认 HLAE、CS2、FFmpeg、Python、解析依赖路径；新电脑留空的工具路径由插件自动探测随包运行库和常见安装目录。**默认视频存储位置都在 D 盘工作区**：成品写入 `D:\DSH\HLAE录制`，官匹归档与默认下载监听在 `D:\DSH\HLAE录制\官匹Demo`，临时帧与转码中间文件在纯 ASCII 的 `D:\DSH\dsh-hlae-work`。可用环境变量 `DSH_HLAE_WORKSPACE` 更换工作区根目录，也可在“录制设置”中分别调整路径。

## 在另一台设备验收

- 插件管理器出现“EASY CSDEMO RECORDING”；“录制设置 → 高级路径”能显示自动探测结果。
- 用一小段本机 demo 生成一个击杀片段；检查 MP4 的 H.264/AAC、分辨率/FPS、UI 版本、文件名分层与 `_jobs` 报告。
- 官匹入口是**半自动**：插件能启动已授权的 Steam/Watt Toolkit、监听剪贴板中的官方 `.dem` 链接并交给迅雷、把落盘文件归档到三个分类；Steam 比赛是否可下载、登录、令牌与加速开关由用户完成，插件不绕过授权。
- 录制默认独占：显示全屏进度并尝试用 Windows `BlockInput` 阻止键鼠；非管理员权限可能无法锁住高权限窗口。普通“观看 demo”不录像、不锁定。

## GitHub 仓库与发行版

- 公开源码仓库：<https://github.com/Henr11111/easy-csdemo-recording>，`main` 分支保存源码、安装脚本、说明和 `.gitignore`，不把数百 MB 的 `runtime/` 或便携 ZIP 提交为普通 Git 对象。
- 发行页：<https://github.com/Henr11111/easy-csdemo-recording/releases>，BETA 便携包与 `SHA256SUMS.txt` 作为 Release Assets 上传；`install-online.ps1` 默认安装该页当前版本对应的固定 ZIP，并验证校验值。
- 插件工作台顶部与“录制设置 → 版本与更新”都提供 GitHub 检查更新入口。它只会打开公开的 Releases 页面，不会静默下载、覆盖正在运行的插件或重启 DSH。
