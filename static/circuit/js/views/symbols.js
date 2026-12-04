/* Schematic geometry: where each part's pins sit, how it's drawn, and wire routing.
   Pure functions returning numbers or SVG strings; no DOM access. Units are board pixels. */

export const GRID = 20;

/* Each shape: pins (local offsets, rotation 0), axis ('x' if the pins run left-right at rotation 0),
   hit box [x, y, w, h], and draw(comp) returning SVG in local coordinates. */
export const SHAPES = {
  resistor: {
    pins: { a: [-40, 0], b: [40, 0] }, axis: 'x', hit: [-30, -14, 60, 28],
    draw: () => '<path class="ink" d="M-40 0H-24l4-8 8 16 8-16 8 16 8-16 8 16 4-8H40"/>',
  },
  reqblock: {
    pins: { a: [-40, 0], b: [40, 0] }, axis: 'x', hit: [-34, -18, 68, 36],
    draw: () => '<rect class="req-box" x="-33" y="-17" width="66" height="34" rx="6"/>'
      + '<path class="ink" d="M-40 0H-24l4-8 8 16 8-16 8 16 8-16 8 16 4-8H40"/>',
  },
  vsource: {
    pins: { p: [0, -40], n: [0, 40] }, axis: 'y', hit: [-24, -24, 48, 48],
    draw: (c) => (c.style === 'battery'
      ? '<path class="ink" d="M0 -40V-6M0 6V40"/><path class="ink plate" d="M-18 -6H18"/><path class="ink plate thick" d="M-9 6H9"/>'
        + '<path class="ink thin" d="M12 -20h8M16 -24v8"/>'
      : '<path class="ink" d="M0 -40V-20M0 20V40"/><circle class="ink body" r="20"/>'
        + '<path class="ink thin" d="M0 -14v10M-5 -9h10M-5 9h10"/>'),
  },
  isource: {
    pins: { p: [0, -40], n: [0, 40] }, axis: 'y', hit: [-24, -24, 48, 48],
    draw: () => '<path class="ink" d="M0 -40V-20M0 20V40"/><circle class="ink body" r="20"/>'
      + '<path class="ink thin" d="M0 12V-10M-6 -4L0 -12L6 -4"/>',
  },
  switch: {
    pins: { a: [-40, 0], b: [40, 0] }, axis: 'x', hit: [-28, -22, 56, 32],
    draw: (c) => '<path class="ink" d="M-40 0H-16M16 0H40"/><circle class="ink body" cx="-16" r="3"/><circle class="ink body" cx="16" r="3"/>'
      + (c.params.closed ? '<path class="ink" d="M-16 0L16 -2"/>' : '<path class="ink" d="M-16 0L12 -17"/>'),
  },
  pot: {
    // the zigzag from end a (left) to end b (right); the wiper pin sits above, and its arrow touches the
    // track at the wiper position. The arrow is the drag handle (data-hit="wiper").
    pins: { a: [-40, 0], b: [40, 0], w: [0, -40] }, axis: 'x', hit: [-30, -16, 60, 30],
    draw: (c) => {
      const x = Math.round(-24 + 48 * Math.max(0, Math.min(1, c.params.pos ?? 0.5)));
      return '<path class="ink" d="M-40 0H-24l4-8 8 16 8-16 8 16 8-16 8 16 4-8H40"/>'
        + `<path class="ink thin" d="M0 -40V-24H${x}V-13"/><path class="ink wiper-head" d="M${x - 5} -19L${x} -11L${x + 5} -19"/>`
        + (c.id ? `<g data-hit="wiper" data-id="${String(c.id).replace(/"/g, '')}"><rect class="wiper-hit" x="${x - 16}" y="-34" width="32" height="32" rx="8"/></g>` : '');
    },
  },
  led: {
    // anode a on the left (the triangle's flat side, marked +), cathode k on the right (the bar).
    // c.live is the last solve's { lit, brightness } (added by the board renderer); a burned LED gets an X.
    pins: { a: [-40, 0], k: [40, 0] }, axis: 'x', hit: [-24, -28, 48, 48],
    draw: (c) => {
      const col = LED_CSS[c.params.color] || LED_CSS.red;
      const live = c.live || {};
      const burned = !!c.params.burned;
      const lit = live.lit && !burned;
      return (lit ? `<circle class="led-glow" r="26" fill="${col}" opacity="${(0.18 + 0.5 * Math.min(1, live.brightness || 0)).toFixed(2)}"/>` : '')
        + '<path class="ink" d="M-40 0H-12M10 0H40"/>'
        + `<path class="ink led-body${burned ? ' burned' : ''}" d="M-12 -12L10 0L-12 12Z" style="fill:${lit ? col : burned ? '#3a3a3a' : 'none'}"/>`
        + '<path class="ink" d="M10 -12V12"/><path class="ink thin" d="M0 -15l7 -8M3 -23h4v4M8 -12l7 -8M11 -20h4v4"/>'
        + '<path class="ink thin" d="M-33 -9h6M-30 -12v6"/>'
        + (burned ? '<path class="ink burnt" d="M-15 -15L15 15M-15 15L15 -15"/>' : '');
    },
  },
  fuse: {
    // a glass cartridge with the fuse wire through it; blown, the wire is broken and scorched
    pins: { a: [-40, 0], b: [40, 0] }, axis: 'x', hit: [-24, -14, 48, 28],
    draw: (c) => '<path class="ink" d="M-40 0H-20M20 0H40"/><rect class="ink fuse-body" x="-20" y="-9" width="40" height="18" rx="4"/>'
      + (c.params.blown ? '<path class="ink thin" d="M-20 0H-7M7 0H20"/><path class="fuse-scorch" d="M-7 -5l4 5-4 5M7 -5l-4 5 4 5"/>'
        : '<path class="ink thin" d="M-20 0H20"/>'),
  },
  capacitor: {
    pins: { a: [-40, 0], b: [40, 0] }, axis: 'x', hit: [-22, -20, 44, 40],
    draw: () => '<path class="ink" d="M-40 0H-6M6 0H40"/><path class="ink plate" d="M-6 -16V16M6 -16V16"/>',
  },
  rtd: {
    // a resistor with the diagonal "varies with" line and a temperature mark
    pins: { a: [-40, 0], b: [40, 0] }, axis: 'x', hit: [-30, -18, 60, 36],
    draw: () => '<path class="ink" d="M-40 0H-24l4-8 8 16 8-16 8 16 8-16 8 16 4-8H40"/><path class="ink thin" d="M-18 14L16 -14H24"/>'
      + '<text class="sym-t" x="20" y="-18">t°</text>',
  },
  gauge: {
    // a foil grid: the zigzag inside a dashed outline, with ε for strain
    pins: { a: [-40, 0], b: [40, 0] }, axis: 'x', hit: [-30, -18, 60, 36],
    draw: () => '<rect class="ink thin gauge-box" x="-28" y="-13" width="56" height="26" rx="3"/>'
      + '<path class="ink" d="M-40 0H-24l4-8 8 16 8-16 8 16 8-16 8 16 4-8H40"/><text class="sym-t" x="20" y="-17">ε</text>',
  },
  jumper: {
    // a short wire link that arches over the board
    pins: { a: [-40, 0], b: [40, 0] }, axis: 'x', hit: [-30, -24, 60, 30],
    draw: () => '<path class="ink" d="M-40 0H-26C-26 -26 26 -26 26 0H40"/><circle class="ink body" cx="-26" r="3"/><circle class="ink body" cx="26" r="3"/>',
  },
  ground: {
    pins: { g: [0, -20] }, axis: 'y', hit: [-16, -10, 32, 24],
    draw: () => '<path class="ink" d="M0 -20V0M-14 0H14M-9 5H9M-4 10H4"/>',
  },
  junction: {
    pins: { j: [0, 0] }, axis: 'x', hit: [-7, -7, 14, 14],
    draw: () => '',
  },
};

