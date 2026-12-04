/* LED series resistor: R = (V_s − V_f) ÷ I_f, then the next standard value up, the current that gives,
   and a power rating with 2× headroom (a common rule, so the resistor runs cool). */

export const E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
export const RATINGS = [0.125, 0.25, 0.5, 1, 2, 5];

/** The smallest E12 value at or above R (1 Ω to 10 MΩ). */
export function nextStandard(R) {
  for (let d = 1; d <= 1e7; d *= 10) {
    for (const m of E12) {
      const v = Math.round(m * d * 1e6) / 1e6;
      if (v >= R * (1 - 1e-9)) return v;
    }
  }
  return null;
}

/** Vs and Vf in volts, If in amps. */
export function ledResistor(Vs, Vf, If) {
  if (!(Vs > 0) || !(Vf > 0) || !(If > 0)) return { error: 'Type a supply voltage, a forward voltage and a current above 0.' };
  if (Vs <= Vf) return { error: `The supply has to be above the LED's forward voltage (${Vf} V), or it never lights.` };
  const drop = Vs - Vf;
  const R = drop / If;
  const Rstd = nextStandard(R);
  const Istd = drop / Rstd;
  const P = Istd * Istd * Rstd;
  return { drop, R, P0: drop * If, Rstd, Istd, P, rating: RATINGS.find((w) => w >= 2 * P) ?? null };
}

/** The resistor wired straight in series with an LED (the only other part on its anode or cathode node), or null. */
export function seriesResistorOf(net, ledId) {
  const L = net.comps.find((c) => c.id === ledId);
  if (!L) return null;
  for (const pin of ['a', 'k']) {
    const node = L.pins[pin];
    const here = net.comps.filter((c) => c.id !== ledId && !c.hidden && !c.def.isJunction && c.def.pins.some((p) => c.pins[p] === node));
    if (here.length === 1 && here[0].type === 'resistor') return here[0].id;
  }
  return null;
}
