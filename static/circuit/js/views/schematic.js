/* Schematic view: renders the circuit model as SVG and answers "what's under this point?".
   It only reads the model; app.js owns state and editing. */

import { shapeOf, pinPos, labelSpots, wirePoints, pathD, splitPoly, nearestOn, pointAt, polyLength, rotate, WIRE_CSS } from './symbols.js';
import { formatEng } from '../core/units.js';
import { groupLines, placeLabels } from './labels.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r1 = (n) => Math.round(n * 10) / 10;

/** "1.00 kΩ" → "1 kΩ", "4.70 kΩ" → "4.7 kΩ" */
export function short(value, unit) {
  const s = formatEng(value, unit);
  return s.includes('.') ? s.replace(/(\.\d*?)0+(?=\s|$)/, '$1').replace(/\.(?=\s|$)/, '') : s;
}

export function valueLabel(c) {
  const p = c.params;
  switch (c.type) {
    case 'resistor': return short(p.R, 'Ω');
    case 'vsource': return c.style === 'battery' || !(p.ilimit > 0) ? short(p.V, 'V') : `${short(p.V, 'V')} · ${short(p.ilimit, 'A')} max`;
    case 'isource': return short(p.I, 'A');
    case 'switch': return p.closed ? 'closed' : 'open';
    case 'pot': return `${short(p.R, 'Ω')} · ${Math.round((p.pos ?? 0.5) * 100)}%`;
    case 'led': return p.burned ? 'burned out' : `${p.color} · ${short(p.Vf, 'V')}`;
    case 'fuse': return `${short(p.rating, 'A')}${p.blown ? ' · blown' : ''}`;
    case 'capacitor': return short(p.C, 'F');
    case 'rtd': return `${short(p.R0 * (1 + p.alpha * p.T), 'Ω')} · ${+p.T.toFixed(1)} °C`;
    case 'gauge': return `${short(p.R0, 'Ω')} · ${Math.round(p.ue)} µε`;
    default: return '';
  }
}

/* --------------------------------------------------------------- lookup */

export function indexCircuit(circuit) {
  const comps = new Map(circuit.components.map((c) => [c.id, c]));
  const termPos = (term) => {
    const m = /^(.*)\.([^.]+)$/.exec(term);
    const c = m && comps.get(m[1]);
    return c && shapeOf(c.type).pins[m[2]] ? pinPos(c, m[2]) : null;
  };
  const route = (w) => {
    const A = termPos(w.a), B = termPos(w.b);
    return A && B ? wirePoints(A, B, (w.layout && w.layout.bend) || 'hv') : null;
  };
  const wiresAt = new Map();
  for (const w of circuit.wires) for (const t of [w.a, w.b]) wiresAt.set(t, (wiresAt.get(t) || 0) + 1);
  return { comps, termPos, route, wiresAt };
}

/** Gap fractions for drawing a cut wire. */
function cutGap(pts) {
  const L = polyLength(pts) || 1;
  const g = Math.min(18, L * 0.4) / L;
  return [0.5 - g / 2, 0.5 + g / 2];
}

/** The terminal a probe attachment touches: a pin, or one side of a (possibly cut) wire. */
export function attachTerm(circuit, att) {
  if (!att) return null;
  if (att.kind === 'pin') return att.term;
  const w = circuit.wires.find((x) => x.id === att.id);
  if (!w) return null;
  return w.cut && att.t > 0.5 ? `${w.id}.b` : `${w.id}.a`;
}

export function attachPoint(ix, circuit, att) {
  if (!att) return null;
  if (att.kind === 'pin') return ix.termPos(att.term);
  const w = circuit.wires.find((x) => x.id === att.id);
  const pts = w && ix.route(w);
  return pts ? pointAt(pts, att.t) : null;
}

