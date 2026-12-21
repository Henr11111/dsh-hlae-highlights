import Schema from '@deepseek-ai/schemastery';
import { DEFAULTS, HlaeHighlights, makeTool, snapshotSettings } from './lib/core.js';
import { API_PATH, createHostApi } from './lib/host-api.js';

export const name = 'dsh-hlae-highlights';
export const inject = ['tools'];

export const Config = Schema.object({
  outputDir: Schema.string()
    .description('成品根目录（绝对路径）。默认 D:\\DSH\\HLAE录制；会按玩家/地图/日期/demo/击杀或死亡分层，并保留 _jobs 报告。')
    .volatile().default(DEFAULTS.outputDir),
  stagingDir: Schema.string()
    .description('临时工作目录（纯 ASCII 绝对路径）。默认 D:\\DSH\\dsh-hlae-work；放复制的 demo、ZIP、TGA 帧、音频和转码中间 MP4，成功后清理该段。')
    .volatile().default(DEFAULTS.stagingDir),
  resolutionWidth: Schema.number()
    .description('CS2 录制画面宽度（像素，偶数，640–3840）。')
    .volatile().default(1280).min(640).max(3840),
  resolutionHeight: Schema.number()
    .description('CS2 录制画面高度（像素，偶数，360–2160）。')
    .volatile().default(720).min(360).max(2160),
  frameRate: Schema.number()
    .description('HLAE 镜像录制帧率（fps，10–300）。常用 60 或 120。')
    .volatile().default(60).min(10).max(300),
  showHud: Schema.boolean()
    .description('旧版开关，仅为兼容已有设置保留；请优先使用 captureUi（带 UI / 无 UI / 两者都录）。')
    .volatile().default(true),
  captureUi: Schema.union(['both', 'hud', 'clean'])
    .description('画面版本：both=同一事件分别录带 UI 和无 UI 各一条；hud=保留游戏 HUD；clean=无UI，隐藏游戏 HUD、比分、回放控制条、版本提示与击杀提示，尽量保留纯第一人称画面；不同游戏版本仍可能保留个别提示。修改后下一次录制生效。')
    .volatile().default('both'),
  trueView: Schema.boolean()
    .description('可选：用 HLAE/CS2 的 TrueView 真实第一人称视角渲染 POV。默认关闭，使用游戏默认第一人称视角。').volatile().default(false),
  trueViewLegacy: Schema.boolean()
    .description('TrueView 兼容模式。仅在开启真实第一人称但画面不正确时尝试。').volatile().default(false),
  hideTrueViewHint: Schema.boolean()
    .description('无 UI 录制时尝试隐藏 TrueView 自带的状态提示（cl_trueview_show_status 0）；是否彻底隐藏取决于本机 CS2 版本。').volatile().default(true),
  highlightEnabled: Schema.boolean()
    .description('识别并统计多杀、扫转、盲狙、穿烟等精彩操作，作为统一视频文件名中的标签展示；不另建副本文件夹。').volatile().default(true),
  autoParseDemos: Schema.boolean()
    .description('打开工作台并扫描到 demo 后自动在后台解析，直接显示玩家、地图、回合和精彩标签；大归档可在设置中关闭。').volatile().default(true),
  recordVictimView: Schema.boolean()
    .description('录制击杀片段时，额外输出被击杀者的死亡视角（无 UI / 有 UI 两条）；同一玩家自己的死亡不会重复。').volatile().default(false),
  viewmodelPreset: Schema.union(['default', 'classic'])
    .description('第一人称持枪视角：default 为游戏默认，classic 为经典右手视角。仅用于本插件隔离的录制配置，不改全局游戏设置。').volatile().default('default'),
  fullscreenProgress: Schema.boolean()
    .description('录制期间显示全屏进度与提示。关闭后进度仍可在工作台和任务日志查看。')
    .volatile().default(true),
  lockInput: Schema.boolean()
    .description('配合全屏进度使用 Windows BlockInput 阻止本机键鼠输入；完成、取消或异常时恢复。如要操作其他程序请关闭本项。')
    .volatile().default(true),
  sprayTransferWindowSec: Schema.number()
    .description('扫射转移判定：连续击杀的最大间隔秒数（双方均为步枪或冲锋枪等连发武器）。').volatile().default(1.5).min(0.2).max(10),
  demoPlatform: Schema.union(['auto', 'perfect', 'fivee', 'official'])
    .description('平台 demo 来源：auto 查找完美世界、5E 与官匹目录；perfect 只查完美世界；fivee 只查 5E 及相邻缓存；official 只查本插件的官匹目录。')
    .volatile().default('perfect'),
  perfectDemoDir: Schema.string()
    .description('完美世界 demo 目录（默认 %APPDATA%\\Wmpvp\\demo）；可包含下载的 ZIP 和/或解包后的 .dem。')
    .volatile().default(''),
  fiveeDemoDir: Schema.string()
    .description('5E 平台 demo 根目录或下载目录（默认 D:\\5e）；同时查找相邻的 5EDemocache\\demo 缓存。')
    .volatile().default('D:\\5e'),
  officialRootDir: Schema.string()
    .description('官匹（Valve/Steam）下载 demo 的整理根目录；默认 D:\\DSH\\HLAE录制\\官匹Demo，子目录分为优先模式、全优先竞技、非优先混战。')
    .volatile().default(DEFAULTS.officialRootDir),
  officialDownloadDir: Schema.string()
    .description('迅雷或浏览器下载官匹 demo 的目录（绝对路径）；默认与官匹根目录相同，即 D:\\DSH\\HLAE录制\\官匹Demo。下载完成后归档到分类目录。')
    .volatile().default(DEFAULTS.officialDownloadDir),
  officialCategory: Schema.union(['priority', 'competitive', 'unranked'])
    .description('官匹 demo 分类：priority=优先模式，competitive=全优先竞技，unranked=非优先混战。')
    .volatile().default('priority'),
  thunderPath: Schema.string()
    .description('迅雷程序绝对路径；仅用于将剪贴板中新复制的 Valve/Steam 官方 demo 下载链接交给迅雷。')
    .volatile().default(''),
  killBeforeSec: Schema.number()
    .description('击杀片段：击杀发生前保留的秒数。').volatile().default(3).min(0).max(60),
  killAfterSec: Schema.number()
    .description('击杀片段：击杀发生后保留的秒数。').volatile().default(1.5).min(0).max(60),
  deathBeforeSec: Schema.number()
    .description('死亡片段：死亡发生前保留的秒数。').volatile().default(3).min(0).max(60),
  deathAfterSec: Schema.number()
    .description('死亡片段：死亡发生后保留的秒数。').volatile().default(2).min(0).max(60),
  tickRate: Schema.number()
    .description('demo 的 tickrate（默认 64；CS2 竞技 demo 通常为 64）。用于秒数换算 tick。')
    .volatile().default(64).min(32).max(256),
  hlaePath: Schema.string()
    .description('HLAE.exe 的绝对路径；留空自动探测便携运行库或本机安装，同目录 x64 子目录需有 AfxHookSource2.dll。')
    .volatile().default(''),
  cs2Path: Schema.string()
    .description('CS2 cs2.exe 的绝对路径；留空自动探测 Steam 常见安装位置。')
    .volatile().default(''),
  ffmpegPath: Schema.string()
    .description('带 libx264 的 ffmpeg.exe 绝对路径；留空自动探测便携运行库或本机安装，用于编码 H.264/AAC MP4。')
    .volatile().default(''),
  pythonPath: Schema.string()
    .description('用于运行控制桥接、进度浮层和 demo 解析的 Python 3 绝对路径；留空自动探测便携运行库。')
    .volatile().default(''),
  parserDepsDir: Schema.string()
    .description('已有 demoparser2、pandas 依赖的目录（绝对路径）；留空自动探测便携运行库，手工安装时可在其下安装 requirements.txt 的包。')
    .volatile().default(''),
});

