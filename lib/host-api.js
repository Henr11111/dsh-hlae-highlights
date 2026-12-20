import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, PLUGIN_DIR, snapshotSettings } from './core.js';

const WORKER = path.join(PLUGIN_DIR, 'scripts', 'inspect_worker.mjs');
export const API_PATH = '/hlae-highlights/api';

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

function runInspector(settings, refs) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WORKER], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    });
    let out = '', err = '', settled = false;
    const timer = setTimeout(() => { if (!settled) { settled = true; try { child.kill(); } catch {} reject(new Error('demo 解析超时（300 秒）')); } }, 300000);
    const finish = (fn, value) => { if (settled) return; settled = true; clearTimeout(timer); fn(value); };
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; if (out.length > 128 * 1024 * 1024) { try { child.kill(); } catch {} finish(reject, new Error('demo 解析结果过大')); } });
    child.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    child.on('error', (e) => finish(reject, new Error('无法启动 demo 解析进程：' + e.message)));
    child.on('close', (code) => {
      if (code !== 0) return finish(reject, new Error(`demo 解析进程异常退出（${code}）：${err.trim().slice(-800)}`));
      try { finish(resolve, JSON.parse(out)); } catch { finish(reject, new Error('demo 解析进程未返回有效 JSON：' + (err || out).slice(-500))); }
    });
    child.stdin.end(JSON.stringify({ settings, refs }));
  });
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
