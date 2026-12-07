// SPDX-FileCopyrightText: 2026 Jonathan D.A. Jewell (hyperpolymath) <j.d.a.jewell@open.ac.uk>
// SPDX-License-Identifier: MPL-2.0
// Edge cases beyond the 15 fixtures + JSON-schema (ajv) cross-check. bun edge-cases.js
const fs = require('fs'), path = require('path'); const E = require('./engine.js');
const Ajv = require(process.env.AJV_2020 || (() => { throw new Error('Set AJV_2020 to ajv 8.17.1 dist/2020.js (see README.adoc)'); })());
const ROOT = path.resolve((process.env.TROPE_CHECKER || (() => { throw new Error('Set TROPE_CHECKER to a trope-checker checkout (see README.adoc)'); })())), BIN = ROOT + '/src/rust/target/release/tropecheck-rs';
const ajv = new Ajv({ strict: false, allErrors: false }); const validate = ajv.compile(JSON.parse(fs.readFileSync(ROOT + '/schemas/trope-ir.schema.json', 'utf8')));
const schema = (ir) => validate(ir) ? 'valid' : 'INVALID ' + validate.errors[0].instancePath + ' ' + validate.errors[0].message;
const rust = (f) => { const r = Bun.spawnSync([BIN, f]); return r.stdout.toString().trim().replace(/\t/g, ' ') + ' (rc ' + r.exitCode + ')'; };
// Keys in UTF-16 code-unit order, as JCS (RFC 8785) requires; a locale-aware order would not be canonical.
const byCodeUnit = (a, b) => (a > b) - (a < b);
const canon = (v) => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort(byCodeUnit).map((k) => [k, x[k]])) : x);
console.log('== A. schema (ajv 2020) on every committed fixture and every round-tripped IR ==');
const CONF = ROOT + '/tests/conformance'; let a = 0, b = 0;
for (const f of fs.readdirSync(CONF + '/fixtures')) { if (schema(JSON.parse(fs.readFileSync(CONF + '/fixtures/' + f))) === 'valid') a++; else console.log('fixture schema-INVALID', f); if (schema(JSON.parse(fs.readFileSync(__dirname + '/out/rt/' + f))) === 'valid') b++; else console.log('round-tripped schema-INVALID', f, schema(JSON.parse(fs.readFileSync(__dirname + '/out/rt/' + f)))); }
console.log(`fixtures schema-valid: ${a}/15; round-tripped IR schema-valid: ${b}/15`);
let c = 0, t = 0; for (const d of ['graph-invalid', 'schema-invalid']) for (const f of fs.readdirSync(`${CONF}/${d}`)) { t++; const s = schema(JSON.parse(fs.readFileSync(`${CONF}/${d}/${f}`))); if (d === 'schema-invalid' ? s !== 'valid' : s === 'valid') c++; else console.log('unexpected schema verdict', d, f, s); }
console.log(`negatives: ${c}/${t} get the schema verdict the directory name promises (schema-invalid -> invalid, graph-invalid -> schema-VALID)`);
console.log('\n== B. synthetic edge cases: schema | rust | text front end (serialize->parse->validate) | IR equal after round trip ==');
for (const f of fs.readdirSync(__dirname + '/out/edge').sort()) {
  const file = __dirname + '/out/edge/' + f, ir = JSON.parse(fs.readFileSync(file));
  let fe, eq = '-';
  try {
    const m = E.fromIR(ir), text = E.serialize(m), p = E.parse(text);
    if (!p.model) fe = 'parser REFUSES: ' + p.diags[0].msg;
    else { const v = E.validate(p.model); fe = v.length ? 'validator REFUSES: ' + v[0].msg : 'accepts'; if (!v.length) eq = canon(E.normalise(E.fromIR(ir))) === canon(E.normalise(E.fromIR(E.toIR(p.model)))); }
  } catch (e) { fe = 'CRASH ' + e.message; }
  console.log(f.replace('.json', '').padEnd(24), '| schema:', schema(ir).slice(0, 70).padEnd(46), '| rust:', rust(file).slice(0, 70).padEnd(60), '| front end:', fe.slice(0, 110), '| IR equal:', eq);
}
