// SPDX-FileCopyrightText: 2026 Jonathan D.A. Jewell (hyperpolymath) <j.d.a.jewell@open.ac.uk>
// SPDX-License-Identifier: MPL-2.0
// Randomised differential test: mock engine vs the real Rust binary, plus text round trip. bun fuzz.js [N] [seed]
const fs = require('fs'), path = require('path'); const E = require('./engine.js');
const BIN = path.resolve((process.env.TROPE_CHECKER || (() => { throw new Error('Set TROPE_CHECKER to a trope-checker checkout (see README.adoc)'); })()), 'src/rust/target/release/tropecheck-rs');
let s = Number(process.argv[3] || 12345) >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const ri = (n) => Math.floor(rnd() * n), pick = (a) => a[ri(a.length)];
const delta = () => pick([0, 1, 2, 3, 5, 'inf', 'top', 1, 2]);
const fate = (isQ) => { const r = rnd(); return r < .4 ? { k: 'Present' } : r < .6 ? { k: 'Attenuated', delta: delta() } : r < .8 || !isQ ? (r < .8 ? { k: 'Dropped' } : { k: 'Present' }) : { k: 'Predicated', predicate: pick(['p', 'over 18', 'q"uote', 'a#b']) }; };
const F = ['quality', 'bearer', 'context', 'record'];
function grade(fuse) {
  const fa = {}; for (const f of F) fa[f] = fate(f === 'quality');
  const bearerDropped = fa.bearer.k === 'Dropped';
  return { fate: fa, bond: { k: bearerDropped ? pick(['Withheld', 'Severed']) : 'Intact' }, merge: fuse || rnd() < .15 ? { k: 'Fused', tau: pick(['avg', 'x y', 't"au']) } : { k: 'Single' } };
}
function doc() {
  const n = 2 + ri(7), nodes = []; for (let i = 0; i < n; i++) nodes.push({ id: 'n' + i, type: 'Trope', present: F.slice() });
  const edges = []; const used = new Set(); const names = [];
  for (let i = 1; i < n; i++) if (rnd() < .8) {
    const fuse = i >= 2 && rnd() < .25; const a = ri(i); let inputs = [ 'n' + a ]; if (fuse) { let b = ri(i); if (b === a) b = (a + 1) % i; if (b !== a) inputs = ['n' + a, 'n' + b]; }
    const eff = inputs.length === 2 ? 'fuse' : pick(['preserve', 'project', 'collapse', 'detach', 'attenuate']);
    const e = { id: pick(['e', 'f', 'g']) + '_' + i + pick(['', 'z', 'a']), effect: eff, inputs, output: 'n' + i, grade: grade(eff === 'fuse') }; edges.push(e);
    if (rnd() < .3) e.note = pick(['hi', 'a "q" b', 'x # y']);
  }
  // Seeded Fisher-Yates. sort() with a random comparator is implementation-defined and was not reproducible.
  for (let i = edges.length - 1; i > 0; i--) { const j = ri(i + 1); [edges[i], edges[j]] = [edges[j], edges[i]]; }
  const fl = {}; if (rnd() < .8) { fl.fate = {}; for (const f of F) if (rnd() < .5) fl.fate[f] = fate(f === 'quality'); if (!Object.keys(fl.fate).length) delete fl.fate; }
  if (rnd() < .4) fl.bond = { k: pick(['Intact', 'Withheld', 'Severed']) }; if (rnd() < .3) fl.merge = rnd() < .5 ? { k: 'Single' } : { k: 'Fused', tau: 'any' };
  return { version: pick(['0.1', '0.2']), profile: 'prevent', nodes, edges, use_model: { output: 'n' + (n - 1 - ri(Math.min(n, 3))), floor: fl } };
}
const N = Number(process.argv[2] || 1500); let bad = 0, suff = 0, insuff = 0, rtBad = 0, zeroSeen = 0, infSeen = 0, topSeen = 0, witness = 0;
fs.mkdirSync(path.join(__dirname, 'out/fuzz'), { recursive: true }); const tmp = path.join(__dirname, 'out/fuzz/x.json');
for (let i = 0; i < N; i++) {
  const ir = doc(); const j = JSON.stringify(ir); zeroSeen += /"delta":0/.test(j); infSeen += /"inf"/.test(j); topSeen += /"top"/.test(j);
  fs.writeFileSync(tmp, j);
  const r = Bun.spawnSync([BIN, tmp]); const out = r.stdout.toString().trim();
  // round trip through text
  const m = E.fromIR(ir), t = E.serialize(m), p = E.parse(t);
  const v = p.model ? E.validate(p.model) : [];
  if (!p.model || v.length || JSON.stringify(E.normalise(p.model)) !== JSON.stringify(E.normalise(m)) || E.serialize(p.model) !== t) { rtBad++; if (rtBad < 4) console.log('RT FAIL', t, p.diags, v); continue; }
  if (r.exitCode === 2) { console.log('native refused a generated doc:', out, '| mock validate:', E.validate(m).map((d) => d.msg)); bad++; continue; }
  const k = E.check(p.model); const mine = k.verdict === 'p-sufficient' ? 'p-sufficient' : k.witness ? `p-insufficient\twitness=${k.witness.edge}\tcoord=${k.witness.coordinate}` : 'p-insufficient\t(no witness)';
  if (k.verdict === 'p-sufficient') suff++; else { insuff++; if (k.witness) witness++; }
  if (mine !== out) { bad++; if (bad < 6) console.log('MISMATCH', { mine, native: out }, j); }
}
console.log(`fuzz N=${N} seed=${process.argv[3] || 12345}: mock==native on ${N - bad - rtBad}/${N}; mismatches/refusals=${bad}; text-round-trip failures=${rtBad}; sufficient=${suff} insufficient=${insuff} (with witness ${witness}); docs containing delta 0:${zeroSeen} inf:${infSeen} top:${topSeen}`);
process.exitCode = bad || rtBad ? 1 : 0;
