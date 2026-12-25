import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HlaeHighlights, DEFAULTS, snapshotSettings, VERSION } from '../lib/core.js';
import {
  aggregateDemoTags, archiveClipFileName, archiveRelativeDir, computeEta, formatClock,
  formatEta, roundEventTime, summarizeTags,
} from '../lib/presentation.js';

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok ${passed} - ${name}`); }
  catch (e) { console.error(`FAIL - ${name}\n${e.stack}`); process.exitCode = 1; }
}

const A = '76561198000000001';
const B = '76561198000000002';
const C = '76561198000000003';
const meta = {
  path: 'C:/demos/demo one.dem', fileName: 'demo one.dem', mapName: 'de_dust2', date: '2026-12-21',
  platform: 'perfect', mtimeMs: new Date(2026, 11, 21, 23, 5).getTime(), minTick: 100, maxTick: 100000,
  roundStarts: [640, 3000, 6000], players: [],
};
const killA = (tick, opponentId, extra = {}) => ({
  tick, round: 1, opponentId, opponentName: opponentId === B ? 'Victim' : 'Other', weapon: 'weapon_ak47',
  headshot: false, teamKill: false, noscope: false, attackerblind: false, penetrated: 0, thrusmoke: false, distance: 10,
  ...extra,
});
const playerA = { steamId: A, name: 'Attacker', entityIndex: 1, kills: [], deaths: [] };
const playerB = { steamId: B, name: 'Victim', entityIndex: 2, kills: [], deaths: [] };
const playerC = { steamId: C, name: 'Third', entityIndex: 3, kills: [], deaths: [] };
meta.players = [playerA, playerB, playerC];

test('version and new defaults are exposed without changing legacy install identity', () => {
  assert.equal(VERSION, '1.3.3-BETA');
  assert.equal(DEFAULTS.trueView, false);
  assert.equal(DEFAULTS.recordVictimView, false);
  assert.equal(DEFAULTS.viewmodelPreset, 'default');
  assert.equal(DEFAULTS.autoParseDemos, true);
  const s = snapshotSettings({ ...DEFAULTS, outputDir: path.join(os.tmpdir(), 'easy-csdemo-test-output'), stagingDir: path.join(os.tmpdir(), 'easy-csdemo-test-stage') });
  assert.equal(s.captureUi, 'both');
  assert.equal(s.recordVictimView, false);
  assert.equal(s.viewmodelPreset, 'default');
});

test('player highlight aggregation keeps counts and stable distinct colours', () => {
  const tags = summarizeTags([{ tags: ['双杀精彩', '扫转'] }, { tags: ['双杀', '盲狙'] }, { tags: ['双杀'] }]);
  assert.equal(tags.find((x) => x.tag === '双杀').count, 3);
  assert.equal(tags.find((x) => x.tag === '双杀').label, '2K');
  assert.equal(tags.find((x) => x.tag === '扫转').count, 1);
  assert.ok(new Set(tags.map((x) => x.color)).size >= 3);
  const demo = aggregateDemoTags([{ highlights: [{ tags: ['双杀'] }, { tags: ['双杀'] }] }, { highlights: [{ tags: ['扫转'] }] }]);
  assert.deepEqual(demo.map((x) => [x.tag, x.count]), [['2K', 2], ['扫转', 1]]);
});

test('annotation marks multi-kills and spray transfer with CS2 weapons', () => {
  const core = new HlaeHighlights({ ...DEFAULTS });
  const first = killA(1000, B), second = killA(1060, C, { noscope: true, penetrated: 1, thrusmoke: true, distance: 60 });
  const tags = core.annotateHighlights([first, second], 64, 1.5);
  assert.deepEqual(tags.get(first), ['双杀', '扫转']);
  assert.deepEqual(tags.get(second), ['双杀', '扫转', '盲狙', '穿墙击杀', '穿烟击杀', '超远击杀']);
});

test('clip names use highlight prefix, kind, weapon, round time and UI suffix only', () => {
  const clip = { kind: 'kill', uiMode: 'clean', weapon: 'weapon_ak47', highlightTags: ['双杀', '扫转'], roundStartTick: 640, eventTick: 640 + 64 * 83 };
  assert.equal(roundEventTime(640, 640 + 64 * 83, 64), '1:23');
  assert.equal(archiveClipFileName(clip, 64), '【双杀·扫转】击杀-ak47-1:23_无UI.mp4');
  assert.equal(archiveClipFileName({ ...clip, kind: 'victim', uiMode: 'hud', highlightTags: [] }, 64), '受害者视角-ak47-1:23_有UI.mp4');
  assert.equal(archiveClipFileName({ ...clip, kind: 'death', weapon: 'weapon_glock', highlightTags: ['超远击杀'] }, 64), '【超远击杀】死亡-glock-1:23_无UI.mp4');
});

test('archive hierarchy is player/platform(+official mode)/demo/round and has no separate highlights directory', () => {
  const clip = { playerId: A, platform: 'perfect', round: 7, map: 'de_dust2' };
  const dir = archiveRelativeDir({ clip, meta, settings: { officialCategory: 'competitive' } });
  assert.equal(dir.length, 4);
  assert.equal(dir[0], A);
  assert.equal(dir[1], '完美世界');
  assert.match(dir[2], /^2026-12-21-2305-de_dust2$/);
  assert.equal(dir[3], 'Round 7');
  assert.ok(!dir.includes('高光'));
  const official = archiveRelativeDir({ clip: { ...clip, platform: 'official' }, meta: { ...meta, mapName: 'de:ancient?' }, settings: { officialCategory: 'unranked' } });
  assert.equal(official[1], '官匹');
  assert.equal(official[2], '非优先混战');
  assert.match(official[3], /-de_ancient_$/);
  assert.equal(official.length, 5);
  assert.throws(() => archiveRelativeDir({ clip: { ...clip, playerId: 'bad' }, meta, settings: {} }), /SteamID64/);
});

function plan(overrides = {}, eventKinds = ['kill'], selectors = [A]) {
  const core = new HlaeHighlights({ ...DEFAULTS });
  const settings = snapshotSettings({ ...DEFAULTS, ...overrides });
  return core.planClips({ settings }, [{ meta }], selectors, eventKinds, null);
}

test('victim view off keeps kill/death plan unchanged and records both UI versions', () => {
  playerA.kills = [killA(1000, B)];
  playerB.deaths = [{ ...killA(1000, A), opponentName: 'Attacker' }];
  const clips = plan({ recordVictimView: false, captureUi: 'both' }, ['kill', 'death'], [A]);
  assert.deepEqual(clips.map((c) => [c.kind, c.uiMode]), [['kill', 'hud'], ['kill', 'clean']]);
});

test('victim view adds the victim POV with the attacker highlight and both UI modes', () => {
  const clips = plan({ recordVictimView: true, captureUi: 'both' }, ['kill'], [A]);
  assert.deepEqual(clips.map((c) => [c.kind, c.uiMode, c.playerId]), [
    ['kill', 'hud', A], ['kill', 'clean', A], ['victim', 'hud', B], ['victim', 'clean', B],
  ]);
  assert.ok(clips.slice(2).every((c) => c.playerName === 'Victim' && c.highlightTags.length === 0));
});

test('victim who is already selected for death is not recorded a second time', () => {
  const clips = plan({ recordVictimView: true, captureUi: 'both' }, ['kill', 'death'], [A, B]);
  assert.deepEqual(clips.map((c) => [c.kind, c.uiMode, c.playerId]), [
    ['kill', 'hud', A], ['kill', 'clean', A], ['death', 'hud', B], ['death', 'clean', B],
  ]);
  assert.equal(clips.filter((c) => c.kind === 'victim').length, 0);
});

test('victim is still added when that player is selected only for kills', () => {
  playerB.kills = [];
  const clips = plan({ recordVictimView: true, captureUi: 'hud' }, ['kill'], [A, B]);
  assert.deepEqual(clips.map((c) => [c.kind, c.playerId]), [['kill', A], ['victim', B]]);
});

test('self elimination never creates a victim copy', () => {
  playerA.kills = [killA(1000, A)];
  const clips = plan({ recordVictimView: true, captureUi: 'hud' }, ['kill'], [A]);
  assert.deepEqual(clips.map((c) => c.kind), ['kill']);
  playerA.kills = [killA(1000, B)];
});

test('ETA stays unknown until measurable, then uses rolling throughput or history', () => {
  assert.equal(formatEta(null), '估算中');
  assert.equal(formatEta(3), '即将完成');
  assert.equal(formatEta(42), '约 42 秒');
  assert.equal(formatEta(125), '约 2 分 5 秒');
  assert.equal(formatClock(83), '01:23');
  const now = 100000;
  const job = {
    status: 'running', settings: { frameRate: 60 }, clips: [
      { ordinal: 1, status: 'done', wallSec: 22 },
      { ordinal: 2, status: 'recording', expectedFrames: 1000, framesSeen: 500, startedWall: now - 10000 },
      { ordinal: 3, status: 'pending' },
    ], currentClip: null, throughputSamples: [],
  };
  job.currentClip = job.clips[1];
  assert.equal(computeEta({ ...job, status: 'completed' }, now), null);
  assert.equal(computeEta({ ...job, clips: [], currentClip: null }, now), null);
  assert.equal(computeEta({ ...job, clips: [job.clips[1]], currentClip: job.clips[1] }, now), null);
  job.throughputSamples = [{ ordinal: 2, t: now - 3000, frames: 200 }, { ordinal: 2, t: now - 1000, frames: 600 }];
  const eta = computeEta(job, now);
  assert.equal(eta.source, 'throughput');
  assert.equal(eta.recordingFps, 200);
  assert.ok(eta.seconds > 20 && eta.seconds < 40, `reasonable ETA, got ${eta.seconds}`);
  const history = computeEta({ ...job, throughputSamples: [] }, now);
  assert.equal(history.source, 'average');
  assert.ok(history.seconds > 0);
});

if (!process.exitCode) console.log(`\n${passed} tests passed`);