/** What's at a board point, for probes and wiring: a pin (preferred) or a wire. */
export function findTarget(ix, circuit, p, { pinRadius = 14, wireRadius = 10, allowCutGap = false } = {}) {
  let best = null;
  for (const c of circuit.components) {
    for (const pin of Object.keys(shapeOf(c.type).pins)) {
      const q = pinPos(c, pin);
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d <= pinRadius && (!best || d < best.dist)) best = { kind: 'pin', term: `${c.id}.${pin}`, point: q, dist: d };
    }
  }
  if (best) return best;
  for (const w of circuit.wires) {
    const pts = ix.route(w);
    if (!pts) continue;
    const n = nearestOn(pts, p);
    if (n.dist > wireRadius) continue;
    if (w.cut && !allowCutGap) {
      const [g0, g1] = cutGap(pts);
      if (n.t > g0 && n.t < g1) continue;
    }
    if (!best || n.dist < best.dist) best = { kind: 'wire', id: w.id, t: n.t, point: n.point, dist: n.dist };
  }
  return best;
}

/* --------------------------------------------------------------- render */

/**
 * s: { circuit, sel, highlight: Set, result, overlay, probes: { red: {point}, black: {point} },
 *      pending: { from: [x,y], to: [x,y], bend }, ghost: comp | null, target: point | null }
 */
