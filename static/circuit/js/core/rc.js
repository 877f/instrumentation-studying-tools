/* RC charging and discharging, for any capacitor on the board.

   The capacitor sees the rest of the circuit as its Thevenin equivalent (js/core/thevenin.js at its two
   pins): V_th is the voltage it charges toward and R_th the resistance it charges through. So
   τ = R_th × C, and from empty:
       charging     v_C(t) = V_th × (1 − e^(−t ÷ τ))
       discharging  v_C(t) = V_0 × e^(−t ÷ τ)        (supply switched off, through the same R_th)
   After 1 τ it's at 63.2 %, after 5 τ at 99.3 %: "full". The bench solves DC steady state, so the board
   always shows the end of the charge; the graph shows the way there. */

import { thevenin } from './thevenin.js';
import { buildNetlist } from './netlist.js';
import { registry as defaultRegistry } from '../components/registry.js';

export const charging = (t, V, tau) => V * (1 - Math.exp(-t / tau));
export const discharging = (t, V0, tau) => V0 * Math.exp(-t / tau);

/** id: the capacitor (defaults to the first one). */
export function analyzeRC(circuit, id = null, opts = {}) {
  const registry = opts.registry || defaultRegistry;
  const net = buildNetlist(circuit, registry);
  const caps = net.comps.filter((c) => c.type === 'capacitor' && !c.hidden);
  const cap = caps.find((c) => c.id === id) || caps[0];
  if (!cap) return null;
  const C = cap.params.C;
  const base = { id: cap.id, C };
  const th = thevenin(circuit, `${cap.id}.a`, `${cap.id}.b`, { registry, load: cap.id });
  if (th.error) return { ...base, error: th.error };
  if (!Number.isFinite(th.Rth)) return { ...base, error: 'Nothing can charge it: there’s no resistor path to it from a source.' };
  if (th.Rth < 1e-6) {
    return { ...base, error: 'It’s straight across a source with nothing to slow it down (no resistance), so it charges instantly: τ = 0. '
      + 'Put a resistor in series to see a charging curve.' };
  }
  const tau = th.Rth * C;
  return { ...base, R: th.Rth, V: th.Vth, tau,
    marks: [1, 2, 3, 4, 5].map((n) => ({ n, t: n * tau, pct: 100 * (1 - Math.exp(-n)), v: charging(n * tau, th.Vth, tau) })) };
}
