import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = readFileSync(path.join(here, '..', 'client.js'), 'utf8');
const css = source.match(/const CSS = `([\s\S]*?)`;/)?.[1] || '';
// Keep the old compact-card fallback rule in the stylesheet; test the active
// polished-card override, which is the .hl-demo rule declaring display:grid.
const demoRule = [...css.matchAll(/\.hl-demo\{([^}]+)\}/g)].map((m) => m[1]).find((rule) => rule.includes('display:grid')) || '';
const listRule = css.match(/\.hl-demo-list\{([^}]+)\}/)?.[1] || '';
const visualRule = css.match(/\.hl-demo-visual\{([^}]+)\}/)?.[1] || '';

test('demo cards keep their natural height inside the capped scrolling list', () => {
  assert.match(listRule, /display:flex/);
  assert.match(listRule, /flex-direction:column/);
  assert.match(listRule, /max-height:/);
  assert.match(demoRule, /display:grid/);
  // A column flex parent caps the list height. Without opting out of flex
  // shrinking, each parsed card (with players and tags) collapses to a thin bar.
  assert.match(demoRule, /(?:^|;)flex:0 0 auto(?:;|$)/);
  assert.doesNotMatch(demoRule, /height:\s*\d+px/);
  assert.match(visualRule, /min-height:160px/);
});

test('each demo card renders a real visual panel and a separate content body', () => {
  assert.match(source, /className: 'hl-demo' \+ \(on \? ' on' : ''\)/);
  assert.match(source, /h\(MapArt, \{ map \}/);
  assert.match(source, /'hl-demo-visual'/);
  assert.match(source, /h\('div', \{ className: 'hl-demo-body' \}/);
  assert.match(source, /'hl-player-grid'/);
  assert.match(source, /'hl-demo-actions'/);
});
