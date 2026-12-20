# 在其他电脑上用 DSH 一键安装

适用：Windows 10/11 x64、已安装可用的 DeepSeek Harness（DSH）、已通过 Steam 安装 CS2。Windows 用户名建议使用 ASCII（录制暂存路径要求纯 ASCII）。

## 给另一台电脑上的 DSH 的指令

把下面这句发给对方 DSH（把 `<链接>` 换成发布后的 GitHub **Release 附件**直链；账号提供并上传后补全）：

> 请根据我提供的发布包安装 DSH 的 HLAE 高光录制插件。先下载 `<链接>` 到工作区并校验发布页给出的 SHA-256；解压 `dsh-hlae-highlights-1.2.2-BETA-portable-win64.zip`，阅读 `README_INSTALL.md`，以 PowerShell 运行解压目录里的 `install.ps1`。脚本应自动检测并安装缺少的 Watt Toolkit、迅雷、HLAE 等环境，把插件注册到当前 DSH profile。安装完成后关闭并重新打开 DSH，确认出现“HLAE 高光录制”工作台并检查工具路径。不要修改 demo 原文件；不要替我登录 Steam/Watt Toolkit，也不要在未获我确认时上传任何文件到 GitHub。

也可在解压目录直接运行（默认自动检测；缺失的公开工具会通过 winget 安装）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

可选参数：`-ProfileDir "<DSH profile 目录>"`、`-InstallDir "<安装目录>"`、`-SkipTools`（仅装插件和随包运行库）、`-SkipRuntime`（仅装插件）。

## 发布包内容

```text
dsh-hlae-highlights-1.2.2-BETA-portable-win64.zip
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

安装后请**完全退出并重新打开 DSH**（不是仅关掉插件页），然后打开“插件 → HLAE 高光录制”。首次使用建议在“录制设置”确认 HLAE、CS2、FFmpeg、Python、解析依赖路径；新电脑留空的工具路径由插件自动探测随包运行库和常见安装目录。**默认视频存储位置都在 D 盘工作区**：成品写入 `D:\DSH\HLAE录制`，官匹归档与默认下载监听在 `D:\DSH\HLAE录制\官匹Demo`，临时帧与转码中间文件在纯 ASCII 的 `D:\DSH\dsh-hlae-work`。可用环境变量 `DSH_HLAE_WORKSPACE` 更换工作区根目录，也可在“录制设置”中分别调整路径。

## 在另一台设备验收

- 插件管理器出现“HLAE 高光录制”；“录制设置 → 高级路径”能显示自动探测结果。
- 用一小段本机 demo 生成一个击杀片段；检查 MP4 的 H.264/AAC、分辨率/FPS、UI 版本、文件名分层与 `_jobs` 报告。
- 官匹入口是**半自动**：插件能启动已授权的 Steam/Watt Toolkit、监听剪贴板中的官方 `.dem` 链接并交给迅雷、把落盘文件归档到三个分类；Steam 比赛是否可下载、登录、令牌与加速开关由用户完成，插件不绕过授权。
- 录制默认独占：显示全屏进度并尝试用 Windows `BlockInput` 阻止键鼠；非管理员权限可能无法锁住高权限窗口。普通“观看 demo”不录像、不锁定。

## 给发布者的 GitHub 步骤（账号稍后由用户提供）

1. 建一个新仓库（建议名 `dsh-hlae-highlights`，公开）。
2. 只提交 `plugin/` 源码、安装脚本、说明与 `.gitignore`；**不要把 800MB 的 `runtime/` 或便携 ZIP 提交为普通 Git 对象**。普通 GitHub 仓库单文件上限 100MB。
3. 新建 Release 标签（如 `v1.2.2-BETA`），上传 `dsh-hlae-highlights-1.2.2-BETA-portable-win64.zip` 和 `SHA256SUMS.txt` 作为 Release Assets，再把上面指令中的 `<链接>` 替换成该附件直链。
4. 需得到用户明确许可后才执行 `git push`/上传；当前交付不包含远端上传或任何 GitHub 凭据。
