/* Jumper: a short wire you add on purpose, 0 Ω. Like a closed switch, its two pins become one node.

   The classic mistake is a jumper across a part: both of the part's ends become the same point, so it
   carries no current and drops 0 V, as if it weren't there. The solver flags that ("jumpered out"),
   only for jumpers, so a plain wire drawn the same way keeps today's behaviour. */

export default {
  type: 'jumper',
  label: 'Jumper',
  prefix: 'JP',
  pins: ['a', 'b'],
  defaults: {},
  validate: () => [],
  shorts: () => [['a', 'b']],
  paths: () => [],
  stamp() {},
};
