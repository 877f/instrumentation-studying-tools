/* Circuit Bench editor: state, editing, panels, persistence. The model, solver and meter
   logic live in core/ and meter/; drawing lives in views/. */

import { registry } from './components/registry.js';
import { createCircuit, addComponent, addWire, deserialize, emptyInner } from './core/netlist.js';
import { scopeAt, blockAt, findGlobal, nextTreeId, globalAttachTerm, equivalentR, isSolved, gradeGuess, blockChecks } from './core/blocks.js';
import { parseEng, formatEng } from './core/units.js';
import { encodeShare, decodeShare } from './core/share.js';
import { measure, initialMeter, userIssues, dialOf, jackOf } from './meter/meter-model.js';
import { meterFace } from './views/meter-face.js';
import { renderBoard, indexCircuit, findTarget, attachPoint, bounds, short } from './views/schematic.js';
import { SHAPES, snap, pinDir, nearestOn, resistorBands, E12, E24, rotate, WIRE_CSS, WIRE_COLORS } from './views/symbols.js';
import { buildDemo, DEMO_STEPS } from './demo.js';
import { readingFormula } from './core/explain.js';
import { analyzeBridge } from './core/bridge.js';
import { analyzeDivider, findLoad } from './core/divider.js';
import { thevenin } from './core/thevenin.js';
import { potUse } from './core/pots.js';
import { settleTrips } from './core/trips.js';
import { ledResistor, seriesResistorOf } from './core/ledcalc.js';
import { buildNetlist } from './core/netlist.js';
import { VF, COLORS } from './components/led.js';
import { RATINGS as FUSE_RATINGS } from './components/fuse.js';
import { analyzeRC } from './core/rc.js';
import { bridgePanel, dividerPanel, theveninPanel, theveninClosed, potPanel, ledPanel, fusePanel, rcPanel, transducerPanel,
  colorCodePanel, colorCodeClosed, gradeAnswer } from './views/tools.js';
import { encode as ccEncode } from './core/colorcode.js';
import { touches, joinPart } from './core/splice.js';
import { copyPart, pastePart } from './core/clipboard.js';
import { practiceSheet, gradeAll, checkWork, gradeCell, categoryOf, stepCategory, tallyWeak, topWeak, kindOfCategory } from './core/practice.js';
import { guidedSteps } from './core/guided.js';
import { practiceCircuit, randomSpec, BOOK_BLEEDER, addTap, removeTap, toggleLoad } from './core/practice-circuits.js';
import { practicePanel, practiceChooser, bridgeLoadQuestion, fmtTime } from './views/practice.js';
import { initCalculator } from './views/calculator.js';

const STORE_KEY = 'circuit-bench:v1';
const FORMULA_PAGE = '/guide#/study/dc-circuits/formulas';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (id) => document.getElementById(id);
const store = {
  get() { try { return JSON.parse(localStorage.getItem(STORE_KEY)); } catch { return null; } },
  set(v) { try { localStorage.setItem(STORE_KEY, JSON.stringify(v)); } catch { /* private mode */ } },
};

const PRESETS = registry.get('vsource').presets;
const PALETTE = [
  { key: 'select', label: 'Select', hint: 'Select and move (Esc)' },
  { key: 'wire', label: 'Wire', hint: 'Draw wires' },
  { key: 'resistor', label: 'Resistor', type: 'resistor' },
  { key: 'reqblock', label: 'Req block', type: 'reqblock', hint: 'Place a Req block: one resistor you build from other resistors' },
  { key: 'supply', label: 'DC supply', type: 'vsource', params: PRESETS.bench },
  { key: 'battery', label: 'Battery', type: 'vsource', params: PRESETS.battery9v, style: 'battery' },
  { key: 'pot', label: 'Pot', type: 'pot', hint: 'Place a potentiometer: drag its wiper arrow to turn it' },
  { key: 'led', label: 'LED', type: 'led', hint: 'Place an LED: the triangle (+) side is the anode' },
  { key: 'fuse', label: 'Fuse', type: 'fuse', hint: 'Place a fuse: it blows open when the current passes its rating' },
  { key: 'capacitor', label: 'Capacitor', type: 'capacitor', hint: 'Place a capacitor: open at DC once charged; the RC panel shows the charge' },
  { key: 'rtd', label: 'RTD', type: 'rtd', hint: 'Place an RTD: a Pt100 temperature sensor whose resistance rises with temperature' },
  { key: 'gauge', label: 'Strain gauge', type: 'gauge', hint: 'Place a strain gauge: its resistance changes with strain' },
  { key: 'jumper', label: 'Jumper', type: 'jumper', hint: 'Place a jumper: a 0 Ω link. Never across a part you want in the circuit' },
  { key: 'switch', label: 'Switch', type: 'switch' },
  { key: 'ground', label: 'Ground', type: 'ground' },
];
const POWER = [0.125, 0.25, 0.5, 1, 2, 5, 10];
const IN_BLOCK = new Set(['select', 'wire', 'resistor', 'reqblock']);   // the tools offered inside a Req block
const TWO_PIN = new Set(['resistor', 'reqblock']);

let profile = null;
const S = {
  circuit: createCircuit(),
  meter: initialMeter(),
  probes: { red: null, black: null },     // attachments: { kind: 'pin', term } | { kind: 'wire', id, t }
  sel: null,                               // { kind: 'comp'|'wire', id }
  tool: 'select',                          // 'select' | 'wire' | palette key of a part
  ghostRot: 0,
  ghostAt: null,
  clip: null,                              // the part copied with Ctrl+C or Ctrl+X (see core/clipboard.js)
  hover: null,                             // the pointer over the board ({ clientX, clientY }), so a paste starts under it
  overlay: false,
  formulas: false,                         // "Show formulas": the formula behind each meter reading
  guessFirst: false,                       // "Let me guess first": tool panels hide answers until checked
  guesses: {},                             // tool-panel answers: key → { how: 'checked'|'shown'|'wrong', msg }
  gdrafts: {},                             // typed-but-unchecked tool-panel guesses, by key
  answers: new Map(),                      // key → { value, hint } for the answers on screen now
  bridgeUnknown: 'R4',                     // the bridge panel's unknown resistor
  thOpen: false,                           // the Thevenin panel is expanded
  thTerms: 'load',                         // Thevenin terminals: 'load' (the load's ends) or 'probes'
  thStep: null,                            // 1–5 while a Thevenin step is shown on the board
  thIn: null,                              // the last Thevenin input: terminals, attachments, analysis
  potSliding: false,                       // the inspector's wiper slider is being dragged (don't rebuild it)
  ledCalc: { vs: null, if: null },         // the LED panel's calculator inputs (null: from the circuit)
  justBlown: null,                         // ids of fuses that just blew, flashed on the board for a moment
  rcT: null,                               // the RC panel's "at time t" (s); null: 1 τ
  wireColors: false,                       // draw wires in color (picked, or red/black by convention)
  ccOpen: false,                           // the color-code card is expanded
  cc: { R: 4700, n: 4, bands: ['yellow', 'violet', 'red', 'gold'] },
  view: { x: -60, y: -40, scale: 1 },
  pending: null,                           // wire being drawn: { from: term, to: [x,y], fresh: junction id or null }
  probeDrag: null,
  armed: null,
  highlight: new Set(),
  blowEvent: null,
  series: 'E12',
  undo: [],
  redo: [],
  last: null,                              // last measurement, for tooltips and panels
  demo: null,                              // { step } while the teacher demo is running
  path: [],                                // open Req blocks, outermost first: ['Req1', 'Req3']
  viewStack: [],                           // each parent board's view, restored on close
  reqMsg: null,                            // { id, ok, text } after a Req check
  drafts: {},                              // typed-but-unchecked Req guesses, by block path
  practice: null,                          // Practice mode: { kind, spec, roles, entries, marks, work, shown, peek, hintKey, sig, prevOverlay }
  bookDone: false,                         // the bleeder's book example (Fig. 6-28) has been dealt once
  lettering: false,                        // "Letter a point": the next junction clicked gets the next letter (A, B, …)
  weak: {},                                // weak spots: category → { miss, right, last }, from every check
};

/* While practising, anything that would give the answers away (the meter, Show values, part details,
   tool panels, tooltips) is covered until "Let me measure". */
const hiding = () => !!(S.practice && !S.practice.peek);

/* S.circuit is always the whole circuit. cur() is the one being edited: the root, or the inside
   of the open Req block. Selections and the editing helpers below work in cur(); probes, issues
   and solve results use global ids ("Req1/R2"), and pre() is the prefix for the open block. */
const cur = () => scopeAt(S.circuit, S.path) || S.circuit;
const pre = (path = S.path) => path.map((id) => `${id}/`).join('');
const pretty = (id) => String(id).replace(/\//g, ' › ');

/* ================================================================ model edits */

function snapshot() { return JSON.stringify({ circuit: S.circuit, probes: S.probes }); }
function pushUndo() {
  S.undo.push(snapshot());
  if (S.undo.length > 100) S.undo.shift();
  S.redo = [];
}
function restore(snap) {
  const d = JSON.parse(snap);
  S.circuit = d.circuit;
  S.probes = d.probes;
  S.pending = null;
  fixPath();
  if (S.sel && !findSel()) S.sel = null;
}

/** After an undo or load, close any open block that no longer exists. */
function fixPath() {
  while (S.path.length && !scopeAt(S.circuit, S.path)) { S.path.pop(); S.view = S.viewStack.pop() || S.view; }
}
function undo() { if (!S.undo.length) return; S.redo.push(snapshot()); restore(S.undo.pop()); afterChange(); }
function redo() { if (!S.redo.length) return; S.undo.push(snapshot()); restore(S.redo.pop()); afterChange(); }

/** Change the model: snapshot for undo, apply, then re-check, save and redraw. */
function commit(fn, { history = true } = {}) {
  if (history) pushUndo();
  fn(cur());
  afterChange();
}

function afterChange() {
  dropStaleProbes();
  checkFuse();
  checkTrips();
  save();
  render();
}

const comp = (id) => cur().components.find((c) => c.id === id);
const wire = (id) => cur().wires.find((w) => w.id === id);
function findSel() { return S.sel && (S.sel.kind === 'comp' ? comp(S.sel.id) : wire(S.sel.id)); }

function dropStaleProbes() {
  for (const k of ['red', 'black']) {
    const a = S.probes[k];
    if (!a) continue;
    const ok = !!findGlobal(S.circuit, a.kind === 'pin' ? a.term.split('.')[0] : a.id);
    if (!ok) S.probes[k] = null;
  }
}

function removeComponent(id) {
  const c = cur();
  c.components = c.components.filter((x) => x.id !== id);
  c.wires = c.wires.filter((w) => !w.a.startsWith(`${id}.`) && !w.b.startsWith(`${id}.`));
  pruneJunctions();
}
function removeWire(id) {
  cur().wires = cur().wires.filter((w) => w.id !== id);
  pruneJunctions();
}
/** Junctions with nothing attached are clutter; a junction joining exactly two wires in a line is kept (it's a corner). */
function pruneJunctions(keep = null) {
  const c = cur();
  const used = new Set(c.wires.flatMap((w) => [w.a, w.b]));
  c.components = c.components.filter((x) => x.type !== 'junction' || x.port || x.id === keep || used.has(`${x.id}.j`));
}

/** Say what joinPart did, if anything. */
function joinToast(id, done) {
  if (!done || !done.length) return;
  const kinds = done.map((d) => d.kind);
  toast(kinds.includes('splice') ? `${pretty(id)} is spliced into the wire, in series.`
    : kinds.includes('tee') ? `${pretty(id)} is connected to the wire under it.`
      : `${pretty(id)} is connected to ${pretty(done[0].to.split('.')[0])}.`);
}

function placePart(key, at) {
  const p = PALETTE.find((x) => x.key === key);
  let joined = null, newId = null;
  commit((c) => {
    // Resistors and blocks get names unique across every level, so "R2" means one part.
    const named = TWO_PIN.has(p.type) ? { id: nextTreeId(S.circuit, registry.get(p.type).prefix) } : {};
    const id = addComponent(c, registry, p.type, p.params ? { ...p.params } : {},
      { layout: { x: snap(at[0]), y: snap(at[1]), rot: S.ghostRot }, ...(p.style ? { style: p.style } : {}), ...named,
        ...(p.type === 'reqblock' ? { inner: emptyInner() } : {}) });
    S.sel = { kind: 'comp', id };
    // dropped onto a wire (or a pin): join it, instead of leaving it lying on top unconnected
    joined = joinPart(c, id);
    newId = id;
  });
  joinToast(newId, joined);
}

/** Ctrl+C / Ctrl+X (and the inspector's Copy): copy the selected part. Cut also deletes it, as one undo step. */
function copySel(cut = false) {
  if (!S.sel) return;
  if (S.sel.kind === 'wire') { toast("Copy works on parts. Wires aren't copied: paste a part, then wire it."); return; }
  const clip = copyPart(cur(), S.sel.id);
  if (clip.error === 'port') { toast(`Ports A and B are ${S.path.at(-1)}'s two ends. They can't be copied.`); return; }
  if (clip.error === 'junction') { toast('A junction is only a connection point. Select a part to copy it.'); return; }
  if (clip.error) return;
  S.clip = clip;
  if (cut) act('delete');
  toast(`${pretty(clip.id)} ${cut ? 'cut' : 'copied'}. Press Ctrl+V (or the Paste tool), then click the board to place it.`);
  render();
}

/** Ctrl+V (and the Paste tool): the copy follows the pointer until a click places it. */
function startPaste() {
  if (!S.clip) { toast('Nothing copied yet. Select a part and press Ctrl+C.'); return; }
  if (S.path.length && !TWO_PIN.has(S.clip.type)) { toast('Only resistors and Req blocks go inside a Req block.'); return; }
  if (S.pending) cancelWire();
  Object.assign(S, { tool: 'paste', ghostRot: (S.clip.layout && S.clip.layout.rot) || 0, armed: null, sel: null, lettering: false });
  S.ghostAt = S.hover ? toWorld(S.hover) : null;
  render();
}

function pasteAt(at) {
  let joined = null, newId = null;
  commit((c) => {
    newId = pastePart(S.circuit, c, S.clip, { x: snap(at[0]), y: snap(at[1]), rot: S.ghostRot });
    S.sel = { kind: 'comp', id: newId };
    joined = joinPart(c, newId);       // dropped onto a wire: join it, like any new part
  });
  joinToast(newId, joined);
}

/** Wire end at a board point: an existing pin, a new junction teed into a wire, or a new corner junction. */
function endAt(c, p, hitTerm) {
  if (hitTerm) return { term: hitTerm, kind: 'pin' };
  const ix = indexCircuit(c);
  const t = findTarget(ix, c, p, { pinRadius: 10, wireRadius: 8 });
  if (t && t.kind === 'pin') return { term: t.term, kind: 'pin' };
  if (t && t.kind === 'wire') {
    const w = c.wires.find((x) => x.id === t.id);
    if (!w.cut) {
      const pts = ix.route(w);
      let q = [snap(t.point[0]), snap(t.point[1])];
      if (nearestOn(pts, q).dist > 0.5) q = t.point;
      const j = addComponent(c, registry, 'junction', {}, { layout: { x: q[0], y: q[1], rot: 0 } });
      const oldB = w.b;
      w.b = `${j}.j`;
      addWire(c, `${j}.j`, oldB, { layout: { ...(w.layout || {}) } });
      return { term: `${j}.j`, kind: 'split' };
    }
  }
  const q = [snap(p[0]), snap(p[1])];
  const there = findTarget(indexCircuit(c), c, q, { pinRadius: 1, wireRadius: -1 });
  if (there) return { term: there.term, kind: 'pin' };
  const j = addComponent(c, registry, 'junction', {}, { layout: { x: q[0], y: q[1], rot: 0 } });
  return { term: `${j}.j`, kind: 'free' };
}

function bendFor(c, fromTerm, toPoint) {
  const [id, pin] = fromTerm.split('.');
  const part = c.components.find((x) => x.id === id);
  const d = part && pinDir(part, pin);
  if (d) return d === 'h' ? 'hv' : 'vh';
  const from = indexCircuit(c).termPos(fromTerm);
  if (!from || !toPoint) return 'hv';
  return Math.abs(toPoint[0] - from[0]) >= Math.abs(toPoint[1] - from[1]) ? 'hv' : 'vh';
}

/** Finish the wire being drawn at point p. Returns true if drawing continues from a new corner. */
function finishWire(p, hitTerm, { chain }) {
  const from = S.pending.from;
  let cont = null;
  commit((c) => {
    const end = endAt(c, p, hitTerm);
    if (end.term === from) { cont = from; return; }
    const to = indexCircuit(c).termPos(end.term);
    addWire(c, from, end.term, { layout: { bend: bendFor(c, from, to) } });
    if (end.kind === 'free' && chain) cont = end.term;
  });
  S.pending = cont ? { from: cont, to: p, fresh: null } : null;
  render();
}

function startWire(p, hitTerm) {
  let from = hitTerm, fresh = null;
  if (!from) {
    commit((c) => {
      const end = endAt(c, p, null);
      from = end.term;
      if (end.kind === 'free') fresh = from.split('.')[0];
    });
  }
  S.pending = { from, to: p, fresh };
  render();
}

function cancelWire() {
  if (!S.pending) return;
  const fresh = S.pending.fresh;
  S.pending = null;
  if (fresh && !cur().wires.some((w) => w.a === `${fresh}.j` || w.b === `${fresh}.j`)) {
    cur().components = cur().components.filter((x) => x.id !== fresh);
    S.undo.pop();
  }
  render();
}

/* ================================================================ measuring */

function probeTerm(which) {
  if (S.probeDrag && S.probeDrag.which === which) return S.probeDrag.target ? globalAttachTerm(S.circuit, toAtt(S.probeDrag.target)) : null;
  return globalAttachTerm(S.circuit, S.probes[which]);
}
/** A board hit in the open scope → a global probe attachment. */
const toAtt = (t) => (t.kind === 'pin' ? { kind: 'pin', term: pre() + t.term } : { kind: 'wire', id: pre() + t.id, t: t.t });

/** Where a (global) probe attachment shows on the board for `path`: on its pin or wire, on the closed
    block that holds it, or nowhere if it's outside this board. */
function probePoint(ix, circuit, path, att) {
  if (!att) return null;
  const P = pre(path);
  const gid = att.kind === 'pin' ? att.term : att.id;
  if (!gid.startsWith(P)) return null;
  const rest = gid.slice(P.length);
  const slash = rest.indexOf('/');
  if (slash < 0) return { point: attachPoint(ix, circuit, att.kind === 'pin' ? { kind: 'pin', term: rest } : { ...att, id: rest }) };
  const blk = circuit.components.find((c) => c.id === rest.slice(0, slash));
  // on the block's outline, clear of its body so the block stays easy to click
  if (!blk) return null;
  const side = att.kind === 'pin' && /\.b$/.test(gid) ? 1 : -1;
  const [dx, dy] = (blk.layout.rot || 0) % 2 ? [0, side * 33] : [side * 33, 0];
  return { point: [blk.layout.x + dx, blk.layout.y + dy], inside: true };
}

/** A solve result seen from inside the block at prefix P: inner ids without the prefix. */
function scoped(result, P) {
  if (!P || !result || !result.ok) return result;
  const rekey = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith(P)).map(([k, v]) => [k.slice(P.length), v]));
  const out = { ...result, components: rekey(result.components), wires: rekey(result.wires),
    nodes: result.nodes.map((n) => ({ ...n, terminals: n.terminals.filter((t) => t.startsWith(P)).map((t) => t.slice(P.length)) })) };
  Object.defineProperties(out, {
    nodeName: { value: (t) => result.nodeName(P + t) },
    voltage: { value: (a, b) => result.voltage(P + a, b === undefined ? undefined : P + b) },
  });
  return out;
}

