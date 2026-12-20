// Run slow demo parsing off the DSH/Web event loop. The child receives normalized
// settings and returns the complete parsed metadata so the host can reuse its cache.
import { HlaeHighlights } from '../lib/core.js';

let input = '';
for await (const chunk of process.stdin) input += chunk;
try {
  const { settings, refs } = JSON.parse(input);
  const engine = new HlaeHighlights(settings);
  const metas = [];
  const failures = [];
  for (const ref of refs) {
    try {
      const meta = engine.inspectFile(ref);
      metas.push({ ...meta, playerCount: meta.players.length, kills: undefined, deaths: undefined });
      // Players' full event arrays are needed by the host's planner and are already in meta.
      metas.at(-1).players = meta.players;
      delete metas.at(-1).playerCount;
      delete metas.at(-1).kills;
      delete metas.at(-1).deaths;
    } catch (e) { failures.push({ ref, error: e.message }); }
  }
  process.stdout.write(JSON.stringify({ ok: failures.length === 0 && metas.length > 0, metas, failures }));
} catch (e) {
  process.stdout.write(JSON.stringify({ ok: false, metas: [], failures: [{ ref: null, error: e?.stack || e?.message || String(e) }] }));
}
