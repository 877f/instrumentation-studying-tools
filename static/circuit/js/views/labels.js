/* Board labels that never sit on top of each other.

   A part's text (its name and value, and with "Show values" its current and voltage drop) comes in
   blocks: lines of text that touch, like a vertical resistor's name, current and drop stacked to its
   right. A block stays where it's normally drawn unless it would cover another label or another
   part. Then it moves to the cheapest clear spot nearby: right next to its part if there's room,
   otherwise further out, with a thin leader line and arrow pointing back at its part. A block that
   ends up nearer some other part than its own also gets a leader, so it's never mistaken for that
   part's label. Parts placed earlier keep their spots; a part added later is the one that moves.

   Plain geometry on estimated text sizes (no DOM), so it runs the same in the tests. */

// Average width per character of the board's label fonts, measured in the browser (the mono font
// is 0.6 em a character): name 14 px condensed, value 12.5 px (13 px in a resistor's label),
// live values 11.5 px, the ΔV tag 11 px, the LOAD tag 10 px.
export const CHAR_W = { name: 7, val: 7.5, val13: 7.8, vals: 6.9, tag: 6.8, ptag: 5.4, port: 8.2 };
const SIZE = { name: 14, val: 12.5, val13: 13, vals: 11.5, tag: 11, ptag: 10, port: 14 };

const DESCENDS = /[gjpqyµ,()]/;     // letters that hang below the line
const PAD = 3;          // clear space kept between a label and anything else
const GAP_X = 10;       // and beside another label, so two labels on one row don't read as one
const NEAR = 14;        // a block further than this from its part gets a leader
const LEADER_COST = 30, WIRE_COST = 35, CROSS_COST = 45;

/** A text line's box. t: { x, y, anchor: 'start' | 'middle' | 'end', runs: [{ text, font, dx? }] } */
export function textBox(t) {
  let w = 0, size = 0, tail = false;
  for (const r of t.runs) {
    w += (r.dx || 0) + [...String(r.text)].length * CHAR_W[r.font];
    size = Math.max(size, SIZE[r.font]);
    tail = tail || DESCENDS.test(r.text);
  }
  const x0 = t.anchor === 'middle' ? t.x - w / 2 : t.anchor === 'end' ? t.x - w : t.x;
  return { x0, y0: t.y - 0.74 * size, x1: x0 + w, y1: t.y + (tail ? 0.24 : 0.08) * size };
}

export const overlaps = (a, b, pad = 0) => a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad;
const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const shift = (b, dx, dy) => ({ x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 + dx, y1: b.y1 + dy });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Are two label lines far enough apart? GAP_X side by side, PAD above and below. */
const apart = (a, b) => !(a.x0 < b.x1 + GAP_X && b.x0 < a.x1 + GAP_X && a.y0 < b.y1 + PAD && b.y0 < a.y1 + PAD);

/** The gap between two boxes (0 if they touch or overlap). */
export function boxGap(a, b) {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1), dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  return Math.hypot(dx, dy);
}

/** Does the segment [x0, y0, x1, y1] pass through box b? (Liang–Barsky clipping) */
export function segHitsBox([x0, y0, x1, y1], b) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  for (const [p, q] of [[-dx, x0 - b.x0], [dx, b.x1 - x0], [-dy, y0 - b.y0], [dy, b.y1 - y0]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return t0 < t1;
}

/** Do two segments cross? */
export function segsCross([ax, ay, bx, by], [cx, cy, dx, dy]) {
  const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return o(ax, ay, bx, by, cx, cy) * o(ax, ay, bx, by, dx, dy) < 0 && o(cx, cy, dx, dy, ax, ay) * o(cx, cy, dx, dy, bx, by) < 0;
}

/** Group one part's text lines into blocks of lines that touch (boxes within `gap` of each other). */
export function groupLines(lines, gap = 16) {
  const boxes = lines.map(textBox);
  const parent = lines.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) if (overlaps(boxes[i], boxes[j], gap)) parent[find(i)] = find(j);
  }
  const groups = new Map();
  lines.forEach((t, i) => {
    const r = find(i);
    const g = groups.get(r);
    if (g) { g.lines.push(t); g.boxes.push(boxes[i]); g.box = union(g.box, boxes[i]); } else groups.set(r, { lines: [t], boxes: [boxes[i]], box: boxes[i] });
  });
  return [...groups.values()];
}

