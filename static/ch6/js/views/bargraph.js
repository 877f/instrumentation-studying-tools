/* The Chapter 6 progress instrument: an LED bar graph, like a panel-mount level indicator. A digital readout and a
   long bar for the last mock final, then one short bar per subchapter (from the most recent mock that had it).
   Segments sit in fixed zones by position: red below 60 %, amber 60–79 %, green 80 % and up. Lit segments run up
   to the value; the rest stay dark, as on a real bargraph. Pure HTML strings; styles in ch6.css. */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const ZONE_AMBER = 60, ZONE_GREEN = 80;
export const zoneOf = (pct) => (pct < ZONE_AMBER ? 'r' : pct < ZONE_GREEN ? 'a' : 'g');

/** Overall (last mock) and per-subchapter percentages from the saved history (newest first). null = no data. */
export function progressFrom(history, topicIds) {
  const h = Array.isArray(history) ? history : [];
  const byTopic = {};
  for (const id of topicIds) {
    const e = h.find((x) => x.byTopic && x.byTopic[id] && x.byTopic[id].total);
    byTopic[id] = e ? Math.round((100 * e.byTopic[id].right) / e.byTopic[id].total) : null;
  }
  return { overall: h.length ? h[0].pct : null, mocks: h.length, byTopic };
}

/** "078" / "100" / "---": a three-digit readout like a panel meter's. */
export const readout = (pct) => (pct === null || pct === undefined ? '---' : String(Math.round(pct)).padStart(3, '0'));

/** The bar itself: n segments, lit up to pct (null: all dark). Each segment carries its zone and its order (--k). */
export function barHTML(pct, n, cls = '') {
  const lit = pct === null || pct === undefined ? 0 : Math.round((Math.max(0, Math.min(100, pct)) * n) / 100);
  let s = '';
  for (let k = 0; k < n; k++) {
    const mid = ((k + 0.5) * 100) / n;
    s += `<i class="z-${zoneOf(mid)}${k < lit ? ' on' : ''}" style="--k:${k}"></i>`;
  }
  return `<span class="c6-bar ${cls}" aria-hidden="true">${s}</span>`;
}

/**
 * The whole instrument. topics: [{ id, title }] in display order. history: saved mock results, newest first.
 * opts.compact: a smaller version (fewer segments) for narrow places.
 */
export function panelHTML(history, topics, { compact = false } = {}) {
  const p = progressFrom(history, topics.map((t) => t.id));
  const z = p.overall === null ? 'off' : zoneOf(p.overall);
  const label = p.overall === null ? 'No mock final yet' : `Last mock final: ${p.overall}%`;
  return `<div class="c6-inst${compact ? ' compact' : ''}">
    <div class="c6-inst-head">
      <span class="c6-inst-tag">LAST MOCK</span>
      <span class="c6-read z-${z}" role="meter" aria-valuemin="0" aria-valuemax="100"${p.overall === null ? '' : ` aria-valuenow="${p.overall}"`}
        aria-label="${esc(label)}">${readout(p.overall)}<small>%</small></span>
    </div>
    ${barHTML(p.overall, compact ? 30 : 40, 'main')}
    <div class="c6-scale" aria-hidden="true"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
    <ul class="c6-rows">${topics.map((t) => {
      const v = p.byTopic[t.id];
      return `<li role="meter" aria-valuemin="0" aria-valuemax="100"${v === null ? '' : ` aria-valuenow="${v}"`}
        aria-label="${esc(`${t.id} ${t.title}: ${v === null ? 'no mock data yet' : `${v}% in the last mock that had it`}`)}">
        <span class="c6-row-id">${esc(t.id)}</span>${barHTML(v, compact ? 16 : 20, 'mini')}<span class="c6-row-v z-${v === null ? 'off' : zoneOf(v)}">${v === null ? '--' : `${v}%`}</span></li>`;
    }).join('')}</ul>
    <div class="c6-inst-foot"><span>CH 6</span><span class="c6-led ${p.mocks ? 'on' : ''}" aria-hidden="true"></span><span>${p.mocks ? `${p.mocks} MOCK${p.mocks === 1 ? '' : 'S'}` : 'NO DATA'}</span></div>
  </div>`;
}
