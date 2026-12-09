/* The topic list for Chapter 6 Final Prep. Toggle a topic with `on`: an "off" topic stays in the topic picker
   (marked off by default) but is left out of "All mixed" and isn't ticked for a mock final unless you tick it.
   `weight` is how often the mock final picks it. 6-7 (maximum power transfer) is left out on purpose. */

import * as identify from './gen/identify.js';
import * as seriesparallel from './gen/seriesparallel.js';
import * as voltmeter from './gen/voltmeter.js';
import * as bleeder from './gen/bleeder.js';
import * as bridge from './gen/bridge.js';
import * as superposition from './gen/superposition.js';
import * as thevenin from './gen/thevenin.js';
import { verify } from './verify.js';
import { newSeed } from './num.js';

export const TOPICS = [
  { id: '6-1', title: 'Identifying series-parallel relationships', blurb: 'Tick what’s in series and what’s in parallel, then find R_T.', on: true, weight: 1, gen: identify },
  { id: '6-2', title: 'Series-parallel analysis', blurb: 'R_T, I_T, drops and branch currents, and the missing resistor.', on: true, weight: 2, gen: seriesparallel },
  { id: '6-3', title: 'Loaded voltage dividers', blurb: 'Output with and without the load, bleeder and load currents. One or two taps.', on: true, weight: 2, gen: bleeder },
  { id: '6-4', title: 'Voltmeter loading', blurb: 'A 10 MΩ DMM or an analog meter in Ω/V across a divider: the true voltage and the reading.', on: false, weight: 1, gen: voltmeter },
  { id: '6-5', title: 'Wheatstone bridge', blurb: 'Balanced: find the unknown arm. Unbalanced: V_A, V_B and the output.', on: true, weight: 1, gen: bridge },
  { id: '6-6', title: 'Thevenin’s theorem', blurb: 'V_TH, R_TH, then the load. Includes an unbalanced bridge.', on: true, weight: 2, gen: thevenin },
  { id: '6-8', title: 'Superposition', blurb: 'Two sources: each resistor’s current, direction and voltage.', on: true, weight: 2, gen: superposition },
];

export const topicById = (id) => TOPICS.find((t) => t.id === id);
export const topicTitle = (id) => `${id} ${topicById(id)?.title ?? ''}`.trim();

/**
 * A problem for a topic, checked against the solver before it's used. A problem the solver disagrees with is
 * never shown (the tests make sure this doesn't happen; this is the safety net).
 */
export function makeProblem(topicId, seed = newSeed()) {
  const topic = topicById(topicId);
  if (!topic) throw new Error(`No topic ${topicId}`);
  for (let k = 0; k < 25; k++) {
    const p = topic.gen.make((seed + k) >>> 0);
    const bad = verify(p);
    if (!bad.length) return p;
    if (typeof console !== 'undefined') console.error(`Chapter 6: ${topicId} seed ${seed + k} failed its check`, bad);
  }
  throw new Error(`Couldn’t make a checked ${topicId} problem.`);
}
