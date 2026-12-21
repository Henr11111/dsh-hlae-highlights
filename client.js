window.__ModuleLoader__.load({
  id: '@local/dsh-hlae-highlights',
  factory(require) {
const React = require('react');
const h = React.createElement;
const { useCallback, useEffect, useMemo, useRef, useState } = React;
const API = '/hlae-highlights/api';
const VERSION = '1.3.2-BETA';
const REPO_URL = 'https://github.com/Henr11111/easy-csdemo-recording';
const RELEASES_URL = REPO_URL + '/releases';

const inject = ['slots'];

const STATUS = {
  starting: '准备中', running: '运行中', completed: '已完成', completed_with_errors: '部分失败',
  failed: '失败', cancelled: '已取消', waiting: '等待中', recorded: '已录帧', encoding: '转码中',
  done: '完成', pending: '等待', recording: '录制中', encoding_done: '已编码',
};
const statusText = (s) => STATUS[s] || s || '';
const fmtBytes = (n) => !n ? '—' : n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const fmtDate = (ms) => Number.isFinite(Number(ms)) ? new Date(Number(ms)).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const sizeOf = (d) => d.fileSize || d.size || 0;
const kindText = (k) => k === 'kill' ? '击杀' : k === 'death' ? '死亡' : k === 'victim' ? '受害者视角' : k === 'defuse' ? '精彩拆包' : k;
const uiText = (m) => m === 'hud' ? '有 UI' : m === 'clean' ? '无 UI' : m === 'both' ? '有 UI + 无 UI' : m || '';
const platformText = (p) => p === 'perfect' ? '完美世界' : p === 'fivee' ? '5E' : p === 'official' ? '官匹 Valve/Steam' : p === 'auto' ? '自动（完美 + 5E + 官匹）' : p || '';
const badge = (text, cls = '') => h('span', { className: 'hl-badge ' + cls, key: text }, text);
const btn = (label, onClick, opts = {}) => h('button', {
  type: 'button', className: 'hl-btn ' + (opts.kind || ''), disabled: !!opts.disabled,
  title: opts.title || undefined, onClick, key: opts.key,
}, label);

async function api(action, data = {}) {
  let response;
  try {
    response = await fetch(API, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data }),
    });
  } catch (e) { throw new Error('无法连接 DSH 插件接口：' + (e?.message || e)); }
  let raw = '', json;
  try { raw = await response.text(); json = JSON.parse(raw); }
  catch { throw new Error(`插件接口返回了非 JSON 响应（HTTP ${response.status}）：${raw.slice(0, 160).replace(/\s+/g, ' ')}`); }
  if (!response.ok) throw new Error(json?.error || `插件接口请求失败（HTTP ${response.status}）`);
  return json;
}

