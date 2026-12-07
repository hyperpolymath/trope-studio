// SPDX-FileCopyrightText: 2026 Jonathan D.A. Jewell (hyperpolymath) <j.d.a.jewell@open.ac.uk>
// SPDX-License-Identifier: MPL-2.0
// Writes the 12 synthetic edge-case IR documents that edge-cases.js part B reads, into out/edge/.
// bun gen-edge.js
//
// Rebuilt on 2026-12-07. The original run's generator was never committed. Its output came
// through a damaged relay: 9 of 12 files survived byte-intact, and this script reproduces those
// 9 byte for byte. present-absent-vs-empty, preserve-2-input and zero-input are reconstructed
// from their names and from the original part B transcript (results/edge-cases.txt), which every
// file must reproduce. See README.adoc, "Reproduced here".
'use strict';
const fs = require('fs'), path = require('path');

const ALL = ['quality', 'bearer', 'context', 'record'];
const P = { k: 'Present' };
const eps = (merge = { k: 'Single' }) => ({
  fate: { quality: P, bearer: P, context: P, record: P }, bond: { k: 'Intact' }, merge,
});
const trope = (id, present) => (present === undefined ? { id, type: 'Trope' } : { id, type: 'Trope', present });
const doc = (nodes, edges, use_model) => ({ version: '0.2', profile: 'prevent', nodes, edges, use_model });
const clone = (x) => JSON.parse(JSON.stringify(x));

const NO_FLOOR = Symbol('no floor');
// The shared template: three full Tropes, an epsilon preserve a -> b, use b at floor merge=Single.
function base({ effect = 'preserve', inputs = ['a'], grade = eps(), floor = { merge: { k: 'Single' } } } = {}) {
  const use = { output: 'b' };
  if (floor !== NO_FLOOR) use.floor = floor;
  return doc([trope('a', ALL), trope('b', ALL), trope('c', ALL)],
    [{ id: 'e', effect, inputs, output: 'b', grade }], use);
}

const fused = { k: 'Fused', tau: 't' };
const predicatedEmpty = eps(); predicatedEmpty.fate = { ...predicatedEmpty.fate, quality: { k: 'Predicated', predicate: '' } };

const cases = {
  // Schema: floor needs at least one property. Rust accepts.
  'empty-floor': base({ floor: {} }),
  // Schema: a Predicated needs a non-empty predicate. Rust accepts.
  'empty-predicate': base({ effect: 'collapse', grade: predicatedEmpty }),
  // Schema: fuse takes exactly 2 inputs.
  'fuse-1-input': base({ effect: 'fuse', grade: eps(fused) }),
  // Lists its own output b as an input, so Rust's "cycle" fault is this document's fault, not a leniency finding.
  'fuse-3-input': base({ effect: 'fuse', inputs: ['a', 'c', 'b'], grade: eps(fused) }),
  // Optional keys: node label, Codomain, Trope with no present, use-model id and label, escapes in a note.
  'label-codomain': (() => {
    const d = doc([{ ...trope('a', ['quality', 'bearer']), label: 'Duck' }, { id: 'b', type: 'Codomain', codomain: 'Bool' }, trope('c')],
      [{ id: 'e', effect: 'collapse', inputs: ['a'], output: 'b', grade: eps(), note: 'q"uote # hash\\ back\nnl' }],
      { id: 'u1', label: 'Use "one"', output: 'b', floor: { bond: { k: 'Intact' } } });
    return d;
  })(),
  // Schema and Rust both refuse a use model with no floor; the mock front end accepted it (G7a).
  'no-floor-key': base({ floor: NO_FLOOR }),
  // A key the IR schema does not allow on a node (a would-be layout field; G6 puts layout in a sidecar).
  'node-extra-key-in-ir': doc([{ ...trope('a', ['quality']), x_layout: { x: 1, y: 2 } }], [],
    { output: 'a', floor: { bond: { k: 'Intact' } } }),
  // Identifiers outside [\w-]+ (G5).
  'odd-ids': doc([trope('n 1', ['quality', 'bearer']), trope('n->2', ['quality'])],
    [{ id: 'e.1 x', effect: 'preserve', inputs: ['n 1'], output: 'n->2', grade: eps() }],
    { output: 'n->2', floor: { bond: { k: 'Intact' } } }),
  // Only the quality may be Predicated, also in a floor.
  'pred-floor-bearer': base({ floor: { fate: { bearer: { k: 'Predicated', predicate: 'p' } } } }),
  // present: [] and present absent are different IR (G6). Reconstructed.
  'present-absent-vs-empty': doc([trope('a', []), trope('b')], [],
    { output: 'a', floor: { bond: { k: 'Intact' } } }),
  // Schema: preserve takes exactly 1 input. Reconstructed.
  'preserve-2-input': base({ inputs: ['a', 'c'] }),
  // Schema: every edge takes at least 1 input. Reconstructed.
  'zero-input': base({ inputs: [] }),
};

const out = path.join(__dirname, 'out', 'edge');
fs.mkdirSync(out, { recursive: true });
for (const [name, d] of Object.entries(cases)) fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(clone(d), null, 1));
console.log(`wrote ${Object.keys(cases).length} documents to ${out}`);
