// SPDX-FileCopyrightText: 2026 Jonathan D.A. Jewell (hyperpolymath) <j.d.a.jewell@open.ac.uk>
// SPDX-License-Identifier: MPL-2.0
// Usage: TROPE_CHECKER=/path/to/trope-checker bun run-all.js   (needs $TROPE_CHECKER/src/rust built --release and out/wasm/*.wasm from build-wasm.sh)
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const E = require('./engine.js');
const ROOT = path.resolve((process.env.TROPE_CHECKER || (() => { throw new Error('Set TROPE_CHECKER to a trope-checker checkout (see README.adoc)'); })()));
const CONF = ROOT + '/tests/conformance';
const BIN = ROOT + '/src/rust/target/release/tropecheck-rs';
const OUT = __dirname + '/out'; fs.mkdirSync(OUT + '/rt', { recursive: true }); fs.mkdirSync(OUT + '/txt', { recursive: true });

// Keys in UTF-16 code-unit order, as JCS (RFC 8785) requires; a locale-aware order would not be canonical.
const byCodeUnit = (a, b) => (a > b) - (a < b);
const canon = (v) => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort(byCodeUnit).map((k) => [k, x[k]])) : x);
const normIR = (ir) => { const m = E.normalise(E.fromIR(ir)); return m; }; // drops $schema/$comment, Attenuated(0)->Present, floor default {}
const native = (file) => { const r = Bun.spawnSync([BIN, file]); return { rc: r.exitCode, out: r.stdout.toString().replace(/\n$/, '') }; };
const parseNative = (s) => { const w = /witness=(\S+)/.exec(s), c = /coord=(\S+)/.exec(s); return { verdict: s.split('\t')[0], witness: w && w[1], coord: c && c[1] }; };

const cases = JSON.parse(fs.readFileSync(CONF + '/cases.json', 'utf8')).cases;

// ── wasm loader ──
function loadWasm(file) {
  const bytes = fs.readFileSync(file);
  const mod = new WebAssembly.Module(bytes);
  const imports = {};
  for (const i of WebAssembly.Module.imports(mod)) { (imports[i.module] ||= {})[i.name] = () => 0; }
  const inst = new WebAssembly.Instance(mod, imports);
  const x = inst.exports, enc = new TextEncoder(), dec = new TextDecoder();
  return {
    bytes, check(json) {
      const b = enc.encode(json); const p = x.alloc(b.length);
      new Uint8Array(x.memory.buffer, p, b.length).set(b);
      const n = x.check_json(p, b.length);
      const s = dec.decode(new Uint8Array(x.memory.buffer, x.result_ptr(), n));
      x.dealloc(p, b.length); return s;
    },
  };
}