const CSS = `
.hl-root{display:flex;flex-direction:column;gap:16px;width:100%;max-width:1180px;margin:0 auto;padding:4px 2px 28px;color:inherit;font-size:13px;line-height:1.55;box-sizing:border-box}
.hl-root *{box-sizing:border-box}
.hl-head{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;flex-wrap:wrap}
.hl-title{margin:0;font-size:22px;font-weight:680;letter-spacing:.2px}
.hl-sub{margin:5px 0 0;opacity:.68;max-width:760px}
.hl-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.hl-tabs{display:flex;gap:4px;border-bottom:1px solid color-mix(in srgb,currentColor 15%,transparent);padding-bottom:0;flex-wrap:wrap}
.hl-tab{appearance:none;border:0;background:transparent;color:inherit;opacity:.65;font:inherit;font-weight:600;padding:9px 14px;border-radius:9px 9px 0 0;cursor:pointer;position:relative}
.hl-tab:hover{opacity:1;background:color-mix(in srgb,currentColor 6%,transparent)}
.hl-tab.on{opacity:1;color:var(--dsh-accent,#68a4ff)}
.hl-tab.on:after{content:"";position:absolute;left:12px;right:12px;bottom:-1px;height:2px;border-radius:2px;background:currentColor}
.hl-card{border:1px solid color-mix(in srgb,currentColor 14%,transparent);border-radius:13px;padding:16px;background:color-mix(in srgb,currentColor 3.2%,transparent);min-width:0}
.hl-card h3{margin:0 0 10px;font-size:14px;font-weight:680;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.hl-card h4{margin:12px 0 6px;font-size:13px;font-weight:650}
.hl-muted{opacity:.62}.hl-small{font-size:12px}.hl-mono{font-family:ui-monospace,Consolas,"Microsoft YaHei",monospace;word-break:break-all}
.hl-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.hl-grow{flex:1;min-width:0}.hl-spread{justify-content:space-between}
.hl-badge{display:inline-flex;align-items:center;border-radius:999px;padding:1px 8px;font-size:11px;line-height:1.75;font-weight:600;white-space:nowrap;border:1px solid color-mix(in srgb,currentColor 17%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);vertical-align:middle}
.hl-badge.good{color:#62d39f;border-color:#48b88a70;background:#48b88a15}.hl-badge.warn{color:#f3b856;border-color:#e7a63c70;background:#e7a63c15}
.hl-badge.bad{color:#ff8585;border-color:#ef6b6b70;background:#ef6b6b15}.hl-badge.accent{color:var(--dsh-accent,#7eb2ff);border-color:#70a6ff70;background:#70a6ff15}
.hl-btn{appearance:none;font:inherit;font-weight:600;font-size:12px;color:inherit;border:1px solid color-mix(in srgb,currentColor 21%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);border-radius:8px;padding:6px 12px;cursor:pointer;white-space:nowrap;transition:filter .12s,background .12s}
.hl-btn:hover:not(:disabled){background:color-mix(in srgb,currentColor 11%,transparent)}.hl-btn:disabled{opacity:.4;cursor:not-allowed}
.hl-btn.primary{background:var(--dsh-accent,#397be6);border-color:transparent;color:#fff}.hl-btn.primary:hover:not(:disabled){filter:brightness(1.12);background:var(--dsh-accent,#397be6)}
.hl-btn.danger{color:#ff8b8b;border-color:#ff858566}.hl-btn.small{padding:3px 8px;font-size:11px;border-radius:6px}
.hl-banner{border-radius:10px;padding:9px 12px;font-size:12px;border:1px solid color-mix(in srgb,currentColor 15%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);word-break:break-word}
.hl-banner.error{border-color:#ef6b6b70;background:#ef6b6b12;color:#ff9292}.hl-banner.ok{border-color:#48b88a70;background:#48b88a12;color:#6bd9a9}.hl-banner.info{border-color:#70a6ff50;background:#70a6ff10}
.hl-retention{border:1px solid #e7a63c66;border-radius:11px;padding:11px 14px;background:#e7a63c0e}
.hl-retention-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:7px;font-size:13px}
.hl-retention-head b{font-weight:680}.hl-retention-head span:last-child{font-size:12px;opacity:.70}
.hl-retention-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:7px 14px}
.hl-retention-item{font-size:12px;line-height:1.55;min-width:0}.hl-retention-item b{font-weight:650}
.hl-retention-foot{margin-top:7px;font-size:11px;line-height:1.5;opacity:.68}
.hl-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
.hl-stat{padding:10px 12px;border-radius:10px;background:color-mix(in srgb,currentColor 4%,transparent);border:1px solid color-mix(in srgb,currentColor 11%,transparent);min-width:0}
.hl-stat b{display:block;font-size:17px;font-weight:680;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hl-stat span{font-size:11px;opacity:.6}
.hl-input,.hl-select,.hl-textarea{font:inherit;font-size:12px;color:inherit;background:color-mix(in srgb,currentColor 5%,transparent);border:1px solid color-mix(in srgb,currentColor 21%,transparent);border-radius:8px;padding:6px 9px;outline:none;min-width:0;max-width:100%;color-scheme:light dark}
.hl-input:focus,.hl-select:focus,.hl-textarea:focus{border-color:var(--dsh-accent,#68a4ff);box-shadow:0 0 0 2px #68a4ff22}
.hl-input.wide{width:100%}.hl-textarea{width:100%;resize:vertical;min-height:70px}
.hl-check{display:inline-flex;align-items:center;gap:6px;cursor:pointer;user-select:none}.hl-check input{accent-color:var(--dsh-accent,#5795ff);width:15px;height:15px;margin:0}
.hl-demo-list{display:flex;flex-direction:column;gap:7px;max-height:420px;overflow:auto;padding-right:3px}
.hl-demo{border:1px solid color-mix(in srgb,currentColor 12%,transparent);border-radius:10px;padding:9px 11px;background:color-mix(in srgb,currentColor 2.5%,transparent);min-width:0}
.hl-demo.on{border-color:var(--dsh-accent,#68a4ff);background:#68a4ff0d}
.hl-demo-name{font-weight:640;overflow-wrap:anywhere}.hl-demo-meta{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin-top:4px;font-size:11px;opacity:.72}
.hl-players{margin-top:10px;border-top:1px dashed color-mix(in srgb,currentColor 16%,transparent);padding-top:9px}
.hl-player-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px}
.hl-player{display:flex;align-items:center;gap:7px;padding:5px 7px;border-radius:7px;background:color-mix(in srgb,currentColor 4%,transparent);min-width:0;cursor:pointer}
.hl-player:hover{background:color-mix(in srgb,currentColor 9%,transparent)}.hl-player span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hl-player small{margin-left:auto;opacity:.55;white-space:nowrap;font-size:11px}
.hl-form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.hl-field{display:flex;flex-direction:column;gap:4px;min-width:0}.hl-field label{font-size:12px;font-weight:620}.hl-field small{font-size:11px;opacity:.58;line-height:1.45}
.hl-field.wide{grid-column:1/-1}.hl-switch-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:11px}
.hl-switch{padding:10px 11px;border:1px solid color-mix(in srgb,currentColor 12%,transparent);border-radius:10px;background:color-mix(in srgb,currentColor 2.5%,transparent)}
.hl-switch small{display:block;opacity:.6;margin:2px 0 0 21px;font-size:11px;line-height:1.45}
.hl-divider{height:1px;border:0;background:color-mix(in srgb,currentColor 12%,transparent);margin:15px 0}
.hl-progress{height:8px;border-radius:999px;overflow:hidden;background:color-mix(in srgb,currentColor 12%,transparent);width:100%}
.hl-progress>div{height:100%;border-radius:999px;background:linear-gradient(90deg,#397be6,#66c6ff);transition:width .4s ease}
.hl-log{font-family:ui-monospace,Consolas,monospace;font-size:11px;line-height:1.55;background:color-mix(in srgb,#000 18%,transparent);border:1px solid color-mix(in srgb,currentColor 12%,transparent);border-radius:9px;padding:10px;max-height:230px;overflow:auto;white-space:pre-wrap;word-break:break-word;margin:0}
.hl-clip{display:flex;gap:9px;align-items:center;padding:8px 0;border-top:1px solid color-mix(in srgb,currentColor 9%,transparent);min-width:0;flex-wrap:wrap}
.hl-clip:first-child{border-top:0}.hl-clip-main{min-width:180px;flex:1}
.hl-details summary{cursor:pointer;font-weight:600;opacity:.85;user-select:none;padding:3px 0}.hl-details[open] summary{margin-bottom:10px}
.hl-empty{padding:20px 12px;text-align:center;opacity:.55;border:1px dashed color-mix(in srgb,currentColor 18%,transparent);border-radius:10px}
.hl-path{display:flex;gap:7px;align-items:center;min-width:0}.hl-path code{font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
.hl-inline-num{width:82px}.hl-step{display:inline-flex;align-items:center;gap:5px}.hl-flag{font-size:11px;color:var(--dsh-accent,#7eb2ff);margin-left:5px;font-weight:600}
/* 1.3 — polished demo cards */
.hl-demo-list{display:flex;flex-direction:column;gap:12px;max-height:min(72vh,900px);overflow:auto;padding:2px 5px 4px 2px}
.hl-demo{position:relative;display:grid;grid-template-columns:190px minmax(0,1fr);gap:0;padding:0;overflow:hidden;flex:0 0 auto;border-radius:16px;border:1px solid color-mix(in srgb,currentColor 15%,transparent);background:linear-gradient(135deg,color-mix(in srgb,currentColor 6%,transparent),color-mix(in srgb,currentColor 2%,transparent));transition:border-color .18s,transform .18s,box-shadow .18s}
.hl-demo:hover{transform:translateY(-1px);border-color:color-mix(in srgb,#68a4ff 48%,transparent);box-shadow:0 8px 28px #0002}
.hl-demo.on{border-color:#68a4ff;box-shadow:0 0 0 1px #68a4ff55,0 10px 28px #1f5bd522}
.hl-demo-visual{position:relative;min-height:160px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:radial-gradient(circle at 30% 22%,var(--ma,#9c7bff88),transparent 50%),radial-gradient(circle at 76% 82%,var(--mb,#3b82f688),transparent 52%),linear-gradient(145deg,var(--m1,#35415f),var(--m2,#131926))}
.hl-demo-visual:before{content:"";position:absolute;inset:0;background:linear-gradient(115deg,#ffffff20 0,transparent 32%,transparent 64%,#00000040 100%),repeating-linear-gradient(30deg,#ffffff09 0 1px,transparent 1px 18px);mix-blend-mode:screen;pointer-events:none}
.hl-demo-visual .hl-map-code{position:relative;text-align:center;text-shadow:0 2px 12px #0008}.hl-map-code b{display:block;font-size:31px;line-height:1;letter-spacing:-1.2px;font-weight:800}.hl-map-code span{display:block;margin-top:7px;font-size:10px;letter-spacing:2.2px;font-weight:700;opacity:.72;text-transform:uppercase}
.hl-demo-visual .hl-picked{position:absolute;left:9px;top:9px;display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid #ffffff28;border-radius:999px;background:#0a1020b8;backdrop-filter:blur(10px);font-size:11px;font-weight:650;color:#fff}.hl-picked input{accent-color:#68a4ff;margin:0}
.hl-demo-badges{position:absolute;right:7px;bottom:7px;display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}.hl-demo-badges .hl-badge{background:#0a1020a8;color:#fff;border-color:#ffffff2b;backdrop-filter:blur(8px)}
.hl-demo-body{padding:12px 15px 11px;min-width:0;display:flex;flex-direction:column;gap:8px}.hl-demo-title{font-size:15px;font-weight:720;line-height:1.35;min-width:0}.hl-demo-file{font-size:11px;opacity:.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;margin-top:2px}.hl-demo-facts{display:flex;flex-wrap:wrap;gap:5px;align-items:center}.hl-demo-facts .hl-badge{font-weight:620}
.hl-demo .hl-players{margin-top:2px;border-top:1px dashed color-mix(in srgb,currentColor 15%,transparent);padding-top:8px}.hl-demo .hl-player-grid{grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:7px}.hl-demo .hl-player{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:3px 6px;align-items:center;padding:7px 8px;border:1px solid color-mix(in srgb,currentColor 12%,transparent);border-radius:10px}.hl-demo .hl-player.on{border-color:#68a4ff88;background:#68a4ff16}.hl-demo .hl-player-name{font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hl-demo .hl-player-stats{font-size:11px;opacity:.62;white-space:nowrap}.hl-demo .hl-tagrow{grid-column:2/-1;display:flex;gap:4px;flex-wrap:wrap;margin-top:1px}
.hl-tag{display:inline-flex;align-items:center;border-radius:6px;padding:0 5px;font-size:10px;line-height:1.75;font-weight:650;border:1px solid color-mix(in srgb,currentColor 35%,transparent);background:color-mix(in srgb,currentColor 10%,transparent);white-space:nowrap}.hl-tag.more{opacity:.56;font-weight:550}.hl-agg{display:flex;gap:4px;flex-wrap:wrap;align-items:center;min-height:18px}
.hl-demo-actions{display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin-top:1px}.hl-demo-wait{font-size:11px;opacity:.56;display:flex;align-items:center;gap:6px}.hl-demo-wait:before{content:"";width:10px;height:10px;border:1.5px solid currentColor;border-right-color:transparent;border-radius:50%;animation:hlspin 1s linear infinite}@keyframes hlspin{to{transform:rotate(360deg)}}
.hl-disk-warning{border-color:#e7a63c88;background:#e7a63c14;color:#f6c36c}.hl-eta{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);font-size:12px;font-weight:650}.hl-eta b{color:var(--dsh-accent,#7eb2ff);font-weight:720}.hl-settings-version{display:flex;flex-direction:column;gap:9px}.hl-changelog{margin:0;padding-left:18px;font-size:12px;line-height:1.7;opacity:.8}.hl-changelog li::marker{opacity:.55}
@media(max-width:860px){.hl-demo{grid-template-columns:150px minmax(0,1fr)}.hl-demo-visual{min-height:145px}.hl-map-code b{font-size:25px}}
@media(max-width:680px){.hl-card{padding:12px}.hl-title{font-size:19px}.hl-form-grid{grid-template-columns:1fr}.hl-demo-list{max-height:440px}.hl-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.hl-demo{grid-template-columns:1fr}.hl-demo-visual{min-height:112px}.hl-demo .hl-player-grid{grid-template-columns:1fr}}
`;

function Banner({ text, kind = 'info', action }) {
  if (!text) return null;
  return h('div', { className: 'hl-banner ' + kind, role: kind === 'error' ? 'alert' : 'status' }, h('span', null, text), action ? h('span', { style: { marginLeft: 8 } }, action) : null);
}

function Field({ label, hint, children, wide }) {
  return h('div', { className: 'hl-field' + (wide ? ' wide' : '') }, h('label', null, label), children, hint ? h('small', null, hint) : null);
}

function Toggle({ checked, onChange, label, hint }) {
  return h('div', { className: 'hl-switch' }, h('label', { className: 'hl-check' },
    h('input', { type: 'checkbox', checked: !!checked, onChange: (e) => onChange(e.target.checked) }), h('b', { style: { fontWeight: 640, fontSize: 12 } }, label)),
  hint ? h('small', null, hint) : null);
}