export function renderBoard(s) {
  const { circuit, result } = s;
  const ix = indexCircuit(circuit);
  const sel = s.sel || {};
  const hl = s.highlight || new Set();
  const out = [];

  // wires, colored when "Wire colors" is on: a picked color, or red / black by convention for a supply's + and −
  const plus = new Set(), minus = new Set(['GND']);
  if (s.wireColors && result && result.ok) {
    for (const c of circuit.components) {
      const r = c.type === 'vsource' && result.components[c.id];
      if (r) { plus.add(r.pins.p.node); minus.add(r.pins.n.node); }
    }
  }
  const colorOf = (w) => {
    if (!s.wireColors) return null;
    if (w.color && WIRE_CSS[w.color]) return w.color;
    const n = result && result.ok && result.wires[w.id] ? result.wires[w.id].node : null;
    return n && plus.has(n) ? 'red' : n && minus.has(n) ? 'black' : null;
  };
  out.push('<g class="wires">');
  for (const w of circuit.wires) {
    const pts = ix.route(w);
    if (!pts) continue;
    const col = colorOf(w);
    const cls = ['wire', sel.kind === 'wire' && sel.id === w.id ? 'sel' : '', hl.has(w.id) ? 'hl' : '', w.cut ? 'cut' : '',
      col ? `wc wc-${col}` : ''].join(' ');
    let line;
    if (w.cut) {
      const [g0, g1] = cutGap(pts);
      const [h1, h2] = splitPoly(pts, g0, g1);
      const e1 = h1[h1.length - 1], e2 = h2[0];
      line = `<path class="wire-line" d="${pathD(h1)}"/><path class="wire-line" d="${pathD(h2)}"/>
        <circle class="cut-end" cx="${r1(e1[0])}" cy="${r1(e1[1])}" r="3.5"/><circle class="cut-end" cx="${r1(e2[0])}" cy="${r1(e2[1])}" r="3.5"/>`;
    } else line = `<path class="wire-line" d="${pathD(pts)}"/>`;
    out.push(`<g class="${cls}" data-hit="wire" data-id="${esc(w.id)}"${col ? ` style="--wc:${WIRE_CSS[col]}"` : ''}><path class="wire-hit" d="${pathD(pts)}"/>${line}</g>`);
  }
  out.push('</g>');

  // parts, with their labels moved clear of each other (views/labels.js)
  const parts = circuit.components.filter((c) => c.type !== 'junction').map((c) => {
    const o = {
      sel: sel.kind === 'comp' && sel.id === c.id,
      hl: hl.has(c.id),
      focus: !!(s.focus && s.focus.has(c.id)),
      info: s.blockInfo && s.blockInfo.get(c.id),
      vals: s.values ? s.values.get(c.id) : undefined,
      oneLine: s.values ? partBelow(c, circuit.components) : false,
      amp: s.overlay && result && result.ok ? ampText(c, result) : null,
    };
    return { c, o };
  });
  const placed = layoutLabels(parts, circuit, ix, s);
  out.push('<g class="parts">');
  for (const { c, o } of parts) out.push(partSVG(c, o, placed.get(c.id)));
  out.push('</g>');

  // Req blocks shown open on the board: their inside, drawn small in a bubble above the block
  if (s.bubble) {
    for (const c of circuit.components) {
      if (c.type !== 'reqblock' || !c.expanded) continue;
      const g = bubbleGeom(c);
      const lead = g.lines.map(([x0, y0, x1, y1]) => `M${r1(x0)} ${r1(y0)}L${r1(x1)} ${r1(y1)}`).join('');
      out.push(`<g class="bubble ${sel.kind === 'comp' && sel.id === c.id ? 'sel' : ''}" data-hit="comp" data-id="${esc(c.id)}">
        <path class="bubble-lead" d="${lead}"/>
        <rect class="bubble-bg" x="${r1(g.left)}" y="${r1(g.top)}" width="${r1(g.W)}" height="${r1(g.H)}" rx="10"/>
        <g class="bubble-inner" transform="translate(${r1(g.left - g.ib.x0 * g.k)} ${r1(g.top - g.ib.y0 * g.k)}) scale(${g.k})">${s.bubble(c)}</g>
      </g>`);
    }
  }

  // connection dots: junctions, and pins where 3+ things meet
  out.push('<g class="dots">');
  for (const c of circuit.components) {
    for (const pin of Object.keys(shapeOf(c.type).pins)) {
      const term = `${c.id}.${pin}`;
      const n = (ix.wiresAt.get(term) || 0) + (c.type === 'junction' ? 0 : 1);
      const [x, y] = pinPos(c, pin);
      if (c.port) {
        out.push(`<g class="port ${sel.kind === 'comp' && sel.id === c.id ? 'sel' : ''}"><circle cx="${x}" cy="${y}" r="7"/>
          <text class="port-name" x="${c.id === 'B' ? x + 13 : x - 13}" y="${y + 5}" text-anchor="${c.id === 'B' ? 'start' : 'end'}">${esc(c.id)}</text></g>`);
      } else if (c.type === 'junction') {
        const cls = ['junction', n >= 3 ? 'tee' : '', sel.kind === 'comp' && sel.id === c.id ? 'sel' : '', n === 0 ? 'lonely' : ''].join(' ');
        out.push(`<circle class="${cls}" cx="${x}" cy="${y}" r="${n >= 3 ? 4.5 : 3}"/>`);
        if (c.params && c.params.name) out.push(`<text class="node-name" x="${x - 8}" y="${y - 9}" text-anchor="end">${esc(c.params.name)}</text>`);
      } else if (n >= 3) out.push(`<circle class="tee" cx="${x}" cy="${y}" r="4.5"/>`);
    }
  }
  out.push('</g>');

  // pin hotspots (on top so they win the click)
  out.push('<g class="pins">');
  for (const c of circuit.components) {
    for (const pin of Object.keys(shapeOf(c.type).pins)) {
      const [x, y] = pinPos(c, pin);
      const j = c.type === 'junction';
      out.push(`<circle class="pin ${j ? 'jpin' : ''}" data-hit="pin" data-term="${esc(c.id)}.${pin}" ${j ? `data-junction="${esc(c.id)}"` : ''}
        cx="${x}" cy="${y}" r="${j ? 8 : 7}"/>`);
    }
  }
  out.push('</g>');

  // probes
  out.push('<g class="probes">');
  for (const which of ['black', 'red']) {
    const p = s.probes && s.probes[which];
    if (!p || !p.point) continue;
    const [x, y] = p.point;
    const dx = which === 'red' ? 1 : -1;
    out.push(`<g class="probe ${which} ${p.dragging ? 'dragging' : ''} ${p.loose ? 'loose' : ''} ${p.inside ? 'inside' : ''}" data-hit="probe" data-probe="${which}"
        transform="translate(${r1(x)} ${r1(y)})">
      <path class="probe-cord" d="M${dx * 30} -44C${dx * 50} -70 ${dx * 70} -70 ${dx * 90} -80"/>
      <path class="probe-body" d="M${dx * 6} -8L${dx * 30} -44"/>
      <circle class="probe-tip" r="5"/>
      <text class="probe-label" x="${dx * 36}" y="-48" text-anchor="${dx > 0 ? 'start' : 'end'}">${which === 'red' ? 'RED' : 'BLACK'}</text>
    </g>`);
  }
  out.push('</g>');

  // previews
  out.push('<g class="preview">');
  if (s.target) out.push(`<circle class="target" cx="${r1(s.target[0])}" cy="${r1(s.target[1])}" r="11"/>`);
  if (s.pending) {
    out.push(`<path class="pending" d="${pathD(wirePoints(s.pending.from, s.pending.to, s.pending.bend))}"/>`);
  }
  if (s.ghost) out.push(`<g class="ghost">${partSVG(s.ghost, {})}</g>`);
  out.push('</g>');
  return out.join('');
}

