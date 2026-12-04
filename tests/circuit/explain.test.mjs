/* "Show formulas": the formula under a meter reading, checked against hand calculations. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { builder } from './helpers.mjs';
import { measure, initialMeter } from '../../static/circuit/js/meter/meter-model.js';
import { readingFormula } from '../../static/circuit/js/core/explain.js';

const profile = JSON.parse(readFileSync(new URL('../../static/circuit/meters/fluke-87v.json', import.meta.url), 'utf8'));
const meter = (dial, red, probes) => ({ ...initialMeter(), dial, red, probes: { red: probes[0], black: probes[1] } });
const explain = (b, dial, red, probes, opts) => {
  const mt = meter(dial, red, probes);
  return readingFormula(b.circuit, measure(b.circuit, profile, mt), mt.probes, opts);
};

// 12 V, R1 = 1 kΩ on top, R2 = 2 kΩ below: I = 4 mA, V(R2) = 8 V, V(R1) = 4 V (hand calculation).
function divider() {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'mid', 1000);
  b.R('mid', 'gnd', 2000);
  return b;
}

test('volts across R2: V = I × R with the divider numbers', () => {
  const f = explain(divider(), 'dcv', 'VOhm', ['R2.a', 'R2.b']);
  assert.equal(f.id, 'ohm');
  assert.match(f.title, /R2/);
  // with the 10 MΩ input: still 4.00 mA × 2.00 kΩ = 8.00 V to 3 figures
  assert.match(f.text, /= 4\.00 mA × 2\.00 kΩ/);
  assert.match(f.text, /= 8\.00 V/);
  assert.match(f.text, /P = V × I = 8\.00 V × 4\.00 mA = 32\.0 mW/);
  const colors = f.lines.flat().filter((x) => typeof x !== 'string').map((x) => `${x.q}:${x.t}`);
  assert.ok(colors.includes('i:4.00 mA') && colors.includes('r:2.00 kΩ') && colors.includes('v:8.00 V'));
});

test('reversed leads: the note explains the minus sign', () => {
  const f = explain(divider(), 'dcv', 'VOhm', ['R2.b', 'R2.a']);
  assert.match(f.text, /= 8\.00 V/);
  assert.match(f.text, /minus sign/);
});

test('volts across the supply: terminal voltage with its internal resistance', () => {
  const b = builder();
  b.V('top', 'gnd', 9, { r: 1.5 });
  b.R('top', 'gnd', 88.5);              // I = 9 / 90 = 100 mA, V = 9 − 0.1 × 1.5 = 8.85 V
  const f = explain(b, 'dcv', 'VOhm', ['V1.p', 'V1.n']);
  // the meter sees R1 too, so the "across" part it picks is R1 (same two nodes): 100 mA × 88.5 Ω
  assert.match(f.text, /= 100 mA × 88\.5 Ω/);
  assert.match(f.text, /= 8\.85 V/);
});

test('volts across a supply alone: V_set − I × r', () => {
  const b = builder();
  b.V('top', 'gnd', 9, { r: 1.5 });
  b.R('top', 'x', 40);
  b.R('x', 'gnd', 48.5);                // I = 9 / 90 = 100 mA; no single resistor spans the supply
  const f = explain(b, 'dcv', 'VOhm', ['V1.p', 'V1.n']);
  assert.match(f.title, /V1/);
  assert.match(f.text, /= 9\.00 V − 100 mA × 1\.50 Ω/);
  assert.match(f.text, /= 8\.85 V/);
});

test('volts between two nodes that span more than one part', () => {
  const b = builder();
  b.V('top', 'gnd', 12);
  b.R('top', 'a', 1000);
  b.R('a', 'c', 1000);
  b.R('c', 'gnd', 1000);                // node a = 8 V, node c = 4 V
  const f = explain(b, 'dcv', 'VOhm', ['R1.a', 'R3.a']);
  assert.equal(f.id, null);
  assert.match(f.text, /= 12\.0 V − 4\.00 V = 8\.00 V/);
});

test('current through a cut wire: I = V(R) ÷ R for the resistor in series', () => {
  const b = divider();
  const w = b.wire('mid', 'x');
  b.circuit.wires.find((x) => x.a === 'R2.a' || x.b === 'R2.a').b = 'x';
  b.circuit.wires.find((x) => x.id === w).cut = true;
  const f = explain(b, 'dca', 'mAuA', [`${w}.a`, `${w}.b`]);
  assert.equal(f.id, 'ohm');
  // 12 / (3000 + 1.8 shunt) = 3.998 mA. R1 is in series too (it shares the cut wire's node) and drops 3.998 V.
  assert.match(f.text, /I = V\(R1\) ÷ R1\n {2}= 4\.00 V ÷ 1\.00 kΩ = 4\.00 mA/);
});

test('ohms on an isolated resistor: R = V ÷ I of the test source', () => {
  const b = builder();
  b.R('a', 'b', 4700);
  const f = explain(b, 'ohm', 'VOhm', ['R1.a', 'R1.b']);
  assert.match(f.text, /= 4\.70 kΩ$/);
});

test('no formula for mistakes, open probes or locked parts', () => {
  assert.equal(explain(divider(), 'dcv', 'mAuA', ['R2.a', 'R2.b']), null, 'lead in a current jack');
  assert.equal(explain(divider(), 'ohm', 'VOhm', ['R2.a', 'R2.b']), null, 'ohms on a live circuit');
  assert.equal(readingFormula(divider().circuit, null, {}), null);
  const f = explain(divider(), 'dcv', 'VOhm', ['R2.a', 'R2.b'], { locked: (id) => id === 'R2' });
  assert.equal(f.id, null, 'a locked part never reveals its current; only the two-point form is offered');
});