export const shapeOf = (type) => SHAPES[type] || SHAPES.resistor;

/** Wire colors. "auto" follows the convention: red for a supply's +, black for − and ground, ink for signals. */
export const WIRE_CSS = { red: '#e0352b', black: '#16191c', blue: '#2a6fdb', yellow: '#e6c200', green: '#2e9a48', orange: '#f08a24', white: '#f2f2f2' };
export const WIRE_COLORS = Object.keys(WIRE_CSS);

/** Display colors for each LED color (the solver uses only its forward voltage). */
export const LED_CSS = { red: '#ff3b30', orange: '#ff9500', yellow: '#ffd60a', green: '#30d158', blue: '#0a84ff', white: '#f4f4f0' };

/** Rotate a local offset by rot quarter-turns clockwise (screen coordinates, y down). */
export function rotate([x, y], rot = 0) {
  switch (((rot % 4) + 4) % 4) {
    case 1: return [-y, x];
    case 2: return [-x, -y];
    case 3: return [y, -x];
    default: return [x, y];
  }
}

export function pinPos(comp, pin) {
  const [dx, dy] = rotate(shapeOf(comp.type).pins[pin], comp.layout.rot);
  return [comp.layout.x + dx, comp.layout.y + dy];
}

/** Which way a pin points out of its part: 'h' or 'v'. Used to pick a wire's first bend. */
export function pinDir(comp, pin) {
  const [dx, dy] = rotate(shapeOf(comp.type).pins[pin], comp.layout.rot);
  if (dx === 0 && dy === 0) return null;
  return Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
}

export const snap = (v) => Math.round(v / GRID) * GRID;

/* ------------------------------------------------------------- labels */