/** A Req block's value label: its Req once the student has checked it, else "Req = ?". */
function blockLabel(info) {
  if (!info || !info.solved) return { text: 'Req = ?', cls: 'q' };
  if (info.R === Infinity) return { text: 'open', cls: 'r' };
  return { text: short(info.R, 'Ω'), cls: 'r' };
}

const VALUED = new Set(['resistor', 'reqblock']);

/** Which way conventional current flows through a two-pin part on screen. */
function arrowFor(c, i) {
  const pins = Object.keys(shapeOf(c.type).pins);
  const a = pinPos(c, pins[0]), b = pinPos(c, pins[1]);
  let dx = b[0] - a[0], dy = b[1] - a[1];
  if (i < 0) { dx = -dx; dy = -dy; }
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? '→' : '←') : (dy > 0 ? '↓' : '↑');
}

/** Is another resistor or block right under this horizontal one (parallel rows)? Then its current
    and drop go on one short line instead of two, to leave room for that part's name. */
function partBelow(c, comps) {
  if (!VALUED.has(c.type) || (c.layout.rot || 0) % 2) return false;
  return comps.some((o) => o !== c && VALUED.has(o.type) && !((o.layout.rot || 0) % 2)
    && Math.abs(o.layout.x - c.layout.x) < 100 && o.layout.y > c.layout.y && o.layout.y - c.layout.y < 110);
}

/* A part's labels are text lines, { cls, x, y, anchor, runs: [{ text, font, cls?, dx? }] }, so
   views/labels.js can size them (font: a key of its CHAR_W) and move whole blocks of them. */
const line = (cls, x, y, anchor, runs) => ({ cls, x, y, anchor, runs });

/** Labels for resistors and Req blocks: the name and resistance together on one line, then the
    current and the voltage DROP across the part, spaced apart on their own line(s).
    vals: undefined (no live values), 'locked' (shown as ?), or { i, v } from the solve. */
