// SPDX-FileCopyrightText: 2026 Jonathan D.A. Jewell (hyperpolymath) <j.d.a.jewell@open.ac.uk>
// SPDX-License-Identifier: MPL-2.0
// Trope Studio experiment engine: the mock-up engine, extended (see GRAMMAR-GAPS in report).
// Changes versus the mock-up are marked  // [EXT]
(function (root) {
  const FIELDS = ['quality', 'bearer', 'context', 'record'];
  const EFFECTS = ['preserve', 'project', 'collapse', 'detach', 'attenuate', 'fuse'];
  const DECEPTIVE_EFFECTS = ['falsify', 'misbind', 'conflate'];
  const FATE = ['Present', 'Attenuated', 'Predicated', 'Dropped'];
  const BOND = ['Intact', 'Withheld', 'Severed'];
  const MERGE = ['Single', 'Fused'];
  const DECEPTIVE = { Falsified: 'fate', Misbound: 'bond', Conflated: 'merge' };
  const NODE_TYPES = ['Trope', 'FloatingQuality', 'Codomain'];
  const COORDS = [...FIELDS, 'bond', 'merge'];

  const unit = () => ({
    fate: { quality: { k: 'Present' }, bearer: { k: 'Present' }, context: { k: 'Present' }, record: { k: 'Present' } },
    bond: { k: 'Intact' }, merge: { k: 'Single' },
  });
  const clone = (v) => JSON.parse(JSON.stringify(v));

  // [EXT] delta is a non-negative integer, 'inf' or 'top'. Loss rank: finite < inf < top.
  const dRank = (d) => (d === 'top' ? 2 : d === 'inf' ? 1 : 0);
  const dLossLte = (a, b) => (dRank(a) !== dRank(b) ? dRank(a) < dRank(b) : dRank(a) === 0 ? a <= b : true); // a loses no more than b
  const dAdd = (a, b) => (a === 'top' || b === 'top' ? 'top' : a === 'inf' || b === 'inf' ? 'inf' : a + b);

  const FR = { Dropped: 0, Predicated: 1, Attenuated: 2, Present: 3 };
  const BR = { Severed: 0, Withheld: 1, Intact: 2 };
  const MR = { Fused: 1, Single: 2 };
  function fateLte(a, b) {
    if (a.k === 'Attenuated' && b.k === 'Attenuated') return dLossLte(b.delta, a.delta); // [EXT]
    return FR[a.k] <= FR[b.k];
  }
  const bondLte = (a, b) => BR[a.k] <= BR[b.k];
  const mergeLte = (a, b) => MR[a.k] <= MR[b.k];
  function fateCompose(a, b) {
    if (a.k === 'Dropped' || b.k === 'Dropped') return { k: 'Dropped' };
    if (a.k === 'Present') return clone(b);
    if (a.k === 'Attenuated') {
      if (b.k === 'Present') return clone(a);
      if (b.k === 'Attenuated') return { k: 'Attenuated', delta: dAdd(a.delta, b.delta) }; // [EXT]
      return clone(b);
    }
    return clone(a);
  }
  const bondCompose = (a, b) => clone(BR[a.k] <= BR[b.k] ? a : b);
  const mergeCompose = (a, b) => clone(MR[a.k] <= MR[b.k] ? a : b);
  const fateMeet = (a, b) => clone(fateLte(a, b) ? a : b);
  function compose(g, h) {
    const fate = {};
    for (const f of FIELDS) fate[f] = fateCompose(g.fate[f], h.fate[f]);
    return { fate, bond: bondCompose(g.bond, h.bond), merge: mergeCompose(g.merge, h.merge) };
  }
  function meet(g, h) {
    const fate = {};
    for (const f of FIELDS) fate[f] = fateMeet(g.fate[f], h.fate[f]);
    return { fate, bond: bondCompose(g.bond, h.bond), merge: mergeCompose(g.merge, h.merge) };
  }
  const coordOf = (g, c) => (c === 'bond' ? g.bond : c === 'merge' ? g.merge : g.fate[c]);
  function floorOf(floor, c) {
    if (!floor) return null;
    if (c === 'bond') return floor.bond || null;
    if (c === 'merge') return floor.merge || null;
    return (floor.fate && floor.fate[c]) || null;
  }
  const coordLte = (c, a, b) => (c === 'bond' ? bondLte(a, b) : c === 'merge' ? mergeLte(a, b) : fateLte(a, b));
  const coordName = (c) => (c === 'bond' || c === 'merge' ? c : 'fate.' + c);

  // [EXT] strings are written with JSON escapes so any tau / predicate / note round-trips.
  const q = (s) => JSON.stringify(s);
  function fmt(v) {
    if (!v) return '';
    if (v.k === 'Attenuated') return 'Attenuated(' + v.delta + ')'; // delta: 3 | inf | top   [EXT]
    if (v.k === 'Predicated') return v.predicate ? 'Predicated(' + q(v.predicate) + ')' : 'Predicated';
    if (v.k === 'Fused') return v.tau ? 'Fused(' + q(v.tau) + ')' : 'Fused';
    return v.k;
  }

  function topo(model) {
    const produced = new Set(model.edges.map((e) => e.output));
    const ready = new Set(model.nodes.filter((n) => !produced.has(n.id)).map((n) => n.id));
    const order = [];
    const left = model.edges.slice();
    let moved = true;
    while (left.length && moved) {
      moved = false;
      for (let i = 0; i < left.length; i++) {
        const e = left[i];
        if (e.inputs.every((x) => ready.has(x))) { order.push(e); ready.add(e.output); left.splice(i, 1); i--; moved = true; }
      }
    }
    return { order, cyclic: left.length > 0 };
  }

  // ── validation ─────────────────────────────────────────────────────────────
  function validate(model) {
    const d = [];
    const err = (msg, ref, extra) => d.push(Object.assign({ sev: 'error', msg, ref }, extra || {}));
    const ids = new Set();
    for (const n of model.nodes) {
      if (ids.has(n.id)) err('nodes/' + n.id + ': duplicate node id. Two nodes are named "' + n.id + '".', { kind: 'node', id: n.id });
      ids.add(n.id);
      if (n.type === 'FloatingQuality' && (n.present || []).includes('bearer'))
        err('nodes/' + n.id + '/present: FloatingQuality may not list a bearer.', { kind: 'node', id: n.id });
    }
    const outs = new Set(), eids = new Set();
    model.edges.forEach((e, i) => {
      const ref = { kind: 'edge', id: e.id };
      if (eids.has(e.id)) err('edges/' + e.id + ': duplicate edge id.', ref);
      eids.add(e.id);
      for (const x of e.inputs) if (!ids.has(x)) err('edges/' + e.id + '/inputs: undeclared node "' + x + '".', ref);
      if (!ids.has(e.output)) err('edges/' + e.id + '/output: undeclared node "' + e.output + '".', ref);
      if (outs.has(e.output)) err('edges/' + e.id + '/output: node "' + e.output + '" is already produced by another edge.', ref);
      outs.add(e.output);
      const want = e.effect === 'fuse' ? 2 : 1;
      if (e.inputs.length !== want)
        err('edges/' + e.id + '/inputs: ' + e.effect + ' takes ' + want + ' input' + (want > 1 ? 's' : '') + ', and ' + e.id + ' has ' + e.inputs.length + '.', ref);
      const bearerHere = e.grade.fate.bearer.k !== 'Dropped';
      if (bearerHere && e.grade.bond.k !== 'Intact')
        err('edges/' + e.id + '/grade/bond: the bearer is present, so the bond must be Intact, not ' + e.grade.bond.k + ' (incoherent, HC-4).', ref, { fix: { label: 'Set bond to Intact', edge: e.id, bond: 'Intact' } });
      if (!bearerHere && e.grade.bond.k === 'Intact')
        err('edges/' + e.id + '/grade/bond: the bearer is dropped, so the bond cannot be Intact (incoherent, HC-4).', ref, { fix: { label: 'Set bond to Withheld', edge: e.id, bond: 'Withheld' } });
      if (e.grade.merge.k === 'Fused' && !e.grade.merge.tau)
        err('edges/' + e.id + '/grade/merge: Fused requires a provenance tag (untagged merge).', ref);
    });
    if (topo(model).cyclic) err('The edges form a cycle in the producer graph. A Trope IR is a DAG.', null);
    if (!model.use_model || !model.use_model.output) err('No use model. Add a line such as: use <node>', null);
    else if (!ids.has(model.use_model.output))
      err('use_model/output: undeclared node "' + model.use_model.output + '".', { kind: 'use' });
    return d;
  }

  function normalise(model) {
    const m = clone(model);
    const fix = (v) => (v && v.k === 'Attenuated' && v.delta === 0 ? { k: 'Present' } : v);
    for (const e of m.edges) for (const f of FIELDS) e.grade.fate[f] = fix(e.grade.fate[f]);
    const fl = m.use_model && m.use_model.floor;
    if (fl && fl.fate) for (const f of FIELDS) if (fl.fate[f]) fl.fate[f] = fix(fl.fate[f]);
    return m;
  }
  function check(input) {
    const model = normalise(input);
    const { order } = topo(model);
    const acc = {}, edgeAcc = {};
    for (const n of model.nodes) acc[n.id] = unit();
    for (const e of order) {
      let src = acc[e.inputs[0]];
      for (let i = 1; i < e.inputs.length; i++) src = meet(src, acc[e.inputs[i]]);
      edgeAcc[e.id] = acc[e.output] = compose(src, e.grade);
    }
    const out = model.use_model.output, floor = model.use_model.floor || {};
    const failing = COORDS.filter((c) => floorOf(floor, c) && !coordLte(c, floorOf(floor, c), coordOf(acc[out], c)));
    if (!failing.length) return { verdict: 'p-sufficient', acc, edgeAcc, failing, witness: null, order: order.map((e) => e.id) };
    const need = new Set([out]);
    for (let i = order.length - 1; i >= 0; i--) if (need.has(order[i].output)) order[i].inputs.forEach((x) => need.add(x));
    const produced = new Set(model.edges.map((e) => e.output));
    const remaining = order.filter((e) => need.has(e.output)), done = new Set(), cand = [];
    while (remaining.length) {
      const ready = remaining.filter((e) => e.inputs.every((x) => !produced.has(x) || done.has(x)))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
      if (!ready) break;
      remaining.splice(remaining.indexOf(ready), 1); done.add(ready.output); cand.push(ready);
    }
    let witness = null;
    for (const e of cand) {
      const c = failing.find((c) => !coordLte(c, floorOf(floor, c), coordOf(edgeAcc[e.id], c)));
      if (c) { witness = { edge: e.id, coordinate: coordName(c), coord: c, have: coordOf(edgeAcc[e.id], c), need: floorOf(floor, c) }; break; }
    }
    return { verdict: 'p-insufficient', acc, edgeAcc, failing: failing.map(coordName), witness, order: order.map((e) => e.id) };
  }

  // ── the text form ──────────────────────────────────────────────────────────
  // [EXT] string literals are JSON strings; a # inside one is not a comment.
  const stripComment = (raw) => { const m = raw.match(/^((?:[^"#]|"(?:[^"\\]|\\.)*")*)(#.*)?$/); return m ? m[1] : raw; };
  const STR = '"(?:[^"\\\\]|\\\\.)*"';
  const unq = (s) => { s = (s || '').trim(); if (s[0] === '"') { try { return JSON.parse(s); } catch (_) { return null; } } return s; };

  function parse(text) {
    const lines = text.split('\n');
    const diags = [], lineEntity = [], entityLines = {};
    const model = { version: '0.2', profile: 'prevent', nodes: [], edges: [], use_model: null };
    const err = (line, msg) => diags.push({ sev: 'error', line, msg });
    let cur = null;
    const mark = (i, kind, id) => {
      lineEntity[i] = { kind, id };
      const key = kind === 'use' ? '@use' : kind + ':' + id;
      if (!entityLines[key]) entityLines[key] = { start: i, end: i }; else entityLines[key].end = i;
    };
    function value(kind, name, arg, i) {
      if (DECEPTIVE[name]) { err(i, name + ' is a deceptive grade. It cannot be written in the prevent profile (deceptive ' + DECEPTIVE[name] + ' value).'); return null; }
      const set = kind === 'bond' ? BOND : kind === 'merge' ? MERGE : FATE;
      if (!set.includes(name)) { err(i, '"' + name + '" is not a ' + (kind === 'bond' || kind === 'merge' ? kind : 'fate') + ' value. Use one of: ' + set.join(', ') + '.'); return null; }
      if (name === 'Attenuated') {
        const a = (arg || '').trim();
        if (a === 'inf' || a === 'top') return { k: 'Attenuated', delta: a }; // [EXT]
        if (!/^\d+$/.test(a)) { err(i, 'Attenuated needs a whole number, inf or top, for example Attenuated(2).'); return null; }
        return { k: 'Attenuated', delta: Number(a) };
      }
      if (name === 'Predicated') {
        if (arg === undefined || arg === null || arg.trim() === '') { err(i, 'Predicated needs a predicate, for example Predicated("under-18").'); return null; } // [EXT] schema: predicate minLength 1
        const p = unq(arg); if (!p) { err(i, 'Predicated needs a non-empty predicate string.'); return null; }
        return { k: 'Predicated', predicate: p };
      }
      if (name === 'Fused') {
        if (arg === undefined || arg === null || arg.trim() === '') { err(i, 'Fused requires a provenance tag (untagged merge), for example Fused("average-of-12-stations").'); return null; } // [EXT]
        const t = unq(arg); if (!t) { err(i, 'Fused tag must be non-empty (untagged merge).'); return null; }
        return { k: 'Fused', tau: t };
      }
      return { k: name };
    }
    const ARG = '(?:\\(\\s*(' + STR + '|[^)]*)\\s*\\))?';
    const PAIR = new RegExp('([\\w.]+)\\s*=\\s*(\\w+)' + ARG, 'g');
    const ONE = new RegExp('^(\\w+)' + ARG + '$');

    lines.forEach((raw, i) => {
      const line = stripComment(raw).replace(/\s+$/, '');
      if (!line.trim()) return;
      const t = line.trim();
      let m;
      if (!/^\s/.test(line)) {
        cur = null;
        if ((m = t.match(/^trope\s+(\S+)(?:\s+profile\s+(\S+))?$/))) {
          model.version = m[1]; if (m[2]) model.profile = m[2];
          // [EXT] the text front end refuses what the IR schema refuses
          if (!['0.1', '0.2'].includes(model.version)) err(i, 'version: unsupported "' + model.version + '" (accepted: 0.1, 0.2)');
          if (model.profile !== 'prevent') err(i, 'profile: unsupported "' + model.profile + '" (expected prevent)');
        } else if ((m = t.match(new RegExp('^node\\s+([\\w-]+)\\s*:\\s*(\\w+)\\s*(.*)$')))) {
          const n = { id: m[1], type: m[2] };
          mark(i, 'node', n.id);
          if (!NODE_TYPES.includes(n.type)) return err(i, '"' + n.type + '" is not a node type. Use Trope, FloatingQuality or Codomain.');
          let rest = m[3];
          // [EXT] optional  label "..."  suffix
          const lm = rest.match(new RegExp('^(.*?)\\s*label\\s+(' + STR + ')\\s*$'));
          if (lm) { rest = lm[1]; n.label = unq(lm[2]); }
          if (n.type === 'Codomain') { if (!rest) return err(i, 'A Codomain names its target, for example: node bit : Codomain Bool'); n.codomain = rest.trim(); }
          else {
            const b = rest.match(/^\{([^}]*)\}$/);
            if (!b) return err(i, 'List the fields that are present, for example {quality bearer context record}.');
            n.present = b[1].split(/[\s,]+/).filter(Boolean);
            const bad = n.present.find((f) => !FIELDS.includes(f));
            if (bad) return err(i, '"' + bad + '" is not a field. The fields are quality, bearer, context and record.');
            if (new Set(n.present).size !== n.present.length) return err(i, 'present lists a field twice.'); // schema uniqueItems
          }
          model.nodes.push(n);
        } else if ((m = t.match(/^edge\s+([\w-]+)\s*:\s*(\w+)\s+(.+?)\s*->\s*([\w-]+)$/))) {
          mark(i, 'edge', m[1]);
          if (DECEPTIVE_EFFECTS.includes(m[2])) return err(i, m[2] + ' is a deceptive effect. It cannot be written.');
          if (!EFFECTS.includes(m[2])) return err(i, '"' + m[2] + '" is not an effect. Use one of: ' + EFFECTS.join(', ') + '.');
          const e = { id: m[1], effect: m[2], inputs: m[3].split('+').map((s) => s.trim()).filter(Boolean), output: m[4], grade: unit() };
          model.edges.push(e); cur = { kind: 'edge', obj: e };
        } else if ((m = t.match(/^use\s+([\w-]+)(?:\s+(?:id\s+(\S+)\s*)?(?:label\s+(".*"))?)?$/))) { // [EXT] use X [id I] [label "L"]
          mark(i, 'use');
          if (model.use_model) return err(i, 'There is already a use model.');
          model.use_model = { output: m[1], floor: {} };
          if (m[2]) model.use_model.id = m[2];
          if (m[3]) model.use_model.label = unq(m[3]);
          cur = { kind: 'use' };
        } else err(i, 'This line is not a statement. A statement starts with trope, node, edge or use.');
        return;
      }
      if (!cur) return err(i, 'An indented line belongs under an edge or a use line.');
      const key = t.split(/\s+/)[0], rest = t.slice(key.length).trim();
      if (cur.kind === 'edge') {
        const e = cur.obj; mark(i, 'edge', e.id);
        if (key === 'fate') {
          let hit = false, p; PAIR.lastIndex = 0;
          while ((p = PAIR.exec(rest))) {
            hit = true;
            if (!FIELDS.includes(p[1])) { err(i, '"' + p[1] + '" is not a field.'); continue; }
            const v = value('fate', p[2], p[3], i);
            if (v && v.k === 'Predicated' && p[1] !== 'quality') { err(i, 'Only the quality can be Predicated (Predicated is well-formed only on the quality field).'); continue; }
            if (v) e.grade.fate[p[1]] = v;
          }
          if (!hit) err(i, 'Write fate as pairs, for example: fate quality=Present bearer=Dropped');
        } else if (key === 'bond' || key === 'merge') {
          const o = rest.match(ONE);
          if (!o) return err(i, 'Write one value after ' + key + '.');
          const v = value(key, o[1], o[2], i); if (v) e.grade[key] = v;
        } else if (key === 'note') { const s = unq(rest); if (s === null) err(i, 'note needs a quoted string.'); else e.note = s; }
        else err(i, 'Under an edge, a line starts with fate, bond, merge or note.');
      } else {
        mark(i, 'use');
        if (key !== 'floor') return err(i, 'Under use, a line starts with floor.');
        let hit = false, p; PAIR.lastIndex = 0;
        const fl = model.use_model.floor;
        while ((p = PAIR.exec(rest))) {
          hit = true;
          const c = p[1];
          if (!COORDS.includes(c)) { err(i, '"' + c + '" is not a coordinate. Use a field, bond or merge.'); continue; }
          const v = value(c === 'bond' || c === 'merge' ? c : 'fate', p[2], p[3], i);
          if (!v) continue;
          if (c !== 'bond' && c !== 'merge' && v.k === 'Predicated' && c !== 'quality') { err(i, 'Only the quality can be Predicated.'); continue; }
          if (c === 'bond' || c === 'merge') fl[c] = v; else (fl.fate = fl.fate || {})[c] = v;
        }
        if (!hit) err(i, 'Write the floor as pairs, for example: floor bond=Intact');
      }
    });
    return { model: diags.length ? null : model, diags, lineEntity, entityLines };
  }

  function serialize(model) {
    const out = ['trope ' + model.version + ' profile ' + model.profile, ''];
    const w = Math.max(0, ...model.nodes.map((n) => n.id.length));
    for (const n of model.nodes)
      out.push('node ' + n.id.padEnd(w) + ' : ' + (n.type === 'Codomain' ? 'Codomain ' + n.codomain : n.type + ' {' + (n.present || []).join(' ') + '}') + (n.label !== undefined ? ' label ' + q(n.label) : ''));
    for (const e of model.edges) {
      out.push('', 'edge ' + e.id + ' : ' + e.effect + ' ' + e.inputs.join(' + ') + ' -> ' + e.output);
      out.push('  fate ' + FIELDS.map((f) => f + '=' + fmt(e.grade.fate[f])).join(' '));
      out.push('  bond ' + fmt(e.grade.bond));
      out.push('  merge ' + fmt(e.grade.merge));
      if (e.note !== undefined) out.push('  note ' + q(e.note));
    }
    if (model.use_model) {
      const u = model.use_model;
      out.push('', 'use ' + u.output + (u.id !== undefined ? ' id ' + u.id : '') + (u.label !== undefined ? ' label ' + q(u.label) : ''));
      const fl = u.floor || {};
      const parts = COORDS.filter((c) => floorOf(fl, c)).map((c) => c + '=' + fmt(floorOf(fl, c)));
      if (parts.length) out.push('  floor ' + parts.join(' '));
    }
    return out.join('\n') + '\n';
  }

  function toIR(model) {
    const m = clone(model);
    // [EXT] an empty floor is serialised as {}: the Rust core accepts it; the JSON schema (minProperties:1) does not. See gap G7.
    return Object.assign({ $schema: 'https://github.com/hyperpolymath/trope-checker/schemas/trope-ir.schema.json' }, m);
  }
  function fromIR(ir) {
    const m = clone(ir); delete m.$schema; delete m.$comment;
    if (!m.use_model.floor) m.use_model.floor = {};
    return m;
  }

  const api = { FIELDS, EFFECTS, FATE, BOND, MERGE, COORDS, unit, clone, parse, serialize, validate, check, toIR, fromIR, fmt, coordOf, floorOf, coordName, topo, normalise };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TropeEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
