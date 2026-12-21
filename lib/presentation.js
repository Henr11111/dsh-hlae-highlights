// Pure presentation helpers shared by the recorder, tests and UI-facing summaries.
// Everything here is deterministic and has no I/O side effects.

export const KIND_LABELS = { kill: '击杀', death: '死亡', victim: '受害者视角' };
export const UI_LABELS = { hud: '有UI', clean: '无UI' };
export const PLATFORM_LABELS = { perfect: '完美世界', fivee: '5E', official: '官匹', auto: '自动' };
export const OFFICIAL_MODE_LABELS = { priority: '优先模式', competitive: '全优先竞技', unranked: '非优先混战' };
export const TAG_COLORS = {
  五杀: '#f5c84b', 四杀: '#fb923c', 三杀: '#a78bfa', 双杀: '#60a5fa', 扫转: '#22d3ee',
  盲狙: '#b58cff', 致盲击杀: '#fbbf24', 穿墙击杀: '#f472b6', 穿烟击杀: '#5eead4', 超远击杀: '#fb923c', 极限拆包: '#f87171',
};

export function compactTag(tag) {
  return ({ 五杀: '5K', 四杀: '4K', 三杀: '3K', 双杀: '2K' }[tag] || tag);
}

export function normalizeTag(tag) {
  return String(tag || '').replace(/(?:精彩|高光)$/, '').replace(/\+\d+K$/, '');
}