function valuedLines(c, val, vals, oneLine) {
  const { x, y, rot = 0 } = c.layout;
  const vertical = rot % 2 === 1;
  const head = [{ text: c.id, font: 'name', cls: 'pname' }, { text: val.text, font: 'val13', cls: `pval ${val.cls}`, dx: 9 }];
  if (c.params && c.params.load) head.push({ text: 'LOAD', font: 'ptag', cls: 'ptag', dx: 7 });
  let I = null, V = null;
  if (vals === 'locked') {
    I = [{ text: 'I ?', font: 'vals', cls: 'q' }];
    V = [{ text: 'ΔV ?', font: 'vals', cls: 'q' }];
  } else if (vals) {
    I = [{ text: Math.abs(vals.i) < 1e-12 ? '0 A' : `${arrowFor(c, vals.i)} ${short(Math.abs(vals.i), 'A')}`, font: 'vals', cls: 'iv-i' }];
    V = [{ text: 'ΔV', font: 'tag', cls: 'tag' }, { text: short(Math.abs(vals.v), 'V'), font: 'vals', cls: 'iv-v', dx: 5 }];
  }
  const box = c.type === 'reqblock' ? 5 : 0;    // a block's dashed outline needs a little more room
  if (!vertical) {
    // Horizontal: current over drop, centred under the part, so the labels stay about as wide as the
    // part itself and don't run into neighbours in a series row.
    const out = [line('plabel', x, y - 22 - box, 'middle', head)];
    if (I && oneLine) out.push(line('pvals', x - 7, y + 27 + box, 'end', I), line('pvals', x + 7, y + 27 + box, 'start', V));
    else if (I) out.push(line('pvals', x, y + 26 + box, 'middle', I), line('pvals', x, y + 41 + box, 'middle', V));
    return out;
  }
  const lx = x + 24 + box;
  if (!I) return [line('plabel', lx, y + 5, 'start', head)];
  return [line('plabel', lx, y - 15, 'start', head), line('pvals', lx, y + 5, 'start', I), line('pvals', lx, y + 23, 'start', V)];
}

/** What a part shows as its value (Req blocks and the Thevenin preview have their own). c.unknown is a
    display-only flag (Chapter 6 Final Prep): the value is what the student has to find, so it shows "?". */
function valueOf(c, info) {
  return c.type === 'reqblock' ? blockLabel(info)
    : c.thShort ? { text: 'shorted', cls: '' } : c.thGhost && c.type !== 'resistor' ? { text: 'open', cls: '' }
      : c.unknown ? { text: '?', cls: 'q' }
        : { text: valueLabel(c), cls: c.type === 'resistor' ? 'r' : '' };
}

/** With "Show values" on: the current through the other two-pin parts (supplies, switches, LEDs).
    Resistors and blocks carry their own current and drop labels (valuedLines). */
function ampText(c, result) {
  const r = result.components[c.id];
  if (!r || VALUED.has(c.type) || Object.keys(shapeOf(c.type).pins).length !== 2 || Math.abs(r.i) < 1e-12) return null;
  return `${arrowFor(c, r.i)} ${short(Math.abs(r.i), 'A')}`;
}

/** Every text line drawn next to part c. */
function partLines(c, { info, vals, oneLine, amp }) {
  if (c.type === 'ground' || c.type === 'junction') return [];
  const val = valueOf(c, info);
  if (VALUED.has(c.type)) return valuedLines(c, val, vals, oneLine);
  const lab = labelSpots(c);
  const out = [line('pname', ...lab.name, [{ text: c.id, font: 'name' }])];
  if (val.text) out.push(line(`pval ${val.cls}`.trim(), ...lab.value, [{ text: val.text, font: 'val' }]));
  if (amp) out.push(line('amp', lab.value[0], lab.value[1] + 16, lab.value[2], [{ text: amp, font: 'vals' }]));
  return out;
}

function lineSVG(t) {
  const plain = t.runs.length === 1 && !t.runs[0].cls;
  const body = plain ? esc(t.runs[0].text)
    : t.runs.map((r) => `<tspan${r.cls ? ` class="${r.cls}"` : ''}${r.dx ? ` dx="${r.dx}"` : ''}>${esc(r.text)}</tspan>`).join('');
  return `<text class="${t.cls}" x="${r1(t.x)}" y="${r1(t.y)}" text-anchor="${t.anchor}">${body}</text>`;
}

/** A leader from a moved label block back to its part, with the arrow at the part. */
function leaderSVG([x0, y0, x1, y1]) {
  const L = Math.hypot(x1 - x0, y1 - y0) || 1;
  const ux = (x1 - x0) / L, uy = (y1 - y0) / L;
  const bx = x1 - ux * 7, by = y1 - uy * 7;
  return `<g class="leader"><path class="leader-line" d="M${r1(x0)} ${r1(y0)}L${r1(bx)} ${r1(by)}"/><path class="leader-tip" d="M${r1(x1)} ${r1(y1)}L${
    r1(bx - uy * 3.5)} ${r1(by + ux * 3.5)}L${r1(bx + uy * 3.5)} ${r1(by - ux * 3.5)}Z"/></g>`;
}