/** Inside a block whose Req hasn't been checked yet, the live I and V stay hidden. */
const lockedAt = (path = S.path) => path.length > 0 && !isSolved(blockAt(S.circuit, path));

function measureNow() {
  const meter = { ...S.meter, probes: { red: probeTerm('red'), black: probeTerm('black') } };
  return measure(S.circuit, profile, meter);
}

function checkFuse() {
  const m = measureNow();
  if (m.blows) {
    S.meter.fuses[m.blows] = 'blown';
    S.blowEvent = { fuse: m.blows, verdict: m.fuse, fault: m.fault };
    flash();
  }
}

/** LEDs (and later fuses) past their limits burn out: latch it in their params, re-solve, say so. */
function checkTrips() {
  const meter = { ...S.meter, probes: { red: probeTerm('red'), black: probeTerm('black') } };
  const s = settleTrips(S.circuit, (c) => measure(c, profile, meter).result, registry);
  if (!s.trips.length) return;
  toast(s.trips.map((t) => `${pretty(t.id)} ${t.verb}: ${t.reason}.`).join(' '));
  S.justBlown = new Set(s.trips.map((t) => t.id.split('/')[0]));
  clearTimeout(checkTrips.timer);
  checkTrips.timer = setTimeout(() => { S.justBlown = null; render(); }, 1600);
}

function flash() {
  const card = $('meterCard');
  card.classList.remove('blowing');
  void card.offsetWidth;
  card.classList.add('blowing');
}

/* ================================================================ persistence */

let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.set({ circuit: S.circuit, probes: S.probes, meter: S.meter, overlay: S.overlay,
    formulas: S.formulas, guessFirst: S.guessFirst, wireColors: S.wireColors, practice: S.practice, bookDone: S.bookDone, weak: S.weak }), 250);
}

function loadState(d) {
  if (!d || !d.circuit) return false;
  const r = deserialize(d.circuit);
  if (r.error) return false;
  S.circuit = r.circuit;
  const fill = (circ) => {
    for (const c of circ.components) {
      c.layout = { x: 0, y: 0, rot: 0, ...(c.layout || {}) };
      if (c.type === 'reqblock') { if (!c.inner) c.inner = emptyInner(); fill(c.inner); }
    }
  };
  fill(S.circuit);
  S.path = [];
  S.viewStack = [];
  S.probes = d.probes || { red: null, black: null };
  if (d.meter) S.meter = { ...initialMeter(), ...d.meter, probes: { red: null, black: null } };
  if (typeof d.overlay === 'boolean') S.overlay = d.overlay;
  if (typeof d.formulas === 'boolean') S.formulas = d.formulas;
  if (typeof d.guessFirst === 'boolean') S.guessFirst = d.guessFirst;
  if (typeof d.wireColors === 'boolean') S.wireColors = d.wireColors;
  if (typeof d.bookDone === 'boolean') S.bookDone = d.bookDone;
  if (d.weak && typeof d.weak === 'object') S.weak = d.weak;
  S.practice = d.practice && typeof d.practice === 'object' && d.practice.kind
    ? { entries: {}, marks: {}, roles: {}, work: null, shown: false, peek: false, ...d.practice } : null;
  dropStaleProbes();
  return true;
}

async function share() {
  const code = await encodeShare({ circuit: S.circuit, probes: S.probes, meter: { dial: S.meter.dial, red: S.meter.red } });
  const url = `${location.origin}${location.pathname}#c=${code}`;
  try { await navigator.clipboard.writeText(url); toast('Link copied. Anyone with it sees this circuit.'); }
  catch { window.prompt('Copy this link:', url); }
}

/* ================================================================ examples */

