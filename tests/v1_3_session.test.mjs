import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HlaeHighlights, DEFAULTS, snapshotSettings } from '../lib/core.js';

const roots = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok ${passed} - ${name}`); }
  catch (e) { console.error(`FAIL - ${name}\n${e.stack}`); process.exitCode = 1; }
}

function fixture({ clips = 2, failAlways = false, killPidOnFail = false, cancel = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-csdemo-session-'));
  roots.push(root);
  const cfg = snapshotSettings({
    ...DEFAULTS, outputDir: path.join(root, 'out'), stagingDir: path.join(root, 'work'),
    perfectDemoDir: path.join(root, 'perfect'), fiveeDemoDir: path.join(root, 'fivee'), officialRootDir: path.join(root, 'official'),
  });
  const core = new HlaeHighlights(cfg);
  const events = [];
  let nextPid = 4100;
  const demo = path.join(root, 'sample.dem');
  fs.writeFileSync(demo, 'demo');
  const meta = { path: demo, fileName: 'sample.dem', mapName: 'de_dust2', date: '2026-12-21', platform: 'perfect', mtimeMs: Date.now(), players: [] };
  const job = {
    id: 'test-job', createdAt: new Date().toISOString(), updatedAt: '', status: 'queued', phase: '',
    settings: cfg, dir: path.join(root, 'stage', 'task'), reportFile: path.join(root, 'out', '_jobs', 'test-job.json'),
    logFile: path.join(root, 'stage', 'task', 'job.log'), logs: [], errors: [], warnings: [],
    plannedDemos: [{ meta, file: demo }], eventKinds: ['kill'], attemptsPerClip: 2, clips: [], consoleOpen: false,
    completedInSession: 0, cancelRequested: false, pid: null, launcherPid: null, disposed: false,
  };
  for (let n = 1; n <= clips; n += 1) {
    job.clips.push({
      ordinal: n, kind: 'kill', uiMode: 'hud', playerId: '76561198000000001', playerName: 'Tester', demoPath: demo,
      round: 1, eventTick: 1000 + n * 200, tickStart: 500 + n * 200, tickEnd: 1100 + n * 200, entityIndex: 1,
      status: 'pending', attempts: 0, outputFile: '', highlightTags: [], weapon: 'ak47', roundStartTick: 0,
    });
  }
  core.ensureGame = async (j) => { nextPid += 1; j.pid = nextPid; events.push(`ensure:${j.pid}`); };
  core.muteListener = (j) => events.push(`mute:${j.pid}`);
  core.restoreListener = (j) => events.push(`restore:${j.pid}`);
  core.cs2Windows = (j) => j.pid ? [{ pid: j.pid }] : [];
  core.startOverlay = (j) => events.push(`overlay-start:${j.pid}`);
  core.stopOverlay = async () => events.push('overlay-stop');
  core.stopOwnedGame = async (j) => { events.push(`stop:${j.pid}`); j.pid = null; j.consoleOpen = false; };
  core.resetSession = async (j) => events.push(`reset:${j.pid}`);
  core.delay = async (j) => {};
  core.runClipAttempt = async (j, clip) => {
    events.push(`record:${clip.ordinal}:${j.pid}`);
    const failsThisTry = failAlways ? true : (clip.ordinal === 2 && clip.attempts === 1);
    if (failsThisTry) {
      clip.framesSeen = 13;
      if (killPidOnFail) j.pid = null;
      throw new Error(`simulated capture failure ${clip.ordinal}-${clip.attempts}`);
    }
    clip.framesSeen = 60;
    clip.frameCount = 60;
    clip.outputFile = path.join(root, 'out', `clip-${clip.ordinal}.mp4`);
    if (cancel) j.cancelRequested = true;
  };
  return { core, job, events, root };
}

await test('two takes keep one HLAE/CS2 PID and a transient failure resumes in the same session', async () => {
  const { core, job, events } = fixture({ clips: 2 });
  await core.runJob(job);
  assert.equal(job.status, 'completed');
  assert.equal(job.completedInSession, 2);
  assert.deepEqual(events.filter((e) => e.startsWith('ensure:')), ['ensure:4101']);
  assert.deepEqual(events.filter((e) => e.startsWith('mute:')), ['mute:4101']);
  assert.deepEqual(events.filter((e) => e.startsWith('record:')), ['record:1:4101', 'record:2:4101', 'record:2:4101']);
  assert.deepEqual(events.filter((e) => e.startsWith('reset:')), ['reset:4101']);
  assert.deepEqual(events.filter((e) => e.startsWith('stop:')), ['stop:4101']);
  assert.equal(job.clips.every((c) => c.status === 'done'), true);
  assert.equal(job.clips[1].attempts, 2);
  assert.equal(job.clips[1].error, null);
  assert.ok(job.errors.some((x) => x.includes('simulated capture failure 2-1')));
});

await test('a permanently failing take is skipped and the next take still records in the same session', async () => {
  const { core, job, events } = fixture({ clips: 2, failAlways: true });
  // Fail only the first clip on both attempts; allow the second clip to finish.
  const base = core.runClipAttempt;
  core.runClipAttempt = async (j, clip) => {
    if (clip.ordinal === 2) {
      events.push(`record:${clip.ordinal}:${j.pid}`);
      clip.frameCount = 60;
      return;
    }
    return base(j, clip);
  };
  await core.runJob(job);
  assert.equal(job.status, 'completed_with_errors');
  assert.equal(job.clips[0].status, 'failed');
  assert.equal(job.clips[1].status, 'done');
  assert.equal(events.filter((e) => e.startsWith('ensure:')).length, 1);
  assert.deepEqual(events.filter((e) => e === 'record:2:4101'), ['record:2:4101']);
  assert.deepEqual(events.filter((e) => e.startsWith('stop:')), ['stop:4101']);
  assert.ok(job.errors.some((x) => x.includes('跳过')));
});

await test('if the owned game actually exits, the task relaunches once and rebinds audio to the new PID', async () => {
  const { core, job, events } = fixture({ clips: 2, failAlways: true, killPidOnFail: true });
  const base = core.runClipAttempt;
  core.runClipAttempt = async (j, clip) => {
    if (clip.ordinal === 2) {
      events.push(`record:${clip.ordinal}:${j.pid}`);
      clip.frameCount = 60;
      return;
    }
    return base(j, clip);
  };
  await core.runJob(job);
  assert.equal(job.status, 'completed_with_errors');
  const ensures = events.filter((e) => e.startsWith('ensure:'));
  assert.equal(ensures.length, 2);
  assert.deepEqual(ensures, ['ensure:4101', 'ensure:4102']);
  assert.deepEqual(events.filter((e) => e.startsWith('mute:')), ['mute:4101', 'mute:4102']);
  assert.ok(events.indexOf('mute:4102') < events.indexOf('record:2:4102'));
  assert.equal(job.pid, null);
});

await test('cancel during a successful take still runs restore/cleanup and refuses to mark task completed', async () => {
  const { core, job, events } = fixture({ clips: 2, cancel: true });
  await core.runJob(job);
  assert.equal(job.status, 'cancelled');
  assert.equal(job.clips[0].status, 'done');
  assert.equal(job.clips[1].status, 'pending');
  assert.ok(events.includes('restore:4101'));
  assert.ok(events.includes('overlay-stop'));
  assert.ok(events.includes('stop:4101'));
  assert.equal(job.pid, null);
});

await test('audio transaction uses one journal per PID, starts a guard, and restores only its own sessions', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-csdemo-audio-')); roots.push(root);
  const core = new HlaeHighlights({ ...DEFAULTS });
  const calls = [], guards = [];
  core.startAudioGuard = (job, journal) => guards.push(path.basename(journal));
  core.sessionAudio = (job, action, journal) => {
    calls.push({ action, pid: job.pid, journal: path.basename(journal) });
    if (action === 'mute') { fs.writeFileSync(journal, '{}'); return { ok: true, count: 1, matched: 1, original: [0] }; }
    fs.rmSync(journal, { force: true }); return { ok: true, restored: 1, preserved: 0 };
  };
  const job = { id: 'audio-test', dir: root, pid: 101, logs: [], warnings: [], audioMuted: false, audioMutedOriginal: [] };
  assert.equal(core.muteListener(job), true);
  core.muteListener(job);
  assert.equal(calls.length, 1);
  assert.equal(job.audioMutedPid, 101);
  assert.deepEqual(guards, ['audio-test-101.json']);
  job.pid = 202;
  core.muteListener(job);
  assert.deepEqual(calls.map((x) => x.action), ['mute', 'restore', 'mute']);
  assert.equal(calls[1].journal, 'audio-test-101.json');
  assert.equal(calls[2].journal, 'audio-test-202.json');
  assert.deepEqual(guards, ['audio-test-101.json', 'audio-test-202.json']);
  assert.equal(job.audioMutedPid, 202);
  core.restoreListener(job);
  assert.equal(calls.at(-1).action, 'restore');
  assert.equal(calls.at(-1).journal, 'audio-test-202.json');
  assert.equal(job.audioMuted, false);
  assert.equal(job.audioMutedPid, null);
  assert.equal(job.audioJournal, null);
  assert.equal(job.audioMutedOriginal.length, 0);
});

await test('failed mute on a recovery PID restores the old journal separately and never touches the new PID', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-csdemo-audio-')); roots.push(root);
  const core = new HlaeHighlights({ ...DEFAULTS });
  const calls = [];
  let muteOk = true;
  core.startAudioGuard = () => {};
  core.sessionAudio = (job, action, journal) => {
    calls.push(`${action}:${journal ? path.basename(journal) : job.pid}`);
    if (action === 'mute') {
      if (muteOk) { fs.writeFileSync(journal, '{}'); return { ok: true, count: 1, matched: 1, original: [0] }; }
      return { ok: false, error: 'no session yet' };
    }
    fs.rmSync(journal, { force: true }); return { ok: true };
  };
  const job = { id: 'recovery-audio', dir: root, pid: 101, logs: [], warnings: [], audioMuted: false, audioMutedOriginal: [] };
  core.muteListener(job);
  job.pid = 202;
  muteOk = false;
  assert.equal(core.muteListener(job), false);
  assert.equal(job.audioMuted, false);
  assert.equal(job.audioPendingMute, true);
  assert.ok(job.warnings.some((w) => w.includes('no session yet')));
  assert.deepEqual(calls, ['mute:recovery-audio-101.json', 'restore:recovery-audio-101.json', 'mute:recovery-audio-202.json']);
  core.restoreListener(job);
  assert.deepEqual(calls, ['mute:recovery-audio-101.json', 'restore:recovery-audio-101.json', 'mute:recovery-audio-202.json']);
});

await test('already-muted sessions are preserved without creating a journal, guard, or warning', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-csdemo-audio-')); roots.push(root);
  const core = new HlaeHighlights({ ...DEFAULTS });
  let guards = 0;
  core.startAudioGuard = () => { guards += 1; };
  core.sessionAudio = () => ({ ok: true, count: 0, matched: 2, original: [1, 1], changed: [] });
  const job = { id: 'already', dir: root, pid: 300, logs: [], warnings: [] };
  assert.equal(core.muteListener(job), true);
  assert.equal(job.audioMuted, undefined);
  assert.equal(job.audioPendingMute, false);
  assert.equal(job.warnings.length, 0);
  assert.equal(guards, 0);
});

await test('no session yet is retried without duplicate warnings; cancel never kills before restore', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-csdemo-audio-')); roots.push(root);
  const core = new HlaeHighlights({ ...DEFAULTS });
  core.sessionAudio = () => ({ ok: true, count: 0, matched: 0, original: [] });
  let kills = 0;
  core.killOwnedGame = () => { kills += 1; };
  const job = { id: 'waiting', dir: root, pid: 400, status: 'running', logs: [], warnings: [] };
  core.jobs.set(job.id, job); core.activeJobId = job.id;
  core.muteListener(job); core.muteListener(job);
  assert.equal(job.audioPendingMute, true);
  assert.equal(job.warnings.length, 1);
  const out = core.toolCancel();
  assert.equal(out.ok, true);
  assert.equal(job.cancelRequested, true);
  assert.equal(kills, 0);
  const order = [];
  core.restoreListener = () => { order.push('restore'); job.audioMuted = false; return true; };
  core.killOwnedGame = () => order.push('kill');
  core.dispose();
  assert.deepEqual(order, ['restore', 'kill']);
});

for (const root of roots) { try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {} }
if (!process.exitCode) console.log(`\n${passed} session tests passed`);