const MAP_COLORS = {
  de_dust2: ['#b7874f', '#332b2d', '#ffb85c', '#3f8ee8'], de_mirage: ['#d7a66b', '#293545', '#ffc36e', '#2bb3d6'],
  de_inferno: ['#a74e48', '#30232b', '#ff9b63', '#823adf'], de_nuke: ['#6885a4', '#202d42', '#5ad8ff', '#4dd58c'],
  de_overpass: ['#72927d', '#242e37', '#a6e36b', '#4ab7d8'], de_ancient: ['#477b75', '#25332f', '#4fe2b0', '#8a7cff'],
  de_anubis: ['#a2824f', '#253144', '#ffd168', '#53a8ff'], de_train: ['#6686a0', '#29303f', '#7edcff', '#ff9d66'],
  de_vertigo: ['#697dad', '#252942', '#8ac8ff', '#b68cff'], cs_office: ['#a08b76', '#29313b', '#ffd597', '#5eb8ff'],
};
function MapArt({ map, children }) {
  const key = String(map || '').toLowerCase(); const c = MAP_COLORS[key] || ['#66748c', '#202838', '#91b8ff', '#b48cff'];
  const label = key ? key.replace(/^(de|cs)_/, '').replace(/[^a-z0-9]+/g, ' ').trim() : 'CS2';
  return h('div', { className: 'hl-demo-visual', style: { '--m1': c[0], '--m2': c[1], '--ma': c[2] + '99', '--mb': c[3] + '88' }, 'aria-hidden': true },
    h('div', { className: 'hl-map-code' }, h('b', null, label.toUpperCase() || 'CS2'), h('span', null, key ? 'CS2 DEMO' : '等待解析')), children);
}

function tagChips(tags = [], limit = 99) {
  const shown = tags.slice(0, limit);
  return shown.map((t) => h('span', { key: t.tag || t.label || t, className: 'hl-tag', style: { color: t.color || '#93c5fd' }, title: t.tag || t }, `${t.label || t}${t.count > 1 ? ` ×${t.count}` : ''}`))
    .concat(tags.length > limit ? [h('span', { key: 'more', className: 'hl-tag more' }, `+${tags.length - limit}`)] : []);
}
function fmtDuration(seconds) {
  const s = Math.round(Number(seconds) || 0); if (!s) return '—';
  const m = Math.floor(s / 60), r = s % 60; return m ? `${m} 分 ${String(r).padStart(2, '0')} 秒` : `${r} 秒`;
}

function OfficialAssistant({ state, onState, setNotice }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const o = state.official || {};
  const cur = o.current;
  const watching = !!o.watching;
  const [category, setCategory] = useState(state.settings.officialCategory || 'priority');
  useEffect(() => { setCategory(state.settings.officialCategory || 'priority'); }, [state.settings.officialCategory]);
  const call = async (op, args = {}) => {
    setBusy(op); setError('');
    try {
      const r = await api('official', { op, args });
      if (!r.ok) throw new Error(r.error || r.text || '操作失败');
      setNotice(r.text || r.message || '操作完成');
      await onState();
    } catch (e) { setError(e.message); } finally { setBusy(''); }
  };
  const openDir = async (target) => {
    setError('');
    try { const r = await api('open', { target }); if (!r.ok) throw new Error(r.error || '无法打开目录'); await onState(); }
    catch (e) { setError(e.message); }
  };
  const cat = (o.categories || []).find((c) => c.id === category);
  const files = cur?.files || [];
  return h('div', { className: 'hl-card' },
    h('h3', null, '官匹 demo 获取区（半自动）', badge(watching ? '监听中' : '空闲', watching ? 'good' : '')),
    h('div', { className: 'hl-small hl-muted', style: { marginBottom: 10 } },
      '官匹比赛 demo 由 Valve 的登录入口按账号、地区与模式决定是否开放下载。插件不会绕过登录或 DRM；它负责启动官方入口、监听新复制的官方 demo 链接并调用迅雷、解压 .bz2，再把归档文件放到所选分类。'),
    h('div', { className: 'hl-row', style: { marginBottom: 9 } },
      h(Field, { label: '下载分类' }, h('select', { className: 'hl-select', value: category, disabled: watching, onChange: (e) => setCategory(e.target.value) },
        ...(o.categories || []).map((c) => h('option', { key: c.id, value: c.id }, c.label)))),
      watching ? null : btn(busy === 'start' ? '正在启动…' : '开始监听并尝试打开 Steam / Watt Toolkit', () => call('start', { category, openTools: true }), { kind: 'primary', disabled: !!busy }),
      watching ? btn(busy === 'finish' ? '处理中…' : '完成并关闭本次启动的工具', () => call('finish'), { kind: 'primary', disabled: !!busy }) : null,
      btn('仅打开下载入口', () => call('open'), { kind: 'small', disabled: !!busy || watching }),
      watching ? btn('取消监听', () => call('cancel'), { kind: 'danger small', disabled: !!busy }) : null,
    ),
    h('div', { className: 'hl-row', style: { marginBottom: 9 } },
      h('span', { className: 'hl-small' }, '下载监听目录：', h('code', { className: 'hl-mono' }, o.downloadDir || '—')),
      btn('打开监听目录', () => openDir('officialDownload'), { kind: 'small' }),
      btn('打开归档目录', () => openDir('official'), { kind: 'small' }),
      h('span', { className: 'hl-small hl-muted' }, `当前分类归档到：${cat?.dir || '—'}`),
    ),
    h('div', { className: 'hl-banner info hl-small' },
      h('div', null, `① 在 Watt Toolkit（若使用）中按授权方式启用 Steam 社区；② 在 Steam 的 CS2 游戏统计/可观看比赛中选择下载 demo；③ 将迅雷默认下载目录设为上面的监听目录（或复制官方 demo 链接，插件会把新的官方链接交给迅雷）；④ 下载完成后点击“完成并关闭本次启动的工具”，文件会归档为 .dem，随后回到“生成片段”选择官匹来源并解析。`),
      h('div', { style: { marginTop: 4, opacity: .72 } }, `迅雷：${o.tools?.thunderAvailable ? '已找到配置的 Thunder.exe' : '未找到配置路径，请到录制设置修改'}${cur ? ` · 最近监听：${cur.status || '—'} · 已归档 ${files.length} 个 · 已提交链接 ${(cur.submittedLinks || []).length} 个` : ''}`),
    ),
    cur?.warnings?.length ? h('div', { style: { marginTop: 8 } }, h(Banner, { text: cur.warnings.slice(-4).join('；'), kind: 'info' })) : null,
    files.length ? h('div', { style: { marginTop: 9 } },
      h('div', { className: 'hl-small', style: { fontWeight: 620, marginBottom: 4 } }, '本次已归档'),
      ...files.slice(-8).map((f) => h('div', { key: f.path, className: 'hl-small hl-mono', title: f.path }, `✓ ${f.name} → ${f.path}`))) : null,
    cur?.logs?.length ? h('details', { className: 'hl-details', style: { marginTop: 8 } }, h('summary', { className: 'hl-small' }, '官匹获取日志'), h('pre', { className: 'hl-log' }, cur.logs.slice(-30).join('\\n'))) : null,
    error ? h('div', { style: { marginTop: 8 } }, h(Banner, { text: error, kind: 'error' })) : null,
  );
}

