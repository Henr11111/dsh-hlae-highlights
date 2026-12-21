import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const UNPACK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'unpack_bz2.py');
const CATEGORY_INFO = {
  priority: { dir: '优先模式', label: '优先模式（官方优先匹配）' },
  competitive: { dir: '全优先竞技', label: '全优先竞技' },
  unranked: { dir: '非优先混战', label: '非优先混战' },
};
const WATT_APP_ID = '4651ED44255E.47979655102CE_k6txddmbb6c52!App';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stamp = () => new Date().toISOString();

export const OFFICIAL_CATEGORIES = Object.entries(CATEGORY_INFO).map(([id, value]) => ({ id, ...value }));
export const OFFICIAL_HINTS = [
  '官匹获取是“半自动”流程：插件只能打开已授权的 Steam / Watt Toolkit（Steam++）和文件监控，不会绕过登录、第三方加速开关、DRM 或平台授权。',
  '先在 Watt Toolkit 中按你的授权方式打开 Steam 社区/游戏统计；在 Steam 的 CS2 游戏统计/可观看的比赛中选择下载 demo。不同账号或地区是否开放官方 demo 下载，以 Valve 的页面为准。',
  '在迅雷设置中把默认下载目录设为本页“下载监听目录”，或切到“官方 demo 选择器”复制链接后手动添加到迅雷。插件只提交它观察到的 Valve 官方 demo 下载链接，不保存账号凭据。',
  '也可以完全手动：从浏览器/迅雷下载 .zip/.dem/.dem.bz2 到监听目录，插件会等待文件写入稳定后自动移动到所选的分类子目录。',
];

function isSubPath(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function probeFile(file) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}

/**
 * Semi-automatic official CS2 demo acquisition.
 *
 * This assistant never calls private platform APIs or handles credentials. It
 * opens the user-visible tools, optionally forwards a newly copied Valve demo
 * URL to an installed Thunder client, and classifies completed downloads.
 */
export class OfficialAcquisition {
  constructor(engine) {
    this.engine = engine;
    this.current = null;
    this.timer = null;
    this.polling = false;
    this.lastClipboard = null;
    this.watcherGeneration = 0;
  }

  settings() { return this.engine.settingsSnapshot(); }

  ensureDirectories(s) {
    fs.mkdirSync(s.officialRootDir, { recursive: true });
    for (const item of OFFICIAL_CATEGORIES) fs.mkdirSync(path.join(s.officialRootDir, item.dir), { recursive: true });
    const download = s.officialDownloadDir || s.officialRootDir;
    fs.mkdirSync(download, { recursive: true });
    return { root: s.officialRootDir, download };
  }

  summary() {
    const s = (() => { try { return this.settings(); } catch { return null; } })();
    const current = this.current;
    return {
      watching: Boolean(current?.status === 'watching'),
      current: current ? {
        id: current.id, status: current.status, category: current.category, root: current.root,
        downloadDir: current.downloadDir, startedAt: current.startedAt, updatedAt: current.updatedAt, lastPollAt: current.lastPollAt,
        files: current.files.slice(-80), submittedLinks: current.submittedLinks.slice(-30),
        warnings: current.warnings.slice(-30), logs: current.logs.slice(-80),
      } : null,
      root: s?.officialRootDir || '', downloadDir: s ? (s.officialDownloadDir || s.officialRootDir) : '',
      categories: OFFICIAL_CATEGORIES, hints: OFFICIAL_HINTS,
      tools: {
        steamProtocol: 'steam://url/GameStats/730',
        wattToolkitAppId: WATT_APP_ID,
        thunder: s?.thunderPath || '',
        thunderAvailable: s ? probeFile(s.thunderPath) : false,
      },
    };
  }

  log(line) {
    if (!this.current) return;
    this.current.logs.push(`[${stamp()}] ${line}`);
    if (this.current.logs.length > 160) this.current.logs.splice(0, this.current.logs.length - 160);
  }

  openUri(uri) {
    // FileProtocolHandler hands steam:// to the installed Steam client. It does
    // not invoke a shell with user-controlled command interpolation.
    const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', uri], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
    return child.pid || null;
  }