/** Where a lettered point's name is drawn (text anchored at its right end, up and left of the dot). */
export function nameBox(x, y, name) {
  return { x0: x - 8 - 10.5 * String(name).length, y0: y - 9 - 12, x1: x - 6, y1: y - 9 + 3 };
}

/** A part's hit box on the board (rotated into place). */
export function partBox(c) {
  const [hx, hy, hw, hh] = shapeOf(c.type).hit;
  const a = rotate([hx, hy], c.layout.rot), b = rotate([hx + hw, hy + hh], c.layout.rot);
  const { x, y } = c.layout;
  return { x0: x + Math.min(a[0], b[0]), y0: y + Math.min(a[1], b[1]), x1: x + Math.max(a[0], b[0]), y1: y + Math.max(a[1], b[1]) };
}

/**
 * Where every part's label blocks go so no label covers another label or a part (views/labels.js).
 * parts: [{ c, o }] as rendered. Returns Map id → [{ lines, dx, dy, leader }].
 */
export function layoutLabels(parts, circuit, ix, s = {}) {
  const obstacles = [], blocks = [], segments = [];
  for (const { c } of parts) if (c.type !== 'junction') obstacles.push({ box: partBox(c), part: c.id });
  if (s.bubble) {
    for (const c of circuit.components) {
      if (c.type !== 'reqblock' || !c.expanded) continue;
      const g = bubbleGeom(c);
      obstacles.push({ box: { x0: g.left, y0: g.top, x1: g.left + g.W, y1: g.top + g.H }, part: c.id });
    }
  }
  for (const c of circuit.components) {     // a lettered point's name (tap A, B…) sits up and to the left of it
    if (c.type !== 'junction' || !c.params || !c.params.name) continue;
    const [x, y] = pinPos(c, 'j');
    obstacles.push({ box: nameBox(x, y, c.params.name), part: c.id });
  }
  for (const c of circuit.components) {
    if (!c.port) continue;      // the Thevenin preview's A and B
    const [x, y] = pinPos(c, Object.keys(shapeOf(c.type).pins)[0]);
    obstacles.push({ box: c.id === 'B' ? { x0: x - 8, y0: y - 9, x1: x + 24, y1: y + 9 } : { x0: x - 24, y0: y - 9, x1: x + 8, y1: y + 9 }, part: c.id });
  }
  for (const w of circuit.wires) {
    const pts = ix.route(w);
    if (pts) for (let i = 1; i < pts.length; i++) segments.push([...pts[i - 1], ...pts[i]]);
  }
  for (const c of circuit.components) {
    for (const pin of Object.keys(shapeOf(c.type).pins)) {
      const [x, y] = pinPos(c, pin);
      // connection points stay visible; a part's leads count as wire
      obstacles.push({ box: { x0: x - 4, y0: y - 4, x1: x + 4, y1: y + 4 }, part: c.id });
      if (c.type !== 'junction') segments.push([x, y, c.layout.x, c.layout.y]);
    }
  }
  for (const { c, o } of parts) {
    for (const g of groupLines(partLines(c, o))) blocks.push({ box: g.box, boxes: g.boxes, owner: partBox(c), part: c.id, lines: g.lines });
  }
  const spots = placeLabels(blocks, obstacles, segments);
  const out = new Map();
  blocks.forEach((k, i) => {
    if (!out.has(k.part)) out.set(k.part, []);
    out.get(k.part).push({ lines: k.lines, ...spots[i] });
  });
  return out;
}

/** placed: the part's label blocks from layoutLabels; without it (the placement ghost) labels sit
    where they normally go. */