/** Where the part's name and value go, kept upright whatever the rotation. */
export function labelSpots(comp) {
  const s = shapeOf(comp.type);
  const vertical = (s.axis === 'y') !== (((comp.layout.rot || 0) % 2) === 1);
  const { x, y } = comp.layout;
  if (comp.type === 'pot') {      // labels go on the side away from the wiper
    switch (((comp.layout.rot || 0) % 4 + 4) % 4) {
      case 1: return { name: [x - 28, y - 4, 'end'], value: [x - 28, y + 13, 'end'], vertical: true };
      case 2: return { name: [x, y - 34, 'middle'], value: [x, y - 18, 'middle'], vertical: false };
      case 3: return { name: [x + 28, y - 4, 'start'], value: [x + 28, y + 13, 'start'], vertical: true };
      default: return { name: [x, y + 30, 'middle'], value: [x, y + 46, 'middle'], vertical: false };
    }
  }
  if (vertical) return { name: [x + 28, y - 4, 'start'], value: [x + 28, y + 13, 'start'], vertical };
  return { name: [x, y - 24, 'middle'], value: [x, y + 32, 'middle'], vertical };
}

/* --------------------------------------------------------------- wires */

/** A wire's L-shaped route between two points. bend 'hv' goes across first, 'vh' goes up/down first. */
export function wirePoints(A, B, bend = 'hv') {
  if (A[0] === B[0] || A[1] === B[1]) return [A, B];
  return bend === 'vh' ? [A, [A[0], B[1]], B] : [A, [B[0], A[1]], B];
}

export function polyLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}

/** The point a fraction t (0 to 1) of the way along a polyline. */
export function pointAt(pts, t) {
  const L = polyLength(pts);
  let want = Math.max(0, Math.min(1, t)) * L;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const seg = Math.hypot(x1 - x0, y1 - y0);
    if (want <= seg || i === pts.length - 1) {
      const f = seg ? Math.min(1, want / seg) : 0;
      return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
    }
    want -= seg;
  }
  return pts[pts.length - 1];
}

/** Nearest point on a polyline to p: { t, dist, point }. */
export function nearestOn(pts, p) {
  const L = polyLength(pts) || 1;
  let best = { t: 0, dist: Infinity, point: pts[0] }, run = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const dx = x1 - x0, dy = y1 - y0, seg2 = dx * dx + dy * dy, seg = Math.sqrt(seg2);
    const f = seg2 ? Math.max(0, Math.min(1, ((p[0] - x0) * dx + (p[1] - y0) * dy) / seg2)) : 0;
    const q = [x0 + dx * f, y0 + dy * f];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < best.dist) best = { t: (run + f * seg) / L, dist: d, point: q };
    run += seg;
  }
  return best;
}

/** Split a polyline at fractions t0 < t1 (for drawing the gap in a cut wire). */
export function splitPoly(pts, t0, t1) {
  const L = polyLength(pts);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const take = (a, b) => {
    const out = [pointAt(pts, a / L)];
    for (let i = 1; i < pts.length - 1; i++) if (cum[i] > a && cum[i] < b) out.push(pts[i]);
    out.push(pointAt(pts, b / L));
    return out;
  };
  return [take(0, t0 * L), take(t1 * L, L)];
}

export const pathD = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${r1(p[0])} ${r1(p[1])}`).join('');
const r1 = (n) => Math.round(n * 10) / 10;

/* ------------------------------------------------------- color bands */

const BAND = ['#111', '#7b4a1e', '#d0312d', '#f08a24', '#f5d000', '#2e9a48', '#2a63c9', '#8a46b8', '#8a8a8a', '#f4f4f4'];
const BAND_NAME = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'gray', 'white'];
const GOLD = '#c9a23a', SILVER = '#b9bec4';

/** Color bands for a resistance: 4-band (2 digits) when it fits, else 5-band. */
export function resistorBands(R) {
  if (!(R > 0)) return null;
  for (const digits of [2, 3]) {
    const exp = Math.floor(Math.log10(R)) - (digits - 1);
    const sig = Math.round(R / 10 ** exp);
    if (Math.abs(sig * 10 ** exp - R) / R > 1e-9 && digits === 2) continue;
    let mult = exp, s = sig;
    if (String(s).length > digits) { s = Math.round(s / 10); mult += 1; }
    if (mult < -2 || mult > 9) return null;
    const ds = String(s).padStart(digits, '0').split('').map(Number);
    const multColor = mult === -1 ? GOLD : mult === -2 ? SILVER : BAND[mult];
    const multName = mult === -1 ? 'gold' : mult === -2 ? 'silver' : BAND_NAME[mult];
    return {
      colors: [...ds.map((d) => BAND[d]), multColor, GOLD],
      names: [...ds.map((d) => BAND_NAME[d]), multName, digits === 2 ? 'gold (5%)' : 'gold (5%)'],
    };
  }
  return null;
}

/* ------------------------------------------------------- value series */

export const E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
export const E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
