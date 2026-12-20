# Third-party notices / 第三方软件说明

The portable release redistributes unmodified runtime components for offline setup. Each component remains under its own license; the plugin's own source is separate.

| Component | Version / source | Role and license notes |
| --- | --- | --- |
| AdvancedFX HLAE | 2.193.2, https://github.com/advancedfx/advancedfx | Game camera/demo capture hooks, HLAE.exe and DLLs. Original license/notice files are kept under `runtime/hlae/` (including `LICENSES` and changelogs). HLAE is not affiliated with this plugin. |
| FFmpeg | https://ffmpeg.org / https://github.com/GyanD/codexffmpeg | Encodes frames and audio, runs ffprobe. `runtime/ffmpeg/LICENSE` and README are copied with the executables. FFmpeg license and source-availability obligations apply; see those files and the upstream project for corresponding source. |
| CPython | Python 3.12 portable distribution | Runs local demo parsing and the progress overlay. `runtime/python/LICENSE.txt` is included. Python Software Foundation License. |
| Python packages | pandas, numpy, demoparser2, polars, pyarrow, python-dateutil, tqdm, tzdata, colorama and their transitive dependencies | Installed under `runtime/pydeps` with their `.dist-info` metadata and license files; versions recorded by package metadata. Source packages are available from PyPI. |
| Watt Toolkit | Steam++/Watt Toolkit, https://github.com/BeyondDimension/SteamTools | Optional third-party client. **Not redistributed**; the installer may request installation from Microsoft Store/winget. Network acceleration is controlled by the user in that client. |
| 迅雷 Thunder | Xunlei, https://www.xunlei.com | Optional third-party download client. **Not redistributed**; the installer detects it or requests installation via winget, or the user selects its executable. |
| Valve Steam / Counter-Strike 2 | Valve Corporation | Not redistributed. The plugin automates a local HLAE+CS2 installation and opens official Steam URLs; Steam account, demo availability and anti-cheat remain governed by Valve. |

No warranty is provided by the plugin authors for third-party components. Do not remove their license files when repackaging. This file is informational, not legal advice.