export function apply(ctx, config) {
  const engine = new HlaeHighlights(config);
  let active = true;
  let disposers = [];
  let apiDisposer = null;
  let toolsRegistered = false;
  const make = (toolName, description, properties, required, handler) =>
    makeTool(toolName, description, properties, required, async (args, exec) => {
      if (!active) return { text: '插件已停用。', ok: false };
      try { return await handler(args, exec); }
      catch (error) { return { text: `${toolName} 出错：${error?.stack || error?.message || error}`, ok: false }; }
    });
  const definitions = [
    make('hlae_inspect_demos',
      '解析 CS2 .dem、目录或 5E .zip 内的 demo，返回地图、时长、回合、比分、日期、玩家昵称、SteamID64、击杀/死亡次数以及多杀、扫转、盲狙、致盲、穿墙、穿烟、超远击杀、极限拆包等精彩标签。只读文件，不启动游戏。录制前先解析以确认 players 的精确昵称或 SteamID64。',
      {
        paths: { type: 'array', items: { type: 'string' }, description: '一个或多个 .dem 文件路径，或包含 demo 的目录（递归扫描 .dem）。' },
        path: { type: 'string', description: '单个 demo 或目录路径（与 paths 二选一，paths 优先）。' },
      },
      [], (args) => engine.toolInspect(args)),
    make('hlae_record_highlights',
      '启动一次本任务专属的 HLAE 与 CS2 会话，自动录制指定玩家的击杀/死亡 POV，可选附带受害者视角；按事件前后秒数采集帧，用 ffmpeg 压成 H.264/AAC MP4。默认使用游戏默认第一人称视角，可按需开启 TrueView。产物按 SteamID64 / 平台 / 地图日期 / 回合归档，精彩标签统一写在视频文件名前，不另建副本。单段失败会重试并继续余下片段，整场复用同一会话。立即返回后台 jobId，用 hlae_recording_status 查询动态 ETA。分辨率、帧率、画面版本、持枪视角、全屏进度与键鼠锁在“EASY CSDEMO RECORDING”工作台配置。普通录制会独占CS2；如需无干扰操作其他程序，请用工作台“观看 demo”，该模式不录像。请先关闭已有CS2/HLAE；同一时刻只运行一个任务。',
      {
        players: { type: 'array', items: { type: 'string' }, description: '要录制的玩家：SteamID64 或精确昵称（可混合、可多个）。必填。' },
        demoPaths: { type: 'array', items: { type: 'string' }, description: '要录制的 .dem/.zip 文件或目录；省略则处理本会话已用 hlae_inspect_demos 扫描过的 demo。' },
        demoPath: { type: 'string', description: '单个 demo 路径（demoPaths 的别名）。' },
        events: { type: 'array', items: { type: 'string', enum: ['kill', 'death'] }, description: '录制事件类型：kill=该玩家作为击杀者（击杀 POV），death=该玩家作为受害者（死亡 POV）。默认两者都录。' },
        maxClips: { type: 'integer', minimum: 1, maximum: 500, description: '最多录制多少个片段（可选）。建议第一次用 1 做验证。' },
      },
      ['players'], (args, exec) => engine.toolRecord(args, exec)),
    make('hlae_recording_status',
      '查询 HLAE 自动录制任务的状态、百分比、阶段说明、每段的POV/UI版本/精彩标签/时长/大小/输出路径和失败原因。省略 jobId 即查询当前/最近任务。请等待后台任务完成后查询；不要重复启动同一批片段。',
      { jobId: { type: 'string', description: 'hlae_record_highlights 返回的任务 ID；可省略。' } },
      [], (args) => engine.toolStatus(args)),
    make('hlae_cancel_recording',
      '取消当前或指定 HLAE 自动录制后台任务，停止本任务启动的 HLAE/CS2，保留此前已经完成并写入输出目录的片段。',
      { jobId: { type: 'string', description: '要取消的 jobId；省略则取消当前/最近仍在运行的任务。' } },
      [], (args) => engine.toolCancel(args)),
    make('hlae_official_demo',
      '官匹（Valve/Steam）demo 的下载区助手，不会绕过登录或自动下载受保护的比赛；仅监视手工复制到剪贴板的新官方 demo 链接并交给已配置的迅雷，同时整理该目录中新出现的 .dem、.zip 或 .bz2 文件。action=status/open/start/finish/cancel。需要录制请用 hlae_record_highlights 或工作台。',
      {
        action: { type: 'string', enum: ['status', 'open', 'start', 'finish', 'cancel'], description: '查看状态、打开下载区、启动监视/整理、结束并关闭本次启动的下载工具、取消。' },
        category: { type: 'string', enum: ['priority', 'competitive', 'unranked'], description: 'start 时选择分类，省略则用设置中的 officialCategory。' },
        openTools: { type: 'boolean', description: 'start 时是否打开 Steam 官方统计和 Watt Toolkit；默认 true。' },
        steam: { type: 'boolean', description: 'start 时是否打开 Steam 官方统计入口（默认 true）。' },
        watt: { type: 'boolean', description: 'start 时是否打开 Watt Toolkit 加速入口（默认 true）。' },
      },
      [], (args) => engine.toolOfficial(args)),
  ];
  const register = () => {
    if (!active) return;
    const tools = ctx.get('tools');
    if (!tools || typeof tools.register !== 'function' || toolsRegistered) return;
    toolsRegistered = true;
    for (const definition of definitions) {
      try { disposers.push(tools.register(definition)); }
      catch (error) { console.error(`[dsh-hlae-highlights] 注册工具 ${definition.name} 失败`, error); }
    }
  };
  ctx.inject(['tools'], () => { register(); });
  ctx.inject(['webServer', 'configEditor'], () => {
    if (!active) return;
    try {
      const webServer = ctx.get('webServer');
      if (!webServer || typeof webServer.register !== 'function') return;
      const saveSettings = async (patch) => {
        const editor = ctx.get('configEditor');
        if (!editor || typeof editor.edit !== 'function') throw new Error('DSH 设置服务尚不可用，请稍后重试');
        const all = typeof editor.entries === 'function' ? editor.entries() : [];
        const entry = Array.from(all || []).find((e) => e?.options?.name === '@local/dsh-hlae-highlights' || e?.options?.name === name);
        if (!entry) throw new Error('在 DSH 配置中找不到已安装的 dsh-hlae-highlights 插件，无法保存设置');
        await editor.edit(entry, (current) => {
          const next = { ...(current || {}), ...patch };
          const normalized = snapshotSettings(next);
          for (const key of Object.keys(DEFAULTS)) if (normalized[key] === undefined) delete normalized[key];
          return normalized;
        });
      };
      apiDisposer = webServer.register({ kind: 'exact', path: API_PATH, handler: createHostApi(engine, saveSettings), auth: 'required' });
    } catch (error) {
      console.error('[dsh-hlae-highlights] 注册工作台接口失败', error);
    }
  });
  ctx.on('dispose', () => {
    active = false;
    engine.dispose();
    for (const dispose of disposers.splice(0)) { try { if (typeof dispose === 'function') dispose(); } catch {} }
    try { if (typeof apiDisposer === 'function') apiDisposer(); } catch {}
  });
}
