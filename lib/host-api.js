import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, PLUGIN_DIR, VERSION, snapshotSettings } from './core.js';

const WORKER = path.join(PLUGIN_DIR, 'scripts', 'inspect_worker.mjs');
export const API_PATH = '/hlae-highlights/api';
export const PROJECT_URL = 'https://github.com/Henr11111/easy-csdemo-recording';
const LOW_DISK_BYTES = 15 * 1024 ** 3;
const WATT_APP_ID = '4651ED44255E.47979655102CE_k6txddmbb6c52!App';
// The public Releases API excludes pre-releases. EASY CSDEMO RECORDING ships
// BETA builds first, so list releases and select the newest semantic version
// ourselves (a stable build wins a tie against its own pre-release).
const RELEASES_API = 'https://api.github.com/repos/Henr11111/easy-csdemo-recording/releases?per_page=30';

function numericVersion(value) {
  const m = String(value || '').match(/(\d+)\.(\d+)\.(\d+)/);
  return m ? m.slice(1, 4).map(Number) : null;
}

export function compareVersions(a, b) {
  const x = numericVersion(a), y = numericVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}

export async function latestRelease() {
  try {
    const response = await fetch(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'easy-csdemo-recording' },
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) throw new Error(`GitHub HTTP ${response.status}`);
    const list = await response.json();
    if (!Array.isArray(list)) throw new Error('发行信息格式异常');
    const candidates = list.filter((x) => x && !x.draft && typeof x.tag_name === 'string' && numericVersion(x.tag_name));
    if (!candidates.length) throw new Error('还没有已发布的版本');
    const isPre = (x) => Boolean(x.prerelease) || /-\w/.test(x.tag_name);
    candidates.sort((a, b) => {
      const versionOrder = compareVersions(b.tag_name, a.tag_name);
      if (versionOrder) return versionOrder;
      if (isPre(a) !== isPre(b)) return isPre(a) ? 1 : -1;
      return Date.parse(b.published_at || 0) - Date.parse(a.published_at || 0);
    });
    const data = candidates[0];
    return {
      ok: true, tag: data.tag_name, url: data.html_url || `${PROJECT_URL}/releases/latest`,
      name: data.name || data.tag_name, publishedAt: data.published_at || null,
      prerelease: isPre(data),
      newer: compareVersions(data.tag_name, VERSION) > 0,
    };
  } catch (e) {
    return { ok: false, error: e?.name === 'TimeoutError' ? '连接超时' : (e?.message || String(e)) };
  }
}

function diskStatus(outputDir) {
  let cursor = path.resolve(outputDir || '.');
  // A new profile may not have created its output folder yet. statfs works on
  // the nearest existing parent and still describes the same target volume.
  while (!fs.existsSync(cursor) && path.dirname(cursor) !== cursor) cursor = path.dirname(cursor);
  try {
    const st = fs.statfsSync(cursor);
    const freeBytes = Number(st.bavail) * Number(st.bsize);
    const totalBytes = Number(st.blocks) * Number(st.bsize);
    return {
      ok: true, path: cursor, freeBytes, totalBytes,
      low: freeBytes < LOW_DISK_BYTES,
      warning: freeBytes < LOW_DISK_BYTES ? 'D 盘可用空间低于 15 GB，录制可能与其它程序互相挤占空间。建议先清理或迁移到更宽松的磁盘。' : '',
    };
  } catch (e) {
    return { ok: false, freeBytes: null, totalBytes: null, low: false, warning: '', error: e?.message || String(e) };
  }
}

function launchUrl(url) {
  const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => {});
  child.unref();
  return child.pid || null;
}

function launchWattToolkit() {
  try {
    const child = spawn('explorer.exe', [`shell:AppsFolder\\${WATT_APP_ID}`], {
      detached: true, stdio: 'ignore', windowsHide: true,
    });
    child.on('error', () => {});
    child.unref();
    return child.pid || null;
  } catch { return null; }
}

function sendJson(res, data, status = 200) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256 * 1024) throw new Error('请求体过大');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('必须是 JSON 对象');
    return value;
  } catch (e) { throw new Error('无效的 JSON 请求：' + e.message); }
}

