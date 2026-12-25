import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { OfficialAcquisition } from './official.js';
import { archiveRelativeDir, archiveClipFileName, compactTag, computeEta, KIND_LABELS, summarizeTags } from './presentation.js';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
export const PLUGIN_DIR = path.resolve(LIB_DIR, '..');
export const VERSION = '1.3.3-BETA';
const BRIDGE = path.join(PLUGIN_DIR, 'scripts', 'game_bridge.py');
const INSPECT = path.join(PLUGIN_DIR, 'scripts', 'inspect_demo.py');
const ZIP_TOOL = path.join(PLUGIN_DIR, 'scripts', 'zip_demo.py');
const OVERLAY = path.join(PLUGIN_DIR, 'scripts', 'record_overlay.py');
const SESSION_AUDIO = path.join(PLUGIN_DIR, 'scripts', 'session_audio.py');
const TEMPLATE = path.join(PLUGIN_DIR, 'assets', 'mmcfg-template');
// Small runtime files (isolated CS2 config, copied demo) live in a short ASCII path.
// The small isolated game config can live under the system Temp directory. TGA frame
// sequences are staged in the separate short ASCII stagingDir (see snapshotSettings).
const RUNTIME_ROOT = path.join(os.tmpdir(), 'dshhlae');
// Keep every user-visible recording, HLAE frame sequence, intermediate MP4 and
// official-demo archive in the D-drive workspace. DSH_HLAE_WORKSPACE can relocate
// all of them together without editing each setting.
const WORKSPACE_ROOT = path.resolve(process.env.DSH_HLAE_WORKSPACE || 'D:/DSH');
const WORKSPACE_OUTPUT_DIR = path.join(WORKSPACE_ROOT, 'HLAE录制');
const WORKSPACE_STAGING_DIR = path.join(WORKSPACE_ROOT, 'dsh-hlae-work');
const WORKSPACE_OFFICIAL_DIR = path.join(WORKSPACE_OUTPUT_DIR, '官匹Demo');