// ── 1+3. positive round trip ──
const rows = []; let allOk = true;
for (const c of cases) {
  const file = CONF + '/fixtures/' + c.ir;
  const ir = JSON.parse(fs.readFileSync(file, 'utf8'));
  const m0 = E.fromIR(ir);
  const text = E.serialize(m0);
  fs.writeFileSync(`${OUT}/txt/${c.ir.replace('.ir.json', '.trope')}`, text);
  const p = E.parse(text);
  const sem = p.model ? E.validate(p.model) : [];
  const row = { fixture: c.ir, parse: p.model ? 'ok' : 'REFUSED: ' + p.diags[0].msg, validate: sem.length ? sem[0].msg : 'ok' };
  if (p.model && !sem.length) {
    const ir2 = E.toIR(p.model);
    const rtFile = `${OUT}/rt/${c.ir}`; fs.writeFileSync(rtFile, JSON.stringify(ir2, null, 2));
    row.irEqual = canon(normIR(ir)) === canon(normIR(ir2));
    row.textStable = E.serialize(p.model) === text;                      // text -> model -> text fixpoint
    const rM = E.check(p.model), rM0 = E.check(m0);
    row.mock = rM.verdict; row.mockWitness = rM.witness && rM.witness.edge; row.mockCoord = rM.witness && rM.witness.coordinate;
    row.mockDirect = rM0.verdict + '/' + (rM0.witness && rM0.witness.edge) + '/' + (rM0.witness && rM0.witness.coordinate);
    const n0 = native(file), n1 = native(rtFile);
    row.nativeOrig = n0.out; row.nativeRT = n1.out;
    const pn = parseNative(n0.out);
    row.native = pn.verdict;
    row.nativeEq = n0.out === n1.out;
    row.expect = c.expect;
    row.witnessMatch = pn.witness === (c.witness || null) || (!c.witness && !pn.witness);
    row.witnessMatch = row.witnessMatch && (!c.witness || pn.coord === c.witness_coordinate);
    row.mockVsNative = rM.verdict === pn.verdict && (rM.witness ? rM.witness.edge === pn.witness && rM.witness.coordinate === pn.coord : !pn.witness);
    row.mockVsCases = rM.verdict === c.expect && (!c.witness || (rM.witness && rM.witness.edge === c.witness && rM.witness.coordinate === c.witness_coordinate));
  }
  rows.push(row);
}
const WASMS = {}; for (const f of fs.readdirSync(OUT + '/wasm').filter((f) => f.endsWith('.wasm'))) WASMS[f.replace('.wasm', '')] = loadWasm(OUT + '/wasm/' + f);
// wasm verdicts vs native (original fixtures), every build
const wasmEq = {};
for (const [name, w] of Object.entries(WASMS)) {
  let ok = true;
  for (const c of cases) {
    const j = fs.readFileSync(CONF + '/fixtures/' + c.ir, 'utf8');
    const n = native(CONF + '/fixtures/' + c.ir).out;
    const got = w.check(j);
    if (got !== n) { ok = false; console.log('WASM MISMATCH', name, c.ir, JSON.stringify(got), JSON.stringify(n)); }
    const r = rows.find((r) => r.fixture === c.ir); (r.wasm ||= {})[name] = got === n;
  }
  wasmEq[name] = ok;
}
console.log('\n== positive round trip (per fixture) ==');
console.log('fixture | parse+validate | IR equal | text fixpoint | mock | native | wasm(all builds==native) | witness==cases.json | mock==native(verdict+witness+coord) | native(orig)==native(RT IR)');
for (const r of rows) console.log([r.fixture, r.parse === 'ok' && r.validate === 'ok' ? 'ok' : r.parse + r.validate, r.irEqual, r.textStable, r.mock + (r.mockWitness ? ' ' + r.mockWitness + '/' + r.mockCoord : ''), r.nativeOrig.replace(/\t/g, ' '), Object.values(r.wasm).every(Boolean), r.witnessMatch, r.mockVsNative, r.nativeEq].join(' | '));
const posOk = rows.every((r) => r.irEqual && r.textStable && r.mockVsNative && r.mockVsCases && r.nativeEq && r.witnessMatch && Object.values(r.wasm).every(Boolean));
console.log('positive all ok:', posOk, ' wasm builds equal native:', JSON.stringify(wasmEq));

// ── 2. negative ──
console.log('\n== negative round trip ==');
const neg = [];
for (const dir of ['graph-invalid', 'schema-invalid']) for (const f of fs.readdirSync(`${CONF}/${dir}`).sort()) {
  const file = `${CONF}/${dir}/${f}`;
  const ir = JSON.parse(fs.readFileSync(file, 'utf8'));
  let text, refusedBy = null, msg = null;
  try { text = E.serialize(E.fromIR(ir)); } catch (e) { refusedBy = 'serializer'; msg = 'cannot express: ' + e.message; }
  if (text) {
    fs.writeFileSync(`${OUT}/txt/NEG-${dir}-${f.replace('.json', '.trope')}`, text);
    const p = E.parse(text);
    if (!p.model) { refusedBy = 'parser'; msg = 'line ' + (p.diags[0].line + 1) + ': ' + p.diags[0].msg; }
    else { const d = E.validate(p.model); if (d.length) { refusedBy = 'validator'; msg = d[0].msg; } }
  }
  const n = native(file);
  neg.push({ dir, f, refusedBy, msg, native: n.out.replace('validation-fault\t', ''), rc: n.rc });
}
// expected keyword that both the Rust message and the text-front-end message must contain
const KEY = {
  'cycle-self-loop.json': /cycle/, 'cycle-two-edge.json': /cycle/, 'dangling-edge-input.json': /undeclared node "ghost"/, 'dangling-edge-output.json': /undeclared node "ghost"/,
  'dangling-use-output.json': /use_model\/output: undeclared/, 'duplicate-edge-id.json': /duplicate edge id/, 'duplicate-node-id.json': /duplicate node id/, 'duplicate-producer.json': /produced by|already produced/,
  'bearer-absent-intact.json': /grade\/bond/, 'bearer-present-severed.json': /grade\/bond/, 'bond-misbound.json': /Misbound/, 'fate-falsified.json': /Falsified/,
  'floatingquality-has-bearer.json': /FloatingQuality may not list a bearer/, 'merge-conflated.json': /Conflated|untagged/, 'predicated-on-bearer.json': /Predicated/, 'untagged-fuse.json': /tag|untagged/, 'version-unsupported.json': /version: unsupported "0.3"/,
};
let negOk = true;
for (const r of neg) {
  r.sameProblem = !!(r.refusedBy && KEY[r.f] && KEY[r.f].test(r.msg) && KEY[r.f].test(r.native));
  negOk = negOk && r.sameProblem && r.rc === 2;
  console.log(`${r.dir}/${r.f} | refused by ${r.refusedBy} | ${r.msg}\n    rust: ${r.native}  (rc=${r.rc}) | same problem named: ${r.sameProblem}`);
}
console.log('negative all ok:', negOk);