/** Aggregate player highlights into [{tag,count}] in a stable, readable order. */
export function summarizeTags(highlights = []) {
  const counts = new Map();
  for (const h of highlights) for (const raw of h.tags || []) {
    const tag = normalizeTag(raw);
    counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  return [...counts].map(([tag, count]) => ({ tag, count, label: compactTag(tag), color: TAG_COLORS[tag] || '#93c5fd' }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
}

export function aggregateDemoTags(players = []) {
  const counts = new Map();
  for (const p of players) for (const h of p.highlights || []) for (const raw of h.tags || []) {
    const tag = compactTag(raw);
    counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  return [...counts].map(([tag, count]) => ({ tag, count, color: TAG_COLORS[tag] || TAG_COLORS[Object.keys(TAG_COLORS).find(k => compactTag(k) === tag)] || '#93c5fd' }));
}

/**
 * Human readable ETA. `seconds` may be null while warming up; never claim zero
 * remaining just because the first clip has not completed yet.
 */
export function formatEta(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '估算中';
  const sec = Math.max(0, Math.round(seconds));
  if (sec < 5) return '即将完成';
  if (sec < 60) return `约 ${sec} 秒`;
  const mins = Math.floor(sec / 60), rem = sec % 60;
  if (mins < 60) return `约 ${mins} 分${rem ? ` ${rem} 秒` : '钟'}`;
  const hours = Math.floor(mins / 60), m = mins % 60;
  return `约 ${hours} 小时${m ? ` ${m} 分钟` : ''}`;
}

export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const m = Math.floor(s / 60), h = Math.floor(m / 60);
  return h ? `${h}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function localDateTimeParts(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hm: `${p(d.getHours())}${p(d.getMinutes())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

export function archiveTimeLabel(ms) {
  const p = localDateTimeParts(ms);
  return `${p.date}-${p.hm}`;
}

/** MMSS elapsed from this round's start to the event tick. */
export function roundEventTime(roundStartTick, eventTick, tickRate = 64) {
  const seconds = Math.max(0, ((Number(eventTick) || 0) - (Number(roundStartTick) || 0)) / (Number(tickRate) || 64));
  return formatClock(seconds).replace(/^0(?=\d:)/, '');
}

function safeSegment(value, fallback = 'unknown') {
  const t = String(value ?? '').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').replace(/[. ]+$/g, '').trim();
  return Array.from(t || fallback).slice(0, 70).join('');
}

export function archivePlayerDir(steamId) {
  const id = String(steamId || '').trim();
  if (!/^\d{17}$/.test(id)) throw new Error(`归档目录需要 SteamID64，收到：${id || '空值'}`);
  return id;
}

export function archivePlatformDir(platform, officialCategory) {
  const key = ['perfect', 'fivee', 'official'].includes(platform) ? platform : 'perfect';
  return [PLATFORM_LABELS[key], key === 'official' ? (OFFICIAL_MODE_LABELS[officialCategory] || OFFICIAL_MODE_LABELS.priority) : null].filter(Boolean);
}

export function archiveClipFileName(clip, tickRate = 64) {
  const tags = [...new Set((clip.highlightTags || []).map(normalizeTag).filter(Boolean))];
  const prefix = tags.length ? `【${tags.join('·')}】` : '';
  const action = KIND_LABELS[clip.kind] || '片段';
  const weapon = safeSegment(String(clip.weapon || 'unknown').replace(/^weapon_/, ''), 'unknown');
  const elapsed = roundEventTime(clip.roundStartTick, clip.eventTick, tickRate);
  const ui = UI_LABELS[clip.uiMode] || '有UI';
  return `${prefix}${action}-${weapon}-${elapsed}_${ui}.mp4`;
}

/**
 * Relative archive path for a clip. No result/score is part of the path; the
 * mode directory is present only for official/Valve demos.
 */
export function archiveRelativeDir({ clip, meta, settings }) {
  const platform = clip.platform || meta.platform || 'perfect';
  const stamp = archiveTimeLabel(Number(meta.mtimeMs) || Date.now());
  const map = safeSegment(meta.mapName || clip.map || 'unknown_map', 'unknown_map');
  const round = Number.isInteger(Number(clip.round)) ? Math.max(1, Number(clip.round)) : 1;
  return [
    archivePlayerDir(clip.playerId),
    ...archivePlatformDir(platform, settings.officialCategory).map((x) => safeSegment(x)),
    `${stamp}-${map}`,
    `Round ${round}`,
  ];
}

/** ETA model for a batch, warmed by completed clips and current frame throughput. */
export function computeEta(job, now = Date.now()) {
  if (!job || !['queued', 'running'].includes(job.status) || !job.clips?.length) return null;
  const samples = job.clips.filter((c) => c.status === 'done' && Number.isFinite(Number(c.wallSec)) && Number(c.wallSec) > 0);
  const recent = samples.slice(-5);
  const avg = recent.length ? recent.reduce((n, c) => n + Number(c.wallSec), 0) / recent.length : null;
  const remaining = job.clips.filter((c) => ['pending', 'recording', 'encoding', 'retrying'].includes(c.status));
  const cur = job.currentClip;
  const rolling = Array.isArray(job.throughputSamples) ? job.throughputSamples.filter((x) => x && x.ordinal === cur?.ordinal && now - x.t <= 3400) : [];
  let recordingFps = null;
  if (rolling.length >= 2) {
    const first = rolling[0], last = rolling[rolling.length - 1], dt = (last.t - first.t) / 1000;
    if (dt >= 0.35 && last.frames > first.frames) recordingFps = (last.frames - first.frames) / dt;
  }
  const others = remaining.filter((c) => c !== cur).length;
  const completedGuess = avg ?? (cur?.expectedFrames && cur?.startedWall ? Math.max(4, Math.min(90, (cur.expectedFrames / Math.max(1, job.settings?.frameRate || 60)) + 10)) : 20);
  let secs = 0, source = 'none';
  if (cur && remaining.includes(cur)) {
    if (cur.status === 'encoding') {
      const encElapsed = cur.encodeStartedWall ? (now - cur.encodeStartedWall) / 1000 : 0;
      secs += Math.max(0, (avg ? avg * 0.28 : 6) - encElapsed);
      source = avg ? 'average' : 'recording';
    } else if (recordingFps && cur.expectedFrames) {
      secs += Math.max(0, (Math.max(0, cur.expectedFrames - (cur.framesSeen || 0)) + (avg ? avg * 0.28 * recordingFps : 0)) / recordingFps);
      source = 'throughput';
    } else if (avg) {
      secs += Math.max(0, avg - (cur.startedWall ? (now - cur.startedWall) / 1000 : 0));
      source = 'average';
    } else return null;
    if (source === 'throughput' && !avg) secs += 6;
  }
  secs += others * (completedGuess + 8);
  if (source === 'none' && !samples.length) return null;
  if (source === 'none') source = 'average';
  return {
    seconds: Math.max(1, Math.round(secs)), label: formatEta(Math.max(1, secs)),
    averageClipSeconds: avg, samples: samples.length, source,
    recordingFps: recordingFps ? Math.round(recordingFps * 10) / 10 : null,
  };
}