function inspectOne(settings, ref) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WORKER], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    });
    let out = '', err = '', settled = false;
    // One child per demo: a corrupt or unusually expensive archive cannot hold
    // the rest of the batch hostage for five minutes.
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { child.kill(); } catch {}
        reject(new Error('demo 解析超时（45 秒）'));
      }
    }, 45000);
    const finish = (fn, value) => { if (settled) return; settled = true; clearTimeout(timer); fn(value); };
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; if (out.length > 128 * 1024 * 1024) { try { child.kill(); } catch {} finish(reject, new Error('demo 解析结果过大')); } });
    child.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    child.on('error', (e) => finish(reject, new Error('无法启动 demo 解析进程：' + e.message)));
    child.on('close', (code) => {
      if (code !== 0) return finish(reject, new Error(`demo 解析进程异常退出（${code}）：${err.trim().slice(-800)}`));
      try { finish(resolve, JSON.parse(out)); } catch { finish(reject, new Error('demo 解析进程未返回有效 JSON：' + (err || out).slice(-500))); }
    });
    child.stdin.end(JSON.stringify({ settings, refs: [ref] }));
  });
}

async function runInspector(settings, refs) {
  const metas = [];
  const failures = [];
  let cursor = 0;
  async function worker() {
    while (cursor < refs.length) {
      const ref = refs[cursor++];
      try {
        const result = await inspectOne(settings, ref);
        if (result?.metas?.length) metas.push(...result.metas);
        else failures.push({ ref, error: result?.failures?.[0]?.error || '没有返回解析结果' });
      } catch (e) {
        failures.push({ ref, error: e?.message || String(e) });
      }
    }
  }
  // Two small workers bound RAM while making several corrupt files far cheaper
  // than serially waiting for every timeout.
  await Promise.all(Array.from({ length: Math.min(2, refs.length) }, () => worker()));
  return { ok: failures.length === 0 && metas.length > 0, metas, failures };
}