// ── 4. wasm sizes + timing ──
console.log('\n== wasm sizes ==');
const sizes = {};
for (const [name, w] of Object.entries(WASMS)) { sizes[name] = { raw: w.bytes.length, gzip: zlib.gzipSync(w.bytes, { level: 9 }).length }; }
const optDir = OUT + '/wasm-opt';
if (fs.existsSync(optDir)) for (const f of fs.readdirSync(optDir)) { const b = fs.readFileSync(optDir + '/' + f); const name = 'opt:' + f.replace('.wasm', ''); sizes[name] = { raw: b.length, gzip: zlib.gzipSync(b, { level: 9 }).length }; WASMS[name] = loadWasm(optDir + '/' + f); }
for (const [k, v] of Object.entries(sizes)) console.log(k.padEnd(34), String(v.raw).padStart(8), 'raw', String(v.gzip).padStart(8), 'gzip');
// wasm-opt builds must also equal native
for (const k of Object.keys(WASMS).filter((k) => k.startsWith('opt:'))) {
  const ok = cases.every((c) => WASMS[k].check(fs.readFileSync(CONF + '/fixtures/' + c.ir, 'utf8')) === native(CONF + '/fixtures/' + c.ir).out);
  console.log(k, 'equals native on 15 fixtures:', ok); wasmEq[k] = ok;
}
console.log('\n== median check time per fixture, 100 runs, µs (bun ' + Bun.version + ') ==');
const med = (a) => { a = a.slice().sort((x, y) => x - y); return a[a.length >> 1]; };
const timing = {};
const pick = ['unknown-unknown-o3', 'unknown-unknown-oz-strip', 'unknown-unknown-o3-lto'].filter((k) => WASMS[k]);
console.log('fixture'.padEnd(44), pick.map((k) => k.padStart(26)).join(''), '   js-mock(µs)');
for (const c of cases) {
  const j = fs.readFileSync(CONF + '/fixtures/' + c.ir, 'utf8'); const cells = [];
  for (const k of pick) {
    const w = WASMS[k]; for (let i = 0; i < 20; i++) w.check(j); // warm
    const t = []; for (let i = 0; i < 100; i++) { const s = performance.now(); w.check(j); t.push((performance.now() - s) * 1000); }
    (timing[k] ||= {})[c.ir] = med(t); cells.push(med(t).toFixed(1).padStart(26));
  }
  const m = E.fromIR(JSON.parse(j)); const t = []; for (let i = 0; i < 100; i++) { const s = performance.now(); E.check(m); t.push((performance.now() - s) * 1000); }
  console.log(c.ir.padEnd(44), cells.join(''), '   ' + med(t).toFixed(1));
}
// cold start: compile+instantiate
const cold = []; const bytes = WASMS['unknown-unknown-o3'].bytes; for (let i = 0; i < 100; i++) { const s = performance.now(); const inst = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}); cold.push(performance.now() - s); if (typeof inst.exports.check_json !== 'function') throw new Error('instantiated module has no check_json export'); }
console.log('compile+instantiate unknown-unknown-o3 (sync, median of 100): ' + med(cold).toFixed(2) + ' ms');
fs.writeFileSync(OUT + '/results.json', JSON.stringify({ rows, neg, sizes, timing, wasmEq, posOk, negOk }, null, 1));
process.exitCode = posOk && negOk && Object.values(wasmEq).every(Boolean) ? 0 : 1;