/** The leader from a moved block to its part: from the block's edge nearest the part to the part's
    edge nearest that point. [x0, y0, x1, y1], the arrow at (x1, y1). */
export function leaderFor(box, owner) {
  const ox = (owner.x0 + owner.x1) / 2, oy = (owner.y0 + owner.y1) / 2;
  const x0 = clamp(ox, box.x0, box.x1), y0 = clamp(oy, box.y0, box.y1);
  return [x0, y0, clamp(x0, owner.x0, owner.x1), clamp(y0, owner.y0, owner.y1)];
}

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => {
  const L = Math.hypot(x, y);
  return [x / L, y / L];
});

/** Where a block could go, cheapest first by distance alone: nudges of its normal spot, then rings
    further and further out around its part. [dx, dy] moves of the block's box. */
function candidates(b, o, far) {
  const out = [[0, 0]];
  for (const s of [4, 8, 12, 16, 22, 28]) for (const [ux, uy] of DIRS) out.push([ux * s, uy * s]);
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  // hugging the part: slid along each side, just clear of it
  for (let x = o.x0 - w + 8; x <= o.x1 - 8; x += 6) out.push([x - b.x0, o.y0 - 4 - h - b.y0], [x - b.x0, o.y1 + 4 - b.y0]);
  for (let y = o.y0 - h + 6; y <= o.y1 - 6; y += 6) out.push([o.x0 - 4 - w - b.x0, y - b.y0], [o.x1 + 4 - b.x0, y - b.y0]);
  const near = out.length;
  const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2;
  const ex = (o.x1 - o.x0 + w) / 2, ey = (o.y1 - o.y0 + h) / 2;
  for (const d of far) {
    for (let a = 0; a < 16; a++) {
      const ux = Math.cos(a * Math.PI / 8), uy = Math.sin(a * Math.PI / 8);
      // centre the block so the gap between it and the part, along this direction, is d
      const t = Math.min(Math.abs(ux) > 1e-9 ? ex / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-9 ? ey / Math.abs(uy) : Infinity) + d;
      out.push([cx + ux * t - w / 2 - b.x0, cy + uy * t - h / 2 - b.y0]);
    }
  }
  out.near = near;
  return out;
}

/** Does a leader run along a wire (rather than just cross it)? */
function runsAlong(L, w) {
  let n = 0;
  for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
    const px = L[0] + (L[2] - L[0]) * t, py = L[1] + (L[3] - L[1]) * t;
    const dx = w[2] - w[0], dy = w[3] - w[1], len2 = dx * dx + dy * dy || 1;
    const u = clamp(((px - w[0]) * dx + (py - w[1]) * dy) / len2, 0, 1);
    if (Math.hypot(w[0] + dx * u - px, w[1] + dy * u - py) < 4) n++;
  }
  return n >= 2;
}

/** A coarse grid over the board, so each test only looks at what's nearby. */
class Grid {
  constructor(cell = 64) { this.cell = cell; this.cells = new Map(); }
  each(b, pad, fn) {
    const c = this.cell;
    const i1 = Math.floor((b.x1 + pad) / c), j1 = Math.floor((b.y1 + pad) / c);
    for (let i = Math.floor((b.x0 - pad) / c); i <= i1; i++) {
      for (let j = Math.floor((b.y0 - pad) / c); j <= j1; j++) fn((i + 50000) * 100000 + j + 50000);
    }
  }
  add(item, b) {
    this.each(b, 0, (k) => {
      const a = this.cells.get(k);
      if (a) a.push(item); else this.cells.set(k, [item]);
    });
  }
  near(b, pad = 0) {
    const out = new Set();
    this.each(b, pad, (k) => { const a = this.cells.get(k); if (a) for (const x of a) out.add(x); });
    return out;
  }
}
const segBox = ([x0, y0, x1, y1]) => ({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) });

/**
 * Place label blocks so none covers another block or a part.
 *   blocks:    [{ box, boxes?, owner, part }]  box: where the block is normally drawn; boxes: its
 *              lines' boxes (collisions use these, so a short line leaves room beside it);
 *              owner: its part's box (where a leader points); part: its part's id
 *   obstacles: [{ box, part }]  parts (and anything else a label mustn't cover). A block may sit
 *              on its own part where it's normally drawn, never anywhere else.
 *   segments:  [[x0, y0, x1, y1]]  wires; a moved block would rather not cross one
 * Returns one { dx, dy, leader } per block, in order; leader is null or [x0, y0, x1, y1] (see leaderFor).
 */
