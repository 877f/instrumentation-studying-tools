/* Copy and paste one part (Ctrl+C, Ctrl+X, Ctrl+V on the bench).

   A copy is the whole part: its values, its rotation, and for a Req block everything inside it
   (and its checked Req, since the inside is the same). Wires aren't copied; the pasted part is
   dropped where you click and joins a wire under it like any new part.

   Names: resistors and Req blocks are unique across every level, so pasting renames the part and,
   for a block, every resistor and block inside it. A part keeps its own name when it's free (cut
   and paste gives R3 back as R3); otherwise it gets the next free number. Other parts (supplies,
   grounds, switches) only need a name unique on their own board. */

import { allIds } from './blocks.js';
import { registry } from '../components/registry.js';

const TREE_NAMED = new Set(['resistor', 'reqblock']);

/** A detached copy of part `id` on board `scope`, or { error: 'missing'|'port'|'junction' }. */
export function copyPart(scope, id) {
  const c = scope.components.find((x) => x.id === id);
  if (!c) return { error: 'missing' };
  if (c.port) return { error: 'port' };
  if (c.type === 'junction') return { error: 'junction' };
  const clip = JSON.parse(JSON.stringify(c));
  delete clip.params.load;            // one load per circuit: the copy is an ordinary resistor
  delete clip.expanded;               // a block's "show inside" bubble is a view setting
  return clip;
}

/** A name-picker: `own` if it's free and has the right prefix, otherwise prefix + the lowest free number. */
function namer(used) {
  return (prefix, own) => {
    let id = own;
    if (!id || used.has(id) || !new RegExp(`^${prefix}\\d+$`).test(id)) {
      let n = 1;
      while (used.has(`${prefix}${n}`)) n++;
      id = `${prefix}${n}`;
    }
    used.add(id);
    return id;
  };
}

/** Rename every resistor and block inside a block's inner board (at any depth), and the wire ends on them. */
function renameInside(inner, take) {
  const map = new Map();
  for (const c of inner.components) {
    if (!TREE_NAMED.has(c.type)) continue;
    const id = take(registry.get(c.type).prefix, c.id);
    map.set(c.id, id);
    c.id = id;
    if (c.type === 'reqblock' && c.inner) renameInside(c.inner, take);
  }
  for (const w of inner.wires) {
    for (const end of ['a', 'b']) {
      const [id, pin] = w[end].split('.');
      if (map.has(id)) w[end] = `${map.get(id)}.${pin}`;
    }
  }
}

/** Paste `clip` onto board `scope` (inside the whole circuit `root`) at `layout` ({ x, y, rot }). Returns the new id. */
export function pastePart(root, scope, clip, layout) {
  const c = JSON.parse(JSON.stringify(clip));
  const prefix = registry.get(c.type).prefix;
  if (TREE_NAMED.has(c.type)) {
    const take = namer(allIds(root));
    c.id = take(prefix, c.id);
    if (c.type === 'reqblock' && c.inner) renameInside(c.inner, take);
  } else {
    c.id = namer(new Set([...scope.components, ...scope.wires].map((x) => x.id)))(prefix, c.id);
  }
  c.layout = { ...(c.layout || {}), ...layout };
  scope.components.push(c);
  return c.id;
}