function example(name) {
  const c = createCircuit();
  const add = (type, x, y, rot, params = {}, extra = {}) => addComponent(c, registry, type, params, { layout: { x, y, rot }, ...extra });
  const w = (a, b, bend = 'hv') => addWire(c, a, b, { layout: { bend } });
  if (name === 'divider') {
    add('vsource', 100, 200, 0, { ...PRESETS.bench });
    add('resistor', 200, 120, 0, { R: 1000, Pmax: 0.25 });
    add('resistor', 300, 200, 1, { R: 2000, Pmax: 0.25 });
    add('ground', 100, 300, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'R2.a', 'hv'); w('R2.b', 'V1.n'); w('GND1.g', 'V1.n');
  } else if (name === 'bleeder') {
    // 12 V into R1 (1 kΩ) on top, R2 (2 kΩ) the bleeder, R3 (2 kΩ) the load across it:
    // 8 V with no load, 6 V loaded, 3 mA in each of R2 and R3, 6 mA through R1.
    add('vsource', 100, 200, 0, { ...PRESETS.bench });
    add('resistor', 200, 120, 0, { R: 1000, Pmax: 0.25 });
    add('resistor', 320, 200, 1, { R: 2000, Pmax: 0.25 });
    add('resistor', 460, 200, 1, { R: 2000, Pmax: 0.25, load: true });
    add('junction', 320, 120, 0);
    add('ground', 100, 300, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'J1.j'); w('J1.j', 'R2.a'); w('J1.j', 'R3.a', 'hv');
    w('R2.b', 'V1.n', 'hv'); w('R3.b', 'R2.b'); w('GND1.g', 'V1.n');
  } else if (name === 'jumper') {
    // 12 V across R1 1 kΩ, R2 2 kΩ and R3 3 kΩ in series should give 2 mA. JP1 sits across R2 (the classic
    // mistake): R2 drops out, and 12 V ÷ 4 kΩ = 3 mA flows instead.
    add('vsource', 100, 200, 0, { ...PRESETS.bench });
    add('resistor', 200, 120, 0, { R: 1000, Pmax: 0.25 });
    add('resistor', 340, 120, 0, { R: 2000, Pmax: 0.25 });
    add('resistor', 460, 200, 1, { R: 3000, Pmax: 0.25 });
    add('jumper', 340, 60, 0);
    add('ground', 100, 320, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'R2.a'); w('R2.b', 'R3.a', 'hv'); w('R3.b', 'V1.n', 'vh'); w('GND1.g', 'V1.n');
    w('JP1.a', 'R2.a', 'hv'); w('JP1.b', 'R2.b', 'hv');
  } else if (name === 'bridge-sg' || name === 'rtd') {
    // Quarter bridges: three fixed arms equal to the sensor's base resistance, the sensor at R4.
    // Strain gauge: 10 V, 120 Ω arms, the gauge at +500 µε → about −2.5 mV (V × GF × ε ÷ 4).
    // RTD: 5 V, 100 Ω arms, a Pt100 at 25 °C (109.6 Ω) → about −115 mV. Both balance at zero input.
    const sg = name === 'bridge-sg';
    const R = sg ? 120 : 100;
    add('vsource', 80, 200, 0, { ...PRESETS.bench, V: sg ? 10 : 5 });
    add('resistor', 240, 140, 1, { R, Pmax: 0.25 });
    add('resistor', 240, 260, 1, { R, Pmax: 0.25 });
    add('resistor', 400, 140, 1, { R, Pmax: 0.25 });
    add(sg ? 'gauge' : 'rtd', 400, 260, 1, sg ? { R0: 120, GF: 2, ue: 500 } : { R0: 100, alpha: 0.00385, T: 25 });
    const id = sg ? 'SG1' : 'RTD1';
    add('junction', 240, 200, 0);
    add('junction', 400, 200, 0);
    add('ground', 80, 360, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.a', 'R3.a');
    w('R1.b', 'J1.j'); w('J1.j', 'R2.a'); w('R3.b', 'J2.j'); w('J2.j', `${id}.a`);
    w('R2.b', 'V1.n', 'hv'); w(`${id}.b`, 'R2.b'); w('GND1.g', 'V1.n');
  } else if (name === 'rc') {
    // 12 V → R1 10 kΩ → C1 100 µF to ground: τ = 10k × 100µ = 1 s. Steady state: 12 V across C1, no current.
    add('vsource', 100, 200, 0, { ...PRESETS.bench });
    add('resistor', 200, 120, 0, { R: 10000, Pmax: 0.25 });
    add('capacitor', 300, 200, 1, { C: 100e-6 });
    add('ground', 100, 320, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'C1.a', 'hv'); w('C1.b', 'V1.n', 'vh'); w('GND1.g', 'V1.n');
  } else if (name === 'fuse') {
    // 12 V (3 A limit) → F1 1 A → two lamps, R1 24 Ω and R2 48 Ω: 0.5 + 0.25 = 750 mA, SAFE.
    // S1 is a fault: close it and it shorts the load, the supply pushes 3 A, and F1 blows.
    add('vsource', 100, 200, 0, { ...PRESETS.bench, ilimit: 3 });
    add('fuse', 200, 120, 0, { rating: 1 });
    add('junction', 300, 120, 0);
    add('resistor', 300, 200, 1, { R: 24, Pmax: 10 });
    add('resistor', 420, 200, 1, { R: 48, Pmax: 5 });
    add('switch', 540, 200, 1, { closed: false });
    add('ground', 100, 320, 0);
    w('V1.p', 'F1.a', 'vh'); w('F1.b', 'J1.j'); w('J1.j', 'R1.a'); w('J1.j', 'R2.a', 'hv'); w('J1.j', 'S1.a', 'hv');
    w('R1.b', 'V1.n', 'hv'); w('R2.b', 'R1.b'); w('S1.b', 'R2.b'); w('GND1.g', 'V1.n');
  } else if (name === 'led' || name === 'led-burn') {
    // 'led': 9 V → R1 470 Ω → a red LED: (9 − 2) ÷ 470 = 14.9 mA. 'led-burn': the same LED straight
    // across a 9 V battery, with nothing to limit the current: it burns out the moment it's connected.
    const burn = name === 'led-burn';
    add('vsource', 100, 200, 0, burn ? { ...PRESETS.battery9v } : { ...PRESETS.bench, V: 9 }, burn ? { style: 'battery' } : {});
    if (!burn) add('resistor', 200, 120, 0, { R: 470, Pmax: 0.25 });
    add('led', 320, 200, 1, { color: 'red', Vf: VF.red, Irated: 0.02, Imax: 0.03, Vrmax: 5 });
    add('ground', 100, 320, 0);
    if (burn) w('V1.p', 'LED1.a', 'vh');
    else { w('V1.p', 'R1.a', 'vh'); w('R1.b', 'LED1.a', 'hv'); }
    w('LED1.k', 'V1.n', 'vh'); w('GND1.g', 'V1.n');
  } else if (name === 'pot-divider') {
    // 12 V across a 10 kΩ pot; the output is the wiper (J1). Halfway: 6 V. Probe J1 to ground and drag the wiper.
    add('vsource', 100, 200, 0, { ...PRESETS.bench });
    add('pot', 400, 200, 1, { R: 10000, pos: 0.5, Pmax: 0.5 });
    add('junction', 500, 200, 0);
    add('ground', 100, 320, 0);
    w('V1.p', 'P1.a', 'vh'); w('P1.b', 'V1.n', 'vh'); w('P1.w', 'J1.j'); w('GND1.g', 'V1.n');
  } else if (name === 'pot-rheostat') {
    // 12 V → R1 470 Ω → a 1 kΩ pot used as a rheostat (end b tied to the wiper). Halfway: 12 ÷ 970 Ω = 12.4 mA;
    // turned to end a: 25.5 mA; to end b: 8.16 mA. R1 keeps it from ever being a dead short.
    add('vsource', 100, 200, 0, { ...PRESETS.bench });
    add('resistor', 200, 120, 0, { R: 470, Pmax: 0.5 });
    add('pot', 440, 200, 1, { R: 1000, pos: 0.5, Pmax: 0.5 });
    add('junction', 520, 200, 0);
    add('ground', 100, 320, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'P1.a', 'hv'); w('P1.w', 'J1.j'); w('J1.j', 'P1.b', 'vh');
    w('P1.b', 'V1.n', 'vh'); w('GND1.g', 'V1.n');
  } else if (name === 'thevenin') {
    // 24 V → R1 4 kΩ → node X; R2 12 kΩ from X to ground; R3 1 kΩ from X to A; load R4 2 kΩ from A to ground.
    // By hand: V_th = 24 × 12k ÷ 16k = 18 V, R_th = 4k || 12k + 1k = 4 kΩ, I_L = 18 ÷ 6k = 3 mA.
    add('vsource', 100, 200, 0, { ...PRESETS.bench, V: 24 });
    add('resistor', 200, 120, 0, { R: 4000, Pmax: 0.25 });
    add('resistor', 300, 200, 1, { R: 12000, Pmax: 0.25 });
    add('resistor', 400, 120, 0, { R: 1000, Pmax: 0.25 });
    add('resistor', 500, 200, 1, { R: 2000, Pmax: 0.25, load: true });
    add('junction', 300, 120, 0);
    add('ground', 100, 300, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'J1.j'); w('J1.j', 'R2.a'); w('J1.j', 'R3.a'); w('R3.b', 'R4.a', 'hv');
    w('R2.b', 'V1.n', 'hv'); w('R4.b', 'R2.b'); w('GND1.g', 'V1.n');
  } else if (name === 'bridge') {
    // Left leg R1 over R2 (midpoint J1 = A), right leg R3 over R4 (J2 = B). R4 is the "unknown":
    // 1.2 kΩ against 1 kΩ in the other three, so the bridge starts out of balance.
    add('vsource', 80, 200, 0, { ...PRESETS.bench, V: 10 });
    add('resistor', 240, 140, 1, { R: 1000, Pmax: 0.25 });
    add('resistor', 240, 260, 1, { R: 1000, Pmax: 0.25 });
    add('resistor', 400, 140, 1, { R: 1000, Pmax: 0.25 });
    add('resistor', 400, 260, 1, { R: 1200, Pmax: 0.25 });
    add('junction', 240, 200, 0);
    add('junction', 400, 200, 0);
    add('ground', 80, 360, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.a', 'R3.a');
    w('R1.b', 'J1.j'); w('J1.j', 'R2.a'); w('R3.b', 'J2.j'); w('J2.j', 'R4.a');
    w('R2.b', 'V1.n', 'hv'); w('R4.b', 'R2.b'); w('GND1.g', 'V1.n');
  } else if (name === 'series-parallel') {
    add('vsource', 100, 220, 0, { ...PRESETS.bench, V: 24 });
    add('resistor', 180, 120, 0, { R: 100, Pmax: 1 });
    add('resistor', 300, 220, 1, { R: 300, Pmax: 1 });
    add('resistor', 380, 120, 0, { R: 200, Pmax: 0.25 });
    add('resistor', 480, 220, 1, { R: 400, Pmax: 0.25 });
    add('junction', 300, 120, 0);
    add('ground', 100, 320, 0);
    w('V1.p', 'R1.a', 'vh'); w('R1.b', 'J1.j'); w('J1.j', 'R3.a'); w('J1.j', 'R2.a');
    w('R3.b', 'R4.a', 'hv'); w('R4.b', 'R2.b'); w('R2.b', 'V1.n'); w('GND1.g', 'V1.n');
  }
  return c;
}

function clearBoard() {
  if (!S.circuit.components.length) return;
  if (S.pending) cancelWire();
  S.demo = null;
  closeTo(0, { quiet: true });
  commit(() => {
    S.circuit = createCircuit();
    S.probes = { red: null, black: null };
    S.sel = null;
    S.highlight = new Set();
  });
  S.tool = 'select';
  fit();
  render();
  toast('Board cleared. Undo (Ctrl+Z) brings it back.');
}

/* ================================================================ practice */

/** The parts and wiring, without positions: marks go stale when this changes, not when a part is dragged. */
const wiringSig = (c) => JSON.stringify([c.components.map((x) => [x.id, x.type, x.params]), c.wires.map((w) => [w.a, w.b, !!w.cut])]);

function openPracticeChooser() {
  const dlg = $('practiceDlg');
  dlg.innerHTML = practiceChooser({ bookDone: S.bookDone, boardEmpty: !S.circuit.components.length,
    weak: topWeak(S.weak).map((w) => ({ ...w, kind: kindOfCategory(w.cat) })) });
  if (!dlg.open) dlg.showModal();
}

/** kind: 'sp' | 'bleeder' | 'bridge' deal a new circuit (undo brings the old board back); 'board' uses what's there. */
function startPractice(kind, opts = {}) {
  let spec = null;
  if (kind !== 'board') {
    const same = S.practice && S.practice.kind === kind && !S.practice.mock && S.practice.spec;
    const o = { load: opts.load ?? !!(same && same.load), taps: same && same.chain ? same.chain.length - 1 : 2 };
    spec = kind === 'bleeder' && !S.bookDone && !opts.mode ? { ...BOOK_BLEEDER, book: true } : randomSpec(kind, Math.random, o);
    if (spec.book) S.bookDone = true;
  }
  deal(kind, spec, { mode: opts.mode || (S.practice && !S.practice.mock ? S.practice.mode : 'table') });
  toast(spec ? 'Fill in the table. Undo (Ctrl+Z) brings back your old board.' : 'Fill in the table for the circuit on the board.');
}

/** Put a practice circuit on the board (spec null: the board as it is) and start a fresh table. */
function deal(kind, spec, extra = {}) {
  let built = null, roles = {};
  if (spec) ({ circuit: built, roles } = practiceCircuit(kind, spec, { registry }));
  const prevOverlay = S.practice ? S.practice.prevOverlay : S.overlay;
  S.demo = null;
  closeTo(0, { quiet: true });
  if (built) {
    if (S.pending) cancelWire();
    pushUndo();
    S.circuit = built;
    S.probes = { red: null, black: null };
    S.sel = null;
    S.highlight = new Set();
  }
  S.practice = { kind, spec, roles, entries: {}, marks: {}, work: null, shown: false, peek: false, hintKey: null, mode: 'table',
    counted: {}, sig: wiringSig(S.circuit), dealt: wiringSig(S.circuit), prevOverlay, ...extra };
  S.overlay = false;
  S.tool = 'select';
  S.lettering = false;
  afterChange();
  if (built) fit();
  render();
}

/* The mock final: one series-parallel, one bleeder, one bridge (a load half the time), no hints. */
function startMock(timed) {
  const kinds = ['sp', 'bleeder', 'bridge'];
  const specs = [randomSpec('sp'), randomSpec('bleeder'), randomSpec('bridge', Math.random, { load: Math.random() < 0.5 })];
  const M = { kinds, specs, i: 0, results: [], timed: !!timed, t0: Date.now(), ms: 0, done: false, review: null };
  deal(kinds[0], specs[0], { mock: M });
  toast(timed ? 'Mock final: three circuits. The clock is running.' : 'Mock final: three circuits. Submit each when you’re done.');
}

function submitMock() {
  const P = S.practice, M = P && P.mock;
  if (!M || M.done) return;
  const { sheet } = practiceNow();
  if (!sheet.ok) return;
  const keys = [...sheet.answers.keys()];
  const blanks = keys.filter((k) => !String(P.entries[k] || '').trim()).length;
  if (blanks && !window.confirm(`${blanks} box${blanks > 1 ? 'es are' : ' is'} still blank. Submit anyway?`)) return;
  const marks = gradeAll(sheet, P.entries);
  const ok = (k) => marks[k] && marks[k].state === 'right';
  S.weak = tallyWeak(S.weak, keys.map((k) => ({ cat: categoryOf(k, sheet, P.kind), ok: ok(k) })));
  M.results.push({ kind: P.kind, spec: P.spec, entries: { ...P.entries }, marks, right: keys.filter(ok).length, total: keys.length,
    misses: keys.filter((k) => !ok(k)).map((k) => categoryOf(k, sheet, P.kind)) });   // one per box missed
  if (M.i + 1 < M.kinds.length) {
    M.i += 1;
    deal(M.kinds[M.i], M.specs[M.i], { mock: M, prevOverlay: P.prevOverlay });
    return;
  }
  M.done = true;
  M.ms = Date.now() - M.t0;
  save();
  render();
}

/** Look back at one mock circuit: the student's answers marked, the right answers, and the worked solution. */
function reviewMock(i) {
  const P = S.practice, M = P && P.mock;
  if (!M || !M.done || !M.results[i]) return;
  const r = M.results[i];
  const { circuit } = practiceCircuit(r.kind, r.spec, { registry });
  if (S.pending) cancelWire();
  S.circuit = circuit;
  S.probes = { red: null, black: null };
  S.sel = null;
  M.review = i;
  Object.assign(P, { kind: r.kind, spec: r.spec, entries: { ...r.entries }, marks: { ...r.marks }, shown: true, mode: 'table', work: null,
    hintKey: null, sig: wiringSig(circuit), dealt: wiringSig(circuit) });
  afterChange();
  fit();
  render();
}

/** The practice table and steps for the board as it is now (cached until the wiring changes). */
let pgCache = null;
function practiceNow() {
  const P = S.practice;
  if (!P) return null;
  const sig = wiringSig(S.circuit);
  if (!pgCache || pgCache.sig !== sig || pgCache.kind !== P.kind) {
    const sheet = practiceSheet(S.circuit, { kind: P.kind, roles: P.roles }, { registry });
    pgCache = { sig, kind: P.kind, sheet, guide: null };
  }
  const wantSteps = P.mode === 'guided' || (P.mock && P.mock.done && P.mock.review !== null);
  if (wantSteps && !pgCache.guide) pgCache.guide = guidedSteps(S.circuit, pgCache.sheet, P.kind, { registry });
  return pgCache;
}

/** The step being asked, while practising step by step. */
function currentStep() {
  const P = S.practice;
  if (!P || P.mode !== 'guided') return null;
  const pg = practiceNow();
  return pg.guide && pg.guide.ok ? pg.guide.steps[(P.guide && P.guide.at) || 0] || null : null;
}

/** A guided step answered (or shown): its numbers go into the table too. */
function fillFromStep(step, how) {
  const P = S.practice;
  const G = P.guide;
  G.done = { ...(G.done || {}), [step.id]: how };
  S.weak = tallyWeak(S.weak, [{ cat: stepCategory(step, practiceNow().sheet, P.kind), ok: how === 'first' }]);
  for (const [k, v] of Object.entries(step.fill)) {
    const row = practiceNow().sheet.answers.get(k);
    if (!row) continue;
    P.entries[k] = formatEng(v, row.unit).replace(' ', '');
    if (how !== 'shown') P.marks[k] = { state: 'right' };
  }
}

/** Rebuild the dealt circuit with a new shape (a tap added, a load taken off). Asks first if the board was edited. */
function reshapePractice(spec) {
  const P = S.practice;
  if (!P || !spec || spec === P.spec) return;
  if (wiringSig(S.circuit) !== P.dealt
    && !window.confirm('This rebuilds the circuit from its numbers, so your own changes to the board go (Undo brings them back). Rebuild it?')) return;
  const { circuit } = practiceCircuit(P.kind, spec, { registry });
  if (S.pending) cancelWire();
  pushUndo();
  S.circuit = circuit;
  S.probes = { red: null, black: null };
  S.sel = null;
  Object.assign(P, { spec, entries: {}, marks: {}, work: null, shown: false, hintKey: null, dealt: wiringSig(circuit) });
  afterChange();
  fit();
  render();
}

function endPractice() {
  if (!S.practice) return;
  S.overlay = !!S.practice.prevOverlay;
  S.practice = null;
  S.lettering = false;
  save();
  render();
}

function renderPractice() {
  const el = $('practiceCard');
  const P = S.practice;
  if (!P) { el.hidden = true; el.innerHTML = ''; el.dataset.html = ''; return; }
  // an edited circuit makes the old marks and messages wrong; the typed answers stay
  const sig = wiringSig(S.circuit);
  if (P.sig !== sig) {
    P.sig = sig; P.work = null; P.hintKey = null; P.counted = {};
    // marks the student earned in this wiring can't carry over; steps already done keep their table entries
    P.marks = {};
  }
  const pg = practiceNow();
  // steps follow the board too: a different list of steps starts over
  if (P.mode === 'guided' && pg.guide && pg.guide.ok) {
    const ids = pg.guide.steps.map((s) => s.id).join('|');
    if (!P.guide || P.guide.ids !== ids) P.guide = { ids, at: 0, done: {}, cur: {} };
  }
  const html = practicePanel(pg.sheet, { ...P, lettering: S.lettering }, pg.guide);
  el.hidden = false;
  if (el.dataset.html === html) return;
  const f = document.activeElement && el.contains(document.activeElement) && document.activeElement.dataset.pkey
    ? { key: document.activeElement.dataset.pkey, a: document.activeElement.selectionStart, b: document.activeElement.selectionEnd } : null;
  el.innerHTML = html;
  el.dataset.html = html;
  if (f) {
    const box = el.querySelector(`[data-pkey="${CSS.escape(f.key)}"]`);
    if (box) { box.focus(); try { box.setSelectionRange(f.a, f.b); } catch { /* not a text box */ } }
  }
}

/* ================================================================ teacher demo */

function startDemo() {
  if (S.practice) endPractice();      // the demo is all about the meter, which Practice covers
  closeTo(0, { quiet: true });
  pushUndo();
  S.circuit = buildDemo(registry);
  S.demo = { step: 0 };
  applyDemoStep(0, { history: false });
  fit();
  render();
}

function applyDemoStep(i, { history = true } = {}) {
  const st = DEMO_STEPS[i];
  if (!st) return;
  if (history) pushUndo();
  for (const [id, closed] of Object.entries(st.switches)) { const c = comp(id); if (c) c.params.closed = closed; }
  for (const [id, cut] of Object.entries(st.cuts)) { const w = wire(id); if (w) w.cut = cut; }
  S.meter = { ...S.meter, dial: st.dial, red: st.red, fuses: { mA: 'ok', A: 'ok' } };
  S.blowEvent = null;
  S.probes = { red: st.probes[0], black: st.probes[1] };
  S.sel = st.select ? { kind: 'comp', id: st.select } : null;
  S.highlight = new Set();
  S.demo = { step: i };
  afterChange();
}

function renderDemo() {
  const el = $('demoCard');
  el.hidden = !S.demo;
  if (!S.demo) { el.innerHTML = ''; return; }
  const i = S.demo.step, st = DEMO_STEPS[i], last = i === DEMO_STEPS.length - 1;
  el.innerHTML = `<div class="card-head"><span class="label">Teacher demo · ${i + 1} of ${DEMO_STEPS.length}</span>
      <button class="close" data-act="demo-exit" aria-label="End the demo">×</button><h2>${esc(st.title)}</h2></div>
    <div class="steps" role="group" aria-label="Demo steps">${DEMO_STEPS.map((s, j) => `<button class="${j === i ? 'on' : ''}"
      data-demo-step="${j}" title="${esc(s.title)}" aria-label="Step ${j + 1}: ${esc(s.title)}" aria-current="${j === i}">${j + 1}</button>`).join('')}</div>
    <p class="look"><b>What happens</b>${esc(st.look)}</p>
    <p class="why"><b>Why it matters</b>${esc(st.why)}</p>
    <div class="row-btns">
      <button class="btn" data-act="demo-prev" ${i === 0 ? 'disabled' : ''}>Back</button>
      <button class="btn primary" data-act="demo-next">${last ? 'Start over' : 'Next step'}</button>
    </div>`;
}

/* ================================================================ view: board */

const svg = () => (S.path.length ? $('subBoard') : $('board'));
function toWorld(e) {
  const el = svg();
  const m = el.getScreenCTM();
  if (!m) return [0, 0];
  const pt = el.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  const q = pt.matrixTransform(m.inverse());
  return [q.x, q.y];
}
function setViewBox() {
  const el = svg();
  const w = el.clientWidth || 800, h = el.clientHeight || 600;
  el.setAttribute('viewBox', `${S.view.x} ${S.view.y} ${w / S.view.scale} ${h / S.view.scale}`);
}
function fit() {
  const b = bounds(cur());
  const el = svg();
  const w = el.clientWidth || 800, h = el.clientHeight || 600;
  if (!b) { S.view = { x: -40, y: -40, scale: 1 }; setViewBox(); return; }
  // On wide screens keep the left edge clear for the floating part editor.
  const reserve = S.sel && window.innerWidth > 960 && w > 700 ? 320 : 0;
  const scale = Math.max(0.4, Math.min((w - reserve) / (b.x1 - b.x0), h / (b.y1 - b.y0), 1.6));
  S.view = { scale, x: (b.x0 + b.x1) / 2 - (reserve + (w - reserve) / 2) / scale, y: (b.y0 + b.y1) / 2 - h / scale / 2 };
  setViewBox();
}
function zoomAt(factor, clientX, clientY) {
  const r = svg().getBoundingClientRect();
  const cx = clientX ?? r.left + r.width / 2, cy = clientY ?? r.top + r.height / 2;
  const scale = Math.max(0.3, Math.min(3, S.view.scale * factor));
  const wx = S.view.x + (cx - r.left) / S.view.scale, wy = S.view.y + (cy - r.top) / S.view.scale;
  S.view = { scale, x: wx - (cx - r.left) / scale, y: wy - (cy - r.top) / scale };
  setViewBox();
}

/** What renderBoard needs to draw the board for `path` ([] = main board). Only the open board
    (the innermost) is interactive; `passive` is for the small copy inside an expanded block's bubble. */
function boardState(m, path, { passive = false, display = null } = {}) {
  const circuit = display || scopeAt(S.circuit, path);
  const active = !passive && path.length === S.path.length;
  const P = pre(path);
  const ix = indexCircuit(circuit);
  const result = scoped(m.result, P);
  const probes = {};
  for (const which of ['red', 'black']) {
    if (passive) break;
    const d = S.probeDrag && S.probeDrag.which === which ? S.probeDrag : null;
    if (d) {
      if (active && d.overBoard) probes[which] = { point: d.target ? d.target.point : d.world, dragging: true, loose: !d.target };
    } else {
      const pp = probePoint(ix, circuit, path, S.probes[which]);
      if (pp && pp.point) probes[which] = { point: pp.point, armed: S.armed === which, loose: pp.inside, inside: pp.inside };
    }
  }
  const blockInfo = new Map();
  for (const c of circuit.components) if (c.type === 'reqblock') blockInfo.set(c.id, { R: equivalentR(c.inner).R, solved: isSolved(c) });
  // LEDs glow on the board from the live solve
  for (const c of circuit.components) if (c.type === 'led' && result && result.ok && result.components[c.id]) blockInfo.set(c.id, result.components[c.id].extra);
  // Current and voltage drop on each resistor and block: always inside a block, and on the main
  // board while "Show values" is on. A block whose Req isn't checked yet shows "?" (they'd give Req away).
  let values = null;
  if ((path.length || (S.overlay && !passive)) && result && result.ok && !hiding()) {
    const locked = lockedAt(path);
    values = new Map();
    for (const c of circuit.components) {
      const r = result.components[c.id];
      if (!TWO_PIN.has(c.type) || !r) continue;
      values.set(c.id, locked || (c.type === 'reqblock' && !isSolved(c)) ? 'locked' : { v: r.v, i: r.i });
    }
  }
  const hl = new Set();
  for (const id of S.highlight) if (id.startsWith(P)) hl.add(id.slice(P.length).split('/')[0]);
  const step = !path.length && !passive ? currentStep() : null;     // the parts the current guided step is about
  const base = { circuit, result, blockInfo, values, highlight: hl, focus: step ? new Set(step.ids) : null, overlay: !path.length && !passive && S.overlay && !hiding(), wireColors: S.wireColors,
    bubble: (c) => renderBoard(boardState(m, [...path, c.id], { passive: true })) };
  if (!active) return { ...base, sel: null, probes, ghost: null, pending: null, target: null };
  let ghost = null;
  const pal = PALETTE.find((x) => x.key === S.tool && x.type);
  if (pal && S.ghostAt) {
    ghost = { id: '', type: pal.type, params: { ...registry.get(pal.type).defaults, ...(pal.params || {}) }, style: pal.style,
      layout: { x: snap(S.ghostAt[0]), y: snap(S.ghostAt[1]), rot: S.ghostRot } };
  }
  if (S.tool === 'paste' && S.clip && S.ghostAt) {
    ghost = { ...S.clip, id: '', layout: { x: snap(S.ghostAt[0]), y: snap(S.ghostAt[1]), rot: S.ghostRot } };
  }
  let pending = null;
  if (S.pending) {
    const from = ix.termPos(S.pending.from);
    if (from) pending = { from, to: [snap(S.pending.to[0]), snap(S.pending.to[1])], bend: bendFor(circuit, S.pending.from, S.pending.to) };
  }
  return { ...base, sel: S.sel, probes, ghost, pending, target: S.probeDrag && S.probeDrag.target ? S.probeDrag.target.point : null };
}

/* ================================================================ view: panels */

function render() {
  if (!profile) return;
  const m = measureNow();
  S.last = m;
  setViewBox();
  S.thIn = S.thOpen ? theveninInput(m) : null;
  if (!S.thIn || !S.thIn.th || S.thIn.th.error || S.path.length) S.thStep = null;
  const display = thDisplay(S.circuit, S.thIn, S.thStep);
  $('board').innerHTML = `<rect class="board-bg" x="-5000" y="-5000" width="10000" height="10000" fill="url(#grid)"/>${
    renderBoard(boardState(m, [], { display }))}${thMarkers(S.thIn)}`;
  document.body.classList.toggle('th-preview', !!S.thStep);
  if (S.justBlown) {
    for (const id of S.justBlown) $('board').querySelectorAll(`[data-hit="comp"][data-id="${CSS.escape(id)}"]`).forEach((g) => g.classList.add('just-blown'));
  }
  const open = S.path.length > 0;
  $('subwin').hidden = !open;
  $('boardWrap').classList.toggle('dim', open);
  document.body.classList.toggle('in-block', open);
  if (open) {
    $('subBoard').innerHTML = `<rect class="board-bg" x="-5000" y="-5000" width="10000" height="10000" fill="url(#grid2)"/>${renderBoard(boardState(m, S.path))}`;
    renderSubwin(m);
  }
  $('emptyHint').hidden = S.circuit.components.length > 0;
  renderToolbar();
  renderPalette();
  renderInspector(m);
  renderDemo();
  renderPractice();
  renderMeter(m);
  renderTools(m);
  renderIssues(m);
  renderStatus();
  const ghostEl = $('probeGhost');
  const d = S.probeDrag;
  ghostEl.hidden = !(d && d.moved && !d.overBoard);
  if (!ghostEl.hidden) {
    ghostEl.className = `probe-ghost ${d.which}`;
    ghostEl.style.transform = `translate(${d.client[0]}px, ${d.client[1]}px)`;
  }
}

function renderToolbar() {
  $('undoBtn').disabled = !S.undo.length;
  $('redoBtn').disabled = !S.redo.length;
  $('clearBtn').disabled = !S.circuit.components.length;
  $('overlayBtn').setAttribute('aria-pressed', String(S.overlay));
  $('formulaBtn').setAttribute('aria-pressed', String(S.formulas));
  $('guessBtn').setAttribute('aria-pressed', String(S.guessFirst));
  $('wcBtn').setAttribute('aria-pressed', String(S.wireColors));
  $('practiceBtn').setAttribute('aria-pressed', String(!!S.practice));
}

function paletteIcon(p) {
  if (p.key === 'select') return '<svg viewBox="0 0 24 24"><path d="M6 3l12 9-5.5 1.2L15.5 20l-2.6 1.2-3-6.6L6 18z"/></svg>';
  if (p.key === 'wire') return '<svg viewBox="0 0 24 24"><circle cx="4" cy="18" r="2.4"/><circle cx="20" cy="6" r="2.4"/><path class="ln" d="M4 18H13V6H20"/></svg>';
  const c = { type: p.type, params: { closed: false, ...(p.params || {}) }, style: p.style };
  return `<svg viewBox="-46 -46 92 92" class="sym">${SHAPES[p.type].draw(c)}</svg>`;
}
function renderPalette() {
  $('palette').innerHTML = PALETTE.filter((p) => !S.path.length || IN_BLOCK.has(p.key)).map((p) => `<button class="tool ${S.tool === p.key ? 'on' : ''}" data-tool="${p.key}"
    aria-pressed="${S.tool === p.key}" title="${esc(p.hint || `Place a ${p.label.toLowerCase()}`)}">${paletteIcon(p)}<span>${esc(p.label)}</span></button>`).join('')
    + (S.clip && (!S.path.length || TWO_PIN.has(S.clip.type)) ? `<button class="tool paste ${S.tool === 'paste' ? 'on' : ''}" data-tool="paste"
    aria-pressed="${S.tool === 'paste'}" title="${esc(`Place a copy of ${pretty(S.clip.id)} (Ctrl+V)`)}">${paletteIcon({ type: S.clip.type, params: S.clip.params, style: S.clip.style })}<span>Paste</span></button>` : '');
}

function renderStatus() {
  const pal = PALETTE.find((x) => x.key === S.tool && x.type);
  let text;
  if (S.lettering) text = 'Click a junction dot to letter it (A, B, …); click a lettered one to clear it. Esc when done.';
  else if (S.armed) text = `Tap a pin or wire for the ${S.armed} probe.`;
  else if (pal) text = `Click the board to place a ${pal.label.toLowerCase()}. R rotates. Esc cancels.`;
  else if (S.tool === 'paste') text = `Click the board to place the copy of ${pretty(S.clip.id)}. R rotates. Esc cancels.`;
  else if (S.pending) text = 'Click a pin or a wire to connect. Click empty board for a corner. Esc to stop.';
  else if (S.tool === 'wire') text = 'Click a pin, a wire, or the board to start a wire.';
  else if (S.sel) text = 'Drag to move. R rotates, Delete removes, Ctrl+C copies. Drag from a pin to wire it.';
  else if (S.path.length) text = `Build ${S.path.at(-1)} between A and B. Drag from a pin to wire it. Esc closes the window.`;
  else text = 'Click a part to set its value. Drag from any pin to draw a wire. Drag the board to pan; scroll to zoom.';
  $('status').textContent = text;
}

/* ---------------------------------------------------------- inspector */

function field(label, param, value, opts = {}) {
  return `<label class="field"><span>${esc(label)}</span>
    <input class="num" data-param="${param}" data-unit="${opts.unit || ''}" value="${esc(value)}" placeholder="${esc(opts.placeholder || '')}"
      autocomplete="off" spellcheck="false" inputmode="text">${opts.help ? `<small>${esc(opts.help)}</small>` : ''}</label>`;
}

const RESULT_LOCKED = '<p class="help lockmsg">Live I and V for this part unlock once you check this block\'s Req.</p>';

function liveRows(rows) {
  if (hiding()) return '<p class="help small covered">Voltages and currents are covered while you practice.</p>';
  return `<dl class="live">${rows.map(([k, v, cls]) => `<div class="${cls || ''}"><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

function renderInspector(m) {
  const el = $('inspector');
  const item = findSel();
  if (S.potSliding && item && ['pot', 'rtd', 'gauge'].includes(item.type)) {   // keep the slider under the finger; update its readout
    const out = $('potReadout');
    if (out) out.textContent = item.type === 'pot' ? potReadout(item) : tdReadout(item);
    return;
  }
  const r = scoped(m.result, pre());
  const locked = lockedAt();
  el.hidden = !item;
  if (!item) { el.innerHTML = ''; return; }
  const close = '<button class="close" data-act="deselect" aria-label="Close">×</button>';
  if (S.sel.kind === 'wire') {
    const wr = r.ok ? r.wires[item.id] : null;
    el.innerHTML = `<div class="card-head"><span class="label">Selected</span>${close}<h2>${esc(item.id)} · Wire</h2></div>
      ${wr && !wr.cut && locked ? RESULT_LOCKED : ''}
      ${wr && !wr.cut && !locked ? liveRows([['Node', esc(wr.node)], ['Voltage', esc(short(r.nodes.find((n) => n.name === wr.node)?.v ?? 0, 'V')), 'q-v'],
        ['Current', esc(short(Math.abs(wr.i), 'A')), 'q-i']]) : ''}
      <div class="field"><span>Wire color</span><div class="swatches">${['auto', ...WIRE_COLORS].map((k) => `<button class="sw ${(item.color || 'auto') === k ? 'on' : ''}"
        data-act="wire-color" data-color="${k}" aria-pressed="${(item.color || 'auto') === k}" title="${k}" style="${k === 'auto' ? '' : `--sw:${WIRE_CSS[k]}`}">${
        k === 'auto' ? 'auto' : ''}</button>`).join('')}</div>
        <small>Auto follows the convention: red for +, black for − and ground. Pick blue, yellow, green, orange or white for signal wires.</small></div>
      ${item.cut ? '<p class="help">This wire is cut. Put the probes on the two ends to measure the current that would flow through it.</p>'
        : '<p class="help">To measure current, cut this wire and put the meter in the gap.</p>'}
      <div class="row-btns">
        <button class="btn ${item.cut ? '' : 'primary'}" data-act="cut">${item.cut ? 'Reconnect wire' : 'Cut wire'}</button>
        <button class="btn" data-act="flip" title="Flip the bend (R)">Flip bend</button>
        <button class="link danger" data-act="delete">Delete</button>
      </div>`;
    return;
  }
  const c = item, p = c.params, cr = r.ok && !locked ? r.components[c.id] : null;
  let body = '';
  if (c.type === 'resistor') {
    const series = S.series === 'E24' ? E24 : E12;
    const opts = [];
    for (let dec = 1; dec <= 1e5; dec *= 10) {
      opts.push(`<optgroup label="${esc(short(dec, 'Ω'))} – ${esc(short(dec * 9.9, 'Ω'))}">${series.map((s) => {
        const v = Math.round(s * dec * 100) / 100;
        return `<option value="${v}" ${Math.abs(v - p.R) < 1e-9 * v ? 'selected' : ''}>${esc(short(v, 'Ω'))}</option>`;
      }).join('')}</optgroup>`);
    }
    opts.push(`<option value="1000000" ${p.R === 1e6 ? 'selected' : ''}>1 MΩ</option>`);
    const bands = resistorBands(p.R);
    const pct = cr ? (cr.p / p.Pmax) * 100 : 0;
    body = `${field('Resistance', 'R', short(p.R, 'Ω'), { unit: 'Ω', help: 'Type 4.7k, 4k7, 220, 1M…' })}
      <div class="field"><span>Standard values</span>
        <div class="pick"><div class="seg" role="group" aria-label="Value series">${['E12', 'E24'].map((x) => `<button class="${S.series === x ? 'on' : ''}"
          data-series="${x}" aria-pressed="${S.series === x}">${x}</button>`).join('')}</div>
        <select data-pick="R" aria-label="Standard resistor values"><option value="">Pick…</option>${opts.join('')}</select></div></div>
      <label class="check"><input type="checkbox" data-load ${p.load ? 'checked' : ''}> <span>This is the load</span></label>
      <p class="help small">The load is the part the circuit powers. The divider and bleeder panel uses it. One per circuit.</p>
      <label class="field"><span>Power rating</span><select data-param-select="Pmax">${POWER.map((w) => `<option value="${w}" ${w === p.Pmax ? 'selected' : ''}>${
        w < 1 ? `${{ 0.125: '⅛', 0.25: '¼', 0.5: '½' }[w]} W` : `${w} W`}</option>`).join('')}</select></label>
      ${bands ? `<div class="bands" title="${esc(bands.names.join(', '))}"><svg viewBox="0 0 120 26" aria-hidden="true"><path class="lead" d="M0 13H120"/>
        <rect class="body" x="22" y="3" width="76" height="20" rx="9"/>${bands.colors.map((col, i, a) => `<rect x="${
        i === a.length - 1 ? 84 : 32 + i * 10}" y="3" width="5" height="20" fill="${col}"/>`).join('')}</svg>
        <span>${esc(bands.names.join(' · '))}</span></div>` : ''}
      ${locked ? RESULT_LOCKED : ''}
      ${cr ? liveRows([['Voltage drop', esc(short(Math.abs(cr.v), 'V')), 'q-v'], ['Current through', esc(short(Math.abs(cr.i), 'A')), 'q-i'],
        ['Power', `${esc(short(cr.p, 'W'))} <small>(${pct < 1 ? '<1' : Math.round(pct)}% of rating)</small>`, pct > 100 ? 'bad' : pct > 50 ? 'warm' : '']]) : ''}`;
  } else if (c.type === 'reqblock') {
    const solved = isSolved(c);
    const R = equivalentR(c.inner).R;
    body = solved
      ? liveRows([['Req', esc(R === Infinity ? 'open' : short(R, 'Ω')), 'q-r'],
        ...(cr ? [['Voltage drop', esc(short(Math.abs(cr.v), 'V')), 'q-v'], ['Current through', esc(short(Math.abs(cr.i), 'A')), 'q-i']] : [])])
      : '<p class="help">Req = ? Open the block, build its inside between A and B, then check your Req. Its I and V show here once it checks out.</p>';
    body += `<div class="row-btns"><button class="btn primary" data-act="open-block">Open</button>
      <button class="btn" data-act="expand" aria-pressed="${!!c.expanded}">${c.expanded ? 'Hide inside' : 'Show inside on board'}</button></div>`;
  } else if (c.type === 'vsource') {
    const battery = c.style === 'battery';
    const ex = cr && cr.extra;
    body = `<div class="field"><span>Preset</span><div class="seg wide">${[['bench', 'Bench supply'], ['battery9v', '9 V battery'], ['batteryAA', 'AA cell']]
      .map(([k, l]) => `<button data-preset="${k}">${l}</button>`).join('')}</div></div>
      ${field('Voltage', 'V', short(p.V, 'V'), { unit: 'V' })}
      ${battery ? '' : field('Current limit', 'ilimit', p.ilimit > 0 ? short(p.ilimit, 'A') : '', { unit: 'A', placeholder: 'none',
        help: 'Leave empty for no limit. A bench supply drops into CC mode at this current.' })}
      ${field('Internal resistance', 'r', short(p.r, 'Ω'), { unit: 'Ω', help: battery ? 'A 9 V alkaline is around 1–2 Ω; a car battery is about 0.01 Ω.' : '' })}
      ${ex ? liveRows([['Mode', `<span class="lamp ${ex.mode === 'CC' ? 'amber' : 'go'}"></span> ${ex.mode === 'CC' ? 'CC (current limit)' : 'CV'}`],
        ['Output', esc(short(ex.terminalVoltage, 'V')), 'q-v'], ['Current', esc(short(ex.supplyCurrent, 'A')), 'q-i'], ['Power out', esc(short(ex.delivered, 'W'))]]) : ''}`;
  } else if (c.type === 'pot') {
    const ex = cr && cr.extra;
    body = `${field('Resistance (end to end)', 'R', short(p.R, 'Ω'), { unit: 'Ω', help: 'Common pots: 1k, 5k, 10k, 100k' })}
      <label class="field"><span>Wiper position</span>
        <input type="range" class="slider" min="0" max="100" step="1" value="${Math.round(p.pos * 100)}" data-pot-pos aria-label="Wiper position">
        <small id="potReadout">${esc(potReadout(c))}</small></label>
      <label class="field"><span>Power rating</span><select data-param-select="Pmax">${POWER.map((w) => `<option value="${w}" ${w === p.Pmax ? 'selected' : ''}>${
        w < 1 ? `${{ 0.125: '⅛', 0.25: '¼', 0.5: '½' }[w]} W` : `${w} W`}</option>`).join('')}</select></label>
      ${locked ? RESULT_LOCKED : ''}
      ${ex ? liveRows([['End a to wiper', `${esc(short(Math.abs(ex.Vaw), 'V'))} · ${esc(short(Math.abs(ex.Iaw), 'A'))}`, 'q-v'],
        ['Wiper to end b', `${esc(short(Math.abs(ex.Vwb), 'V'))} · ${esc(short(Math.abs(ex.Iwb), 'A'))}`, 'q-v'],
        ['Power', esc(short(cr.p, 'W'))]]) : ''}
      <p class="help small">Drag the wiper arrow on the board to turn it. Wire both ends across a supply and take the output from the wiper for a
        voltage divider; use one end and the wiper for a rheostat.</p>`;
  } else if (c.type === 'led') {
    const ex = cr && cr.extra;
    body = `<label class="field"><span>Color</span><select data-led-color>${COLORS.map((k) => `<option value="${k}" ${k === p.color ? 'selected' : ''}>${
      k} (about ${VF[k]} V)</option>`).join('')}</select></label>
      ${field('Forward voltage (Vf)', 'Vf', short(p.Vf, 'V'), { unit: 'V', help: 'Set by the color; change it to match a datasheet.' })}
      ${field('Rated current', 'Irated', short(p.Irated, 'A'), { unit: 'A' })}
      ${field('Absolute maximum current', 'Imax', short(p.Imax, 'A'), { unit: 'A', help: 'Above this it burns out.' })}
      ${field('Reverse voltage rating', 'Vrmax', short(p.Vrmax, 'V'), { unit: 'V', help: 'More than this backwards and it breaks down.' })}
      ${p.burned ? `<div class="verdict stop"><span class="lamp stop"></span><div><b>Burned out</b><p>${p.burned === 'reversed'
        ? 'Too much reverse voltage broke it down.' : 'Too much current cooked it.'} It's an open circuit now.</p></div></div>
        <div class="row-btns"><button class="btn primary" data-act="led-replace">Replace LED</button></div>` : ''}
      ${locked ? RESULT_LOCKED : ''}
      ${ex && !p.burned ? liveRows([['State', ex.lit ? '<span class="lamp go"></span> lit' : 'dark'], ['Voltage across', esc(short(cr.v, 'V')), 'q-v'],
        ['Current through', esc(short(Math.max(0, cr.i), 'A')), 'q-i']]) : ''}
      <p class="help small">Polarity: the anode (+, the triangle’s flat side) goes toward the supply’s +, the cathode (the bar) toward −.
        Press R twice to turn it around.</p>`;
  } else if (c.type === 'fuse') {
    const ex = cr && cr.extra;
    body = `<label class="field"><span>Rating</span><select data-param-select="rating">${FUSE_RATINGS.map((a) => `<option value="${a}" ${
      a === p.rating ? 'selected' : ''}>${esc(short(a, 'A'))}</option>`).join('')}${FUSE_RATINGS.includes(p.rating) ? ''
      : `<option value="${p.rating}" selected>${esc(short(p.rating, 'A'))}</option>`}</select></label>
      ${p.blown ? `<div class="verdict stop"><span class="lamp stop strike"></span><div><b>BLOWN</b><p>Open circuit. Fix the fault first, or the new
        fuse blows too.</p></div></div><div class="row-btns"><button class="btn primary" data-act="fuse-replace" data-id="${esc(pre() + c.id)}">Replace fuse</button></div>` : ''}
      ${locked ? RESULT_LOCKED : ''}
      ${ex && !p.blown ? liveRows([['Current through', `${esc(short(Math.abs(cr.i), 'A'))} <small>(${Math.round(ex.fraction * 100)}% of rating)</small>`, 'q-i'],
        ['Voltage across', esc(short(Math.abs(cr.v), 'V')), 'q-v']]) : ''}
      <p class="help small">A fuse is a thin wire (about ${esc(short(0.1 / p.rating, 'Ω'))} here) that melts open when the current passes its rating,
        protecting the wiring after it. To check one with a meter: about 0 V across a good fuse, the full voltage across a blown one.</p>`;
  } else if (c.type === 'capacitor') {
    const ex = cr && cr.extra;
    body = `${field('Capacitance', 'C', short(p.C, 'F'), { unit: 'F', help: 'Type 100u, 4.7n, 22p or 1000µ' })}
      ${locked ? RESULT_LOCKED : ''}
      ${ex ? liveRows([['Voltage across', esc(short(Math.abs(cr.v), 'V')), 'q-v'], ['Current (charged)', '0 A', 'q-i'],
        ['Charge Q = C × V', esc(short(Math.abs(ex.Q), 'C'))], ['Energy stored', esc(short(ex.E, 'J'))]]) : ''}
      <p class="help small">The bench solves DC steady state: after it has charged, no current flows through a capacitor, so it acts as an
        open circuit. The RC panel shows the charge on the way there.</p>`;
  } else if (c.type === 'rtd' || c.type === 'gauge') {
    const rtd = c.type === 'rtd';
    const [key, lo, hi, step, unit] = rtd ? ['T', -50, 300, 1, '°C'] : ['ue', -3000, 3000, 10, 'µε'];
    body = `<label class="field"><span>${rtd ? 'Temperature' : 'Strain (+ stretched, − squeezed)'}</span>
        <input type="range" class="slider" min="${lo}" max="${hi}" step="${step}" value="${p[key]}" data-slide="${key}" aria-label="${rtd ? 'Temperature' : 'Strain'}">
        <small id="potReadout">${esc(tdReadout(c))}</small></label>
      ${field(rtd ? 'Temperature (°C)' : 'Strain in microstrain', key, String(+p[key].toFixed(2)), { unit, help: rtd ? '' : '1 microstrain (µε) is a millionth' })}
      ${field(rtd ? 'Resistance at 0 °C (R0)' : 'Unstrained resistance (R0)', 'R0', short(p.R0, 'Ω'), { unit: 'Ω', help: rtd ? 'Pt100: 100 Ω; Pt1000: 1 kΩ' : '120 Ω and 350 Ω are common' })}
      ${rtd ? field('Temperature coefficient α (per °C)', 'alpha', String(p.alpha), { help: 'Platinum: 0.00385' })
    : field('Gauge factor GF', 'GF', String(p.GF), { help: 'Foil gauges are about 2' })}
      ${locked ? RESULT_LOCKED : ''}
      ${cr ? liveRows([['Resistance', esc(formatEng(cr.extra.R, 'Ω', 5)), 'q-r'], ['Voltage across', esc(short(Math.abs(cr.v), 'V')), 'q-v'],
        ['Current through', esc(short(Math.abs(cr.i), 'A')), 'q-i']]) : ''}`;
  } else if (c.type === 'switch') {
    body = `<div class="row-btns"><button class="btn primary" data-act="toggle">${p.closed ? 'Open the switch' : 'Close the switch'}</button></div>
      <p class="help">It's ${p.closed ? 'closed (conducting)' : 'open (no connection)'}. Double-click it on the board to flip it.</p>
      ${cr && p.closed ? liveRows([['Current through', esc(short(Math.abs(cr.i), 'A'))]]) : ''}`;
  } else if (c.type === 'ground') {
    body = '<p class="help">Ground is 0 V. Every voltage is measured from here.</p>';
  } else if (c.port) {
    body = `<p class="help">Port ${esc(c.id)} is where ${esc(S.path.at(-1))} meets the rest of the circuit. Wire the inside between A and B. Drag it to move.</p>`;
  } else if (c.type === 'junction') {
    body = `<p class="help">A connection point. Drag it to move; wires follow.</p>
      <label class="field"><span>Name</span><input class="txt" data-jname value="${esc(p.name || '')}" maxlength="3" placeholder="A"
        autocomplete="off" spellcheck="false"><small>Letter a point (A, B, …) and Practice asks for its voltage to ground.</small></label>`;
  }
  const label = c.port ? 'Port' : { resistor: 'Resistor', vsource: c.style === 'battery' ? 'Battery' : 'DC supply', isource: 'Current source',
    switch: 'Switch', ground: 'Ground', junction: 'Junction', reqblock: 'Req block' }[c.type] || (registry.get(c.type) || {}).label || c.type;
  el.innerHTML = `<div class="card-head"><span class="label">Selected</span>${close}<h2>${esc(c.id)} · ${esc(label)}</h2></div>
    ${body}
    ${c.port ? '' : `<div class="row-btns">${c.type === 'junction' ? '' : `<button class="btn" data-act="rotate">Rotate (R)</button>
      <button class="btn" data-act="copy" title="Copy this part, then press Ctrl+V or the Paste tool">Copy (Ctrl+C)</button>`}
      <button class="link danger" data-act="delete">Delete</button></div>`}`;
}

/* ------------------------------------------------------------ Req window */

function renderSubwin(m) {
  const blk = blockAt(S.circuit, S.path);
  if (!blk) return;
  const gid = S.path.join('/');
  $('swCrumbs').innerHTML = `<button class="crumb" data-act="crumb" data-depth="0">Main board</button>${S.path.map((id, k) => `<span class="sep">›</span>${
    k === S.path.length - 1 ? `<b>${esc(id)}</b>` : `<button class="crumb" data-act="crumb" data-depth="${k + 1}">${esc(id)}</button>`}`).join('')}`;
  const eq = equivalentR(blk.inner);
  const solved = isSolved(blk);
  const msg = S.reqMsg && S.reqMsg.id === gid ? S.reqMsg : null;
  let html = `<div class="card-head"><span class="label">Req check</span><h2>${esc(blk.id)} = <span class="${solved ? 'q-r' : 'q'}">${
    solved ? esc(eq.R === Infinity ? 'open' : short(eq.R, 'Ω')) : '?'}</span></h2></div>`;
  if (eq.R === null) {
    html += `<p class="help">Fix the problem inside first: ${esc(eq.reason || 'it can’t be solved.')}</p>`;
  } else if (eq.R === Infinity && !solved) {
    html += '<p class="help">A and B aren’t connected yet. Wire resistors from A to B, using the parts on the left.</p>';
  } else if (!solved) {
    const draft = S.drafts[gid] ?? '';
    html += `<p class="help">Work out the resistance between A and B, then type it in.</p>
      <label class="field"><span>Your Req</span><input class="num" data-guess value="${esc(draft)}" placeholder="e.g. 92.6 or 4.7k"
        autocomplete="off" spellcheck="false"></label>
      <div class="row-btns"><button class="btn primary" data-act="req-check">Check</button>
        <button class="link" data-act="req-show">Show me</button></div>
      ${msg && !msg.ok ? `<div class="verdict ${msg.close ? 'amber' : 'stop'}"><span class="lamp ${msg.close ? 'amber' : 'stop'}"></span><div><b>${
        msg.close ? 'Close' : 'Not yet'}</b><p>${esc(msg.text)}</p></div></div>` : ''}
      <p class="help small">The meter works in here. Each part’s I and V unlock once your Req checks out.</p>`;
  } else {
    const how = blk.check.how === 'shown' ? 'Shown, not checked.' : 'Checked.';
    html += `<p class="okline"><span class="lamp go"></span> ${how} Change a value inside and it locks again, so you can predict the new Req.</p>`;
    html += checksHTML(blockChecks(S.circuit, S.path, m.result), blk.id);
  }
  const side = $('swSide');
  if (side.dataset.html !== html) { side.innerHTML = html; side.dataset.html = html; }
}

function checksHTML(k, name) {
  if (!k) return '<p class="help">Fix the circuit problems listed under Circuit check to see the live values.</p>';
  const A = (x) => `<span class="q-i">${esc(short(Math.abs(x), 'A'))}</span>`;
  const V = (x) => `<span class="q-v">${esc(short(Math.abs(x), 'V'))}</span>`;
  const same = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b)) + 1e-12;
  const sum = (terms, f, key) => terms.map((t, j) => `${j ? (t[key] < 0 ? ' − ' : ' + ') : t[key] < 0 ? '− ' : ''}${f(t[key])}<small>${esc(t.id)}</small>`).join('');
  let h = liveRows([[`Drop across ${name}`, V(k.block.v), 'q-v'], [`Through ${name}`, A(k.block.i), 'q-i']]);
  if (Math.abs(k.block.i) < 1e-12) h += `<p class="help small">No current flows through ${esc(name)} right now. Connect it to a supply on the main board to see the checks fill in.</p>`;
  h += '<h3 class="eq-h">Current (KCL)</h3>';
  for (const line of k.kcl) {
    if (!line.terms.length) continue;
    h += `<div class="eq">At ${line.at}: ${sum(line.terms, A, 'i')} = ${A(line.total)} ${same(line.total, k.block.i)
      ? `<span class="okmark">✓ matches the current through ${esc(name)}</span>` : ''}</div>`;
  }
  if (k.kvl.length) {
    h += '<h3 class="eq-h">Voltage drops (KVL), each path A → B</h3>';
    for (const line of k.kvl) {
      h += `<div class="eq">${sum(line.terms, V, 'v')} = ${V(line.total)} ${same(line.total, k.vab) ? `<span class="okmark">✓ matches the drop across ${esc(name)}</span>` : ''}</div>`;
    }
  }
  return h;
}

function openBlock(id) {
  const c = comp(id);
  if (!c || c.type !== 'reqblock') return;
  if (S.pending) cancelWire();
  if (!c.inner) c.inner = emptyInner();
  S.viewStack.push(S.view);
  S.path = [...S.path, id];
  S.view = { x: -60, y: -40, scale: 1 };
  Object.assign(S, { sel: null, tool: 'select', armed: null, ghostAt: null, highlight: new Set() });
  render();
  fit();
  render();
}

/** Close open blocks down to `depth` (0 = back to the main board), selecting the block just closed. */
function closeTo(depth, { quiet = false } = {}) {
  if (S.path.length <= depth) return;
  if (S.pending) cancelWire();
  let last = null;
  while (S.path.length > depth) { last = S.path.pop(); S.view = S.viewStack.pop() || S.view; }
  Object.assign(S, { sel: quiet ? null : { kind: 'comp', id: last }, tool: 'select', armed: null, ghostAt: null });
  if (!quiet) { setViewBox(); render(); }
}

/* -------------------------------------------------------------- meter */

function attLabel(att) {
  if (!att) return null;
  const term = globalAttachTerm(S.circuit, att);
  const node = S.last && S.last.base.ok ? S.last.base.nodeName(term) : null;
  if (att.kind === 'pin') {
    const [id, pin] = att.term.split('.');
    const f = findGlobal(S.circuit, id);
    const c = f && f.item;
    const pinName = c && (c.type === 'vsource' || c.type === 'isource') ? (pin === 'p' ? '+' : '−')
      : c && c.type === 'junction' ? '' : c && c.type === 'ground' ? '' : ` pin ${pin}`;
    return `${pretty(c && c.port ? `${id} port` : id)}${pinName && !(c && c.port) ? ` ${pinName}` : ''}${node ? ` · ${node}` : ''}`;
  }
  const fw = findGlobal(S.circuit, att.id);
  const w = fw && fw.item;
  return `${pretty(att.id)}${w && w.cut ? ` (cut, ${att.t > 0.5 ? 'right' : 'left'} end)` : ''}${node ? ` · ${node}` : ''}`;
}

function renderMeter(m) {
  if (hiding()) {
    $('meterInner').innerHTML = `<div class="card-head"><span class="label">Multimeter</span><span class="model">${esc(profile.name)}</span></div>
      <div class="meter-cover"><b>Covered while you practice</b><p class="help">The meter would give the answers away. Work them out, press Check,
      then measure to see it for yourself.</p><button class="btn" data-act="practice-peek">Let me measure</button></div>`;
    return;
  }
  const tone = m.fuse ? m.fuse.tone : m.warnings.some((x) => x.level === 'danger') ? 'stop' : null;
  const dragging = S.probeDrag && S.probeDrag.moved;
  const chips = ['red', 'black'].map((which) => {
    const placed = S.probes[which];
    const status = S.armed === which ? 'Tap the circuit to place it'
      : placed ? `on ${esc(attLabel(placed))}` : 'Drag onto the circuit';
    return `<button class="probe-chip ${which} ${placed ? 'placed' : ''} ${S.armed === which ? 'armed' : ''}" data-probe-chip="${which}">
      <span class="tipdot"></span><b>${which === 'red' ? 'Red' : 'Black'} probe</b><small>${status}</small></button>`;
  }).join('');

  let verdict = '';
  const blown = Object.entries(S.meter.fuses).filter(([, v]) => v === 'blown').map(([k]) => k);
  if (S.blowEvent) {
    const v = S.blowEvent.verdict;
    verdict = `<div class="verdict stop big"><span class="lamp stop strike"></span><div><b>FUSE BLOWN</b>
      <p>${esc(v.message)}</p></div></div>`;
  } else if (m.fuse) {
    const pre = dragging && m.fuse.tier === 'blows' ? 'Drop here and the fuse blows. ' : '';
    verdict = `<div class="verdict ${m.fuse.tone}"><span class="lamp ${m.fuse.tone}"></span><div><b>${esc(m.fuse.label)}</b>
      <p>${esc(pre + m.fuse.message)}</p></div></div>`;
  } else if (!m.placed) {
    verdict = `<p class="help">${S.probes.red || S.probes.black ? 'Place the other probe to measure.'
      : 'Drag the red and black probes onto the circuit, or tap a probe and then tap the circuit.'}</p>`;
  }

  const warnings = m.warnings.filter((x) => x.code !== 'fuse-blown' || !S.blowEvent).map((x) => `<div class="mwarn ${x.level}">
    <span class="lamp ${x.level === 'danger' ? 'stop' : x.level === 'warning' ? 'amber' : 'go'}"></span>
    <div><b>${esc(x.title)}</b><p>${esc(x.message)}</p></div></div>`).join('');

  $('meterInner').innerHTML = `<div class="card-head"><span class="label">Multimeter</span>
      <span class="model">${esc(profile.name)}</span></div>
    <div class="dmm-wrap">${meterFace({ profile, meter: S.meter, display: m.display, tone, blownNow: !!S.blowEvent })}</div>
    <p class="help center small">Click the dial to change setting. Click a jack to move the red lead.</p>
    <div class="probe-row">${chips}</div>
    ${verdict}
    ${S.formulas ? formulaBox(m) : ''}
    ${warnings}
    <div class="row-btns">
      ${blown.length ? `<button class="btn primary" data-act="replace-fuse">Replace ${blown.map((f) => profile.fuses[f].label.split(' 1000')[0]).join(' and ')} fuse</button>` : ''}
      ${S.probes.red || S.probes.black ? '<button class="link" data-act="park">Remove probes</button>' : ''}
    </div>`;
}

function tdReadout(c) {
  const p = c.params;
  return c.type === 'rtd' ? `${+p.T.toFixed(1)} °C → ${formatEng(p.R0 * (1 + p.alpha * p.T), 'Ω', 5)}`
    : `${Math.round(p.ue)} µε → ${formatEng(p.R0 * (1 + p.GF * p.ue * 1e-6), 'Ω', 5)}`;
}

function potReadout(c) {
  const { R, pos } = c.params;
  return `${Math.round(pos * 100)} % from end a · a–w ${short(R * pos, 'Ω')} · w–b ${short(R * (1 - pos), 'Ω')}`;
}

/** Drag a pot's wiper arrow along its track. */
function dragWiper(c, e) {
  const { x, y, rot = 0 } = c.layout;
  const back = (4 - (rot % 4)) % 4;
  let moved = false;
  track({
    move(ev) {
      const q = toWorld(ev);
      const [lx] = rotate([q[0] - x, q[1] - y], back);           // along the track, in the part's own frame
      const pos = Math.round(Math.max(0, Math.min(1, (lx + 24) / 48)) * 100) / 100;
      if (pos === c.params.pos) return;
      if (!moved) { moved = true; pushUndo(); }
      c.params.pos = pos;
      render();
    },
    up() { if (moved) afterChange(); },
  });
  void e;
}

/** A part inside a Req block whose Req isn't checked yet keeps its I and V hidden. */
function lockedPart(id) {
  const parts = String(id).split('/').slice(0, -1);
  for (let k = 1; k <= parts.length; k++) if (!isSolved(blockAt(S.circuit, parts.slice(0, k)))) return true;
  return false;
}

const Q_CLASS = { v: 'q-v', i: 'q-i', r: 'q-r', p: 'q-p' };
function formulaBox(m) {
  const probes = { red: probeTerm('red'), black: probeTerm('black') };
  if (!probes.red || !probes.black) {
    return '<p class="help fbox-empty">Place both probes to see the formula behind the reading.</p>';
  }
  const f = readingFormula(S.circuit, m, probes, { registry, locked: lockedPart });
  if (!f) return '<p class="help fbox-empty">No single formula for this reading.</p>';
  const line = (l) => l.map((x) => (typeof x === 'string' ? esc(x) : `<span class="${Q_CLASS[x.q]}">${esc(x.t).replace(/_(\w+)/, '<sub>$1</sub>')}</span>`)).join('');
  return `<div class="fbox"><b>${esc(f.title)}</b>
    <div class="eq">${f.lines.map((l) => `<div>${line(l)}</div>`).join('')}</div>
    <a class="link small" href="${FORMULA_PAGE}${f.id ? `/${encodeURIComponent(f.id)}` : ''}" target="_blank" rel="noopener">${f.id ? 'This formula on the formula page' : 'All formulas'} ↗</a></div>`;
}

/* ---------------------------------------------------------- tool panels */

/** Thevenin's terminals and analysis: across the load (A is its higher-voltage end) or between the probes. */
function theveninInput(m) {
  const load = findLoad(S.circuit, { registry });
  const red = probeTerm('red'), black = probeTerm('black');
  const can = { load: !!load, probes: !!(red && black) };
  const mode = can[S.thTerms] ? S.thTerms : can.load ? 'load' : can.probes ? 'probes' : null;
  if (!mode) return { can, mode: null, loadId: null };
  let a, b, attA, attB, aName, bName;
  if (mode === 'load') {
    const [pa, pb] = [`${load.id}.a`, `${load.id}.b`];
    const up = m.base.ok && (m.base.voltage(pa, pb) ?? 0) < 0;      // A on the + end, so V_th comes out positive
    [a, b] = up ? [pb, pa] : [pa, pb];
    [attA, attB] = [{ kind: 'pin', term: a }, { kind: 'pin', term: b }];
    [aName, bName] = [`${pretty(load.id)}'s ${up ? 'b' : 'a'} end`, `its ${up ? 'a' : 'b'} end`];
  } else {
    [a, b, attA, attB] = [red, black, S.probes.red, S.probes.black];
    [aName, bName] = ['the red probe’s point', 'the black probe’s point'];
  }
  const th = thevenin(S.circuit, a, b, { registry, load: load && load.id });
  return { can, mode, a, b, attA, attB, aName, bName, th, loadId: load && load.id };
}

/** The board as a Thevenin step sees it: the load faded out (steps 1–4), sources zeroed (steps 3–4). */
function thDisplay(circuit, inp, step) {
  if (!step || !inp || !inp.th || inp.th.error) return null;
  const th = inp.th;
  return { ...circuit, components: circuit.components.map((c) => {
    if (step <= 4 && th.load && c.id === th.load.id) return { ...c, thGhost: true };
    if (step >= 3 && step <= 4 && c.type === 'vsource') return { ...c, thShort: true };
    if (step >= 3 && step <= 4 && c.type === 'isource') return { ...c, thGhost: true };
    return c;
  }) };
}

/** "A" and "B" tags on the main board at the Thevenin terminals. */
function thMarkers(inp) {
  if (!inp || !inp.mode || S.path.length || !inp.th || inp.th.error) return '';
  const ix = indexCircuit(S.circuit);
  return [['A', inp.attA], ['B', inp.attB]].map(([name, att]) => {
    const pp = probePoint(ix, S.circuit, [], att);
    if (!pp || !pp.point) return '';
    const [x, y] = pp.point;
    return `<g class="th-mark"><circle cx="${x - 16}" cy="${y - 16}" r="10"/><text x="${x - 16}" y="${y - 12}" text-anchor="middle">${name}</text></g>`;
  }).join('');
}

function ccInput() {
  const c = findSel();
  const selected = c && c.type === 'resistor' ? pre() + c.id : null;
  return { ...S.cc, selected };
}

function transducerInput(m) {
  const net = buildNetlist(S.circuit, registry);
  const tds = net.comps.filter((c) => (c.type === 'rtd' || c.type === 'gauge') && !c.hidden);
  if (!tds.length) return null;
  const want = S.sel && S.sel.kind === 'comp' ? pre() + S.sel.id : null;
  const T = tds.find((c) => c.id === want) || tds[0];
  const R = T.def.resistance(T.params);
  const br = analyzeBridge(S.circuit, m.base, { registry });
  let bridge = null;
  if (br && Object.values(br.roles).includes(T.id)) {
    const others = Object.entries(br.roles).filter(([, id]) => id !== T.id).map(([role]) => br.R[role]);
    bridge = { output: br.output, Vs: br.Vs, quarter: others.every((x) => Math.abs(x - T.params.R0) <= 1e-3 * T.params.R0) };
  }
  return { id: T.id, type: T.type, p: T.params, R, bridge };
}

function fuseInput(m) {
  if (!m.base.ok) return null;
  return Object.values(m.base.components).filter((r) => r.type === 'fuse')
    .map((r) => ({ id: r.id, rating: findGlobal(S.circuit, r.id)?.item.params.rating, I: r.i, blown: r.extra.blown, verdict: r.extra.verdict }))
    .filter((f) => f.rating > 0);
}

/** The LED panel's numbers: the selected LED (or the first), its state, and the calculator. */
function ledInput(m) {
  const net = buildNetlist(S.circuit, registry);
  const leds = net.comps.filter((c) => c.type === 'led' && !c.hidden);
  if (!leds.length) return null;
  const want = S.sel && S.sel.kind === 'comp' ? pre() + S.sel.id : null;
  const L = leds.find((c) => c.id === want) || leds[0];
  const p = L.params;
  const r = m.base.ok ? m.base.components[L.id] : null;
  const supply = net.comps.find((c) => c.type === 'vsource' && !c.hidden);
  const vs = S.ledCalc.vs ?? (supply ? Math.abs(supply.params.V) : 9);
  const iF = S.ledCalc.if ?? p.Irated;
  return {
    id: L.id, color: p.color, Vf: p.Vf, Irated: p.Irated, Imax: p.Imax, burned: p.burned,
    state: p.burned ? 'burned' : r && r.extra.lit ? 'lit' : 'dark', I: r ? Math.abs(r.i) : 0,
    series: seriesResistorOf(net, L.id), vs, iF, calc: ledResistor(vs, p.Vf, iF),
  };
}

function renderTools(m) {
  if (hiding()) { const el = $('toolsCard'); el.hidden = true; el.innerHTML = ''; el.dataset.html = ''; S.answers = new Map(); return; }
  const ctx = { guessFirst: S.guessFirst, formulas: S.formulas, guesses: S.guesses, drafts: S.gdrafts, answers: new Map() };
  const hasSource = S.circuit.components.some((c) => c.type === 'vsource' || c.type === 'isource');
  const html = [
    dividerPanel(ctx, analyzeDivider(S.circuit, m.base, { registry })),
    ledPanel(ctx, ledInput(m)),
    fusePanel(ctx, fuseInput(m)),
    rcPanel(ctx, analyzeRC(S.circuit, S.sel && S.sel.kind === 'comp' ? pre() + S.sel.id : null, { registry }), S.rcT),
    transducerPanel(ctx, transducerInput(m)),
    S.ccOpen ? colorCodePanel(ctx, ccInput()) : colorCodeClosed(),
    potPanel(ctx, potUse(S.circuit, m.base, S.sel && S.sel.kind === 'comp' ? pre() + S.sel.id : null, { registry })),
    bridgePanel(ctx, analyzeBridge(S.circuit, m.base, { registry }), S.bridgeUnknown),
    S.thOpen && S.thIn ? theveninPanel(ctx, S.thIn, S.thStep) : hasSource ? theveninClosed() : '',
  ].filter(Boolean).join('<hr class="tools-sep">');
  S.answers = ctx.answers;
  const el = $('toolsCard');
  el.hidden = !html;
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
}

function checkGuess(key) {
  const a = S.answers.get(key);
  if (!a) return;
  const res = gradeAnswer(S.gdrafts[key], a.value, a.hint);
  S.guesses[key] = res.ok ? { how: 'checked' } : { how: 'wrong', msg: res.msg };
  if (res.ok) { delete S.gdrafts[key]; toast('Correct.'); }
  render();
  if (!res.ok) {
    const box = $('toolsCard').querySelector(`[data-guess-key="${CSS.escape(key)}"]`);
    if (box) { box.focus(); box.select(); }
  }
}

/* -------------------------------------------------------------- issues */

function renderIssues(m) {
  const res = m.result;
  const list = userIssues(res).filter((i) => i.code !== 'empty');
  const el = $('issues');
  if (!S.circuit.components.length) { el.innerHTML = ''; el.hidden = true; return; }
  el.hidden = false;
  const lvl = (l) => (l === 'error' ? 'stop' : l === 'warning' ? 'amber' : 'go');
  // Parts that look connected but aren't: a free pin lying on a wire or on another pin.
  const loose = cur().components.filter((c) => c.type !== 'junction' && touches(cur(), c.id).length);
  const looks = loose.map((c) => `<div class="issue warning"><span class="lamp amber"></span><span>${esc(pretty(pre() + c.id))} looks connected but
    isn't: ${touches(cur(), c.id).length > 1 ? 'its pins sit' : 'a pin sits'} on top of a wire or another pin without joining it, so no current
    can flow there. <button class="link" data-act="join" data-id="${esc(c.id)}">Connect it</button></span></div>`).join('');
  el.innerHTML = `<div class="card-head"><span class="label">Circuit check</span></div>${looks}
    ${list.length ? list.map((i) => `<button class="issue ${i.level}" data-ids="${esc((i.ids || []).join(','))}">
      <span class="lamp ${lvl(i.level)}"></span><span>${esc(i.message.replace(/\b((?:Req\d+\/)+)/g, (x) => x.replace(/\//g, ' › ')))}</span></button>`).join('')
    : looks ? '' : '<p class="ok"><span class="lamp go"></span> No problems found.</p>'}`;
}

/* -------------------------------------------------------------- tooltip */

function showTip(e) {
  const tip = $('tip');
  const hit = e.target.closest && e.target.closest('[data-hit]');
  const m = S.last;
  if (!hit || !m || !m.result.ok || S.probeDrag || S.pending) { tip.hidden = true; return; }
  const r = scoped(m.result, pre());
  const locked = lockedAt();
  let html = '';
  if (hit.dataset.hit === 'comp') {
    const c = comp(hit.dataset.id), cr = r.components[hit.dataset.id];
    if (!c || !cr || c.type === 'ground') { tip.hidden = true; return; }
    if (hiding()) html = `<b>${esc(c.id)}</b> <span class="t-r">${esc(c.type === 'resistor' ? short(c.params.R, 'Ω') : '')}</span>`;
    else if (c.type === 'reqblock' && !isSolved(c)) html = `<b>${esc(c.id)}</b> Req = ?<br>Double-click to open it`;
    else if (locked) html = `<b>${esc(c.id)}</b> <span class="t-r">${esc(c.type === 'resistor' ? short(c.params.R, 'Ω') : '')}</span><br>I and V unlock after the Req check`;
    else {
      const R = c.type === 'resistor' ? c.params.R : c.type === 'reqblock' ? equivalentR(c.inner).R : null;
      html = `<b>${esc(c.id)}</b> <span class="t-r">${esc(R !== null ? short(R, 'Ω') : '')}</span><br>
      <span class="t-v">${esc(short(Math.abs(cr.v), 'V'))}</span> drop · <span class="t-i">${esc(short(Math.abs(cr.i), 'A'))}</span>${
  cr.type === 'resistor' ? ` · ${esc(short(cr.p, 'W'))}` : ''}`;
    }
  } else if (locked || hiding()) {
    tip.hidden = true; return;
  } else if (hit.dataset.hit === 'wire') {
    const wr = r.wires[hit.dataset.id];
    if (!wr) { tip.hidden = true; return; }
    if (wr.cut) html = `<b>${esc(wr.id)}</b> cut · ${esc(wr.ends.join(' | '))}`;
    else {
      const n = r.nodes.find((x) => x.name === wr.node);
      html = `<b>${esc(wr.node)}</b> <span class="t-v">${n && !n.floating ? esc(short(n.v, 'V')) : 'floating'}</span><br><span class="t-i">${esc(short(Math.abs(wr.i), 'A'))}</span> in ${esc(wr.id)}`;
    }
  } else if (hit.dataset.hit === 'pin') {
    const name = r.nodeName(hit.dataset.term);
    const n = r.nodes.find((x) => x.name === name);
    if (!n) { tip.hidden = true; return; }
    html = `<b>${esc(name)}</b> <span class="t-v">${n.floating ? 'floating' : esc(short(n.v, 'V'))}</span>`;
  } else { tip.hidden = true; return; }
  const box = $('boardWrap').getBoundingClientRect();
  tip.innerHTML = html;
  tip.hidden = false;
  tip.style.transform = `translate(${Math.min(e.clientX - box.left + 14, box.width - 190)}px, ${e.clientY - box.top + 16}px)`;
}

/* ================================================================ input */

function track(handlers) {
  const move = (e) => handlers.move && handlers.move(e);
  const up = (e) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    handlers.up && handlers.up(e);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

const hitUnder = (e) => {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const h = el && el.closest('[data-hit]');
  return h && svg().contains(h) ? h.dataset : {};
};

function onBoardDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  $('tip').hidden = true;
  if (S.thStep) {           // the board is showing a Thevenin step, not the circuit as built
    S.thStep = null;
    render();
    toast('Back to editing. The Thevenin panel stays open.');
    return;
  }
  const p = toWorld(e);
  const hitEl = e.target.closest('[data-hit]');
  const hit = hitEl ? hitEl.dataset : {};
  const start = [e.clientX, e.clientY];
  const movedFar = (ev) => Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) > 5;

  if (S.lettering) {
    const j = hit.hit === 'pin' && hit.junction ? comp(hit.junction) : null;
    if (!j) { toast('Click a dot where wires meet (a junction). Esc to stop.'); return; }
    const used = new Set(cur().components.filter((c) => c.type === 'junction' && c.params.name).map((c) => c.params.name));
    const next = [...'ABCDEFGHJKLMNPQRSTUVWXYZ'].find((x) => !used.has(x));
    commit(() => { if (j.params.name) delete j.params.name; else if (next) j.params.name = next; });
    return;
  }
  if (S.armed) {
    const t = findTarget(indexCircuit(cur()), cur(), p, { pinRadius: 22 / S.view.scale, wireRadius: 16 / S.view.scale });
    const which = S.armed;
    S.armed = null;
    if (t) commit(() => { S.probes[which] = toAtt(t); });
    else render();
    return;
  }
  const pal = PALETTE.find((x) => x.key === S.tool && x.type);
  if (pal) { placePart(pal.key, p); S.tool = 'select'; S.ghostAt = null; render(); return; }
  if (S.tool === 'paste' && S.clip) { pasteAt(p); S.tool = 'select'; S.ghostAt = null; render(); return; }

  if (hit.hit === 'probe') { startProbeDrag(hit.probe, e); return; }
  if (hit.hit === 'wiper') {
    const c = comp(hit.id);
    if (c && c.type === 'pot') {
      S.sel = { kind: 'comp', id: c.id };
      dragWiper(c, e);
      render();
      return;
    }
  }

  if (S.pending) {
    finishWire(p, hit.hit === 'pin' ? hit.term : null, { chain: true });
    return;
  }

  if (hit.hit === 'pin' && hit.junction && S.tool !== 'wire') {
    // a junction: drag to move it, click to start a wire from it
    const j = comp(hit.junction);
    const orig = { ...j.layout };
    let moved = false;
    track({
      move(ev) {
        if (!moved && !movedFar(ev)) return;
        if (!moved) { moved = true; pushUndo(); }
        const q = toWorld(ev);
        j.layout.x = snap(orig.x + q[0] - p[0]);
        j.layout.y = snap(orig.y + q[1] - p[1]);
        render();
      },
      up() { if (moved) afterChange(); else startWire(p, hit.term); },
    });
    return;
  }

  if (hit.hit === 'pin' || S.tool === 'wire') {
    startWire(p, hit.hit === 'pin' ? hit.term : null);
    track({
      move(ev) { if (S.pending) { S.pending.to = toWorld(ev); render(); } },
      up(ev) {
        if (!S.pending || !movedFar(ev)) return;          // a click: keep drawing until the next click
        const h = hitUnder(ev);
        finishWire(toWorld(ev), h.hit === 'pin' ? h.term : null, { chain: false });
      },
    });
    return;
  }

  if (hit.hit === 'comp') {
    // Double-click, detected here: each click redraws the board, so the browser's own dblclick never fires.
    const now = performance.now();
    const again = S.lastDown && S.lastDown.id === hit.id && S.lastDown.depth === S.path.length && now - S.lastDown.t < 450;
    S.lastDown = again ? null : { id: hit.id, depth: S.path.length, t: now };
    if (again) { partDoubleClick(hit.id); return; }
    S.sel = { kind: 'comp', id: hit.id };
    S.highlight = new Set();
    const c = comp(hit.id);
    const orig = { ...c.layout };
    let moved = false;
    render();
    track({
      move(ev) {
        if (!moved && !movedFar(ev)) return;
        if (!moved) { moved = true; pushUndo(); }
        const q = toWorld(ev);
        c.layout.x = snap(orig.x + q[0] - p[0]);
        c.layout.y = snap(orig.y + q[1] - p[1]);
        render();
      },
      up() {
        if (!moved) return;
        const joined = joinPart(cur(), c.id);         // dropped onto a wire: join it
        afterChange();
        joinToast(c.id, joined);
      },
    });
    return;
  }
  if (hit.hit === 'wire') {
    S.sel = { kind: 'wire', id: hit.id };
    S.highlight = new Set();
    render();
    return;
  }

  // empty board: deselect and pan
  S.sel = null;
  S.highlight = new Set();
  render();
  const v0 = { ...S.view };
  track({
    move(ev) {
      S.view.x = v0.x - (ev.clientX - start[0]) / S.view.scale;
      S.view.y = v0.y - (ev.clientY - start[1]) / S.view.scale;
      setViewBox();
    },
  });
}

function partDoubleClick(id) {
  const c = comp(id);
  if (!c) return;
  S.sel = { kind: 'comp', id };
  if (c.type === 'switch') { act('toggle'); return; }
  if (c.type === 'reqblock') { openBlock(c.id); return; }
  render();
  const input = $('inspector').querySelector('input.num');
  if (input) { input.focus(); input.select(); }
}

function startProbeDrag(which, e) {
  const start = [e.clientX, e.clientY];
  S.probeDrag = { which, client: start, moved: false, target: null, overBoard: false, world: null };
  track({
    move(ev) {
      const d = S.probeDrag;
      if (!d) return;
      if (!d.moved && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) < 5) return;
      d.moved = true;
      d.client = [ev.clientX, ev.clientY];
      const r = svg().getBoundingClientRect();
      d.overBoard = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      d.world = d.overBoard ? toWorld(ev) : null;
      d.target = d.overBoard ? findTarget(indexCircuit(cur()), cur(), d.world, { pinRadius: 16 / S.view.scale, wireRadius: 12 / S.view.scale }) : null;
      render();
    },
    up() {
      const d = S.probeDrag;
      S.probeDrag = null;
      if (!d) return;
      if (!d.moved) { S.armed = S.armed === which ? null : which; render(); return; }
      S.armed = null;
      commit(() => { S.probes[which] = d.target ? toAtt(d.target) : null; });
    },
  });
  render();
}

function onBoardMove(e) {
  S.hover = { clientX: e.clientX, clientY: e.clientY };
  if (S.probeDrag) return;
  const pal = PALETTE.find((x) => x.key === S.tool && x.type);
  if (pal || S.tool === 'paste') { S.ghostAt = toWorld(e); render(); return; }
  if (S.pending && e.buttons === 0) { S.pending.to = toWorld(e); render(); return; }
  if (e.pointerType === 'mouse' && e.buttons === 0) showTip(e);
}

function onKey(e) {
  if (e.target.closest('input, select, textarea')) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod && !e.shiftKey && !e.altKey && !e.target.closest('#calc')) {
    const k = e.key.toLowerCase();
    const textPicked = String(window.getSelection() || '').trim() !== '';    // copying page text stays the browser's
    if ((k === 'c' || k === 'x') && S.sel && !textPicked) { e.preventDefault(); copySel(k === 'x'); return; }
    if (k === 'v') { e.preventDefault(); startPaste(); return; }
  }
  if (mod) return;
  if (e.key === 'Escape') {
    if (S.path.length && !S.pending && !S.sel && !S.armed && S.tool === 'select') { closeTo(S.path.length - 1); return; }
    if (S.pending) cancelWire();
    S.tool = 'select'; S.ghostAt = null; S.armed = null; S.sel = null; S.highlight = new Set(); S.lettering = false;
    render();
  } else if (e.key === 'r' || e.key === 'R') {
    const pal = PALETTE.find((x) => x.key === S.tool && x.type);
    if (pal || S.tool === 'paste') { S.ghostRot = (S.ghostRot + 1) % 4; render(); } else act('rotate');
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (S.sel) { e.preventDefault(); act('delete'); }
  } else if (e.key === 'w' || e.key === 'W') { setTool('wire'); }
}

function setTool(key) {
  if (key === 'paste' && S.tool !== 'paste') { startPaste(); return; }
  if (S.pending) cancelWire();
  S.tool = S.tool === key && key !== 'select' ? 'select' : key;
  S.ghostAt = null;
  S.armed = null;
  if (S.tool !== 'select') S.sel = null;
  render();
}

/** Actions from buttons and keys. */
function act(name, el) {
  const item = findSel();
  switch (name) {
    case 'rotate':
      if (!item) return;
      if (S.sel.kind === 'wire') return act('flip');
      if (item.type === 'junction') return;
      {
        let joined = null;
        commit((c) => { item.layout.rot = ((item.layout.rot || 0) + 1) % 4; joined = joinPart(c, item.id); });
        joinToast(item.id, joined);
      }
      return;
    case 'join': {
      let joined = null;
      commit((c) => { joined = joinPart(c, el.dataset.id); });
      joinToast(el.dataset.id, joined);
      return;
    }
    case 'flip':
      if (S.sel && S.sel.kind === 'wire') commit(() => { item.layout = { ...(item.layout || {}), bend: (item.layout && item.layout.bend) === 'vh' ? 'hv' : 'vh' }; });
      return;
    case 'copy':
      copySel();
      return;
    case 'delete':
      if (!item) return;
      if (item.port) { toast(`Ports A and B are ${S.path.at(-1)}'s two ends. They stay.`); return; }
      commit(() => { if (S.sel.kind === 'wire') removeWire(item.id); else removeComponent(item.id); S.sel = null; });
      return;
    case 'cut':
      commit(() => { item.cut = !item.cut; });
      return;
    case 'toggle':
      commit(() => { item.params.closed = !item.params.closed; });
      return;
    case 'replace-fuse':
      // Changing a fuse means opening the meter, so the leads come off the circuit first.
      S.meter.fuses = { mA: 'ok', A: 'ok' };
      S.blowEvent = null;
      S.probes = { red: null, black: null };
      afterChange();
      toast('New fuse in. The probes came off the circuit; place them again.');
      return;
    case 'deselect':
      S.sel = null;
      render();
      return;
    case 'demo-prev':
      if (S.demo && S.demo.step > 0) applyDemoStep(S.demo.step - 1);
      return;
    case 'demo-next':
      if (S.demo) applyDemoStep((S.demo.step + 1) % DEMO_STEPS.length);
      return;
    case 'demo-exit':
      S.demo = null;
      render();
      return;
    case 'park':
      commit(() => { S.probes = { red: null, black: null }; });
      return;
    case 'open-block':
      if (item && item.type === 'reqblock') openBlock(item.id);
      return;
    case 'expand':
      if (item && item.type === 'reqblock') commit(() => { if (item.expanded) delete item.expanded; else item.expanded = true; });
      return;
    case 'close-block':
      closeTo(S.path.length - 1);
      return;
    case 'crumb':
      closeTo(Number(el.dataset.depth));
      return;
    case 'sw-fit':
      fit();
      return;
    case 'req-check': {
      const blk = blockAt(S.circuit, S.path);
      if (!blk) return;
      const gid = S.path.join('/');
      const input = $('swSide').querySelector('[data-guess]');
      const raw = input ? input.value.trim() : '';
      S.drafts[gid] = raw;
      const g = parseEng(raw);
      if (g === null || g < 0) { S.reqMsg = { id: gid, ok: false, text: 'Type a resistance like 92.6, 4.7k or 1M.' }; render(); return; }
      const res = gradeGuess(blk.inner, g);
      if (res.ok) {
        S.reqMsg = { id: gid, ok: true };
        delete S.drafts[gid];
        commit(() => { blk.check = { R: equivalentR(blk.inner).R, how: 'checked' }; });
        toast(`Correct: ${blk.id} = ${short(equivalentR(blk.inner).R, 'Ω')}. I and V are unlocked inside.`);
      } else {
        S.reqMsg = { id: gid, ok: false, close: !!res.close, text: res.hint };
        render();
      }
      return;
    }
    case 'guess-check':
      checkGuess(el.dataset.key);
      return;
    case 'wire-color':
      if (!item || S.sel.kind !== 'wire') return;
      commit(() => { if (el.dataset.color === 'auto') delete item.color; else item.color = el.dataset.color; });
      if (!S.wireColors) { S.wireColors = true; save(); render(); toast('Wire colors on. The button under the board turns them off.'); }
      return;
    case 'cc-open':
      S.ccOpen = true;
      { const c = findSel(); if (c && c.type === 'resistor') { const e = ccEncode(c.params.R, 4); S.cc.R = c.params.R; if (!e.error) { S.cc.bands = e.bands; S.cc.n = 4; } } }
      render();
      return;
    case 'cc-close':
      S.ccOpen = false;
      render();
      return;
    case 'cc-n': {
      const n = Number(el.dataset.n);
      const e = ccEncode(S.cc.R, n);
      S.cc.n = n;
      S.cc.bands = e.error ? (n === 5 ? ['brown', 'black', 'black', 'red', 'brown'] : ['brown', 'black', 'red', 'gold']) : e.bands;
      render();
      return;
    }
    case 'cc-set': {
      const f = findGlobal(S.circuit, el.dataset.id);
      const v = Number(el.dataset.value);
      if (!f || f.item.type !== 'resistor' || !(v > 0)) return;
      pushUndo();
      f.item.params.R = v;
      afterChange();
      toast(`${el.dataset.id} set to ${formatEng(v, 'Ω')}.`);
      return;
    }
    case 'fuse-replace': {
      const f = findGlobal(S.circuit, el.dataset.id);
      if (!f || f.item.type !== 'fuse') return;
      commit(() => { delete f.item.params.blown; });
      if (!f.item.params.blown) toast(`New fuse in ${el.dataset.id}.`);
      return;
    }
    case 'led-replace':
      if (item && item.type === 'led') {
        commit(() => { delete item.params.burned; });
        if (!item.params.burned) toast('New LED in.');
      }
      return;
    case 'led-set-r': {
      const f = findGlobal(S.circuit, el.dataset.id);
      const v = Number(el.dataset.value);
      if (!f || f.item.type !== 'resistor' || !(v > 0)) return;
      pushUndo();
      f.item.params.R = v;
      afterChange();
      toast(`${el.dataset.id} set to ${formatEng(v, 'Ω')}.`);
      return;
    }
    case 'th-open':
      S.thOpen = true;
      render();
      return;
    case 'th-close':
      S.thOpen = false;
      S.thStep = null;
      render();
      return;
    case 'th-step':
      if (S.path.length) { toast('Close the Req block window to see Thevenin steps on the main board.'); return; }
      S.thStep = Number(el.dataset.step);
      render();
      return;
    case 'th-done':
      S.thStep = null;
      render();
      return;
    case 'guess-show':
      S.guesses[el.dataset.key] = { how: 'shown' };
      render();
      return;
    case 'bridge-set': {
      const f = findGlobal(S.circuit, el.dataset.id);
      const part = f && f.item;
      const v = Number(el.dataset.value);
      if (!part || part.type !== 'resistor' || !(v > 0)) return;
      pushUndo();
      part.params.R = Number(v.toPrecision(6));
      afterChange();
      toast(`${el.dataset.id} set to ${formatEng(v, 'Ω')}. The bridge is balanced: the output reads 0 V.`);
      return;
    }
    case 'req-show': {
      const blk = blockAt(S.circuit, S.path);
      if (!blk) return;
      S.reqMsg = null;
      commit(() => { blk.check = { R: equivalentR(blk.inner).R, how: 'shown' }; });
      return;
    }
    case 'practice-end':
      endPractice();
      return;
    case 'practice-new':
      if (S.practice) startPractice(S.practice.kind);
      return;
    case 'practice-check':
    case 'practice-work':
    case 'practice-show':
    case 'practice-hide': {
      const P = S.practice;
      if (!P) return;
      const sheet = practiceSheet(S.circuit, { kind: P.kind, roles: P.roles }, { registry });
      if (!sheet.ok) return;
      if (name === 'practice-check') {
        P.marks = gradeAll(sheet, P.entries);
        const fresh = Object.keys(P.marks).filter((k) => !(P.counted || {})[k]);
        S.weak = tallyWeak(S.weak, fresh.map((k) => ({ cat: categoryOf(k, sheet, P.kind), ok: P.marks[k].state === 'right' })));
        P.counted = { ...(P.counted || {}), ...Object.fromEntries(fresh.map((k) => [k, true])) };
        const wrong = Object.keys(P.marks).find((k) => P.marks[k].state !== 'right');
        P.hintKey = wrong || null;
        if (!Object.keys(P.marks).length) toast('Type some answers first.');
      } else if (name === 'practice-work') P.work = checkWork(sheet, P.entries);
      else P.shown = name === 'practice-show';
      save();
      render();
      return;
    }
    case 'practice-tap-add':
      if (S.practice && S.practice.spec) reshapePractice(addTap(S.practice.spec));
      return;
    case 'practice-tap-remove':
      if (S.practice && S.practice.spec) reshapePractice(removeTap(S.practice.spec));
      return;
    case 'practice-load':
      if (S.practice && S.practice.spec) reshapePractice(toggleLoad(S.practice.spec, Number(el.dataset.i)));
      return;
    case 'practice-bridge-load': {
      const sp = S.practice && S.practice.spec;
      if (!sp) return;
      if (sp.load) { const { load, ...rest } = sp; void load; reshapePractice(rest); }
      else reshapePractice({ ...sp, load: randomSpec('bridge', Math.random, { load: true }).load });
      return;
    }
    case 'practice-mode':
      if (!S.practice) return;
      S.practice.mode = el.dataset.mode === 'guided' ? 'guided' : 'table';
      S.lettering = false;
      save();
      render();
      if (S.practice.mode === 'guided') { const box = $('practiceCard').querySelector('[data-gstep]'); if (box && !box.readOnly) box.focus(); }
      return;
    case 'guide-check':
    case 'guide-hint':
    case 'guide-show':
    case 'guide-next': {
      const P = S.practice;
      const step = currentStep();
      if (!P || !step) return;
      const C = (P.guide.cur ||= {});
      if (name === 'guide-hint') C.hint = true;
      else if (name === 'guide-show') { C.state = 'shown'; C.msg = null; C.draft = formatEng(step.value, step.unit).replace(' ', ''); fillFromStep(step, 'shown'); }
      else if (name === 'guide-next') { P.guide.at += 1; P.guide.cur = {}; }
      else {
        const res = gradeCell(C.draft, { unit: step.unit, value: step.value, signed: step.signed, slack: step.slack });
        if (res.state === 'empty') { toast('Type your answer first.'); return; }
        C.tries = (C.tries || 0) + 1;
        if (res.state === 'right') { C.state = 'right'; C.msg = null; fillFromStep(step, C.tries === 1 && !C.hint ? 'first' : 'right'); }
        else { C.state = res.state; C.msg = res.msg || (res.state === 'close' ? null : 'Not quite. Try again, or press Hint.'); }
      }
      save();
      render();
      // right or shown: Enter goes on to the next step; otherwise back to the answer box
      const solved = ['right', 'shown'].includes(P.guide.cur.state);
      const box = $('practiceCard').querySelector(solved ? '[data-act="guide-next"]' : '[data-gstep]');
      if (box) { box.focus(); if (!solved && P.guide.cur.state) box.select(); }
      return;
    }
    case 'practice-letter':
      S.lettering = !S.lettering;
      if (S.lettering) { S.tool = 'select'; S.armed = null; if (S.pending) cancelWire(); }
      render();
      return;
    case 'practice-peek':
      if (S.practice && S.practice.mock && !S.practice.mock.done) { toast('The meter stays covered during the mock final.'); return; }
      if (S.practice) { S.practice.peek = true; save(); render(); }
      return;
    case 'mock-start':
      startMock(el.dataset.timed === '1');
      return;
    case 'mock-submit':
      submitMock();
      return;
    case 'mock-review':
      reviewMock(Number(el.dataset.i));
      return;
    case 'mock-score':
      if (S.practice && S.practice.mock) { S.practice.mock.review = null; save(); render(); }
      return;
    case 'practice-cover':
      if (S.practice) { S.practice.peek = false; S.overlay = false; save(); render(); }
      return;
    default:
  }
  void el;
}

function onPanelClick(e) {
  const t = e.target;
  const btn = t.closest('[data-act]');
  if (btn) { act(btn.dataset.act, btn); return; }
  const dialEl = t.closest('[data-dial]');
  if (dialEl) { setDial(dialEl.dataset.dial); return; }
  const jackEl = t.closest('[data-jack]');
  if (jackEl) { setJack(jackEl.dataset.jack); return; }
  const step = t.closest('[data-demo-step]');
  if (step) { applyDemoStep(Number(step.dataset.demoStep)); return; }
  const ser = t.closest('[data-series]');
  if (ser) { S.series = ser.dataset.series; render(); return; }
  const pre = t.closest('[data-preset]');
  if (pre) {
    const c = findSel();
    commit(() => {
      Object.assign(c.params, PRESETS[pre.dataset.preset]);
      c.style = pre.dataset.preset === 'bench' ? undefined : 'battery';
      if (!c.style) delete c.style;
    });
    return;
  }
  const issue = t.closest('.issue[data-ids]');
  if (issue) { S.highlight = new Set(issue.dataset.ids.split(',').filter(Boolean)); render(); }
}

function setDial(id) {
  S.meter.dial = id;
  S.blowEvent = null;
  afterChange();
}
function setJack(id) {
  if (jackOf(profile, id).kind === 'common') { toast('The black lead stays in COM. Click another jack to move the red lead.'); return; }
  S.meter.red = id;
  S.blowEvent = null;
  afterChange();
}

function onPanelChange(e) {
  const t = e.target;
  const c = findSel();
  if (!c) return;
  if (t.matches('[data-jname]')) {
    const name = t.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    commit(() => { if (name) c.params.name = name; else delete c.params.name; });
    return;
  }
  if (t.matches('input.num')) {
    const raw = t.value.trim();
    const key = t.dataset.param;
    if (key === 'ilimit' && raw === '') { commit(() => { c.params.ilimit = null; }); return; }
    const v = parseEng(raw);
    const bad = v === null || (['R', 'ilimit', 'Vf', 'Irated', 'Imax', 'Vrmax', 'C', 'R0', 'alpha', 'GF'].includes(key) && !(v > 0)) || (key === 'r' && v < 0);
    if (bad) {
      t.classList.add('bad');
      t.setCustomValidity('Use a number like 4.7k, 220 or 1M');
      t.reportValidity();
      return;
    }
    commit(() => { c.params[key] = v; });
  } else if (t.matches('[data-pick]')) {
    if (t.value) commit(() => { c.params.R = Number(t.value); });
  } else if (t.matches('[data-param-select]')) {
    commit(() => { c.params[t.dataset.paramSelect] = Number(t.value); });
  } else if (t.matches('[data-led-color]')) {
    commit(() => { c.params.color = t.value; c.params.Vf = VF[t.value]; });
  } else if (t.matches('[data-pot-pos]')) {
    S.potSliding = false;
    c.params.pos = Number(t.value) / 100;
    afterChange();
  } else if (t.matches('[data-slide]')) {
    S.potSliding = false;
    c.params[t.dataset.slide] = Number(t.value);
    afterChange();
  } else if (t.matches('[data-load]')) {
    const on = t.checked;
    commit(() => {
      // one load per circuit: marking this one clears the mark everywhere else, inside blocks too
      const clear = (circ) => circ.components.forEach((x) => {
        if (x.params && x.params.load) delete x.params.load;
        if (x.type === 'reqblock' && x.inner) clear(x.inner);
      });
      clear(S.circuit);
      if (on) c.params.load = true;
    });
  }
}

let toastTimer = 0;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

/* ================================================================ boot */

async function boot() {
  initCalculator({ panel: $('calc'), toggle: $('calcBtn'), anchor: $('boardWrap') });
  try {
    profile = await (await fetch('/static/circuit/meters/fluke-87v.json')).json();
  } catch {
    $('status').textContent = "Couldn't load the meter profile. Check your connection and reload.";
    return;
  }
  let loaded = false;
  const hash = location.hash.match(/^#c=(.+)$/);
  if (hash) {
    loaded = loadState(await decodeShare(hash[1]));
    if (!loaded) toast("That share link didn't contain a circuit.");
    history.replaceState(null, '', location.pathname);
  }
  if (!loaded) loaded = loadState(store.get());
  const wantDemo = location.hash === '#demo';
  if (wantDemo) history.replaceState(null, '', location.pathname);
  // #ex=divider: open an example (the study guide's "Try it on the bench" links). Asks before replacing a circuit.
  const ex = location.hash.match(/^#ex=([\w-]+)$/);
  if (ex) {
    history.replaceState(null, '', location.pathname);
    const built = example(ex[1]);
    if (built.components.length && (!S.circuit.components.length || window.confirm('Replace the circuit on the board with the example?'))) {
      pushUndo();
      S.circuit = built;
      S.probes = { red: null, black: null };
      S.sel = null;
      save();
    }
  }
  checkTrips();          // an LED (or fuse) past its limit burns out as soon as the circuit appears

  for (const board of [$('board'), $('subBoard')]) {
    board.addEventListener('pointerdown', onBoardDown);
    board.addEventListener('pointermove', onBoardMove);
    board.addEventListener('pointerleave', () => { $('tip').hidden = true; S.hover = null; if (S.ghostAt) { S.ghostAt = null; render(); } });
    board.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
    new ResizeObserver(() => setViewBox()).observe(board);
  }
  $('swHead').addEventListener('click', onPanelClick);
  $('swSide').addEventListener('click', onPanelClick);
  $('swSide').addEventListener('input', (e) => { if (e.target.matches('[data-guess]')) S.drafts[S.path.join('/')] = e.target.value; });
  $('swSide').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-guess]')) { e.preventDefault(); act('req-check'); } });
  $('palette').addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
  for (const id of ['inspector', 'demoCard', 'meterCard', 'issues']) {
    $(id).addEventListener('click', onPanelClick);
    $(id).addEventListener('change', onPanelChange);
    $(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('input.num, [data-jname]')) e.target.blur();
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-dial], [data-jack]')) { e.preventDefault(); onPanelClick(e); }
    });
    $(id).addEventListener('input', (e) => {
      if (e.target.matches('input.num')) { e.target.classList.remove('bad'); e.target.setCustomValidity(''); }
      if (e.target.matches('[data-slide]')) {            // an RTD's temperature or a gauge's strain, live while sliding
        const c = findSel();
        if (!c || !['rtd', 'gauge'].includes(c.type)) return;
        if (!S.potSliding) { S.potSliding = true; pushUndo(); }
        c.params[e.target.dataset.slide] = Number(e.target.value);
        render();
      }
      if (e.target.matches('[data-pot-pos]')) {          // live while sliding: the board, meter and panels follow
        const c = findSel();
        if (!c || c.type !== 'pot') return;
        if (!S.potSliding) { S.potSliding = true; pushUndo(); }
        c.params.pos = Number(e.target.value) / 100;
        render();
      }
    });
  }
  $('meterCard').addEventListener('pointerdown', (e) => {
    const chip = e.target.closest('[data-probe-chip]');
    if (chip) { e.preventDefault(); startProbeDrag(chip.dataset.probeChip, e); }
  });
  $('meterCard').addEventListener('animationend', () => $('meterCard').classList.remove('blowing'));
  $('undoBtn').onclick = undo;
  $('redoBtn').onclick = redo;
  $('overlayBtn').onclick = () => {
    if (hiding() && !S.overlay) {
      if (S.practice.mock && !S.practice.mock.done) { toast('Values stay covered during the mock final.'); return; }
      S.practice.peek = true; toast('Values on: the answers show on the board.');
    }
    S.overlay = !S.overlay; save(); render();
  };
  $('practiceBtn').onclick = openPracticeChooser;
  const pc = $('practiceCard');
  pc.addEventListener('click', onPanelClick);
  pc.addEventListener('input', (e) => {
    if (e.target.matches('[data-gstep]') && S.practice && S.practice.guide) {
      const C = (S.practice.guide.cur ||= {});
      C.draft = e.target.value;
      if (C.state && C.state !== 'right' && C.state !== 'shown') { C.state = ''; e.target.closest('.pcell').className = 'pcell'; }
      return;
    }
    const k = e.target.dataset && e.target.dataset.pkey;
    if (!k || !S.practice) return;
    S.practice.entries[k] = e.target.value;
    if (S.practice.marks[k]) { delete S.practice.marks[k]; e.target.closest('.pcell').className = 'pcell'; e.target.removeAttribute('aria-invalid'); }
    save();
  });
  pc.addEventListener('focusin', (e) => {
    const k = e.target.dataset && e.target.dataset.pkey;
    if (!k || !S.practice || !S.practice.marks[k] || S.practice.marks[k].state === 'right' || S.practice.hintKey === k) return;
    S.practice.hintKey = k;
    renderPractice();
  });
  pc.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-gstep]')) {
      e.preventDefault();
      const C = S.practice && S.practice.guide && S.practice.guide.cur;
      act(C && (C.state === 'right' || C.state === 'shown') ? 'guide-next' : 'guide-check');
      return;
    }
    if (e.key !== 'Enter' || !e.target.matches('.pt-in')) return;
    e.preventDefault();
    const all = [...pc.querySelectorAll('.pt-in')];
    const next = all[all.indexOf(e.target) + 1];
    if (next) next.focus(); else act('practice-check');
  });
  $('practiceDlg').addEventListener('click', (e) => {
    const d = e.target.closest('[data-act-dlg]');
    if (d) {
      e.preventDefault();
      if (d.dataset.actDlg === 'mock') { const timed = $('mockTimed').checked; $('practiceDlg').close(); startMock(timed); }
      if (d.dataset.actDlg === 'weak-reset' && window.confirm('Clear your weak spots? This only resets the list.')) { S.weak = {}; save(); openPracticeChooser(); }
      return;
    }
    const b = e.target.closest('[data-practice-kind]');
    if (!b) return;
    e.preventDefault();
    if (b.dataset.weak) { $('practiceDlg').close(); startPractice(b.dataset.practiceKind, { load: b.dataset.load === '1', mode: 'guided' }); return; }
    if (b.dataset.practiceKind === 'bridge' && b.dataset.load === undefined) { $('practiceDlg').innerHTML = bridgeLoadQuestion(); return; }
    $('practiceDlg').close();
    startPractice(b.dataset.practiceKind, { load: b.dataset.load === '1' });
  });
  $('formulaBtn').onclick = () => { S.formulas = !S.formulas; save(); render(); };
  $('guessBtn').onclick = () => { S.guessFirst = !S.guessFirst; save(); render(); };
  $('wcBtn').onclick = () => { S.wireColors = !S.wireColors; save(); render(); };
  const tools = $('toolsCard');
  tools.addEventListener('click', onPanelClick);
  tools.addEventListener('input', (e) => { if (e.target.matches('.gin')) S.gdrafts[e.target.dataset.guessKey] = e.target.value; });
  tools.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.gin')) { e.preventDefault(); checkGuess(e.target.dataset.guessKey); }
  });
  tools.addEventListener('change', (e) => {
    if (e.target.matches('[data-bridge-unknown]')) { S.bridgeUnknown = e.target.value; render(); }
    if (e.target.matches('[data-th-terms]')) { S.thTerms = e.target.value; S.thStep = null; render(); }
    if (e.target.matches('[data-cc-r]')) {
      const v = parseEng(e.target.value);
      if (v === null || !(v > 0)) { e.target.classList.add('bad'); return; }
      S.cc.R = v;
      render();
    }
    if (e.target.matches('[data-cc-band]')) {
      S.cc.bands = S.cc.bands.map((c, i) => (i === Number(e.target.dataset.ccBand) ? e.target.value : c));
      render();
    }
    if (e.target.matches('[data-rc-t]')) {
      const v = parseEng(e.target.value);
      if (v === null || !(v >= 0)) { e.target.classList.add('bad'); return; }
      S.rcT = v;
      render();
    }
    if (e.target.matches('[data-led-calc]')) {
      const v = parseEng(e.target.value);
      if (v === null || !(v > 0)) { e.target.classList.add('bad'); return; }
      S.ledCalc[e.target.dataset.ledCalc] = v;
      render();
    }
  });
  $('shareBtn').onclick = share;
  $('clearBtn').onclick = clearBoard;
  $('fitBtn').onclick = fit;
  $('zoomIn').onclick = () => zoomAt(1.25);
  $('zoomOut').onclick = () => zoomAt(0.8);
  $('examples').onchange = (e) => {
    const v = e.target.value;
    e.target.value = '';
    if (!v) return;
    if (S.circuit.components.length && !window.confirm('Replace the circuit on the board?')) return;
    if (v === 'demo') { startDemo(); return; }
    S.demo = null;
    closeTo(0, { quiet: true });
    commit(() => { S.circuit = example(v); S.probes = { red: null, black: null }; S.sel = null; });
    fit();
    render();
  };
  window.addEventListener('keydown', onKey);
  setInterval(() => {
    const t = $('ptimer'), M = S.practice && S.practice.mock;
    if (t && M && !M.done) t.textContent = fmtTime(Date.now() - M.t0);
  }, 1000);

  if (wantDemo) { startDemo(); return; }
  render();
  fit();
  render();
}

boot();
