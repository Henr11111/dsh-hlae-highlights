import test from 'node:test';
import assert from 'node:assert/strict';
import { latestRelease } from '../lib/host-api.js';

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });

test('release check lists pre-releases, ignores drafts, and prefers the newest semantic version', async () => {
  let requested = '';
  globalThis.fetch = async (url) => {
    requested = String(url);
    return new Response(JSON.stringify([
      { tag_name: 'v1.2.5-BETA', draft: true, prerelease: true },
      { tag_name: 'v1.3.0-BETA', name: 'BETA', html_url: 'https://example.test/beta', draft: false, prerelease: true, published_at: '2026-12-21T12:00:00Z' },
      { tag_name: 'v1.4.0-BETA', name: 'Next', html_url: 'https://example.test/next', draft: false, prerelease: true, published_at: '2026-12-22T12:00:00Z' },
      { tag_name: 'v1.3.9', html_url: 'https://example.test/stable', prerelease: false, published_at: '2026-12-20T12:00:00Z' },
    ]), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const got = await latestRelease();
  assert.match(requested, /\/releases\?per_page=30$/);
  assert.equal(got.ok, true);
  assert.equal(got.tag, 'v1.4.0-BETA');
  assert.equal(got.prerelease, true);
  assert.equal(got.newer, true);
});

test('current beta is reported as the latest available build, without claiming it is a newer stable', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify([
    { tag_name: 'v1.3.0-BETA', html_url: 'https://example.test/current', prerelease: true },
    { tag_name: 'v1.2.4-BETA', html_url: 'https://example.test/old', prerelease: true },
  ]), { status: 200 });
  const got = await latestRelease();
  assert.equal(got.tag, 'v1.3.0-BETA');
  assert.equal(got.prerelease, true);
  assert.equal(got.newer, false);
});

test('release check reports API failure as a usable error instead of throwing', async () => {
  globalThis.fetch = async () => new Response('bad gateway', { status: 502 });
  const got = await latestRelease();
  assert.deepEqual(got, { ok: false, error: 'GitHub HTTP 502' });
});