export function placeLabels(blocks, obstacles = [], segments = []) {
  const out = new Array(blocks.length);
  const linesOf = (k) => k.boxes || [k.box];
  const fixed = new Grid(), placed = new Grid(), wires = new Grid(), leaders = new Grid();
  for (const o of obstacles) fixed.add(o, o.box);
  for (const w of segments) wires.add(w, segBox(w));
  const hitsFixed = (bs, part, home) => bs.some((b) => {
    for (const o of fixed.near(b, PAD)) if (!(home && o.part === part) && overlaps(b, o.box, PAD)) return true;
    return false;
  });
  const hitsPlaced = (bs) => bs.some((b) => {
    for (const p of placed.near(b, GAP_X)) if (!apart(b, p)) return true;
    return false;
  });
  const crossing = (grid, bs) => {      // how many of grid's segments pass through any of these boxes
    const hit = new Set();
    for (const b of bs) for (const sg of grid.near(b)) if (!hit.has(sg) && segHitsBox(sg, b)) hit.add(sg);
    return hit.size;
  };

  // 1. Blocks clear of every part and every other block stay where they are.
  const home = new Grid();
  blocks.forEach((k, i) => { for (const b of linesOf(k)) home.add({ i, b }, b); });
  blocks.forEach((k, i) => {
    const bs = linesOf(k);
    if (hitsFixed(bs, k.part, true)) return;
    for (const b of bs) for (const m of home.near(b, GAP_X)) if (m.i !== i && !apart(b, m.b)) return;
    out[i] = { dx: 0, dy: 0, leader: null };
    for (const b of bs) placed.add(b, b);
  });

  // 2. The rest, in board order, each to its cheapest clear spot.
  blocks.forEach((k, i) => {
    if (out[i]) return;
    let best = null;
    for (let far = [24, 40, 60, 85, 115, 150], round = 0; !best && round < 7; far = far.map((d) => d + 150), round++) {
      const all = candidates(k.box, k.owner, far);
      const list = (round ? all.slice(all.near) : all)
        .map(([dx, dy]) => ({ dx, dy, base: Math.hypot(dx, dy) * 0.5 }))
        .sort((p, q) => p.base - q.base);
      for (const c of list) {
        if (best && c.base >= best.cost) break;
        const atHome = c.dx === 0 && c.dy === 0;
        const bs = linesOf(k).map((b) => shift(b, c.dx, c.dy));
        if (hitsFixed(bs, k.part, atHome) || hitsPlaced(bs)) continue;
        const box = shift(k.box, c.dx, c.dy);
        // A leader when it's off on its own, or nearer another part than its own.
        const own = boxGap(box, k.owner);
        let leader = null;
        if (!atHome) {
          let far = own > NEAR;
          if (!far) for (const o of fixed.near(box, own)) if (o.part !== k.part && boxGap(box, o.box) < own) { far = true; break; }
          if (far) leader = leaderFor(box, k.owner);
        }
        let cost = c.base + (leader ? LEADER_COST : 0);
        if (!atHome) cost += WIRE_COST * crossing(wires, bs);
        cost += CROSS_COST * crossing(leaders, bs);
        if (leader) {
          const lb = segBox(leader);
          for (const p of placed.near(lb)) if (segHitsBox(leader, p)) cost += CROSS_COST;
          for (const o of fixed.near(lb)) if (o.part !== k.part && segHitsBox(leader, o.box)) cost += CROSS_COST;
          for (const w of wires.near(lb, 4)) cost += runsAlong(leader, w) ? 60 : segsCross(leader, w) ? 10 : 0;
        }
        if (!best || cost < best.cost) best = { dx: c.dx, dy: c.dy, leader, cost, bs };
      }
    }
    // (rings out past 1000 px always find room on a real board; the fallback is just in case)
    if (!best) best = { dx: 0, dy: 0, leader: null, bs: linesOf(k) };
    out[i] = { dx: best.dx, dy: best.dy, leader: best.leader };
    for (const b of best.bs) placed.add(b, b);
    if (best.leader) leaders.add(best.leader, segBox(best.leader));
  });
  return out;
}