export const DEFAULTS = {
  resolutionWidth: 1280,
  resolutionHeight: 720,
  frameRate: 60,
  showHud: true,
  // V2: 'both' records two files per event (HUD and clean); 'hud'/'clean' records one.
  captureUi: undefined,
  trueView: false,
  trueViewLegacy: false,
  hideTrueViewHint: true,
  highlightEnabled: true,
  // 1.3: parse every demo up front so players/highlights are available when
  // the checkbox is ticked. Kept configurable for very large archives.
  autoParseDemos: true,
  // Optional extra POVs of the victim of each selected kill. Default keeps the
  // familiar kill/death pair and never duplicates a target's own death clip.
  recordVictimView: false,
  // CS2 viewmodel_presetpos: 1 = desktop default, 3 = classic.
  viewmodelPreset: 'default',
  // Retained for backward compatibility; highlights are now tags on one file.
  sprayTransferWindowSec: 1.5,
  demoPlatform: 'perfect',
  // Empty string means "auto-detect". Only non-empty, existing values override
  // the portable runtime/platform directories in snapshotSettings().
  perfectDemoDir: '',
  fiveeDemoDir: 'D:/5e',
  officialRootDir: WORKSPACE_OFFICIAL_DIR,
  officialDownloadDir: WORKSPACE_OFFICIAL_DIR,
  officialCategory: 'priority',
  thunderPath: '',
  // Foreground protection while recording. Console input uses PostMessage and is
  // unaffected by Windows BlockInput; if the account cannot elevate, the overlay
  // reports that honestly instead of pretending input was blocked.
  fullscreenProgress: true,
  lockInput: true,
  killBeforeSec: 3,
  killAfterSec: 1.5,
  deathBeforeSec: 3,
  deathAfterSec: 2,
  tickRate: 64,
  outputDir: WORKSPACE_OUTPUT_DIR,
  stagingDir: WORKSPACE_STAGING_DIR,
  hlaePath: '',
  cs2Path: 'C:/Program Files (x86)/Steam/steamapps/common/Counter-Strike Global Offensive/game/bin/win64/cs2.exe',
  ffmpegPath: '',
  pythonPath: '',
  parserDepsDir: '',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nowIso = () => new Date().toISOString();

function readSetting(config, key) {
  let value = config?.[key];
  // DSH reactive/volatile config fields can be exposed as getter cells.
  if (value && typeof value === 'object' && typeof value.get === 'function') {
    value = value.get();
  }
  return value === undefined || value === null ? DEFAULTS[key] : value;
}

export function snapshotSettings(config) {
  const raw = Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, readSetting(config, key)]));
  const bool = (v, fallback = true) => v === undefined || v === null ? fallback : !(v === false || v === 'false' || v === 0 || v === '0');
  const captureUi = raw.captureUi || (raw.showHud === false || raw.showHud === 'false' ? 'clean' : 'both');
  // Release packages carry portable runtimes beside the installed plugin. Prefer an
  // explicitly configured existing path, then the portable runtimes, then auto-detected
  // system installs. Empty values in a fresh profile mean "auto", not the DSH cwd.
  const portableRoots = [
    process.env.DSH_HLAE_RUNTIME,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'dsh-hlae-highlights', 'runtime') : '',
    path.join(PLUGIN_DIR, 'runtime'), path.join(PLUGIN_DIR, '..', 'runtime'),
  ].filter(Boolean).map((p) => path.resolve(p));
  const runtimeCandidate = (key, ...rel) => {
    const set = portableRoots.map((r) => path.join(r, ...rel));
    const rawValue = String(raw[key] || '').trim();
    if (rawValue && fs.existsSync(rawValue)) return path.resolve(rawValue);
    return set.find((p) => fs.existsSync(p)) || (rawValue ? path.resolve(rawValue) : set[0]);
  };
  const localProgram = (parts) => (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', ...parts) : '');
  const thunderCandidates = [
    raw.thunderPath, DEFAULTS.thunderPath,
    'C:/Program Files/Thunder/Program/Thunder.exe', 'C:/Program Files (x86)/Thunder/Program/Thunder.exe',
    localProgram(['Thunder', 'Program', 'Thunder.exe']), 'D:/Program Files/Thunder/Program/Thunder.exe',
  ].filter(Boolean).map((p) => path.resolve(String(p)));
  const steamCandidates = [
    raw.cs2Path, DEFAULTS.cs2Path,
    process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Steam', 'steamapps', 'common', 'Counter-Strike Global Offensive', 'game', 'bin', 'win64', 'cs2.exe') : '',
    'C:/Program Files (x86)/Steam/steamapps/common/Counter-Strike Global Offensive/game/bin/win64/cs2.exe',
    'D:/steam/steamapps/common/Counter-Strike Global Offensive/game/bin/win64/cs2.exe',
    'D:/SteamLibrary/steamapps/common/Counter-Strike Global Offensive/game/bin/win64/cs2.exe',
    'C:/Program Files/Steam/steamapps/common/Counter-Strike Global Offensive/game/bin/win64/cs2.exe',
  ].filter(Boolean).map(String);
  const preferredOrRaw = (key, candidates, fallback) => {
    const rawValue = String(raw[key] || '').trim();
    if (rawValue && fs.existsSync(rawValue)) return path.resolve(rawValue);
    return candidates.find((p) => p && fs.existsSync(p)) || (rawValue ? path.resolve(rawValue) : path.resolve(fallback));
  };
  const s = {
    ...raw,
    resolutionWidth: Number(raw.resolutionWidth),
    resolutionHeight: Number(raw.resolutionHeight),
    frameRate: Number(raw.frameRate),
    tickRate: Number(raw.tickRate),
    showHud: raw.showHud !== false && raw.showHud !== 'false',
    captureUi,
    trueView: bool(raw.trueView),
    trueViewLegacy: bool(raw.trueViewLegacy, false),
    hideTrueViewHint: bool(raw.hideTrueViewHint),
    highlightEnabled: bool(raw.highlightEnabled),
    autoParseDemos: bool(raw.autoParseDemos),
    recordVictimView: bool(raw.recordVictimView, false),
    viewmodelPreset: String(raw.viewmodelPreset || 'default'),
    fullscreenProgress: bool(raw.fullscreenProgress),
    lockInput: bool(raw.lockInput),
    sprayTransferWindowSec: Number(raw.sprayTransferWindowSec),
    demoPlatform: String(raw.demoPlatform || 'perfect'),
    // An empty saved override means "use the platform default", not the DSH
    // process working directory. Existing profiles can contain this empty value.
    perfectDemoDir: path.resolve(String(raw.perfectDemoDir || '').trim()
      || DEFAULTS.perfectDemoDir || path.join(os.homedir(), 'AppData', 'Roaming', 'Wmpvp', 'demo')),
    fiveeDemoDir: path.resolve(String(raw.fiveeDemoDir || '').trim() || DEFAULTS.fiveeDemoDir || 'D:\\\\5e'),
    officialRootDir: path.resolve(String(raw.officialRootDir || '').trim() || DEFAULTS.officialRootDir),
    officialDownloadDir: path.resolve(String(raw.officialDownloadDir || '').trim() || DEFAULTS.officialDownloadDir),
    officialCategory: String(raw.officialCategory || 'priority'),
    thunderPath: preferredOrRaw('thunderPath', thunderCandidates, 'C:/Program Files/Thunder/Program/Thunder.exe'),
    killBeforeSec: Number(raw.killBeforeSec),
    killAfterSec: Number(raw.killAfterSec),
    deathBeforeSec: Number(raw.deathBeforeSec),
    deathAfterSec: Number(raw.deathAfterSec),
    outputDir: path.resolve(String(raw.outputDir || '').trim() || DEFAULTS.outputDir),
    stagingDir: path.resolve(String(raw.stagingDir || '').trim() || DEFAULTS.stagingDir),
    hlaePath: runtimeCandidate('hlaePath', 'hlae', 'HLAE.exe'),
    cs2Path: preferredOrRaw('cs2Path', steamCandidates, DEFAULTS.cs2Path),
    ffmpegPath: runtimeCandidate('ffmpegPath', 'ffmpeg', 'ffmpeg.exe'),
    pythonPath: runtimeCandidate('pythonPath', 'python', 'python.exe'),
    parserDepsDir: runtimeCandidate('parserDepsDir', 'pydeps'),
  };
  // Keep the temporary demo copy, frame sequence and intermediate MP4 ASCII to avoid
  // command-line/codepage and path-length compatibility risks in game and HLAE file APIs.
  if (/[^\x20-\x7e]/.test(s.stagingDir)) throw new Error('stagingDir 必须是纯 ASCII 的绝对路径（不能包含中文等非 ASCII 字符）');
  if (s.stagingDir.length > 120) throw new Error('stagingDir 路径过长，请改为较短的 ASCII 绝对路径');
  const isInt = (v, min, max, name) => {
    if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${name} 必须是 ${min}–${max} 的整数`);
  };
  isInt(s.resolutionWidth, 320, 7680, 'resolutionWidth');
  isInt(s.resolutionHeight, 240, 4320, 'resolutionHeight');
  if (s.resolutionWidth % 2 || s.resolutionHeight % 2) throw new Error('分辨率宽高必须是偶数（H.264 编码要求）');
  isInt(s.frameRate, 10, 300, 'frameRate');
  isInt(s.tickRate, 32, 256, 'tickRate');
  if (!['both', 'hud', 'clean'].includes(s.captureUi)) throw new Error('captureUi 只能是 both（有/无UI都录）、hud（有UI）或 clean（无UI）');
  if (!['auto', 'perfect', 'fivee', 'official'].includes(s.demoPlatform)) throw new Error('demoPlatform 只能是 auto、perfect、fivee 或 official');
  if (!['priority', 'competitive', 'unranked'].includes(s.officialCategory)) throw new Error('officialCategory 只能是 priority、competitive 或 unranked');
  if (!['default', 'classic'].includes(s.viewmodelPreset)) throw new Error('viewmodelPreset 只能是 default 或 classic');
  if (!Number.isFinite(s.sprayTransferWindowSec) || s.sprayTransferWindowSec < 0.2 || s.sprayTransferWindowSec > 10) {
    throw new Error('sprayTransferWindowSec 必须在 0.2–10 秒之间');
  }
  for (const k of ['killBeforeSec', 'killAfterSec', 'deathBeforeSec', 'deathAfterSec']) {
    if (!Number.isFinite(s[k]) || s[k] < 0 || s[k] > 60) throw new Error(`${k} 必须在 0–60 秒之间`);
  }
  if (s.killAfterSec + s.killBeforeSec < 0.1 || s.deathAfterSec + s.deathBeforeSec < 0.1) {
    throw new Error('片段前后时长不能都为 0');
  }
  return s;
}

function safeName(value, fallback = '未命名') {
  let text = String(value ?? '').normalize('NFC')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ').replace(/[. ]+$/g, '').trim();
  if (!text) text = fallback;
  // Leave room for the event suffix and Windows MAX_PATH.
  return Array.from(text).slice(0, 80).join('');
}

function localDateFromMs(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function localDateTimeFromMs(ms) {
  const d = new Date(Number(ms) || Date.now());
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fileExists(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

function outputDiskInfo(outputDir) {
  let cursor = path.resolve(outputDir || '.');
  while (!fs.existsSync(cursor) && path.dirname(cursor) !== cursor) cursor = path.dirname(cursor);
  try {
    const st = fs.statfsSync(cursor);
    const freeBytes = Number(st.bavail) * Number(st.bsize);
    return { freeBytes, low: freeBytes < 15 * 1024 ** 3 };
  } catch { return { freeBytes: null, low: false }; }
}

function requireFile(p, label) {
  if (!fileExists(p)) throw new Error(`${label}不存在：${p}`);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// A platform archive is selected by its archive path + entry, never by an arbitrary
// extraction path supplied by the browser. NUL cannot occur in a Windows file name.
const ZIP_PREFIX = 'zip:';
const zipRef = (zipPath, entry) => `${ZIP_PREFIX}${path.resolve(zipPath)}\0${entry}`;
function parseZipRef(ref) {
  if (typeof ref !== 'string' || !ref.startsWith(ZIP_PREFIX)) return null;
  const text = ref.slice(ZIP_PREFIX.length);
  const at = text.indexOf('\0');
  if (at < 1 || at === text.length - 1) throw new Error('无效的 ZIP demo 引用');
  return { zipPath: text.slice(0, at), entry: text.slice(at + 1) };
}

const SPRAY_WEAPONS = new Set([
  'ak47', 'm4a1', 'm4a1_silencer', 'm4a4', 'galilar', 'famas', 'aug', 'sg556', 'sg553',
  'mac10', 'mp7', 'mp9', 'mp5sd', 'ump45', 'p90', 'bizon', 'negev', 'm249',
]);
function isSprayWeapon(weapon) {
  return SPRAY_WEAPONS.has(String(weapon || '').replace(/^weapon_/, '').toLowerCase());
}

function copyDirectory(source, target) {
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) copyDirectory(from, to);
    else fs.copyFileSync(from, to);
  }
}

function unlinkQuiet(p) {
  try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch {}
}

class Cancelled extends Error {}

export class HlaeHighlights {
  constructor(config) {
    this.config = config;
    this.jobs = new Map();
    this.scans = new Map();
    this.activeJobId = null;
    this.disposed = false;
    this.official = new OfficialAcquisition(this);
  }

  settingsSnapshot() { return snapshotSettings(this.config); }

  log(job, message) {
    const line = `[${nowIso()}] ${message}\n`;
    if (job) {
      job.logs.push(line.trimEnd());
      if (job.logs.length > 400) job.logs.splice(0, job.logs.length - 400);
      try {
        fs.mkdirSync(path.dirname(job.logFile), { recursive: true });
        fs.appendFileSync(job.logFile, line, 'utf8');
      } catch {}
    }
  }

  pythonFor(s) {
    requireFile(s.pythonPath, 'Python 解释器');
    return s.pythonPath;
  }

  bridge(job, argv, timeout = 15000) {
    const s = job.settings;
    const r = spawnSync(this.pythonFor(s), [BRIDGE, ...argv], {
      encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024,
    });
    if (r.error) throw new Error(`HLAE/CS2 控制桥接失败：${r.error.message}`);
    if (r.status !== 0) throw new Error(`HLAE/CS2 控制桥接失败（退出码 ${r.status}）：${String(r.stderr || r.stdout || '').trim().slice(0, 500)}`);
    return String(r.stdout || '').trim();
  }

  cs2Windows(job) {
    try {
      const out = this.bridge(job, ['find']);
      const parsed = JSON.parse(out);
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }

  send(job, command) {
    if (job.cancelRequested) throw new Cancelled('任务已取消');
    this.log(job, `console > ${command}`);
    this.bridge(job, ['send', String(command)], 20000);
  }

  toggle(job) {
    if (job.cancelRequested) throw new Cancelled('任务已取消');
    this.bridge(job, ['toggle'], 12000);
    job.consoleOpen = !job.consoleOpen;
    this.log(job, `console toggled (${job.consoleOpen ? 'open' : 'closed'})`);
  }

  async delay(job, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (job.cancelRequested) throw new Cancelled('任务已取消');
      await sleep(Math.min(200, Math.max(1, end - Date.now())));
    }
  }

  audioJournal(job, pid = job.pid) {
    if (!job.dir || !job.id || !pid) return '';
    return path.join(job.dir, 'audio', `${job.id}-${pid}.json`);
  }

  sessionAudio(job, action, journalPath) {
    if (!job.pid) return { ok: false, error: '暂无 CS2 PID' };
    if (!journalPath) return { ok: false, error: '缺少音频事务记录路径' };
    const argv = [SESSION_AUDIO, action, '--pid', String(job.pid), '--journal', journalPath];
    if (action === 'mute') {
      argv.push('--job-id', String(job.id), '--owner-pid', String(process.pid));
      if (job.launcherPid) argv.push('--launcher-pid', String(job.launcherPid));
    } else if (action === 'restore') {
      argv.push('--retries', '8', '--interval', '0.25');
    }
    const out = spawnSync(job.settings.pythonPath, argv, {
      encoding: 'utf8', windowsHide: true, timeout: action === 'restore' ? 20000 : 12000,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    try { return JSON.parse(String(out.stdout || '').trim().split('\n').at(-1)); }
    catch { return { ok: false, error: String(out.stderr || out.stdout || out.error?.message || '静音辅助脚本无响应').trim().slice(-500) }; }
  }

  startAudioGuard(job, journalPath) {
    if (!journalPath || !fileExists(journalPath)) return;
    try {
      const guard = spawn(this.pythonFor(job.settings), [SESSION_AUDIO, 'guard', '--journal', journalPath, '--parent-pid', String(process.pid), '--interval', '0.5', '--timeout', '604800'], {
        windowsHide: true, detached: true, stdio: 'ignore',
      });
      guard.on('error', () => {});
      guard.unref();
      job.audioGuardPid = guard.pid ?? null;
    } catch (e) { this.log(job, `audio guard warning: ${e.message}`); }
  }

  muteListener(job) {
    if (job.audioMuted && job.audioMutedPid === job.pid) return true;
    // A recovery relaunch creates a new CS2 PID. Settle the old journal first
    // (normally its sessions are already gone), then capture fresh state.
    if (job.audioMuted && job.audioMutedPid !== job.pid) {
      this.restoreListener(job);
      job.audioPendingMute = false;
    }
    if (!job.pid) return false;
    const journalPath = this.audioJournal(job, job.pid);
    if (!journalPath) return false;
    fs.mkdirSync(path.dirname(journalPath), { recursive: true });
    const result = this.sessionAudio(job, 'mute', journalPath);
    if (result.ok && result.count > 0) {
      job.audioMuted = true;
      job.audioMutedPid = job.pid;
      job.audioJournal = journalPath;
      job.audioMutedOriginal = result.original || [];
      job.audioPendingMute = false;
      job.audioMutedNoticeLogged = true;
      this.startAudioGuard(job, journalPath);
      this.log(job, `已仅静音本机 CS2 的 ${result.count} 个音频会话，HLAE 采集音轨不受影响；任务结束将逐会话恢复原状态`);
      return true;
    }
    if (result.ok && result.matched > 0) {
      // Every matching session was already muted by the user. There is nothing
      // for this task to change or restore, and no journal was created.
      job.audioPendingMute = false;
      if (!job.audioMutedNoticeLogged) this.log(job, '本机 CS2 音频会话原本已静音，保持原状态');
      job.audioMutedNoticeLogged = true;
      return true;
    }
    job.audioPendingMute = true;
    if (!job.audioMuteWarning) job.audioMuteWarning = result.ok ? '本机暂未发现 CS2 音频会话' : result.error;
    if (!job.audioMuteWarned) {
      job.warnings.push(`本机听感静音暂未生效：${job.audioMuteWarning}`);
      job.audioMuteWarned = true;
    }
    return false;
  }

  restoreListener(job) {
    if (!job.audioMuted || !job.audioJournal) return true;
    let result;
    try { result = this.sessionAudio(job, 'restore', job.audioJournal); }
    catch (e) { result = { ok: false, error: e.message }; }
    if (result.ok) {
      this.log(job, `已按会话 ID 恢复录制前的音频静音状态（恢复 ${result.restored || 0} 个，保留原本静音 ${result.preserved || 0} 个）`);
      job.audioMuted = false;
      job.audioMutedPid = null;
      job.audioJournal = null;
      job.audioMutedOriginal = [];
      job.audioPendingMute = false;
    } else {
      job.warnings.push(`恢复音频静音状态时提示：${result.error || '未知错误'}`);
      this.log(job, `session restore warning: ${result.error || 'unknown'}`);
    }
    job.audioPendingMute = false;
    return Boolean(result.ok);
  }

  runCapture(exe, args, timeout = 600000) {
    return new Promise((resolve) => {
      let stdout = '', stderr = '', settled = false;
      const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const timer = setTimeout(() => { if (!settled) { settled = true; try { child.kill(); } catch {} resolve({ status: null, error: new Error('process timeout'), stdout, stderr }); } }, timeout);
      child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
      child.stdout.on('data', (d) => { stdout = (stdout + d).slice(-2 * 1024 * 1024); });
      child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-2 * 1024 * 1024); });
      child.on('error', (e) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ status: null, error: e, stdout, stderr }); });
      child.on('close', (code) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ status: code, stdout, stderr }); });
    });
  }

  zipEntries(zipPath, settings = snapshotSettings(this.config)) {
    requireFile(ZIP_TOOL, 'ZIP 解包脚本');
    const r = spawnSync(this.pythonFor(settings), [ZIP_TOOL, 'list', zipPath], {
      encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    if (r.error) throw new Error(`ZIP 列表读取失败：${r.error.message}`);
    if (r.status !== 0) throw new Error(`ZIP 列表读取失败（${path.basename(zipPath)}）：${String(r.stderr || r.stdout || '').trim().slice(-500)}`);
    try {
      const entries = JSON.parse(r.stdout);
      if (!Array.isArray(entries)) throw new Error('not an array');
      return entries.filter((e) => e && typeof e.name === 'string').map((e) => ({
        ...e, ref: zipRef(zipPath, e.name),
      }));
    } catch { throw new Error(`ZIP 列表读取失败（${path.basename(zipPath)}）：清单格式无效`); }
  }

  resolveInputs(inputPaths) {
    if (!Array.isArray(inputPaths) || inputPaths.length === 0) throw new Error('请至少提供一个 .dem/.zip 文件或包含 demo 的目录');
    const files = [];
    const missing = [];
    const addZip = (zipPath) => {
      let entries = [];
      try { entries = this.zipEntries(zipPath); }
      catch (e) { missing.push(`${zipPath}（${e.message}）`); return; }
      if (!entries.length) missing.push(`${zipPath}（ZIP 内没有 .dem 文件）`);
      for (const e of entries) files.push(e.ref);
    };
    const visit = (p) => {
      if (typeof p === 'string' && p.startsWith(ZIP_PREFIX)) { files.push(p); return; }
      const abs = path.resolve(String(p));
      if (!fs.existsSync(abs)) { missing.push(abs); return; }
      const st = fs.statSync(abs);
      if (st.isDirectory()) {
        for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
          const child = path.join(abs, ent.name);
          if (ent.isDirectory()) visit(child);
          else if (ent.isFile() && ent.name.toLowerCase().endsWith('.dem')) files.push(path.resolve(child));
          else if (ent.isFile() && ent.name.toLowerCase().endsWith('.zip')) addZip(path.resolve(child));
        }
      } else if (st.isFile()) {
        if (abs.toLowerCase().endsWith('.zip')) addZip(abs); else files.push(abs);
      } else missing.push(abs);
    };
    for (const p of inputPaths) visit(p);
    if (missing.length) throw new Error(`路径不存在或不是可读取的 demo/ZIP：${missing.join('；')}`);
    const unique = [...new Set(files)];
    if (!unique.length) throw new Error('指定目录中没有找到 .dem 文件或含 .dem 的 .zip');
    return unique;
  }

  materializeArchive(zipPath, entryName, entrySize, settings) {
    const ref = zipRef(zipPath, entryName);
    const target = path.join(settings.stagingDir, '_archives', `${sha256(ref).slice(0, 24)}.dem`);
    if (fileExists(target) && (!entrySize || fs.statSync(target).size === entrySize)) return target;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const r = spawnSync(this.pythonFor(settings), [ZIP_TOOL, 'extract', zipPath, entryName, target], {
      encoding: 'utf8', windowsHide: true, timeout: 240000, maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    if (r.error) throw new Error(`ZIP demo 解包失败：${r.error.message}`);
    if (r.status !== 0 || !fileExists(target)) {
      throw new Error(`ZIP demo 解包失败（${path.basename(zipPath)} › ${entryName}）：${String(r.stderr || r.stdout || '').trim().slice(-700)}`);
    }
    return target;
  }

  inspectFile(ref) {
    const archive = parseZipRef(ref);
    const config = snapshotSettings(this.config);
    let stat, fileName, fileSize, mtimeMs, entrySize, extractedPath;
    if (archive) {
      stat = fs.statSync(archive.zipPath);
      const entry = this.zipEntries(archive.zipPath, config).find((e) => e.name === archive.entry);
      if (!entry) throw new Error(`ZIP 中找不到 demo 条目：${archive.entry}`);
      fileName = path.basename(archive.entry);
      entrySize = entry.size;
      fileSize = entry.size;
      mtimeMs = stat.mtimeMs;
    } else {
      stat = fs.statSync(ref);
      fileName = path.basename(ref);
      fileSize = stat.size;
      mtimeMs = stat.mtimeMs;
    }
    const key = sha256(`${ref}\0${stat.size}\0${stat.mtimeMs}`);
    const cached = this.scans.get(key);
    if (cached && cached.mtimeMs === mtimeMs && cached.size === fileSize) return cached;
    requireFile(INSPECT, 'demo 解析脚本');
    if (!fs.existsSync(config.parserDepsDir)) {
      throw new Error(`parserDepsDir 不存在：${config.parserDepsDir}。请在其中安装 demoparser2、pandas，或修正插件设置。`);
    }
    if (archive) {
      extractedPath = this.materializeArchive(archive.zipPath, archive.entry, entrySize, config);
    }
    const result = spawnSync(this.pythonFor(config), [INSPECT, extractedPath || ref, config.parserDepsDir], {
      encoding: 'utf8', windowsHide: true, timeout: 240000, maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    if (result.error) throw new Error(`demo 解析未完成：${result.error.message}`);
    if (result.status !== 0) {
      throw new Error(`demo 解析失败（${fileName}）：${String(result.stderr || result.stdout || '').trim().slice(-1200)}`);
    }
    let meta;
    try { meta = JSON.parse(result.stdout); } catch { throw new Error('demo 解析脚本未返回有效 JSON'); }
    meta.path = ref;
    meta.fileName = fileName;
    meta.fileSize = fileSize;
    meta.size = fileSize;
    meta.mtimeMs = mtimeMs;
    meta.date = localDateFromMs(mtimeMs);
    meta.scanKey = key;
    if (archive) Object.assign(meta, { archivePath: archive.zipPath, archiveEntry: archive.entry, extractedPath });
    this.scans.set(key, meta);
    return meta;
  }

  platformRoots(s, explicit) {
    const platform = explicit || s.demoPlatform;
    const out = [];
    if (platform === 'auto' || platform === 'perfect') out.push({ platform: 'perfect', dir: s.perfectDemoDir });
    if (platform === 'auto' || platform === 'fivee') {
      out.push({ platform: 'fivee', dir: s.fiveeDemoDir });
      const cache = path.join(path.dirname(s.fiveeDemoDir), '5EDemocache');
      if (cache.toLowerCase() !== s.fiveeDemoDir.toLowerCase()) out.push({ platform: 'fivee', dir: cache });
    }
    if (platform === 'auto' || platform === 'official') out.push({ platform: 'official', dir: s.officialRootDir });
    return out;
  }

  platformForRef(ref, settings) {
    const archive = parseZipRef(ref);
    const file = path.resolve(archive?.zipPath || String(ref));
    const roots = [
      { platform: 'official', dir: settings.officialRootDir },
      { platform: 'fivee', dir: settings.fiveeDemoDir },
      { platform: 'fivee', dir: path.join(path.dirname(settings.fiveeDemoDir), '5EDemocache') },
      { platform: 'perfect', dir: settings.perfectDemoDir },
    ];
    for (const root of roots) {
      const rel = path.relative(path.resolve(root.dir), file);
      if (rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)) return root.platform;
    }
    return 'perfect';
  }

  listPlatformDemos(platform) {
    const s = snapshotSettings(this.config);
    if (!['auto', 'perfect', 'fivee', 'official'].includes(platform)) throw new Error('未知平台：' + platform);
    const items = [];
    const warnings = [];
    const walk = (dir, depth = 0, itemPlatform = platform) => {
      if (depth > 3) return;
      let ents = [];
      try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { warnings.push(`${dir}：${e.message}`); return; }
      for (const ent of ents) {
        if (!ent.isFile()) continue;
        const abs = path.join(dir, ent.name), lower = ent.name.toLowerCase();
        if (lower.endsWith('.dem')) {
          const st = fs.statSync(abs);
          const known = [...this.scans.values()].find((m) => m.path === abs);
          items.push({ ref: abs, name: ent.name.replace(/\.dem$/i, ''), sourceFile: ent.name, archive: false, platform: itemPlatform, size: st.size, mtimeMs: st.mtimeMs, date: localDateFromMs(st.mtimeMs), ...(known ? { map: known.mapName, fileName: known.fileName } : {}) });
        } else if (lower.endsWith('.zip')) {
          try {
            const st = fs.statSync(abs);
            for (const entry of this.zipEntries(abs, s)) {
              const known = [...this.scans.values()].find((m) => m.path === entry.ref);
              items.push({ ref: entry.ref, name: path.basename(entry.name).replace(/\.dem$/i, ''), sourceFile: ent.name, archive: true, archiveEntry: entry.name, platform: itemPlatform, path: abs, size: entry.size, mtimeMs: st.mtimeMs, date: localDateFromMs(st.mtimeMs), ...(known ? { map: known.mapName, fileName: known.fileName } : {}) });
            }
          } catch (e) { warnings.push(`${abs}：${e.message}`); }
        }
      }
    };
    for (const root of this.platformRoots(s, platform)) {
      if (!fs.existsSync(root.dir)) { warnings.push(`未找到平台目录：${root.dir}`); continue; }
      walk(root.dir, 0, root.platform);
    }
    const seen = new Set();
    const demos = items.filter((x) => { if (seen.has(x.ref)) return false; seen.add(x.ref); return true; })
      .sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name));
    return { ok: true, platform, total: demos.length, demos, warnings, roots: this.platformRoots(s, platform) };
  }

  openPath(target) {
    const abs = path.resolve(String(target || ''));
    if (!fs.existsSync(abs)) throw new Error('要打开的路径不存在：' + abs);
    try {
      const child = spawn('explorer.exe', [fs.statSync(abs).isDirectory() ? abs : `/select,${abs}`], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
    } catch (e) { throw new Error('无法打开资源管理器：' + e.message); }
    return { ok: true, path: abs };
  }

  async toolOfficial(args = {}) { return this.official.tool(args); }

  /** Materialize and watch an allowed platform demo in the normal CS2 client. */
  async playDemo(ref) {
    const s = snapshotSettings(this.config);
    requireFile(s.cs2Path, 'CS2 cs2.exe');
    if (this.activeJobId) throw new Error('HLAE 录制任务正在运行，请先等待完成或取消，再从工作台观看 demo。');
    const allowed = this.platformRoots(s, 'auto').map((r) => r.dir);
    const inside = (candidate) => allowed.some((root) => {
      const rel = path.relative(path.resolve(root), path.resolve(candidate));
      return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
    });
    let demoPath;
    if (typeof ref === 'string' && ref.startsWith(ZIP_PREFIX)) {
      const archive = parseZipRef(ref);
      if (!inside(archive.zipPath)) throw new Error('只允许观看已配置平台目录内的 demo/ZIP');
      const entries = this.zipEntries(archive.zipPath, s);
      const entry = entries.find((item) => item.name === archive.entry);
      if (!entry) throw new Error('ZIP 中找不到选中的 demo');
      demoPath = this.materializeArchive(archive.zipPath, archive.entry, entry.size, s);
    } else {
      demoPath = path.resolve(String(ref || ''));
      if (!inside(demoPath)) throw new Error('只允许观看已配置平台目录内的 demo');
      if (!/\.dem$/i.test(demoPath)) throw new Error('只能观看 .dem 或包含 .dem 的 .zip');
      requireFile(demoPath, 'demo 文件');
    }
    const probe = { settings: s, cancelRequested: false, logs: [] };
    const running = this.cs2Windows(probe);
    if (running.length) throw new Error('已有 CS2 窗口在运行，请先关闭后再从工作台观看 demo。');
    const child = spawn(s.cs2Path, ['-steam', '-insecure', '-console', '+playdemo', demoPath], { detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', () => {});
    child.unref();
    return { ok: true, pid: child.pid || null, demoPath, text: '已在 CS2 客户端中打开观看，请等待加载。' };
  }

  overlayPayload(job) {
    const total = job.clips.length || 1;
    const done = job.clips.filter((c) => c.status === 'done').length;
    const clip = job.currentClip;
    let frac = 0;
    if (clip && clip.status === 'recording' && clip.expectedFrames > 0) frac = Math.min(0.98, Math.max(0, Number(clip.framesSeen || 0) / clip.expectedFrames));
    const status = job.cancelRequested ? 'cancelled' : (job.status === 'completed' ? 'completed' : (['failed', 'completed_with_errors'].includes(job.status) ? 'failed' : 'running'));
    const uiLabels = { hud: '有 UI', clean: '无 UI' };
    const eta = computeEta(job);
    return {
      id: job.id, status, phase: job.phase, percent: (done + frac) / total,
      detail: clip ? `第 ${clip.ordinal} / ${job.clips.length} 段 · ${clip.playerName} · ${KIND_LABELS[clip.kind] || '片段'} · ${uiLabels[clip.uiMode]}` : `已保存 ${done} / ${job.clips.length} 个版本`,
      eta: eta ? `预计剩余 ${eta.label.replace(/^约 /, '')}` : '正在估算剩余时间',
      format: `${job.settings.resolutionWidth} × ${job.settings.resolutionHeight} · ${job.settings.frameRate} fps · TrueView ${job.settings.trueView ? '开启' : '关闭'}`,
      lockInput: Boolean(job.settings.lockInput), heartbeat: job.overlayBeat || Date.now(),
      notice: status === 'completed' ? '录制完成 · 正在恢复输入' : status === 'failed' ? (job.status === 'completed_with_errors' ? '任务结束：部分片段失败 · 正在恢复输入' : '录制遇到错误 · 正在退出并恢复输入') : status === 'cancelled' ? '已取消 · 正在恢复输入' : '',
    };
  }

  writeOverlay(job, force = false) {
    if (!job.overlayChild && !force) return;
    try {
      job.overlayBeat = Date.now();
      const target = path.join(job.dir, 'overlay-state.json');
      fs.writeFileSync(target, JSON.stringify(this.overlayPayload(job)), 'utf8');
    } catch {}
  }

  startOverlay(job) {
    const s = job.settings;
    if (!s.fullscreenProgress) return;
    this.writeOverlay(job, true);
    const pythonw = s.pythonPath.replace(/python\.exe$/i, 'pythonw.exe');
    const executable = fileExists(pythonw) ? pythonw : s.pythonPath;
    try {
      const child = spawn(executable, [OVERLAY, '--state', path.join(job.dir, 'overlay-state.json'), '--ready', path.join(job.dir, 'overlay-ready.txt')], {
        stdio: 'ignore', windowsHide: true,
      });
      job.overlayChild = child;
      child.on('error', (e) => this.log(job, `全屏进度层启动失败：${e.message}`));
      child.on('exit', () => { if (job.overlayChild === child) job.overlayChild = null; });
      job.overlayTimer = setInterval(() => this.writeOverlay(job), 300);
      this.log(job, `全屏录制进度已启动${s.lockInput ? '（尝试锁定键鼠）' : ''}`);
    } catch (e) { this.log(job, `全屏进度层启动失败：${e.message}`); }
  }

  async stopOverlay(job) {
    if (job.overlayTimer) clearInterval(job.overlayTimer);
    job.overlayTimer = null;
    const child = job.overlayChild;
    if (!child) return;
    this.writeOverlay(job);
    // The overlay waits ~1.25 s on its final frame, then calls BlockInput(False).
    // Never leave the lock behind if its window loop exited abnormally.
    const exited = new Promise((resolve) => child.once('exit', resolve));
    await Promise.race([exited, sleep(2400)]);
    if (job.overlayChild === child) {
      try { child.kill(); } catch {}
      job.overlayChild = null;
    }
  }

  demoSummary(meta) {
    let settings;
    try { settings = snapshotSettings(this.config); }
    catch { settings = { highlightEnabled: false, tickRate: 64, sprayTransferWindowSec: 1.5 }; }
    const displayTag = (tag) => ({ 五杀: '5K', 四杀: '4K', 三杀: '3K', 双杀: '2K' }[tag] || tag);
    const highlightFor = (tags) => tags.map(displayTag).join('+') + '精彩';
    const highlightLabels = new Map();
    const players = meta.players.map((p) => {
      const highlights = [];
      if (settings.highlightEnabled) {
        const tags = this.annotateHighlights(p.kills || [], settings.tickRate, settings.sprayTransferWindowSec);
        for (const ev of p.kills || []) {
          const own = tags.get(ev);
          if (!own || !own.length) continue;
          highlights.push({ kind: 'kill', tick: ev.tick, round: ev.round, label: `${highlightFor(own)}-Round${String(ev.round).padStart(2, '0')}`, tags: own });
        }
        for (const ev of meta.special || []) {
          if (ev.kind !== 'defuse' || ev.playerId !== p.steamId) continue;
          // The C4 fuse is 40 seconds. A completion at 39+ seconds elapsed is
          // genuinely at the edge of the fuse even if a kit was involved.
          if (Number(ev.elapsedTicks || 0) >= settings.tickRate * 39) {
            highlights.push({ kind: 'defuse', tick: ev.tick, round: ev.round, label: `极限拆包精彩-Round${String(ev.round).padStart(2, '0')}`, tags: ['极限拆包'] });
          }
        }
        highlights.sort((a, b) => a.tick - b.tick);
        for (const item of highlights) for (const tag of item.tags || []) highlightLabels.set(compactTag(tag), compactTag(tag));
      }
      return {
        steamId: p.steamId, name: p.name, team: p.team, entityIndex: p.entityIndex,
        kills: p.killCount, deaths: p.deathCount, highlights, tagSummary: summarizeTags(highlights),
      };
    });
    const score = meta.score || {};
    return {
      path: meta.path,
      sourcePath: meta.archivePath || meta.path,
      archiveEntry: meta.archiveEntry || null,
      fileName: meta.fileName,
      map: meta.mapName,
      date: meta.date,
      fileSize: meta.fileSize,
      size: meta.fileSize,
      mtimeMs: meta.mtimeMs,
      platform: meta.platform || (settings.perfectDemoDir ? this.platformForRef(meta.path, settings) : 'perfect'),
      dateTime: localDateTimeFromMs(meta.mtimeMs),
      roundStarts: meta.roundStarts || [],
      score: { t: Number.isFinite(Number(score.t)) ? Number(score.t) : null, ct: Number.isFinite(Number(score.ct)) ? Number(score.ct) : null },
      durationSeconds: Math.max(0, ((meta.maxTick || 0) - (meta.minTick || 0)) / (settings.tickRate || 64)),
      maxTick: meta.maxTick,
      roundCount: meta.roundCount,
      deathEventCount: meta.deathEventCount,
      players,
      highlightTags: [...highlightLabels.keys()],
    };
  }

  async toolInspect(args = {}) {
    const s = snapshotSettings(this.config);
    const paths = args.paths ?? (args.path ? [args.path] : undefined);
    const files = this.resolveInputs(paths);
    const result = [];
    const failures = [];
    for (const file of files) {
      try { result.push(this.demoSummary(this.inspectFile(file))); }
      catch (e) { failures.push({ path: file, error: e.message }); }
    }
    const lines = [];
    for (const d of result) {
      lines.push(`DEMO: ${d.path}`);
      lines.push(`  地图 ${d.map}；日期 ${d.date}；${d.roundCount} 回合，${d.deathEventCount} 次玩家死亡；${(d.fileSize / 1048576).toFixed(1)} MB`);
      lines.push('  ID | 玩家 | 队伍 | 实体索引 | 击杀 | 死亡');
      for (const p of d.players) lines.push(`  ${p.steamId} | ${p.name} | ${p.team} | ${p.entityIndex} | ${p.kills} | ${p.deaths}`);
    }
    for (const f of failures) lines.push(`解析失败：${f.path}：${f.error}`);
    if (!result.length) lines.unshift('未能成功解析任何 demo。');
    else lines.push('下一步：调用 hlae_record_highlights，传入 players（SteamID64 或精确昵称）、demoPaths（可省略以处理全部已扫描 demo）与 events（默认 ["kill","death"]）。');
    return {
      text: lines.join('\n'),
      ok: failures.length === 0 && result.length > 0,
      demos: result,
      failures,
      defaults: { outputDir: s.outputDir, width: s.resolutionWidth, height: s.resolutionHeight, fps: s.frameRate, showHud: s.showHud },
    };
  }

  selectPlayers(meta, selectors) {
    if (!Array.isArray(selectors) || selectors.length === 0) {
      throw new Error(`请用 players 指定要录制的玩家（SteamID64 或精确昵称）。${meta.fileName} 可用：` +
        meta.players.map((p) => `${p.name} [${p.steamId}]`).join('；'));
    }
    const chosen = new Map();
    for (const raw of selectors) {
      const selector = String(raw ?? '').trim();
      if (!selector) continue;
      let matches = meta.players.filter((p) => p.steamId === selector);
      if (!matches.length) matches = meta.players.filter((p) => p.name === selector);
      if (!matches.length) matches = meta.players.filter((p) => p.name.toLowerCase() === selector.toLowerCase());
      if (matches.length > 1) {
        throw new Error(`昵称「${selector}」在 ${meta.fileName} 中不唯一，请用 SteamID64：${matches.map((p) => p.steamId).join(', ')}`);
      }
      if (!matches.length) {
        throw new Error(`在 ${meta.fileName} 找不到玩家「${selector}」。可用：` + meta.players.map((p) => `${p.name} [${p.steamId}]`).join('；'));
      }
      chosen.set(matches[0].steamId, matches[0]);
    }
    if (!chosen.size) throw new Error('players 中没有任何有效选择');
    return [...chosen.values()];
  }

  annotateHighlights(kills, tickRate, windowSec) {
    const tags = new Map();
    const byRound = new Map();
    for (const ev of kills) {
      if (ev.teamKill) continue;
      const list = byRound.get(ev.round) || [];
      list.push(ev); byRound.set(ev.round, list);
    }
    for (const list of byRound.values()) {
      list.sort((a, b) => a.tick - b.tick);
      const multi = list.length >= 5 ? '五杀' : list.length === 4 ? '四杀' : list.length === 3 ? '三杀' : list.length === 2 ? '双杀' : null;
      const spray = new Set();
      const maxDelta = windowSec * tickRate;
      for (let i = 1; i < list.length; i += 1) {
        const a = list[i - 1], b = list[i];
        const delta = b.tick - a.tick;
        if (delta >= 0 && delta <= maxDelta && isSprayWeapon(a.weapon) && isSprayWeapon(b.weapon)) {
          spray.add(i - 1); spray.add(i);
        }
      }
      for (const ev of list) {
        const own = [];
        if (multi) own.push(multi);
        if (spray.has(list.indexOf(ev))) own.push('扫转');
        if (ev.noscope) own.push('盲狙');
        if (ev.attackerblind) own.push('致盲击杀');
        if (Number(ev.penetrated || 0) > 0) own.push('穿墙击杀');
        if (ev.thrusmoke) own.push('穿烟击杀');
        if (Number(ev.distance || 0) >= 50) own.push('超远击杀');
        if (own.length) tags.set(ev, own);
      }
    }
    return tags;
  }

  planClips(job, plannedDemos, playerSelectors, eventKinds, maxClips) {
    const clips = [];
    const kindCounters = new Map();
    const uiModes = job.settings.captureUi === 'both' ? ['hud', 'clean'] : [job.settings.captureUi];
    for (const { meta } of plannedDemos) {
      const players = this.selectPlayers(meta, playerSelectors);
      const selectedIds = new Set(players.map((p) => p.steamId));
      const plannedKeys = new Set();
      for (const player of players) {
        // Record both selected event kinds in chronological order. This makes a small maxClips
        // smoke run representative instead of exhausting every kill before the first death.
        const chosenEvents = [];
        for (const kind of eventKinds) {
          const events = kind === 'kill' ? player.kills : player.deaths;
          for (const ev of events) {
            chosenEvents.push({ kind, ev, pov: player });
            if (kind === 'kill' && job.settings.recordVictimView && ev.opponentId && ev.opponentId !== player.steamId) {
              const victim = (meta.players || []).find((p) => p.steamId === ev.opponentId);
              // A selected victim with the death event enabled already gets an
              // official "死亡" clip. Don't add a second, shorter POV for that
              // same death; otherwise add the optional victim angle here.
              const alreadyPlannedAsDeath = eventKinds.includes('death') && selectedIds.has(victim.steamId);
              if (victim && !alreadyPlannedAsDeath) chosenEvents.push({ kind: 'victim', ev, pov: victim });
            }
          }
        }
        const rank = { death: 0, kill: 1, victim: 2 };
        chosenEvents.sort((a, b) => a.ev.tick - b.ev.tick || rank[a.kind] - rank[b.kind]);
        const highlights = job.settings.highlightEnabled
          ? this.annotateHighlights(player.kills, job.settings.tickRate, job.settings.sprayTransferWindowSec)
          : new Map();
        for (const { kind, ev, pov } of chosenEvents) {
          const counterKey = `${pov.steamId}|${kind}`;
          const kindOrdinal = (kindCounters.get(counterKey) || 0) + 1;
          kindCounters.set(counterKey, kindOrdinal);
          const pre = kind === 'death' ? job.settings.deathBeforeSec : job.settings.killBeforeSec;
          const post = kind === 'death' ? job.settings.deathAfterSec : job.settings.killAfterSec;
          let tickStart = Math.max(meta.minTick ?? 0, ev.tick - Math.round(pre * job.settings.tickRate));
          let tickEnd = Math.min(meta.maxTick - 1, ev.tick + Math.round(post * job.settings.tickRate));
          if (tickEnd <= tickStart) throw new Error(`无法为 tick ${ev.tick} 生成有效录制区间`);
          const highlightTags = (kind === 'kill' || kind === 'victim') ? [...(highlights.get(ev) || [])] : [];
          for (const uiMode of uiModes) {
            // Be defensive about duplicate input records: one POV of the same
            // event at the same UI version is never emitted twice.
            const dedupeKey = `${meta.path}|${pov.steamId}|${ev.tick}|${uiMode}`;
            if (plannedKeys.has(dedupeKey)) continue;
            plannedKeys.add(dedupeKey);
            clips.push({
              ordinal: clips.length + 1,
              kindOrdinal,
              kind,
              uiMode,
              highlightTags,
              demoPath: meta.path,
              demoFileName: meta.fileName,
              map: meta.mapName,
              date: meta.date,
              platform: meta.platform || this.platformForRef(meta.path, job.settings),
              playerId: pov.steamId,
              playerName: pov.name,
              entityIndex: pov.entityIndex,
              eventTick: ev.tick,
              round: ev.round,
              roundStartTick: (meta.roundStarts || [])[Number(ev.round) - 1] ?? (meta.minTick || 0),
              opponentName: ev.opponentName,
              opponentId: ev.opponentId,
              weapon: ev.weapon,
              headshot: ev.headshot,
              teamKill: ev.teamKill,
              tickStart, tickEnd,
              // Resume earlier than the recording window: the console is toggled closed after resume,
              // so the extra hang-time guarantees it is not captured as an overlay.
              seekTick: Math.max(meta.minTick ?? 0, tickStart - 192),
              frameCount: 0, outputFile: '', highlightFile: '', status: 'pending',
            });
            if (maxClips && clips.length >= maxClips) return clips;
          }
        }
      }
    }
    return clips;
  }

  jobSummary(job) {
    const done = job.clips.filter((c) => c.status === 'done');
    const failed = job.clips.filter((c) => c.status === 'failed');
    const eta = computeEta(job);
    return {
      jobId: job.id, status: job.status, phase: job.phase,
      createdAt: job.createdAt, updatedAt: job.updatedAt, finishedAt: job.finishedAt ?? null,
      total: job.clips.length, completed: done.length, failed: failed.length,
      etaSeconds: eta?.seconds ?? null, etaLabel: eta ? eta.label : (['queued', 'running'].includes(job.status) ? '估算中' : '—'),
      averageClipSeconds: eta?.averageClipSeconds ?? null,
      etaSource: eta?.source || null, recordingFps: eta?.recordingFps ?? null,
      activeClip: job.currentClip ? {
        ordinal: job.currentClip.ordinal, kind: job.currentClip.kind,
        player: job.currentClip.playerName, eventTick: job.currentClip.eventTick, uiMode: job.currentClip.uiMode,
      } : null,
      settings: job.settings, outputDir: job.settings.outputDir,
      reportFile: job.reportFile, logFile: job.logFile,
      clips: job.clips.map((c) => ({
        ordinal: c.ordinal, kind: c.kind, status: c.status, player: c.playerName,
        uiMode: c.uiMode, highlightTags: c.highlightTags || [], highlightFile: c.highlightFile || null,
        tick: c.eventTick, round: c.round, roundStartTick: c.roundStartTick ?? null, weapon: c.weapon, headshot: c.headshot,
        outputFile: c.outputFile || null, error: c.error || null,
        frames: c.frameCount || 0, duration: c.durationSec || null, sizeBytes: c.sizeBytes || null,
        attempts: c.attempts || 1,
      })),
      errors: job.errors,
      warnings: job.warnings,
    };
  }

  renderJob(job) {
    const sum = this.jobSummary(job);
    const labels = { running: '运行中', completed: '已完成', completed_with_errors: '完成但有失败片段', failed: '失败', cancelled: '已取消', queued: '排队中' };
    const uiLabels = { both: '有UI + 无UI', hud: '有UI', clean: '无UI' };
    const lines = [`HLAE 录制任务 ${sum.jobId}：${labels[sum.status] ?? sum.status}（${sum.phase}）`,
      `进度 ${sum.completed}/${sum.total}，失败 ${sum.failed}；${sum.settings.resolutionWidth}x${sum.settings.resolutionHeight} @ ${sum.settings.frameRate}fps，${uiLabels[sum.settings.captureUi]}，TrueView ${sum.settings.trueView ? (sum.settings.trueViewLegacy ? '旧版本兼容' : '开启') : '关闭'}，精彩标签 ${sum.settings.highlightEnabled ? '开启' : '关闭'}`,
      `输出目录：${sum.outputDir}`];
    if (sum.activeClip) lines.push(`正在处理：第 ${sum.activeClip.ordinal} 段 ${sum.activeClip.uiMode === 'hud' ? '有UI' : '无UI'} ${sum.activeClip.kind} - ${sum.activeClip.player} @tick ${sum.activeClip.eventTick}`);
    for (const c of sum.clips) {
      if (c.status === 'done') lines.push(`  ✓ ${c.ordinal}. ${c.outputFile}（${c.duration}s，${(c.sizeBytes/1048576).toFixed(1)} MB）`);
      else if (c.status === 'failed') lines.push(`  ✗ ${c.ordinal}. ${c.kind} ${c.player} @${c.tick}：${c.error}`);
    }
    for (const e of sum.errors) lines.push(`错误：${e}`);
    for (const w of sum.warnings) lines.push(`提示：${w}`);
    if (job.reportFile) lines.push(`任务报告：${job.reportFile}`);
    return lines.join('\n');
  }

  writeReport(job) {
    try {
      const report = {
        schema: 1, generatedAt: nowIso(), ...this.jobSummary(job),
        logs: job.logs.slice(-160),
      };
      fs.mkdirSync(path.dirname(job.reportFile), { recursive: true });
      fs.writeFileSync(job.reportFile, JSON.stringify(report, null, 2), 'utf8');
    } catch {}
  }

  async toolRecord(args = {}) {
    if (this.activeJobId) {
      const current = this.jobs.get(this.activeJobId);
      if (current && ['queued', 'running'].includes(current.status)) {
        return { text: `已有录制任务正在运行：${current.id}。请先查询状态或等待/取消，不能同时启动第二个 HLAE。`, ok: false, jobId: current.id };
      }
    }
    let s;
    try { s = snapshotSettings(this.config); } catch (e) { return { text: e.message, ok: false }; }
    const demoPaths = args.demoPaths ?? (args.demoPath ? [args.demoPath] : undefined);
    const eventKinds = [...new Set(args.events ?? ['kill', 'death'])];
    if (!eventKinds.length || eventKinds.some((x) => !['kill', 'death'].includes(x))) {
      return { text: 'events 只能包含 "kill"（击杀）和/或 "death"（死亡）', ok: false };
    }
    const maxClips = args.maxClips === undefined ? null : Number(args.maxClips);
    if (maxClips !== null && (!Number.isInteger(maxClips) || maxClips < 1 || maxClips > 500)) return { text: 'maxClips 必须是 1–500 的整数', ok: false };
    let clips, plannedDemos, files;
    try {
      files = this.resolveInputs(demoPaths ?? [...new Set([...this.scans.values()].map((m) => m.path).filter((p) => p.startsWith(ZIP_PREFIX) || fileExists(p)))]);
      if (!files.length) throw new Error('尚无已扫描 demo；请先调用 hlae_inspect_demos 或传 demoPaths/demoPath');
      plannedDemos = files.map((file) => ({ file, meta: this.inspectFile(file) }));
      clips = this.planClips({ settings: s }, plannedDemos, args.players, eventKinds, maxClips);
      if (!clips.length) {
        return { text: `在 ${plannedDemos.length} 个 demo 中没有找到匹配的${eventKinds.map((k) => k === 'kill' ? '击杀' : '死亡').join('/')}事件。请检查 players 与 events。`, ok: false };
      }
    } catch (e) { return { text: `无法开始录制：${e.message}`, ok: false }; }
    const id = `hlae-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
    const dir = path.join(s.stagingDir, crypto.randomBytes(4).toString('hex'));
    const job = {
      id, createdAt: nowIso(), updatedAt: nowIso(), status: 'queued', phase: '准备启动',
      settings: s, clips, plannedDemos, eventKinds, dir,
      logFile: path.join(dir, 'job.log'),
      reportFile: path.join(s.outputDir, '_jobs', `${id}.json`),
      logs: [], errors: [], warnings: [], currentClip: null, consoleOpen: false,
      cancelRequested: false, pid: null, launcherPid: null, disposed: false, throughputSamples: [],
    };
    const disk = outputDiskInfo(s.outputDir);
    if (disk.low) job.warnings.push('输出盘可用空间低于 15 GB：仍可继续录制，但请留意剩余空间，避免与其它程序互相挤占；建议先清理或迁移到更宽松的磁盘。');
    this.jobs.set(id, job);
    this.activeJobId = id;
    this.writeReport(job);
    job.promise = this.runJob(job).catch((e) => {
      if (!(e instanceof Cancelled) && !job.cancelRequested) {
        job.status = 'failed'; job.errors.push(e.message); job.phase = '发生错误';
      }
    }).finally(() => {
      job.finishedAt = nowIso(); job.updatedAt = nowIso(); job.currentClip = null;
      if (job.cancelRequested) job.status = 'cancelled';
      else if (job.status === 'queued' || job.status === 'running') {
        job.status = job.clips.some((c) => c.status === 'done') ? 'completed_with_errors' : 'failed';
      }
      if (job.pid || job.launcherPid) this.killOwnedGame(job);
      this.writeReport(job);
      if (this.activeJobId === id) this.activeJobId = null;
      this.log(job, `job finished: ${job.status}`);
      this.writeReport(job);
    });
    return {
      text: `已启动后台录制任务 ${id}：${clips.length} 个片段，${s.resolutionWidth}x${s.resolutionHeight} @ ${s.frameRate}fps，${s.captureUi === 'both' ? '每事件录制有UI和无UI两份' : s.captureUi === 'hud' ? '仅录制有UI版本' : '仅录制无UI版本'}，TrueView ${s.trueView ? '开启' : '关闭'}，第一人称持枪视角 ${s.viewmodelPreset === 'classic' ? '经典右手' : '游戏默认'}，精彩标签 ${s.highlightEnabled ? '开启' : '关闭'}${s.recordVictimView ? '，附带受害者视角' : ''}。\n` +
        `将启动一次 HLAE/CS2 会话并逐段录制、压缩；某段失败会单独重试，重试后仍失败则记录原因并继续其余片段。请调用 hlae_recording_status（jobId 可省略）查看进度与动态 ETA；hlae_cancel_recording 可取消，取消后会恢复本机音频和键鼠状态。\n输出根目录：${s.outputDir}${disk.low ? '\n注意：输出盘可用空间低于 15 GB，录制仍会继续，请留意磁盘。' : ''}`,
      ok: true, jobId: id, status: 'queued', total: clips.length,
    };
  }

  toolStatus(args = {}) {
    let job;
    if (args.jobId) job = this.jobs.get(String(args.jobId));
    else if (this.activeJobId) job = this.jobs.get(this.activeJobId);
    else job = [...this.jobs.values()].at(-1);
    if (!job) return { text: '当前 DSH 进程还没有录制任务记录。', ok: false, jobId: null };
    return { text: this.renderJob(job), ok: true, ...this.jobSummary(job) };
  }

  toolCancel(args = {}) {
    const job = this.jobs.get(String(args.jobId ?? this.activeJobId ?? ''));
    if (!job) return { text: '找不到指定录制任务。', ok: false };
    if (['completed', 'failed', 'cancelled', 'completed_with_errors'].includes(job.status)) return { text: `任务 ${job.id} 已结束（${job.status}）。`, ok: true, jobId: job.id, status: job.status };
    job.cancelRequested = true;
    job.phase = '正在取消';
    this.log(job, 'cancel requested');
    this.writeOverlay(job);
    // The recording loop observes cancelRequested within a few hundred ms.
    // Let its finally block restore per-session audio and keyboard/mouse input
    // while CS2 is still alive, then stop only the processes this task owns.
    return { text: `已请求取消 ${job.id}，正在恢复本机音频与键鼠状态并停止本任务启动的 HLAE/CS2，已完成片段会保留。请稍后查询状态。`, ok: true, jobId: job.id, status: 'cancelling' };
  }

  killOwnedGame(job) {
    for (const pid of [job.pid, job.launcherPid]) {
      if (!pid) continue;
      try { spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }); } catch {}
    }
  }

  async stopOwnedGame(job, timeout = 15000) {
    // Restore before terminating: Windows may persist a per-app mute after the
    // process is gone, so killing first would make the original state unreachable.
    if (job.audioMuted) this.restoreListener(job);
    this.killOwnedGame(job);
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (!this.cs2Windows(job).length) break;
      await sleep(250);
    }
    // Clear all launch state before the next clip or job can reuse this object.
    job.pid = null;
    job.launcherPid = null;
    job.consoleOpen = false;
  }

  async ensureGame(job) {
    const s = job.settings;
    requireFile(s.hlaePath, 'HLAE.exe');
    requireFile(s.cs2Path, 'cs2.exe');
    requireFile(s.ffmpegPath, 'ffmpeg.exe');
    const dll = path.join(path.dirname(s.hlaePath), 'x64', 'AfxHookSource2.dll');
    requireFile(dll, 'AfxHookSource2.dll');
    this.pythonFor(s);
    requireFile(BRIDGE, '控制桥接脚本');
    requireFile(INSPECT, 'demo 解析脚本');
    const existing = this.cs2Windows(job);
    if (existing.length) throw new Error(`检测到已有 CS2 正在运行（PID ${existing.map((w) => w.pid).join(', ')}）。请先自行关闭 CS2/HLAE；插件不会强杀不是本任务启动的游戏。`);
    fs.mkdirSync(RUNTIME_ROOT, { recursive: true });
    const mmcfg = path.join(RUNTIME_ROOT, 'mmcfg');
    if (!fs.existsSync(path.join(mmcfg, 'cfg', 'cs2_video.txt'))) {
      if (!fs.existsSync(TEMPLATE)) throw new Error(`缺少隔离 mmcfg 模板：${TEMPLATE}`);
      unlinkQuiet(mmcfg);
      copyDirectory(TEMPLATE, mmcfg);
    }
    fs.mkdirSync(path.join(mmcfg, 'cfg'), { recursive: true });
    fs.writeFileSync(path.join(mmcfg, 'cfg', 'init.cfg'), '// dsh-hlae-highlights isolated mmcfg\necho "[dsh-hlae-highlights] isolated config ready"\n', 'utf8');
    job.mmcfgDir = mmcfg;
    const cmdLine = `-steam -insecure -sw -w ${s.resolutionWidth} -h ${s.resolutionHeight} -console -afxDisableSteamStorage -condebug`;
    const argv = ['-customLoader', '-noGui', '-autoStart', '-hookDllPath', dll, '-programPath', s.cs2Path,
      '-cmdLine', cmdLine, '-addEnv', `USRLOCALCSGO=${mmcfg}`];
    this.log(job, `spawn HLAE: ${s.hlaePath} ${argv.join(' ')}`);
    const child = spawn(s.hlaePath, argv, { cwd: path.dirname(s.hlaePath), detached: true, stdio: 'ignore', windowsHide: false });
    job.launcherPid = child.pid ?? null;
    child.on('error', (e) => { job.errors.push(`启动 HLAE 失败：${e.message}`); });
    child.unref();
    job.phase = '等待 CS2 主界面';
    const deadline = Date.now() + 150000;
    let readySince = 0, lastDialogKey = 0;
    while (Date.now() < deadline) {
      if (job.cancelRequested) throw new Cancelled('任务已取消');
      const ws = this.cs2Windows(job);
      if (ws.length) job.pid = job.pid ?? ws[0].pid;
      const menu = ws.find((w) => w.title === 'Counter-Strike 2');
      const dialog = ws.find((w) => w.title !== 'Counter-Strike 2');
      if (dialog && Date.now() - lastDialogKey > 4000) {
        lastDialogKey = Date.now();
        // A first launch on a new machine can show the region selector. Enter accepts the default button.
        try { this.bridge(job, ['enter', '--hwnd', String(dialog.hwnd)], 5000); } catch {}
        job.phase = '等待 CS2 主界面（处理启动提示）';
      }
      if (menu) {
        if (!readySince) { readySince = Date.now(); job.phase = '等待 CS2 主界面加载完成'; }
        // Counter-Strike 2 title exists already on the splash. Give the menu/HLAE hooks time to finish loading.
        if (Date.now() - readySince >= 17000) return;
      } else readySince = 0;
      await this.delay(job, 800);
    }
    throw new Error('等待 CS2 主界面超时。请确认 Steam 已登录，HLAE 路径/CS2 路径及分辨率有效；可检查任务日志。');
  }

  async runJob(job) {
    job.status = 'running'; job.phase = '准备环境'; job.updatedAt = nowIso(); this.writeReport(job);
    fs.mkdirSync(job.dir, { recursive: true });
    this.startOverlay(job);
    let loadedDemo = null;
    try {
      // One HLAE -> CS2 session serves every clip in this job. A clip retry reuses
      // the same process and only resets the HLAE mirror state below.
      job.phase = '启动 HLAE 与 CS2（全任务复用）';
      await this.ensureGame(job);
      job.sessionOwned = true;
      this.muteListener(job);
      job.phase = '已连接 HLAE 控制台';
      job.updatedAt = nowIso(); this.writeReport(job);
      for (const { meta, file } of job.plannedDemos) {
        if (job.cancelRequested) throw new Cancelled('任务已取消');
        const clipsHere = job.clips.filter((c) => c.demoPath === meta.path);
        if (!clipsHere.length) continue;
        job.phase = `载入 demo：${meta.fileName}`;
        // ASCII, short staging path avoids console quoting and region/codepage problems.
        const asciiDemo = path.join(job.dir, `demo-${crypto.randomBytes(3).toString('hex')}.dem`);
        try { fs.copyFileSync(meta.extractedPath || file, asciiDemo); }
        catch (e) { throw new Error(`无法复制 demo 到暂存目录：${e.message}`); }
        loadedDemo = asciiDemo;
        for (const clip of clipsHere) {
          if (job.cancelRequested) throw new Cancelled('任务已取消');
          job.currentClip = clip;
          clip.status = 'recording';
          job.phase = `录制 ${clip.ordinal}/${job.clips.length}：${clip.playerName} ${KIND_LABELS[clip.kind] || '片段'}（${clip.uiMode === 'hud' ? '有UI' : '无UI'}）`;
          job.updatedAt = nowIso(); this.writeReport(job);
          let lastError = null;
          // Retry transient console/HLAE timeouts in the same task-owned session.
          // resetSession clears the previous capture state without touching task audio.
          for (let attempt = 1; attempt <= (job.attemptsPerClip || 2); attempt += 1) {
            clip.attempts = attempt;
            clip.startedWall = Date.now();
            try {
              await this.runClipAttempt(job, clip, asciiDemo);
              clip.status = 'done';
              clip.wallSec = Math.max(0.1, (Date.now() - clip.startedWall) / 1000);
              clip.error = null;
              lastError = null;
              job.completedInSession = (job.completedInSession || 0) + 1;
              break;
            } catch (e) {
              if (e instanceof Cancelled) throw e;
              lastError = e;
              clip.error = e.message;
              job.errors.push(`片段 ${clip.ordinal} 第 ${attempt} 次尝试失败：${e.message}`);
              this.log(job, `clip attempt ${attempt} failed: ${e.message}`);
              // Keep the owned game alive for a same-session retry. Reset only the
              // mirror/demo state; the process PID must stay unchanged.
              try { await this.resetSession(job); }
              catch (resetError) { this.log(job, `session reset after failure: ${resetError.message}`); }
              if (attempt < (job.attemptsPerClip || 2)) {
                clip.status = 'retrying';
                job.phase = `片段 ${clip.ordinal} 正在重试（第 ${attempt + 1} 次）`;
                job.updatedAt = nowIso(); this.writeReport(job);
                await this.delay(job, 1200);
              }
            }
          }
          if (lastError) {
            clip.status = 'failed'; clip.error = lastError.message;
            // One bad take must not discard the remaining highlights. Keep the
            // same HLAE/CS2 session when it is alive; only recover by relaunching
            // the task-owned process if it actually exited.
            job.errors.push(`片段 ${clip.ordinal} 重试后仍失败，已跳过：${lastError.message}`);
            this.log(job, `clip ${clip.ordinal} failed after retries; continuing with remaining clips`);
            const hasMore = job.clips.some((c) => c.status === 'pending');
            if (hasMore && (!job.pid || !this.cs2Windows(job).length)) {
              job.phase = '会话中断，重新启动本任务的 HLAE 与 CS2';
              job.updatedAt = nowIso(); this.writeReport(job);
              await this.stopOwnedGame(job, 4000);
              await this.ensureGame(job);
              this.muteListener(job);
            }
            continue;
          }
          job.updatedAt = nowIso(); this.writeReport(job);
        }
        if (loadedDemo) {
          try { fs.rmSync(loadedDemo, { force: true }); } catch {}
          loadedDemo = null;
        }
      }
      if (job.cancelRequested) throw new Cancelled('任务已取消');
      if (job.phase === '连接 HLAE 控制台') throw new Error('没有发现可录制的片段');
      const done = job.clips.filter((c) => c.status === 'done').length;
      job.status = done === job.clips.length ? 'completed' : (done > 0 ? 'completed_with_errors' : 'failed');
      job.phase = done === job.clips.length ? '全部片段已完成' : '任务结束（有失败或跳过片段）';
    } catch (e) {
      if (e instanceof Cancelled) {
        job.status = 'cancelled'; job.phase = '已取消'; this.log(job, 'job cancelled');
      } else {
        job.errors.push(e.message); job.phase = '失败'; this.log(job, `FAILED: ${e.stack || e.message}`);
        job.status = job.clips.some((c) => c.status === 'done') ? 'completed_with_errors' : 'failed';
      }
    } finally {
      this.restoreListener(job);
      await this.stopOwnedGame(job, 6000);
      await this.stopOverlay(job);
      if (loadedDemo) unlinkQuiet(loadedDemo);
      try { unlinkQuiet(path.join(job.dir, 'transcode')); } catch {}
    }
  }


  async resetSession(job) {
    // Recover the owned CS2 process without terminating it. `disconnect` returns
    // a demo to the main menu; HLAE mirror state is cleared before the next take.
    if (!job.pid) return;
    if (!job.consoleOpen) { this.toggle(job); await this.delay(job, 450); }
    try {
      this.send(job, 'mirv_streams record screen enabled 0');
      this.send(job, 'mirv_streams record end');
      this.send(job, 'mirv_cmd clear');
      this.send(job, 'mirv_script_spec_lock 0');
      this.send(job, 'disconnect');
    } catch (e) { this.log(job, `reset command warning: ${e.message}`); }
    if (job.consoleOpen) { this.toggle(job); await this.delay(job, 450); }
    await this.delay(job, 1800);
  }

  async runClipAttempt(job, clip, asciiDemo) {
        job.phase = '连接 HLAE 控制台';
        if (!job.pid) throw new Error('本任务启动的 CS2 已退出，无法在会话内继续录制');
        if (!job.consoleOpen) { this.toggle(job); await this.delay(job, 450); }
        if ((job.completedInSession || 0) > 0) {
          // Every take gets a fresh stream target. Clear the previous paused demo
          // and mirror routing first, but never relaunch HLAE/CS2 between clips.
          this.send(job, 'mirv_streams record screen enabled 0');
          this.send(job, 'mirv_streams record end');
          this.send(job, 'mirv_cmd clear');
          this.send(job, 'mirv_script_spec_lock 0');
          this.send(job, 'disconnect');
          await this.delay(job, 2800);
        }
        // TrueView is CS2's live demo prediction. 1 is the normal mode, 0 turns it
        // off, and 2 is the documented compatibility override for older demos.
        this.send(job, `cl_demo_predict ${job.settings.trueView ? (job.settings.trueViewLegacy ? 2 : 1) : 0}`);
        // Use the game's isolated config only; never write the user's global CS2 config.
        this.send(job, `viewmodel_presetpos ${job.settings.viewmodelPreset === 'classic' ? 3 : 1}`);
        this.send(job, `playdemo "${asciiDemo.replace(/\\/g, '/')}"`);
        await this.delay(job, 6500);
        // Some setups create the CS2 audio session only after audio starts.
        if (job.audioPendingMute && !job.audioMuted) this.muteListener(job);
        this.send(job, 'demo_pause');
        await this.delay(job, 500);
        this.send(job, 'mirv_script_load "mirv_script_spec_lock.js"');
        this.send(job, `mirv_streams record fps ${job.settings.frameRate}`);
        this.send(job, 'mirv_streams record screen enabled 1');
        const showHud = clip.uiMode === 'hud';
        this.send(job, `cl_draw_only_deathnotices ${showHud ? 0 : 1}`);
        if (!showHud) {
          // CS2 draws the demo playback bar separately from the player HUD.
          // Hide that bar and stop it from reappearing on mouse movement.
          this.send(job, 'demoui');
          this.send(job, 'demo_ui_mode 0');
          // The demo viewer's build/timestamp stamp is drawn independently too.
          this.send(job, 'r_show_build_info false');
          if (job.settings.hideTrueViewHint) this.send(job, 'cl_trueview_show_status 0');
        }
        await this.recordClip(job, clip);
        clip.status = 'done';
  }

  async recordClip(job, clip) {
    const s = job.settings;
    clip.expectedFrames = Math.max(1, Math.ceil((clip.tickEnd - clip.tickStart) * s.frameRate / s.tickRate));
    clip.framesSeen = 0;
    this.writeOverlay(job);
    const capRoot = path.join(job.dir, `cap-${String(clip.ordinal).padStart(4, '0')}`);
    const take = path.join(capRoot, 'take0000');
    unlinkQuiet(capRoot);
    fs.mkdirSync(job.dir, { recursive: true });
    if (!job.consoleOpen) { this.toggle(job); await this.delay(job, 450); }
    // Wait for the previous clip's commands to be drained, then arm a fresh schedule.
    this.send(job, `mirv_script_spec_lock ${clip.entityIndex}`);
    this.send(job, `mirv_streams record name "${capRoot.replace(/\\/g, '/')}"`);
    this.send(job, 'mirv_cmd clear');
    this.send(job, `mirv_cmd addAtTick ${clip.tickStart} "mirv_streams record start"`);
    // Disable the per-frame spec_player retry on the final recorded tick, so a paused demo
    // does not keep flooding the console while HLAE flushes frames and audio.
    this.send(job, `mirv_cmd addAtTick ${clip.tickEnd} "mirv_streams record end; mirv_script_spec_lock 0; demo_pause"`);
    this.send(job, `demo_gototick ${clip.seekTick}`);
    // Seeking rebuilds the demo state. Give it time to finish before resuming;
    // resuming with a seek still pending can leave CS2 paused near the old tick.
    await this.delay(job, 3000);
    this.send(job, 'demo_resume');
    // The console is an overlay in the mirror output too: never resume with it open.
    if (job.consoleOpen) { this.toggle(job); await this.delay(job, 70); }
    const startedWall = Date.now();
    clip.recordingStartedWall = startedWall;
    clip.encodeStartedWall = null;
    const expectedSec = (clip.tickEnd - clip.tickStart) / s.tickRate;
    const deadline = startedWall + expectedSec * 1000 + 50000;
    this.log(job, `wait frames: expected=${expectedSec}s seek=${clip.seekTick} window=${clip.tickStart}-${clip.tickEnd} deadlineIn=${deadline - startedWall}ms`);
    job.updatedAt = nowIso(); this.writeReport(job);
    let lastFrames = -1, lastAudio = -1, stable = 0, complete = false;
    let lastProgressLog = Date.now();
    while (Date.now() < deadline) {
      if (job.cancelRequested) throw new Cancelled('任务已取消');
      let frames = 0, audioSize = -1;
      try { frames = fs.readdirSync(take).filter((n) => n.toLowerCase().endsWith('.tga')).length; } catch {}
      try { audioSize = fs.statSync(path.join(take, 'audio.wav')).size; } catch {}
      clip.framesSeen = frames;
      if (frames > 0 && frames !== lastFrames) {
        job.throughputSamples = [...(job.throughputSamples || []).filter((x) => x.ordinal === clip.ordinal && Date.now() - x.t <= 3400), { ordinal: clip.ordinal, t: Date.now(), frames }].slice(-12);
      }
      this.writeOverlay(job);
      if (job.audioPendingMute && !job.audioMuted && Date.now() >= (job.audioNextMuteProbe || 0)) {
        job.audioNextMuteProbe = Date.now() + 1600;
        this.muteListener(job);
      }
      if (frames > 0 && audioSize > 44) {
        if (frames === lastFrames && audioSize === lastAudio) stable += 1; else stable = 0;
        if (stable >= 2 && Date.now() - startedWall >= Math.max(600, expectedSec * 620)) { complete = true; break; }
      } else stable = 0;
      lastFrames = frames; lastAudio = audioSize;
      if (Date.now() - lastProgressLog >= 5000) {
        lastProgressLog = Date.now();
        this.log(job, `waiting frames=${frames} audioBytes=${audioSize} elapsed=${Date.now() - startedWall}ms`);
        job.updatedAt = nowIso();
      }
      await sleep(450);
    }
    if (!complete) throw new Error(`等待 HLAE 写完帧序列超时（${expectedSec.toFixed(2)} 秒片段，${lastFrames} 帧）`);
    const names = fs.readdirSync(take);
    const tgaCount = names.filter((n) => /^\d{5}\.tga$/i.test(n)).length;
    if (!tgaCount) throw new Error('HLAE 没有生成 TGA 帧');
    const hasAudio = fileExists(path.join(take, 'audio.wav'));
    const transcodeDir = path.join(job.dir, 'transcode');
    fs.mkdirSync(transcodeDir, { recursive: true });
    const tmpMp4 = path.join(transcodeDir, `clip-${String(clip.ordinal).padStart(4, '0')}.mp4`);
    const inputPattern = path.join(take, '%05d.tga');
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(s.frameRate), '-i', inputPattern];
    if (hasAudio) args.push('-i', path.join(take, 'audio.wav'));
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p');
    if (hasAudio) args.push('-c:a', 'aac', '-b:a', '192k', '-shortest'); else args.push('-an');
    args.push('-movflags', '+faststart', tmpMp4);
    this.log(job, `encode clip ${clip.ordinal}: ${tgaCount} frames, audio=${hasAudio}`);
    job.phase = `压缩 ${clip.ordinal}/${job.clips.length}`; this.writeReport(job);
    clip.encodeStartedWall = Date.now();
    const enc = await this.runCapture(s.ffmpegPath, args, 600000);
    if (enc.error) throw new Error(`FFmpeg 启动失败：${enc.error.message}`);
    if (enc.status !== 0 || !fileExists(tmpMp4) || fs.statSync(tmpMp4).size < 1000) {
      throw new Error(`FFmpeg 编码失败：${String(enc.stderr || enc.stdout || '').trim().slice(-700)}`);
    }
    // 1.3 archive: <SteamID64>/<platform>[/official mode]/<date-time-map>/Round N/
    // One MP4 per view. Highlight tags are part of the filename, never a hardlink copy.
    const meta = job.plannedDemos.find((d) => d.meta.path === clip.demoPath)?.meta || { mapName: clip.map, mtimeMs: clip.date ? Date.parse(clip.date) : Date.now() };
    const finalMeta = { ...meta, platform: clip.platform || meta.platform || 'perfect', mapName: meta.mapName || clip.map };
    const targetDir = path.join(s.outputDir, ...archiveRelativeDir({ clip, meta: finalMeta, settings: s }));
    fs.mkdirSync(targetDir, { recursive: true });
    const desiredName = archiveClipFileName(clip, s.tickRate);
    let finalFile = path.join(targetDir, desiredName);
    for (let n = 2; fs.existsSync(finalFile); n += 1) finalFile = path.join(targetDir, desiredName.replace(/\.mp4$/i, ` (${n}).mp4`));
    fs.copyFileSync(tmpMp4, finalFile, fs.constants.COPYFILE_EXCL);
    const size = fs.statSync(finalFile).size;
    if (size < 1000) { unlinkQuiet(finalFile); throw new Error('生成的 MP4 文件为空'); }
    clip.highlightFile = '';
    clip.outputFile = finalFile; clip.frameCount = tgaCount; clip.sizeBytes = size;
    clip.durationSec = Number(((clip.tickEnd - clip.tickStart) / s.tickRate).toFixed(3));
    clip.videoFrames = tgaCount; clip.hasAudio = hasAudio; clip.finishedAt = nowIso();
    // Only delete heavy intermediates after a validated final copy exists.
    unlinkQuiet(tmpMp4); unlinkQuiet(capRoot);
    this.log(job, `clip done -> ${finalFile} (${size} bytes)`);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const job of this.jobs.values()) {
      if (['queued', 'running'].includes(job.status)) {
        job.cancelRequested = true;
        // dispose is synchronous. Do the recovery before the emergency kill;
        // the detached audio guard is the fallback if this process disappears
        // before dispose runs at all.
        this.restoreListener(job);
        this.killOwnedGame(job);
      }
    }
  }
}

export function makeTool(name, description, properties, required, handler) {
  const params = { type: 'object', properties: properties ?? {}, additionalProperties: false };
  if (required?.length) params.required = required;
  return {
    name, description, parameters: params,
    output: {
      schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: String(value?.text ?? JSON.stringify(value)) }],
    },
    execute: async (args, exec) => handler(args ?? {}, exec),
  };
}