  openExplorer(target) {
    const child = spawn('explorer.exe', [target], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
    return child.pid || null;
  }

  launchThunder(url = '') {
    const s = this.settings();
    if (!probeFile(s.thunderPath)) return false;
    try {
      const child = spawn(s.thunderPath, url ? [url] : [], { detached: true, stdio: 'ignore', windowsHide: false });
      child.on('error', () => {});
      child.unref();
      if (this.current && !this.current.launchedPids.includes(child.pid)) this.current.launchedPids.push(child.pid);
      // Keep one small record for the finish action. It is never used to kill
      // arbitrary processes by executable name.
      if (this.current) fs.writeFileSync(path.join(this.current.root, '_jobs', 'official-pids.json'), JSON.stringify(this.current.launchedPids), 'utf8');
      return true;
    } catch { return false; }
  }

  async openAssistant(body = {}) {
    const s = this.settings();
    const dirs = this.ensureDirectories(s);
    const opened = [];
    const warnings = [];
    // Start the accelerator first so Steam's community/game-stats surface has
    // time to become reachable. This only launches the installed client; it
    // never changes proxy settings, signs in, or grants third-party consent.
    if (body.watt !== false) {
      try {
        const pid = this.openExplorer(`shell:AppsFolder\\${WATT_APP_ID}`);
        if (pid) opened.push('Watt Toolkit（若已安装）');
      } catch { warnings.push('无法启动 Watt Toolkit，请在开始菜单手动打开。'); }
      if (body.steam !== false) await sleep(1200);
    }
    if (body.steam !== false) {
      // Steam's CS2 Game Stats page is a normal signed-in client surface; download
      // availability depends on Valve. We never scrape or bypass its sign-in.
      const pid = this.openUri('steam://url/GameStats/730');
      if (pid) opened.push('Steam 官方 CS2 统计');
    }
    // Thunder's desktop client can be opened before a link is copied; later
    // clipboard submissions hand the official link to that same client.
    if (body.thunder !== false && probeFile(s.thunderPath)) {
      try {
        if (this.launchThunder('')) opened.push('迅雷（已启动，等待官方链接）');
      } catch { warnings.push('无法启动迅雷，请手动打开。'); }
    }
    this.ensureJournal(s);
    return { ok: true, opened, warnings, ...dirs, message: `已按顺序尝试打开：${opened.join(' → ') || '无'}。Watt Toolkit 与 Steam 登录、地区权限及迅雷下载均需你自行确认。` };
  }

  ensureJournal(s) {
    try { fs.mkdirSync(path.join(s.officialRootDir, '_jobs'), { recursive: true }); } catch {}
  }

  roots(s) {
    const dirs = [s.officialRootDir];
    const download = s.officialDownloadDir || s.officialRootDir;
    if (path.resolve(download).toLowerCase() !== path.resolve(s.officialRootDir).toLowerCase()) dirs.push(download);
    return dirs;
  }

  scan(s) {
    const result = [];
    const categoryDirs = new Set(OFFICIAL_CATEGORIES.map((item) => path.resolve(s.officialRootDir, item.dir).toLowerCase()));
    const walk = (dir, depth = 0) => {
      if (depth > 3) return;
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const ent of entries) {
        const abs = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (categoryDirs.has(path.resolve(abs).toLowerCase())) continue;
          if (ent.name === '_jobs' || ent.name.startsWith('.')) continue;
          walk(abs, depth + 1);
        } else if (ent.isFile() && /\.(?:zip|dem|dem\.bz2)$/i.test(ent.name)) {
          try {
            const st = fs.statSync(abs);
            if (st.isFile()) result.push({ path: abs, name: ent.name, size: st.size, mtimeMs: st.mtimeMs });
          } catch {}
        }
      }
    };
    for (const root of this.roots(s)) walk(root);
    return result;
  }

  readClipboard() {
    try {
      const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-Clipboard -Raw'], {
        encoding: 'utf8', windowsHide: true, timeout: 5000, maxBuffer: 1024 * 1024,
      });
      return r.status === 0 ? String(r.stdout || '') : '';
    } catch { return ''; }
  }

  acceptedLinks(text) {
    const urls = String(text || '').match(/https?:\/\/[^\s"'<>]+/gi) || [];
    const out = [];
    for (const raw of urls) {
      try {
        const url = new URL(raw.replace(/[),.;]+$/, ''));
        const host = url.hostname.toLowerCase();
        const officialHost = /(?:^|\.)(?:steamcontent\.com|steamstatic\.com|steamcommunity\.com|steampowered\.com|valvesoftware\.com)$/.test(host);
        if (officialHost && /\.(?:dem|zip)(?:\.bz2)?$/i.test(url.pathname)) out.push(url.href);
      } catch {}
    }
    return out;
  }

  async pollOnce(force = false) {
    const current = this.current;
    if (!current || this.polling || current.status !== 'watching') return;
    this.polling = true;
    try {
      const s = current._settings;
      if (!force) {
        const clip = this.readClipboard();
        if (this.lastClipboard === null) this.lastClipboard = clip;
        else if (clip !== this.lastClipboard) {
          this.lastClipboard = clip;
          for (const link of this.acceptedLinks(clip)) {
            if (current.submittedLinks.includes(link)) continue;
            current.submittedLinks.push(link);
            const launched = this.launchThunder(link);
            this.log(`观察到新的官方 demo 链接：${link}；${launched ? '已交给迅雷' : '未找到迅雷或未启用，请手动粘贴到迅雷'}`);
            if (!launched) current.warnings.push('未能自动交给迅雷：请检查迅雷路径，或把链接手动粘贴到迅雷。');
            current.updatedAt = stamp();
          }
        }
      }
      const now = Date.now();
      const entries = this.scan(s);
      for (const ent of entries) {
        const key = path.resolve(ent.path).toLowerCase();
        if (current.initial.has(key) || current.processed.has(key)) continue;
        const signature = `${ent.size}:${Math.round(ent.mtimeMs)}`;
        const pending = current.pending.get(key);
        if (!pending || pending.signature !== signature) {
          current.pending.set(key, { signature, since: now, entry: ent });
          continue;
        }
        if (now - pending.since < 1400) continue;
        current.processed.add(key);
        current.pending.delete(key);
        try {
          const done = await this.fileDownload(ent, current);
          current.files.push(done);
          this.log(`已归档 ${done.name} → ${done.path}（${(done.size / 1048576).toFixed(1)} MB）`);
        } catch (error) {
          current.warnings.push(`归档 ${ent.name} 失败：${error.message}`);
          this.log(`归档 ${ent.name} 失败：${error.message}`);
        }
        current.updatedAt = stamp();
        this.writeJournal(current);
      }
      current.lastPollAt = stamp();
    } catch (error) {
      if (this.current) this.current.warnings.push('轮询失败：' + error.message);
    } finally { this.polling = false; }
  }

  async fileDownload(ent, current) {
    const s = current._settings;
    const category = CATEGORY_INFO[current.category];
    const destDir = path.join(s.officialRootDir, category.dir);
    fs.mkdirSync(destDir, { recursive: true });
    let target = path.join(destDir, ent.name);
    for (let n = 2; fs.existsSync(target); n += 1) {
      const ext = ent.name.toLowerCase().endsWith('.dem.bz2') ? '.dem.bz2' : path.extname(ent.name);
      target = path.join(destDir, `${ent.name.slice(0, -ext.length)} (${n})${ext}`);
    }
    const lower = target.toLowerCase();
    if (lower.endsWith('.dem.bz2')) {
      const unpacked = target.replace(/\.bz2$/i, '');
      let finalUnpacked = unpacked;
      for (let n = 2; fs.existsSync(finalUnpacked); n += 1) finalUnpacked = unpacked.replace(/\.dem$/i, ` (${n}).dem`);
      const part = finalUnpacked + '.part';
      try { fs.rmSync(part, { force: true }); } catch {}
      const r = spawnSync(s.pythonPath, [UNPACK, ent.path, part], { encoding: 'utf8', windowsHide: true, timeout: 300000, maxBuffer: 2 * 1024 * 1024 });
      if (r.error) throw new Error('解压启动失败：' + r.error.message);
      if (r.status !== 0 || !probeFile(part)) throw new Error('bzip2 解压失败：' + String(r.stderr || r.stdout || '').trim().slice(-400));
      fs.renameSync(part, finalUnpacked);
      try { fs.unlinkSync(ent.path); } catch {}
      target = finalUnpacked;
    } else if (path.resolve(ent.path).toLowerCase() !== path.resolve(target).toLowerCase()) {
      try { fs.renameSync(ent.path, target); }
      catch { fs.copyFileSync(ent.path, target, fs.constants.COPYFILE_EXCL); try { fs.unlinkSync(ent.path); } catch {} }
    }
    const size = fs.statSync(target).size;
    return { name: path.basename(target), path: target, category: current.category, sourceName: ent.name, size, completedAt: stamp() };
  }

  async start(body = {}) {
    const s = this.settings();
    if (this.current?.status === 'watching') return { ok: false, error: '官方 demo 监听已经在运行，请先完成归档或取消。', official: this.summary() };
    const category = String(body.category || s.officialCategory || 'priority');
    if (!CATEGORY_INFO[category]) throw new Error('未知官匹分类：' + category);
    this.ensureDirectories(s);
    this.ensureJournal(s);
    this.watcherGeneration += 1;
    this.current = {
      id: `official-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${Math.random().toString(16).slice(2, 8)}`,
      category, status: 'watching', startedAt: stamp(), updatedAt: stamp(), lastPollAt: null,
      root: s.officialRootDir, downloadDir: s.officialDownloadDir || s.officialRootDir,
      files: [], submittedLinks: [], warnings: [], logs: [], launchedPids: [],
      initial: new Set(), processed: new Set(), pending: new Map(), _settings: s,
    };
    for (const ent of this.scan(s)) this.current.initial.add(path.resolve(ent.path).toLowerCase());
    this.lastClipboard = null;
    this.writeJournal(this.current);
    const opened = body.openTools === false ? { opened: [], warning: [] } : await this.openAssistant({ steam: body.steam, watt: body.watt });
    this.log(`开始监听 ${this.current.downloadDir}；新下载会归档到 ${path.join(s.officialRootDir, CATEGORY_INFO[category].dir)}`);
    this.timer = setInterval(() => { this.pollOnce().catch(() => {}); }, 750);
    this.pollOnce().catch(() => {});
    return { ok: true, official: this.summary(), opened: opened.opened || [], message: '官方 demo 半自动监听已就绪；下载完成后请点击“完成并关闭辅助工具”。' };
  }

  writeJournal(current = this.current) {
    if (!current) return;
    try {
      fs.mkdirSync(path.join(current.root, '_jobs'), { recursive: true });
      const data = { ...current, initial: undefined, processed: [...current.processed], pending: undefined, _settings: undefined };
      fs.writeFileSync(path.join(current.root, '_jobs', `${current.id}.json`), JSON.stringify(data, null, 2), 'utf8');
    } catch {}
  }

  closeLaunched(current) {
    if (!current) return [];
    const closed = [];
    for (const pid of current.launchedPids || []) {
      if (!Number.isInteger(pid) || pid <= 0) continue;
      const r = spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, encoding: 'utf8', timeout: 6000 });
      if (r.status === 0) closed.push(pid);
    }
    return closed;
  }

  async finish(body = {}) {
    const current = this.current;
    if (!current || current.status !== 'watching') return { ok: true, official: this.summary(), message: '没有正在运行的官方 demo 监听。' };
    clearInterval(this.timer); this.timer = null;
    // Let an in-flight poll finish, then make one last pass to catch files that
    // became stable while the user pressed Finish.
    for (let i = 0; i < 20 && this.polling; i += 1) await sleep(100);
    await this.pollOnce(true);
    current.status = 'completed'; current.finishedAt = stamp(); current.updatedAt = stamp();
    current.closedPids = body.closeTools === false ? [] : this.closeLaunched(current);
    this.log(`已完成官匹获取：归档 ${current.files.length} 个文件`);
    this.writeJournal(current);
    return { ok: true, official: this.summary(), message: `官方 demo 监听已结束，归档 ${current.files.length} 个文件。` };
  }

  async cancel() {
    if (!this.current || this.current.status !== 'watching') return { ok: true, official: this.summary(), message: '没有正在运行的官方 demo 监听。' };
    clearInterval(this.timer); this.timer = null;
    this.current.status = 'cancelled'; this.current.finishedAt = stamp(); this.current.updatedAt = stamp();
    this.log('用户取消了官匹获取监听');
    this.writeJournal(this.current);
    return { ok: true, official: this.summary(), message: '官方 demo 监听已取消，已下载的文件已保留。' };
  }

  async tool(args = {}) {
    const action = String(args.action || 'status');
    if (action === 'status') return { ok: true, official: this.summary(), text: this.describe() };
    if (action === 'open') { const r = await this.openAssistant(args); return { ...r, official: this.summary(), text: r.message }; }
    if (action === 'start') { const r = await this.start(args); return { ...r, text: r.message || r.error }; }
    if (action === 'finish') { const r = await this.finish(args); return { ...r, text: r.message }; }
    if (action === 'cancel') { const r = await this.cancel(); return { ...r, text: r.message }; }
    return { ok: false, text: 'action 只能是 status、open、start、finish、cancel。', official: this.summary() };
  }

  describe() {
    const sum = this.summary();
    const cur = sum.current;
    if (!cur) return '官匹获取：尚未开始。可先 open 打开 Steam 官方 CS2 统计/Watt Toolkit，再用 start 监听下载（半自动，不绕过登录）。';
    return `官匹获取：${cur.status}；分类 ${cur.category}；监听 ${cur.downloadDir}；已归档 ${cur.files.length} 个文件。` +
      (cur.files.length ? '\n' + cur.files.map((f) => `  ${f.name} → ${f.path}`).join('\n') : '') +
      (cur.warnings.length ? '\n提示：' + [...new Set(cur.warnings)].slice(-4).join('；') : '');
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.current?.status === 'watching') {
      this.current.status = 'cancelled'; this.current.finishedAt = stamp();
      this.current.closedPids = this.closeLaunched(this.current);
      this.writeJournal(this.current);
    }
  }
}