function DemoBrowser({ state, onState, busy, setNotice }) {
  const [platform, setPlatform] = useState(state?.settings?.demoPlatform || 'perfect');
  const [listing, setListing] = useState(null);
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(() => new Set());
  const [inspected, setInspected] = useState({});
  const [selectedPlayers, setSelectedPlayers] = useState(() => new Set());
  const [inspecting, setInspecting] = useState(false);
  const [inspectNote, setInspectNote] = useState('');
  const [events, setEvents] = useState(() => new Set(['kill', 'death']));
  const [maxClips, setMaxClips] = useState('');
  const [manual, setManual] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [playing, setPlaying] = useState('');
  const autoBusy = useRef(new Set());
  const autoEnabled = state?.settings?.autoParseDemos !== false;

  const loadList = useCallback(async (p = platform) => {
    setLoading(true); setError('');
    try {
      const r = await api('listDemos', { platform: p });
      if (!r.ok) throw new Error(r.error || '读取 demo 列表失败');
      setListing(r);
      setChecked((prev) => autoEnabled ? new Set(r.demos.map((d) => d.ref)) : new Set([...prev].filter((x) => r.demos.some((d) => d.ref === x))));
      if (r.warnings?.length) setNotice(r.warnings.join('；'));
      if (!r.demos.length) setNotice('没有在这个来源找到 demo。请确认平台目录，或展开“手动添加”填入 demo / ZIP 的完整路径。');
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [platform, setNotice]);
  useEffect(() => { loadList(platform); }, [platform]);

  const demos = listing?.demos || [];
  const toggleChecked = (ref) => setChecked((prev) => { const n = new Set(prev); n.has(ref) ? n.delete(ref) : n.add(ref); return n; });
  const togglePlayer = (id) => setSelectedPlayers((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const inspect = async () => {
    const refs = [...checked];
    if (!refs.length) { setError('先勾选至少一个 demo，再点“解析所选”。'); return; }
    setInspecting(true); setError(''); setInspectNote(''); setResult(null);
    try {
      const r = await api('inspect', { refs });
      if (r.error) throw new Error(r.error);
      if (r.demos?.length) setInspected((prev) => { const n = { ...prev }; for (const d of r.demos) n[d.path] = d; return n; });
      const failures = r.failures || [];
      setInspectNote(failures.length ? `有 ${failures.length} 个 demo 解析失败：${failures.map((f) => f.error).join('；').slice(0, 600)}` : `已解析 ${r.demos?.length || 0} 个 demo。请在下方勾选要录制的选手。`);
      if (failures.length && !r.ok) setError(inspectNote || '部分 demo 解析失败');
    } catch (e) { setError(e.message); } finally { setInspecting(false); }
  };

  const inspectSelectedPlayers = async () => {
    const refs = [...checked].filter((r) => !inspected[r]);
    if (!refs.length) return;
    setInspecting(true); setError('');
    try {
      const r = await api('inspect', { refs });
      if (r.error) throw new Error(r.error);
      if (r.demos?.length) setInspected((prev) => { const n = { ...prev }; for (const d of r.demos) n[d.path] = d; return n; });
      const failures = r.failures || [];
      if (failures.length) setInspectNote(`有 ${failures.length} 个 demo 解析失败：${failures.map((f) => f.error).join('；').slice(0, 600)}`);
    } catch (e) { setError(e.message); } finally { setInspecting(false); }
  };

  const inspectOne = async (ref) => {
    setInspecting(true); setError('');
    try {
      const r = await api('inspect', { refs: [ref] });
      if (r.error) throw new Error(r.error);
      if (r.demos?.length) setInspected((prev) => ({ ...prev, ...Object.fromEntries(r.demos.map((d) => [d.path, d])) }));
      if (r.failures?.length) throw new Error(r.failures[0].error);
    } catch (e) { setError(e.message); } finally { setInspecting(false); }
  };

  // Background indexing: show real players, maps and tags without pressing a
  // button. Work in bounded batches so a large archive cannot block the UI.
  useEffect(() => {
    if (!autoEnabled || !listing?.demos?.length) return undefined;
    const refs = listing.demos.map((d) => d.ref).filter((r) => !inspected[r] && !autoBusy.current.has(r));
    if (!refs.length) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      for (const r of refs) autoBusy.current.add(r);
      try {
        for (let i = 0; i < refs.length && !cancelled; i += 12) {
          const batch = refs.slice(i, i + 12);
          setInspecting(true); setInspectNote(`正在后台自动解析 ${Math.min(i + 1, refs.length)}–${Math.min(i + 12, refs.length)} / ${refs.length}…`);
          const r = await api('inspect', { refs: batch });
          if (r.demos?.length) setInspected((prev) => { const n = { ...prev }; for (const d of r.demos) n[d.path] = d; return n; });
          if (r.failures?.length) setInspectNote(`自动解析：${r.failures.length} 个失败（${r.failures[0].error || '未知原因'}）`);
        }
      } catch (e) { if (!cancelled) setError('自动解析失败：' + e.message); }
      finally { for (const r of refs) autoBusy.current.delete(r); if (!cancelled) setInspecting(false); }
    }, 500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [listing, autoEnabled]);

  const addManual = () => {
    const refs = manual.split(/\r?\n/).map((x) => x.trim().replace(/^"|"$/g, '')).filter(Boolean);
    if (!refs.length) return;
    const extras = refs.map((ref) => ({ ref, name: ref.split(/[\\/]/).pop().replace(/(\.dem|\.zip)$/i, ''), manual: true, date: '', size: 0 }));
    setListing((prev) => ({ ...(prev || { platform, demos: [], warnings: [], roots: [] }), demos: [...extras, ...(prev?.demos || []).filter((d) => !refs.includes(d.ref))] }));
    setChecked((prev) => new Set([...prev, ...refs])); setShowManual(false); setManual('');
  };

  const inspectedSelected = Object.values(inspected).filter((d) => checked.has(d.path));
  const selectedIds = [...selectedPlayers];
  const selectedPlayersInfo = [];
  for (const d of inspectedSelected) for (const p of d.players) if (selectedPlayers.has(p.steamId) && !selectedPlayersInfo.some((x) => x.steamId === p.steamId)) selectedPlayersInfo.push(p);
  const countModes = state?.settings?.captureUi === 'both' ? 2 : 1;
  const estimate = inspectedSelected.reduce((sum, d) => sum + d.players.filter((p) => selectedPlayers.has(p.steamId)).reduce((s, p) => s + (events.has('kill') ? (p.kills || 0) * (state?.settings?.recordVictimView ? 2 : 1) : 0) + (events.has('death') ? (p.deaths || 0) : 0), 0), 0) * countModes;
  const chosen = [...checked];
  const running = !!state?.active;
  const start = async () => {
    setError(''); setResult(null); setNotice('');
    if (!chosen.length) { setError('请先选择至少一个 demo。'); return; }
    if (!selectedIds.length) { setError('请先解析 demo，并勾选至少一名选手。'); return; }
    if (!events.size) { setError('至少选择“击杀”或“死亡”中的一种。'); return; }
    if (inspecting) { setError('仍在解析 demo，请等待解析完成并确认已勾选选手。'); return; }
    const args = { players: selectedIds, demoPaths: chosen, events: [...events] };
    const max = Number(String(maxClips).trim());
    if (String(maxClips).trim() !== '' && Number.isInteger(max) && max > 0) args.maxClips = max;
    try {
      setInspecting(true);
      const r = await api('record', { args });
      if (!r.ok) throw new Error(r.error || r.text || '未能启动录制');
      setResult({ ok: true, text: r.text, jobId: r.jobId });
      await onState();
    } catch (e) { setError(e.message); } finally { setInspecting(false); }
  };

  const watch = async (ref) => {
    setError(''); setPlaying(ref);
    try {
      const r = await api('play', { ref });
      if (!r.ok) throw new Error(r.error || '无法启动观看');
      setNotice(r.text || '已在 CS2 中打开观看。该模式不会录制，也不会锁键鼠。');
      await onState();
    } catch (e) { setError(e.message); } finally { setPlaying(''); }
  };

  const platformChoices = [{ id: 'auto', label: '自动（完美 + 5E + 官匹）' }, { id: 'perfect', label: '完美世界' }, { id: 'fivee', label: '5E 对战平台' }, { id: 'official', label: '官匹 Valve/Steam（从下载区归档）' }];
  return h('div', { className: 'hl-root-inner', style: { display: 'flex', flexDirection: 'column', gap: 14 } },
    error ? h(Banner, { text: error, kind: 'error' }) : null,
    inspectNote && !error ? h(Banner, { text: inspectNote, kind: inspectNote.startsWith('有 ') || inspectNote.startsWith('自动解析') || inspectNote.startsWith('正在后台') ? 'info' : 'ok' }) : null,
    result ? h(Banner, { text: result.text, kind: 'ok' }) : null,
    state?.active ? h(Banner, { text: `当前有后台任务正在运行（${statusText(state.active.status)}）。请到“任务与日志”查看进度；完成或取消后再启动下一批。`, kind: 'info' }) : null,
    h('div', { className: 'hl-card' },
      h('h3', null, '① 选择 demo 来源', badge('完美 / 5E 的 ZIP、官匹归档的 .dem 可直接读取', 'accent')),
      h('div', { className: 'hl-row' },
        h(Field, { label: '平台 / 来源目录' }, h('select', { className: 'hl-select', value: platform, onChange: (e) => setPlatform(e.target.value) },
          ...platformChoices.map((p) => h('option', { key: p.id, value: p.id }, p.label)))),
        h('div', { style: { alignSelf: 'flex-end' } }, btn(loading ? '读取中…' : '扫描 demo 列表', () => loadList(platform), { disabled: loading })),
        btn('手动添加 demo / ZIP 路径', () => setShowManual(!showManual), { kind: 'small' }),
        h('div', { className: 'hl-grow' }),
        listing ? h('span', { className: 'hl-small hl-muted' }, `找到 ${demos.length} 个 demo${listing.warnings?.length ? ' · 有目录提示' : ''}`) : null,
      ),
      listing?.roots?.length ? h('div', { className: 'hl-small hl-muted hl-mono', style: { marginTop: 6 } }, '扫描目录：' + listing.roots.map((r) => r.dir).join('  ·  ')) : null,
      listing?.warnings?.length ? h('details', { className: 'hl-details', style: { marginTop: 8 } }, h('summary', { className: 'hl-small' }, `目录提示（${listing.warnings.length}）`), h('div', { className: 'hl-banner info hl-mono hl-small' }, listing.warnings.join('\\n'))) : null,
      showManual ? h('div', { style: { marginTop: 10 } }, h(Field, { label: '每行一个 .dem 或 .zip 的完整路径', wide: true },
        h('textarea', { className: 'hl-textarea hl-mono', placeholder: '例如 D:\\\\demos\\\\match.dem 或 C:\\\\Users\\\\…\\\\Wmpvp\\\\demo\\\\xxx.zip', value: manual, onChange: (e) => setManual(e.target.value) })),
        h('div', { className: 'hl-row', style: { marginTop: 6 } }, btn('添加并勾选', addManual, { kind: 'primary' }), btn('取消', () => setShowManual(false)))) : null,
      h('hr', { className: 'hl-divider' }),
      h('div', { className: 'hl-row hl-spread' },
        h('div', { className: 'hl-row' },
          btn(checked.size === demos.length && demos.length ? '取消全选' : '全选当前列表', () => setChecked(checked.size === demos.length ? new Set() : new Set(demos.map((d) => d.ref))), { kind: 'small', disabled: !demos.length }),
          checked.size ? btn(`重新解析所选（${checked.size}）`, inspect, { disabled: inspecting }) : null,
          inspecting ? h('span', { className: 'hl-small hl-muted' }, '正在后台解析，大 demo 可能需要一些时间…') : null,
          autoEnabled && demos.length ? badge('自动解析已开启', 'good') : null,
        ),
        h('div', { className: 'hl-row' },
          h(Field, { label: '最多录多少条（默认不限）' }, h('input', { type: 'number', min: 1, max: 500, className: 'hl-input hl-inline-num', placeholder: '不限', value: maxClips, onChange: (e) => setMaxClips(e.target.value), title: '同时包括有UI和无UI版本；留空表示全部。' })),
        ),
      ),
    ),
    platform === 'official' || platform === 'auto' ? h(OfficialAssistant, { state, onState, setNotice }) : null,
    h('div', { className: 'hl-card' },
      h('h3', null, '② 挑选选手与精彩片段', badge('击杀、死亡与精彩标签一屏总览', 'accent')),
      !demos.length ? h('div', { className: 'hl-empty' }, loading ? '正在扫描…' : '当前来源还没有可用的 demo。可调整“录制设置”里的平台目录，或手动添加路径。') :
        h('div', { className: 'hl-demo-list' }, ...demos.map((d) => {
          const info = inspected[d.ref]; const on = checked.has(d.ref);
          const size = sizeOf(d); const isZip = d.archive || /\\.zip$/i.test(d.ref);
          const map = info?.map || d.mapName || d.map || '';
          const score = info?.score && (info.score.t != null || info.score.ct != null) ? `${info.score.t ?? '–'} : ${info.score.ct ?? '–'}` : '';
          const agg = info ? (info.highlightTags || []).map((tag) => ({ tag, label: tag, color: ({ '5K': '#f5c84b', '4K': '#fb923c', '3K': '#a78bfa', '2K': '#60a5fa', '扫转': '#22d3ee', '盲狙': '#b58cff', '致盲击杀': '#fbbf24', '穿墙击杀': '#f472b6', '穿烟击杀': '#5eead4', '超远击杀': '#fb923c', '极限拆包': '#f87171' }[tag]) })) : [];
          return h('article', { key: d.ref, className: 'hl-demo' + (on ? ' on' : '') },
            h(MapArt, { map }, h('label', { className: 'hl-picked', title: '选中后才会录制' },
              h('input', { type: 'checkbox', checked: on, onChange: () => toggleChecked(d.ref) }), on ? '已选中' : '选择'),
              h('div', { className: 'hl-demo-badges' }, badge(platformText(d.platform), ''), isZip ? badge('ZIP', '') : badge('DEM', '')),
            ),
            h('div', { className: 'hl-demo-body' },
              h('div', null,
                h('div', { className: 'hl-demo-title' }, info?.map ? `${info.map} · ${d.name}` : d.name),
                h('div', { className: 'hl-demo-file hl-mono', title: d.ref }, d.ref.length > 110 ? d.ref.slice(0, 110) + '…' : d.ref),
              ),
              h('div', { className: 'hl-demo-facts' },
                badge('地图 ' + (map || '解析中…'), map ? 'good' : ''),
                info ? badge(`${info.roundCount || '?'} 回合`) : null,
                info?.durationSeconds ? badge('时长 ' + fmtDuration(info.durationSeconds)) : null,
                info?.dateTime || d.date ? badge(fmtDate(info?.mtimeMs || d.mtimeMs || d.date)) : null,
                score ? badge(`比分 T ${info.score.t ?? '–'} : ${info.score.ct ?? '–'} CT`) : null,
                (size || info?.fileSize) ? badge(fmtBytes(info?.fileSize || size)) : null,
              ),
              info ? h('div', { className: 'hl-agg', title: '本场精彩标签（聚合）' },
                h('span', { className: 'hl-small hl-muted' }, '全场精彩'),
                agg.length ? tagChips(agg) : h('span', { className: 'hl-small hl-muted' }, '本场没有触发精彩标签规则，仍可录制普通击杀 / 死亡。'))
                : h('div', { className: 'hl-demo-wait' }, autoEnabled ? '正在后台读取地图、比分、选手与精彩标签…' : '尚未解析。点击“仅解析此 demo”，或在录制设置中开启自动解析。'),
              info?.special?.length ? h('div', { className: 'hl-small' }, ...info.special.map((x) => badge(`★ ${x.label} · ${x.playerName}`, 'good'))) : null,
              info ? h('div', { className: 'hl-players' },
                h('div', { className: 'hl-small hl-muted', style: { marginBottom: 6 } }, '勾选要录制 POV 的选手 · 每名选手的击杀 / 死亡次数与全部精彩标签：'),
                h('div', { className: 'hl-player-grid' }, ...info.players.map((p) => {
                  const sel = selectedPlayers.has(p.steamId);
                  const tags = p.tagSummary || [];
                  return h('label', { key: p.steamId, className: 'hl-player' + (sel ? ' on' : ''), title: `${p.name} · SteamID64 ${p.steamId}` },
                    h('input', { type: 'checkbox', checked: sel, onChange: () => togglePlayer(p.steamId) }),
                    h('span', { className: 'hl-player-name' }, p.name),
                    h('span', { className: 'hl-player-stats' }, `${p.kills || 0} 杀 / ${p.deaths || 0} 死`),
                    tags.length ? h('div', { className: 'hl-tagrow' }, ...tagChips(tags)) : null);
                })),
              ) : null,
              h('div', { className: 'hl-demo-actions' },
                btn(playing === d.ref ? '正在打开…' : '观看 demo', () => watch(d.ref), { kind: 'small', disabled: inspecting || running || !!playing, title: '在普通 CS2 客户端回放，不录制、不锁键鼠；请先关闭已有 CS2' }),
                !info ? btn(inspecting ? '解析中…' : '仅解析此 demo', () => inspectOne(d.ref), { kind: 'small', disabled: inspecting }) : null,
              ),
            ),
          );
        })),
    ),
    h('div', { className: 'hl-card' },
      h('h3', null, '③ 录制选项并生成'),
      state?.settings ? h('div', { className: 'hl-row', style: { marginBottom: 10 } },
        badge(`${state.settings.resolutionWidth}×${state.settings.resolutionHeight}`, 'accent'), badge(`${state.settings.frameRate} fps`),
        badge('画面：' + uiText(state.settings.captureUi), 'accent'), badge('TrueView ' + (state.settings.trueView ? '开启' : '关闭')),
        badge('持枪：' + (state.settings.viewmodelPreset === 'classic' ? '经典右手' : '游戏默认')),
        badge('精彩标签 ' + (state.settings.highlightEnabled ? '开启' : '关闭')),
        state.settings.recordVictimView ? badge('附带受害者视角', 'good') : null,
        badge('全屏进度 ' + (state.settings.fullscreenProgress ? '开启' : '关闭')),
        badge('锁定键鼠 ' + (state.settings.lockInput ? '开启' : '关闭')),
      ) : null,
      h('div', { className: 'hl-row', style: { alignItems: 'flex-start' } },
        h(Field, { label: '录制哪些事件' }, h('div', { className: 'hl-row', style: { paddingTop: 4 } },
          h('label', { className: 'hl-check' }, h('input', { type: 'checkbox', checked: events.has('kill'), onChange: () => setEvents((p) => { const n = new Set(p); n.has('kill') ? n.delete('kill') : n.add('kill'); return n; }) }), '击杀 POV'),
          h('label', { className: 'hl-check' }, h('input', { type: 'checkbox', checked: events.has('death'), onChange: () => setEvents((p) => { const n = new Set(p); n.has('death') ? n.delete('death') : n.add('death'); return n; }) }), '死亡 POV'),
        )),
      ),
      h('div', { className: 'hl-banner info', style: { marginTop: 10 } },
        selectedPlayersInfo.length ? h('div', null,
          h('b', null, `已选 ${selectedPlayersInfo.length} 名选手：`), selectedPlayersInfo.map((p) => p.name).join('、'),
          inspectedSelected.length ? `；已解析 ${inspectedSelected.length} 个 demo，按事件预计约 ${estimate} 条${countModes === 2 ? '（每事件有 UI / 无 UI 各一份）' : ''}${state?.settings?.recordVictimView && events.has('kill') ? '，击杀含受害者视角' : ''}${maxClips && Number(maxClips) > 0 ? `，本次最多 ${maxClips} 条` : ''}。` : '。',
        ) : '解析完成后，在上方卡片中勾选要录制的玩家。',
        state?.settings?.captureUi === 'both' ? h('div', { style: { marginTop: 3, opacity: .8 } }, '当前设置为每个事件分别录制「有 UI」和「无 UI」各一条；有 UI 保留完整赛事界面与击杀提示，无 UI 只呈现游戏画面。') : null,
      ),
      h('div', { className: 'hl-row', style: { marginTop: 12 } },
        btn(running ? '已有任务在运行' : inspecting ? '正在解析…' : '开始自动录制', start, { kind: 'primary', disabled: running || inspecting }),
        state?.settings ? btn('打开输出文件夹', async () => { try { const r = await api('open', { target: 'output' }); if (!r.ok) throw new Error(r.error); } catch (e) { setError(e.message); } }, { kind: 'small' }) : null,
        h('span', { className: 'hl-small hl-muted' }, state?.settings?.fullscreenProgress ? '将启动一次本任务专属的 HLAE + CS2 会话并连续录制；全屏进度会置顶显示，锁定键鼠开启时录制/转码期间不能操作本机，完成或取消后自动恢复。只回放请点“观看 demo”。' : '将启动本任务专属的 HLAE + CS2 会话并连续录制。未启用全屏进度时不会锁定键鼠；录制期间请勿操作自动打开的游戏。'),
      ),
    ),
  );
}


const NUM_KEYS = new Set(['resolutionWidth', 'resolutionHeight', 'frameRate', 'killBeforeSec', 'killAfterSec', 'deathBeforeSec', 'deathAfterSec', 'tickRate', 'sprayTransferWindowSec']);
const SECRET_KEYS = new Set(['captureUi', 'trueView', 'trueViewLegacy', 'hideTrueViewHint', 'highlightEnabled', 'autoParseDemos', 'recordVictimView', 'viewmodelPreset', 'fullscreenProgress', 'lockInput', 'sprayTransferWindowSec', 'demoPlatform', 'perfectDemoDir', 'fiveeDemoDir', 'officialRootDir', 'officialDownloadDir', 'officialCategory', 'thunderPath', 'killBeforeSec', 'killAfterSec', 'deathBeforeSec', 'deathAfterSec', 'resolutionWidth', 'resolutionHeight', 'frameRate', 'outputDir']);

function SettingsPage({ state, onState, setNotice }) {
  const [form, setForm] = useState(() => ({ ...state.settings }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(''); const [saved, setSaved] = useState(false);
  const [versionInfo, setVersionInfo] = useState(null);
  const [checkingVersion, setCheckingVersion] = useState(false);
  const dirty = useRef(false);
  useEffect(() => { if (!dirty.current) setForm({ ...state.settings }); }, [state.settings]);
  const edit = (key, value) => { dirty.current = true; setSaved(false); setForm((p) => ({ ...p, [key]: value })); };
  const save = async () => {
    setSaving(true); setError(''); setSaved(false);
    try {
      const patch = {};
      for (const key of SECRET_KEYS) {
        if (NUM_KEYS.has(key)) {
          const n = Number(form[key]); if (form[key] === '' || !Number.isFinite(n)) throw new Error(`“${key}” 需要填写数字。`);
          patch[key] = n;
        } else patch[key] = form[key];
      }
      const r = await api('save', { patch });
      if (!r.ok) throw new Error(r.error || '保存失败');
      await onState(); dirty.current = false; setSaved(true); setNotice('设置已保存，对下一次录制生效。');
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };
  const sel = (key, choices) => h('select', { className: 'hl-select', value: form[key], onChange: (e) => edit(key, e.target.value) },
    ...choices.map(([v, l]) => h('option', { key: v, value: v }, l)));
  const checkVersion = async () => {
    setCheckingVersion(true);
    try { const r = await api('version'); setVersionInfo(r); }
    catch (e) { setVersionInfo({ ok: false, error: e.message }); }
    finally { setCheckingVersion(false); }
  };
  const num = (key, min, max, step = 1) => h('input', { type: 'number', className: 'hl-input', min, max, step, value: form[key] ?? '', onChange: (e) => edit(key, e.target.value) });
  const text = (key, cls = 'hl-input wide') => h('input', { type: 'text', className: cls, value: form[key] ?? '', onChange: (e) => edit(key, e.target.value), spellCheck: false });
  return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 14 } },
    error ? h(Banner, { text: error, kind: 'error' }) : null, saved ? h(Banner, { text: '已保存，对下一次录制生效。', kind: 'ok' }) : null,
    h('div', { className: 'hl-card' },
      h('h3', null, '画面与帧率', badge('对下一次录制生效', 'accent')),
      h('div', { className: 'hl-form-grid' },
        h(Field, { label: '录制画面版本', hint: '“两者都录”会为同一事件依次生成有 UI 和无 UI 两份视频。' }, sel('captureUi', [['both', '有 UI + 无 UI（各录一条）'], ['hud', '仅带 UI'], ['clean', '仅无 UI']])),
        h(Field, { label: '分辨率 — 宽（像素）', hint: '宽度须为偶数，范围受插件约束。' }, num('resolutionWidth', 320, 7680, 2)),
        h(Field, { label: '分辨率 — 高（像素）', hint: '高度须为偶数。例如 1280×720、1920×1080、2560×1440。' }, num('resolutionHeight', 240, 4320, 2)),
        h(Field, { label: '录制帧率（fps）', hint: 'HLAE 逐帧录制的帧率，10–300。常用 60 或 120。' }, num('frameRate', 10, 300)),
        h(Field, { label: '第一人称持枪视角', hint: '游戏默认：沿用 CS2 的 viewmodel_presetpos=1；经典右手：仅在本插件隔离的录制配置中设为 3。不会修改你的全局游戏设置。' }, sel('viewmodelPreset', [['default', '游戏默认'], ['classic', '经典右手']])),
      ),
      h('hr', { className: 'hl-divider' }),
      h('div', { className: 'hl-switch-grid' },
        h(Toggle, { checked: form.trueView, onChange: (v) => edit('trueView', v), label: 'TrueView 真实第一人称（可选）', hint: '默认使用游戏自身第一人称；开启后尝试用 HLAE TrueView 渲染，如画面不合适可关闭。' }),
        h(Toggle, { checked: form.trueViewLegacy, onChange: (v) => edit('trueViewLegacy', v), label: 'TrueView 兼容模式', hint: '仅当开启 TrueView 后画面不正确时尝试。' }),
        h(Toggle, { checked: form.hideTrueViewHint, onChange: (v) => edit('hideTrueViewHint', v), label: '隐藏 TrueView 观察提示', hint: '无 UI 版本建议开启。' }),
        h(Toggle, { checked: form.autoParseDemos, onChange: (v) => edit('autoParseDemos', v), label: '扫描后自动解析 demo', hint: '后台分批读取地图、回合、比分、玩家与精彩标签；关闭后仅解析你点选的 demo。' }),
        h(Toggle, { checked: form.recordVictimView, onChange: (v) => edit('recordVictimView', v), label: '击杀时附带受害者视角', hint: '为每名被击杀的对手额外录制死亡前的 POV（跟随你的 UI 版本设置）。该玩家自己的死亡不会重复生成。会增加片段数量与录制时间。' }),
        h(Toggle, { checked: form.highlightEnabled, onChange: (v) => edit('highlightEnabled', v), label: '自动标注精彩操作', hint: '识别多杀、扫转、盲狙、致盲击杀、穿墙、穿烟与超远击杀；标签显示在卡片，并写在统一视频的文件名前，不另建副本文件夹。' }),
        h(Toggle, { checked: form.fullscreenProgress, onChange: (v) => edit('fullscreenProgress', v), label: '全屏显示录制进度', hint: '录制与转码期间显示置顶全屏进度、片段时间线和格式信息。关闭后仍可在任务与日志页查看进度。' }),
        h(Toggle, { checked: form.lockInput, onChange: (v) => edit('lockInput', v), label: '全屏期间锁定键鼠', hint: '使用 Windows BlockInput，在开始任务时阻止键盘和鼠标输入，正常完成、取消、超时或异常退出时释放。只观看 demo 不锁定、不录制。' }),
      ),
      h('div', { className: 'hl-form-grid', style: { marginTop: 12 } },
        h(Field, { label: '扫射转移时间窗（秒）', hint: '同一回合相邻两次连发武器击杀在这个间隔内时标为“扫转”，0.2–10 秒。' }, num('sprayTransferWindowSec', 0.2, 10, 0.1)),
      ),
    ),
    h('div', { className: 'hl-card' },
      h('h3', null, '片段截取范围'),
      h('div', { className: 'hl-form-grid' },
        h(Field, { label: '击杀片段 — 事件前（秒）', hint: '保留击杀发生前的时长。' }, num('killBeforeSec', 0, 60, 0.1)),
        h(Field, { label: '击杀片段 — 事件后（秒）', hint: '保留击杀发生后的时长。' }, num('killAfterSec', 0, 60, 0.1)),
        h(Field, { label: '死亡片段 — 事件前（秒）', hint: '保留死亡发生前的时长。' }, num('deathBeforeSec', 0, 60, 0.1)),
        h(Field, { label: '死亡片段 — 事件后（秒）', hint: '保留死亡发生后的时长。' }, num('deathAfterSec', 0, 60, 0.1)),
      ),
    ),
    h('div', { className: 'hl-card' },
      h('h3', null, '平台 demo 来源'),
      h('div', { className: 'hl-form-grid' },
        h(Field, { label: '默认平台', hint: '“生成片段”页会从这个来源读取 demo 列表；也可临时切换。' }, sel('demoPlatform', [['perfect', '完美世界'], ['fivee', '5E 对战平台'], ['official', '官匹（从下载区归档）'], ['auto', '自动（完美 + 5E + 官匹）']])),
        h(Field, { label: '完美世界 demo 目录', hint: 'Wmpvp\\demo；完整读取其中的 ZIP，也支持解包后的 .dem。' }, text('perfectDemoDir')),
        h(Field, { label: '5E demo 根目录', hint: '默认 D:\\5e；也会查找相邻的 5EDemocache 目录。' }, text('fiveeDemoDir')),
      ),
    ),
    h('div', { className: 'hl-card' },
      h('h3', null, '官匹 Valve/Steam demo 下载区', badge('半自动', 'accent')),
      h('div', { className: 'hl-small hl-muted', style: { marginBottom: 10 } }, '官匹 demo 的开放范围由 Valve 的登录入口和账号/地区决定，插件不会绕过登录、授权或 DRM。以下配置用于归档下载文件、启动官方入口和提交新复制的官方链接；在同页“生成片段”选择官匹来源后，可点击“开始监听并尝试打开 Steam / Watt Toolkit”并查看归档进度。'),
      h('div', { className: 'hl-form-grid' },
        h(Field, { label: '官匹归档根目录', hint: '默认 D:/DSH/HLAE录制/官匹Demo；内分 优先模式 / 全优先竞技 / 非优先混战；归档后可在这里解析。' }, text('officialRootDir')),
        h(Field, { label: '默认归档分类', hint: '监听下载完成后自动移动到该分类。' }, sel('officialCategory', [['priority', '优先模式'], ['competitive', '全优先竞技'], ['unranked', '非优先混战']])),
        h(Field, { label: '下载监听目录', hint: '默认 D:/DSH/HLAE录制/官匹Demo；也可填迅雷/浏览器实际下载目录的 D 盘绝对路径。', wide: true }, text('officialDownloadDir')),
        h(Field, { label: '迅雷程序路径', hint: '仅把剪贴板中新复制的 Valve/Steam 官方 demo 下载链接交给迅雷；不负责绕过限速或登录。', wide: true }, text('thunderPath')),
      ),
    ),
    h('div', { className: 'hl-card' },
      h('h3', null, '输出位置与录制环境', badge('高级', 'accent')),
      h('div', { className: 'hl-form-grid' },
        h(Field, { label: '成品输出根目录', hint: '默认 D:/DSH/HLAE录制；按玩家、地图、日期、demo、回合和事件分层，精彩标签统一写入文件名，_jobs 保存任务报告。', wide: true }, text('outputDir')),
      ),
      h('details', { className: 'hl-details', style: { marginTop: 12 } }, h('summary', null, '高级路径与性能选项'),
        h('div', { className: 'hl-form-grid' },
          h(Field, { label: '临时工作目录（纯 ASCII，建议短路径）', hint: '放 demo 副本、HLAE TGA 帧和转码中间文件；默认 D:/DSH/dsh-hlae-work。', wide: true }, text('stagingDir')),
          h(Field, { label: 'tick rate', hint: '用于秒数换算 tick；CS2 竞技 demo 通常为 64。' }, num('tickRate', 32, 256)),
          h(Field, { label: 'HLAE.exe 路径', hint: '同目录需要 x64\\AfxHookSource2.dll。', wide: true }, text('hlaePath')),
          h(Field, { label: 'cs2.exe 路径', wide: true }, text('cs2Path')),
          h(Field, { label: 'ffmpeg.exe 路径', hint: '需要带 libx264；用于把 TGA 帧和音频压成 MP4。', wide: true }, text('ffmpegPath')),
          h(Field, { label: 'Python 3 路径', hint: '用于控制桥接和 demo 解析。', wide: true }, text('pythonPath')),
          h(Field, { label: 'demo 解析依赖目录', hint: '此目录需已安装 demoparser2 与 pandas。', wide: true }, text('parserDepsDir')),
        ),
      ),
    ),
    h('div', { className: 'hl-card' },
      h('div', { className: 'hl-row', style: { justifyContent: 'space-between', alignItems: 'center' } },
        h('div', null,
          h('h3', { style: { marginBottom: 4 } }, '版本与更新 ', badge(`v${VERSION}`, 'accent')),
          h('div', { className: 'hl-small hl-muted' }, `当前版本 v${VERSION}。检查更新会查询 GitHub Releases（含 BETA 预发布版）；请对照发行说明和 SHA-256 手动下载，插件不会在录制中自动安装或重启 DSH。`),
        ),
        btn(checkingVersion ? '正在检查…' : '检查更新', checkVersion, { kind: 'small', disabled: checkingVersion, title: '查询 GitHub 最新 Release' }),
      ),
      versionInfo ? h('div', { className: 'hl-banner ' + (versionInfo.ok ? 'info' : 'error'), style: { marginTop: 8 } },
        typeof versionInfo === 'string' ? versionInfo : (versionInfo.release?.ok
          ? h(React.Fragment, null,
              versionInfo.release.newer ? `发现新版本 ${versionInfo.release.tag}（当前 v${VERSION}）。` : `当前 v${VERSION}，GitHub 最新发行版为 ${versionInfo.release.tag}${versionInfo.release.prerelease ? '（预发布/BETA）' : ''}。`,
              versionInfo.release.newer ? h('span', null, ' ', h('a', { href: versionInfo.release.url, target: '_blank', rel: 'noopener noreferrer', style: { color: '#9ac8ff' } }, '查看 Release ↗')) : null)
          : '暂时无法检查版本（' + (versionInfo.release?.error || '网络不可用') + '）。可在 GitHub Releases 页面手动查看。'),
      ) : null,
      h('div', { className: 'hl-small hl-muted', style: { marginTop: 8 } }, '项目主页：', h('a', { href: REPO_URL, target: '_blank', rel: 'noopener noreferrer', style: { color: 'inherit' } }, REPO_URL.replace('https://', ''))),
    ),
    h('div', { className: 'hl-row' },
      btn(saving ? '保存中…' : '保存设置', save, { kind: 'primary', disabled: saving }),
      dirty.current ? h('span', { className: 'hl-small', style: { color: '#f3b856' } }, '有未保存的修改') : null,
      h('span', { className: 'hl-small hl-muted' }, '设置保存在 DSH 插件配置中，不写入 demo 或游戏文件。'),
    ),
  );
}

function JobsPage({ state, refresh, setNotice, setError }) {
  const [localError, setLocalError] = useState('');
  const [busy, setBusy] = useState(false);
  const job = state.active || state.latest;
  const isActive = !!state.active;
  const done = (job?.completed || 0) + (job?.failed || 0);
  const percent = job?.total ? Math.max(0, Math.min(100, Math.round(done / job.total * 100))) : 0;
  const cancel = async () => {
    if (!window.confirm('确定取消当前录制任务？已完成的片段会保留。')) return;
    setBusy(true); setLocalError('');
    try { const r = await api('cancel'); if (!r.ok) throw new Error(r.error || r.text || '取消失败'); setNotice(r.text || '已请求取消任务。'); await refresh(); }
    catch (e) { setLocalError(e.message); } finally { setBusy(false); }
  };
  const openFile = async (file) => { try { const r = await api('open', { target: 'file', path: file }); if (!r.ok) throw new Error(r.error || '无法打开'); } catch (e) { setLocalError(e.message); } };
  return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 14 } },
    localError ? h(Banner, { text: localError, kind: 'error' }) : null,
    state.disk?.low ? h(Banner, { text: state.disk.warning || '输出盘可用空间偏低，请留意剩余空间。', kind: 'info' }) : null,
    !job ? h('div', { className: 'hl-card' }, h('div', { className: 'hl-empty' }, '还没有录制任务。前往“生成片段”选择 demo 和选手，或让对话助手调用 HLAE 录制工具。')) :
      h(React.Fragment, null,
        h('div', { className: 'hl-card' },
          h('div', { className: 'hl-row hl-spread' },
            h('h3', { style: { margin: 0 } }, '当前任务', job.jobId ? badge(job.status === 'running' || job.status === 'starting' ? '运行中' : statusText(job.status), isActive ? 'accent' : job.failed ? 'bad' : job.status === 'completed' ? 'good' : 'warn') : null),
            h('div', { className: 'hl-row' }, btn('刷新状态', () => refresh().catch((e) => setLocalError(e.message)), { kind: 'small' }), isActive ? btn(busy ? '正在取消…' : '取消任务', cancel, { kind: 'danger small', disabled: busy }) : null),
          ),
          job.jobId ? h('div', { className: 'hl-small hl-muted hl-mono', style: { margin: '4px 0 10px' } }, job.jobId) : null,
          h('div', { className: 'hl-row', style: { marginBottom: 7 } }, h('b', { className: 'hl-grow' }, job.phase || statusText(job.status)), h('span', { className: 'hl-small hl-muted' }, `${done} / ${job.total || 0} 段 · 完成 ${job.completed || 0} · 失败 ${job.failed || 0}`)),
          h('div', { className: 'hl-progress', role: 'progressbar', 'aria-valuenow': percent }, h('div', { style: { width: percent + '%' } })),
          isActive ? h('div', { className: 'hl-eta' },
            h('span', null, h('b', null, '预计剩余 '), job.etaLabel || '估算中'),
            job.recordingFps ? h('span', null, `当前录制 ${job.recordingFps} 帧/秒`) : null,
            job.averageClipSeconds ? h('span', null, `近期均速 ${Number(job.averageClipSeconds).toFixed(1)} 秒/段`) : null,
            job.activeClip ? h('span', null, `正在处理：${kindText(job.activeClip.kind)} · ${job.activeClip.player}`) : null,
          ) : null,
          job.outputDir ? h('div', { className: 'hl-path', style: { marginTop: 10 } }, h('code', { title: job.outputDir }, job.outputDir), btn('打开输出文件夹', async () => { try { const r = await api('open', { target: 'output' }); if (!r.ok) throw new Error(r.error); } catch (e) { setLocalError(e.message); } }, { kind: 'small' })) : null,
          job.warnings?.length ? h('div', { style: { marginTop: 9 } }, ...job.warnings.map((w, i) => h(Banner, { key: 'warning' + i, text: w, kind: 'info' }))) : null,
          job.error ? h('div', { style: { marginTop: 9 } }, h(Banner, { text: job.error, kind: 'error' })) : null,
        ),
        job.clips?.length ? h('div', { className: 'hl-card' },
          h('h3', null, '片段列表', badge(`${job.clips.length} 条`)),
          ...job.clips.map((c) => h('div', { key: c.ordinal, className: 'hl-clip' },
            h('div', { className: 'hl-clip-main' },
              h('div', null, h('b', null, `${c.ordinal}. ${kindText(c.kind)} · ${c.player}`), ' ', h('span', { className: 'hl-muted' }, c.uiMode ? `[${uiText(c.uiMode)}]` : ''), h('span', { className: 'hl-badge ' + (c.status === 'done' ? 'good' : c.status === 'failed' ? 'bad' : c.status === 'recording' || c.status === 'encoding' ? 'accent' : '') , style: { marginLeft: 6 } }, statusText(c.status))),
              h('div', { className: 'hl-small hl-muted' }, `tick ${c.eventTick ?? '—'}${c.duration ? ` · ${Number(c.duration).toFixed(2)} 秒` : ''}${c.sizeBytes ? ` · ${fmtBytes(c.sizeBytes)}` : ''}${c.highlightTags?.length ? ` · 标签：${c.highlightTags.join('、')}` : ''}`),
              c.error ? h('div', { className: 'hl-small', style: { color: '#ff8585', marginTop: 2 } }, c.error) : null,
              c.outputFile ? h('div', { className: 'hl-small hl-mono hl-muted', title: c.outputFile, style: { marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, c.outputFile) : null,
              c.highlightFile ? h('div', { className: 'hl-small hl-mono hl-muted', title: c.highlightFile, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, '附加副本：' + c.highlightFile) : null,
            ),
            c.outputFile && c.status === 'done' ? btn('定位视频', () => openFile(c.outputFile), { kind: 'small' }) : null,
          )),
        ) : null,
        h('div', { className: 'hl-card' },
          h('h3', null, '运行日志', job.logFile ? h('span', { className: 'hl-small hl-muted hl-mono' }, job.logFile) : null),
          h('pre', { className: 'hl-log' }, job.logs?.length ? job.logs.join('\n') : '暂无日志。'),
        ),
      ),
  );
}

function RetentionNotice() {
  return h('section', { className: 'hl-retention', 'aria-label': 'Demo 留存期提醒' },
    h('div', { className: 'hl-retention-head' },
      h('span', { 'aria-hidden': 'true' }, '⏳'),
      h('b', null, 'Demo 留存期提醒'),
      h('span', null, '打完请尽快下载所需 demo，过期后通常无法恢复。'),
    ),
    h('div', { className: 'hl-retention-grid' },
      h('div', { className: 'hl-retention-item' },
        h('b', null, '完美世界：'), '普通玩家约 15 天，大会员约 30 天；自定义 / 官匹 Pro 约 3 天。大会员收藏可长期保留。'),
      h('div', { className: 'hl-retention-item' },
        h('b', null, '5E：'), '未收藏的 Demo 约 15 天后过期；收藏可长期保存（以平台 / PLUS 权益为准）。'),
      h('div', { className: 'hl-retention-item' },
        h('b', null, '官匹（Valve / Steam）：'), '没有公开的固定留存承诺，通常仅约 7–14 天且可能更短；请赛后立即下载。'),
    ),
    h('div', { className: 'hl-retention-foot' },
      '请及时到对应平台下载。官匹也可在“生成片段”的官匹 demo 获取区下载并归档。留存期可能调整，以平台当前页面为准。'),
  );
}

function Workbench() {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState('');
  const [tab, setTab] = useState('generate');
  const [notice, setNotice] = useState('');
  const mounted = useRef(true);
  const loadSeq = useRef(0);
  const refresh = useCallback(async () => {
    const seq = ++loadSeq.current; setLoading(true);
    try { const r = await api('state'); if (!mounted.current || seq !== loadSeq.current) return; if (!r.ok) throw new Error(r.error || '读取插件状态失败'); setState(r); setFatal(''); }
    catch (e) { if (mounted.current) setFatal(e.message); } finally { if (mounted.current && seq === loadSeq.current) setLoading(false); }
  }, []);
  useEffect(() => { mounted.current = true; refresh(); return () => { mounted.current = false; }; }, [refresh]);
  const active = !!state?.active;
  const watchingOfficial = !!state?.official?.watching;
  useEffect(() => {
    if (!active && !watchingOfficial) return undefined;
    const timer = setInterval(() => { api('state').then((r) => { if (mounted.current && r.ok) { setState(r); setFatal(''); } }).catch(() => {}); }, 1500);
    return () => clearInterval(timer);
  }, [active, watchingOfficial]);
  const openOutput = async () => { try { const r = await api('open', { target: 'output' }); if (!r.ok) throw new Error(r.error || '无法打开'); } catch (e) { setNotice(e.message); } };
  const countBadge = state?.active ? `任务进行中 ${state.active.completed + state.active.failed}/${state.active.total}` : state?.latest?.clips?.length ? `最近 ${state.latest.clips.length} 条` : '';
  const tabs = [['generate', '生成片段'], ['settings', '录制设置'], ['jobs', '任务与日志' + (countBadge ? ` · ${state?.active ? '运行中' : '最近'}` : '')]];
  return h('div', { className: 'hl-root' }, h('style', null, CSS),
    h('div', { className: 'hl-head' },
      h('div', null, h('h1', { className: 'hl-title' }, 'EASY CSDEMO RECORDING ', h('span', { className: 'hl-badge accent', title: `当前版本 v${VERSION}`, style: { marginLeft: 6, verticalAlign: 'middle', letterSpacing: '.5px' } }, 'BETA')), h('p', { className: 'hl-sub' }, '从完美世界、5E 或官匹归档中快速回放 demo，查看多杀/扫转/极限拆包等精彩标签，并自动录制指定选手的击杀与死亡 POV。支持 TrueView、有 UI 或无 UI 双版本、全屏进度与键鼠锁定，以及按地图、日期和事件自动整理。')),
      h('div', { className: 'hl-actions' },
        state?.active ? h('a', { href: '#', onClick: (e) => { e.preventDefault(); setTab('jobs'); }, className: 'hl-badge accent', style: { textDecoration: 'none' } }, '● 录制任务运行中') : null,
        h('button', { type: 'button', className: 'hl-btn small', title: `当前 v${VERSION}；先尝试 Watt Toolkit，再打开 GitHub Releases 查看新版本与 BETA 发行说明`, onClick: async () => { try { const r = await api('github', { target: 'releases' }); setNotice(r.message || r.error || ''); } catch (e) { setNotice(e.message); } } }, 'GitHub 检查更新 ↗'),
        btn('打开输出目录', openOutput, { kind: 'small' }), btn(loading ? '刷新中…' : '刷新', () => refresh(), { kind: 'small', disabled: loading }),
      ),
    ),
    h(RetentionNotice),
    fatal ? h(Banner, { text: fatal + '（请确认插件已重新安装/启用，并刷新页面。）', kind: 'error', action: btn('重试', () => refresh(), { kind: 'small' }) }) : null,
    notice ? h(Banner, { text: notice, kind: 'info', action: btn('关闭', () => setNotice(''), { kind: 'small' }) }) : null,
    h('div', { className: 'hl-tabs', role: 'tablist' }, ...tabs.map(([id, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': tab === id, key: id, className: 'hl-tab' + (tab === id ? ' on' : ''), onClick: () => { setTab(id); setNotice(''); } }, label))),
    !state && loading ? h('div', { className: 'hl-card' }, h('div', { className: 'hl-empty' }, '正在连接 EASY CSDEMO RECORDING 插件…')) : null,
    !state && !loading && !fatal ? h('div', { className: 'hl-card' }, h('div', { className: 'hl-empty' }, '尚无状态数据，请点击刷新。')) : null,
    state && tab === 'generate' ? h(React.Fragment, null,
      h('div', { className: 'hl-stats' },
        h('div', { className: 'hl-stat' }, h('b', null, `${state.settings.resolutionWidth} × ${state.settings.resolutionHeight}`), h('span', null, '输出画面')),
        h('div', { className: 'hl-stat' }, h('b', null, `${state.settings.frameRate} fps`), h('span', null, '逐帧录制帧率')),
        h('div', { className: 'hl-stat' }, h('b', null, uiText(state.settings.captureUi)), h('span', null, '画面版本')),
        h('div', { className: 'hl-stat' }, h('b', null, platformText(state.settings.demoPlatform)), h('span', null, '默认 demo 来源')),
      ),
      h(DemoBrowser, { state, onState: refresh, busy: loading, setNotice }),
    ) : null,
    state && tab === 'settings' ? h(SettingsPage, { state, onState: refresh, setNotice }) : null,
    state && tab === 'jobs' ? h(JobsPage, { state, refresh, setNotice, setError: setNotice }) : null,
    h('div', { className: 'hl-small hl-muted', style: { textAlign: 'center', opacity: .45 } }, `DSH 插件 · EASY CSDEMO RECORDING v${VERSION} · 录制为独占模式：默认全屏显示进度并锁定键鼠，请勿在录制时操作；仅“观看 demo”为普通回放，不录像、不锁键鼠。`),
  );
}

function apply(ctx) {
  ctx.slots.inject('plugins.tab', () => ctx.slots.register({
    name: 'plugins.tab', id: 'hlae-highlights', order: 80, label: () => 'EASY CSDEMO RECORDING BETA',
  }, Workbench));
}
return { inject, apply };
  },
});