export function createHostApi(engine, saveSettings) {
  const summary = (job) => job ? ({
    ...engine.jobSummary(job), logs: job.logs.slice(-80),
    phaseStartedAt: job.phaseStartedAt || null, logFile: job.logFile, reportFile: job.reportFile,
  }) : null;
  const state = () => {
    const s = snapshotSettings(engine.config);
    const latestJob = [...engine.jobs.values()].at(-1);
    return {
      ok: true,
      settings: s,
      defaults: dshDefaults(s),
      projectUrl: PROJECT_URL,
      disk: diskStatus(s.outputDir),
      active: engine.activeJobId ? summary(engine.jobs.get(engine.activeJobId)) : null,
      latest: summary(latestJob),
      official: engine.official.summary(),
      platforms: [
        { id: 'official', label: '官匹（Valve/Steam）', hint: '官方下载 demo 的归档目录；先在下载区助手取得或放入文件' },
        { id: 'perfect', label: '完美世界', hint: 'Wmpvp\\demo 的 ZIP 或解包后的 .dem' },
        { id: 'fivee', label: '5E 对战平台', hint: '5E 下载目录的 ZIP；也会查找相邻的 5EDemocache' },
      ],
    };
  };

  return async (req, res) => {
    try {
      if (req.method !== 'POST') return sendJson(res, { ok: false, error: '仅支持同源 POST 请求' }, 405);
      // The route is authenticated by DSH. Reject cross-origin browser writes as a
      // second line of defense for operations that can launch games or open Explorer.
      const origin = req.headers.origin;
      if (origin) {
        const host = req.headers.host;
        let originHost = '';
        try { originHost = new URL(origin).host; } catch {}
        if (!host || originHost !== host) return sendJson(res, { ok: false, error: '跨源请求被拒绝' }, 403);
      }
      const body = await readJson(req);
      const action = String(body.action || '');
      if (action === 'state') return sendJson(res, state());
      if (action === 'save') {
        if (!body.patch || typeof body.patch !== 'object' || Array.isArray(body.patch)) throw new Error('缺少设置内容');
        const patch = {};
        for (const key of Object.keys(DEFAULTS)) if (Object.prototype.hasOwnProperty.call(body.patch, key)) patch[key] = body.patch[key];
        await saveSettings(patch);
        return sendJson(res, state());
      }
      if (action === 'version') {
        return sendJson(res, { ok: true, version: VERSION, projectUrl: PROJECT_URL, release: await latestRelease() });
      }
      if (action === 'listDemos') return sendJson(res, engine.listPlatformDemos(String(body.platform || 'perfect')));
      if (action === 'inspect') {
        const refs = [...new Set((Array.isArray(body.refs) ? body.refs : [body.ref]).filter((x) => typeof x === 'string' && x).slice(0, 30))];
        if (!refs.length) throw new Error('请先选择至少一个 demo');
        const result = await runInspector(snapshotSettings(engine.config), refs);
        for (const meta of result.metas || []) if (meta?.scanKey) engine.scans.set(meta.scanKey, meta);
        return sendJson(res, { ok: result.ok, demos: (result.metas || []).map((m) => engine.demoSummary(m)), failures: result.failures || [] });
      }
      if (action === 'record') {
        const result = await engine.toolRecord(body.args && typeof body.args === 'object' ? body.args : {});
        return sendJson(res, result);
      }
      if (action === 'status') return sendJson(res, engine.toolStatus(body.jobId ? { jobId: String(body.jobId) } : {}));
      if (action === 'official') {
        const result = await engine.toolOfficial({ ...(body.args && typeof body.args === 'object' ? body.args : {}), action: body.op || 'status' });
        return sendJson(res, result);
      }
      if (action === 'play') return sendJson(res, await engine.playDemo(body.ref));
      if (action === 'cancel') return sendJson(res, engine.toolCancel(body.jobId ? { jobId: String(body.jobId) } : {}));
      if (action === 'github') {
        const target = body.target === 'repo' ? PROJECT_URL : PROJECT_URL + '/releases';
        const release = body.target === 'repo' ? null : await latestRelease();
        // Open the locally installed accelerator before the browser. This only
        // starts the visible client; it never edits proxy rules or credentials.
        const wattPid = launchWattToolkit();
        if (wattPid) await new Promise((resolve) => setTimeout(resolve, 900));
        const pid = launchUrl(target);
        let info = '';
        if (release?.ok) {
          info = release.newer
            ? `发现新版本 ${release.tag}，当前为 v${VERSION}。`
            : `当前 v${VERSION}，GitHub 最新发行版为 ${release.tag}${release.prerelease ? '（预发布/BETA）' : ''}。`;
        } else if (release) info = `版本查询未成功（${release.error}），已直接打开 Releases 页面。`;
        return sendJson(res, {
          ok: !!pid, url: target, release,
          wattOpened: !!wattPid,
          message: (pid
            ? `${wattPid ? '已尝试启动本机 Watt Toolkit，并' : ''}打开 GitHub：${info}`
            : `无法自动打开浏览器。${info} 请手动访问 ${target}`),
        });
      }
      if (action === 'open') {
        const s = snapshotSettings(engine.config);
        let target;
        if (body.target === 'output') { fs.mkdirSync(s.outputDir, { recursive: true }); target = s.outputDir; }
        else if (body.target === 'platform') {
          const root = engine.platformRoots(s, s.demoPlatform)[0];
          target = root?.dir;
        } else if (body.target === 'official') {
          engine.official.ensureDirectories();
          target = s.officialRootDir;
        } else if (body.target === 'officialDownload') {
          engine.official.ensureDirectories();
          target = engine.official.downloadDir(s);
        } else if (body.target === 'file') {
          const p = path.resolve(String(body.path || ''));
          const rel = path.relative(s.outputDir, p);
          if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('只允许打开录制输出目录内的文件');
          target = p;
        } else throw new Error('未知的打开目标');
        return sendJson(res, engine.openPath(target));
      }
      throw new Error('未知操作：' + action);
    } catch (e) {
      return sendJson(res, { ok: false, error: e?.message || String(e) }, 200);
    }
  };
}

function dshDefaults(s) {
  return {
    outputDir: s.outputDir,
    platformDir: s.demoPlatform === 'fivee' ? s.fiveeDemoDir : (s.demoPlatform === 'official' ? s.officialRootDir : s.perfectDemoDir),
  };
}