function partSVG(c, o, placed) {
  const { info } = o;
  const s = shapeOf(c.type);
  const { x, y, rot = 0 } = c.layout;
  const [hx, hy, hw, hh] = s.hit;
  // thGhost / thShort: the Thevenin preview's display-only flags (a removed load, a source zeroed to a short or an open)
  const cls = ['part', `t-${c.type}`, o.sel ? 'sel' : '', o.hl ? 'hl' : '', o.focus ? 'focus' : '', c.style ? `s-${c.style}` : '',
    c.thGhost ? 'th-ghost' : '', c.thShort ? 'th-short' : ''].join(' ');
  const labels = (placed || [{ lines: partLines(c, o), dx: 0, dy: 0, leader: null }]).map((b) => {
    const text = b.lines.map(lineSVG).join('');
    if (!b.dx && !b.dy) return text;
    return `${b.leader ? leaderSVG(b.leader) : ''}<g class="lbl-moved" transform="translate(${r1(b.dx)} ${r1(b.dy)})">${text}</g>`;
  }).join('');
  return `<g class="${cls}" data-hit="comp" data-id="${esc(c.id)}">
    <g transform="translate(${x} ${y}) rotate(${rot * 90})">
      <rect class="part-hit" x="${hx - 4}" y="${hy - 4}" width="${hw + 8}" height="${hh + 8}" rx="6"/>
      ${c.thShort ? '<path class="ink" d="M0 -40V40"/>' : s.draw(c.type === 'led' && info ? { ...c, live: info } : c)}
    </g>
    ${labels}
  </g>`;
}

/* An expanded Req block's bubble: where it sits and how much its inside is scaled down. */
export const BUBBLE_SCALE = 0.55;
export function bubbleGeom(c) {
  const ib = bounds(c.inner || { components: [], wires: [] }) || { x0: -40, y0: 40, x1: 400, y1: 200 };
  const k = BUBBLE_SCALE, W = (ib.x1 - ib.x0) * k, H = (ib.y1 - ib.y0) * k;
  const { x, y, rot = 0 } = c.layout;
  if (rot % 2 === 1) {
    const left = x - 50 - W, top = y - H / 2;
    return { left, top, W, H, k, ib, lines: [[x - 17, y - 33, left + W, top + 8], [x - 17, y + 33, left + W, top + H - 8]] };
  }
  const left = x - W / 2, top = y - 48 - H;
  return { left, top, W, H, k, ib, lines: [[x - 33, y - 17, left + 8, top + H], [x + 33, y - 17, left + W - 8, top + H]] };
}

/** Bounding box of everything on the board, for "fit". */
export function bounds(circuit) {
  const xs = [], ys = [];
  for (const c of circuit.components) {
    const [hx, hy, hw, hh] = shapeOf(c.type).hit;
    for (const [px, py] of [[hx, hy], [hx + hw, hy + hh]]) {
      const [dx, dy] = rotate([px, py], c.layout.rot);
      xs.push(c.layout.x + dx); ys.push(c.layout.y + dy);
    }
    for (const pin of Object.values(shapeOf(c.type).pins)) {
      const [dx, dy] = rotate(pin, c.layout.rot);
      xs.push(c.layout.x + dx); ys.push(c.layout.y + dy);
    }
    if (VALUED.has(c.type)) {   // room for the name, value, current and drop labels
      if ((c.layout.rot || 0) % 2 === 1) xs.push(c.layout.x + 140);
      else { xs.push(c.layout.x - 60, c.layout.x + 60); ys.push(c.layout.y + 50); }
    }
    if (c.type === 'reqblock' && c.expanded) {
      const g = bubbleGeom(c);
      xs.push(g.left, g.left + g.W); ys.push(g.top, g.top + g.H);
    }
  }
  if (!xs.length) return null;
  return { x0: Math.min(...xs) - 40, y0: Math.min(...ys) - 50, x1: Math.max(...xs) + 60, y1: Math.max(...ys) + 50 };
}
