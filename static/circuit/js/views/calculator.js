/* The bench calculator: a floating panel behind the top bar's Calculator button, hidden until opened.
   While it's open, number-pad keys go to it (Num Lock on or off) unless you're typing in a box somewhere else;
   once it has focus (click it, or use the number pad) the rest of the keyboard works too.
   The logic is core/calc.js; this file only draws it and routes keys. */

import { initialCalc, press, formatNumber } from '../core/calc.js';

const POS_KEY = 'circuit-bench:calc-pos';

/* [key, label, class, title]. The bottom five rows are laid out like a number pad. */
const PAD = [
  ['²', 'x²', 'fn', 'Square (Q)'], ['√', '√', 'fn', 'Square root (@)'], ['⁻¹', '1/x', 'fn', 'Reciprocal (R)'],
  ['E', 'EE', 'fn', 'Exponent (E): 4.7 EE 3 is 4,700'],
  ['(', '(', 'fn', '('], [')', ')', 'fn', ')'], ['Ans', 'Ans', 'fn', 'The last answer (A)'], ['back', '⌫', 'fn', 'Backspace'],
  ['clear', 'C', 'clr', 'Clear (Esc)'], ['÷', '÷', 'op', 'Divide (/)'], ['×', '×', 'op', 'Multiply (*)'], ['−', '−', 'op', 'Subtract (-)'],
  ['7'], ['8'], ['9'], ['+', '+', 'op tall', 'Add (+)'],
  ['4'], ['5'], ['6'],
  ['1'], ['2'], ['3'], ['=', '=', 'eq tall', 'Equals (Enter)'],
  ['0', '0', 'wide'], ['.', '.', '', 'Decimal point'],
];

/* Number-pad keys by physical key, so they type numbers even with Num Lock off. */
const NUMPAD = {
  Numpad0: '0', Numpad1: '1', Numpad2: '2', Numpad3: '3', Numpad4: '4', Numpad5: '5', Numpad6: '6', Numpad7: '7', Numpad8: '8', Numpad9: '9',
  NumpadDecimal: '.', NumpadComma: '.', NumpadAdd: '+', NumpadSubtract: '−', NumpadMultiply: '×', NumpadDivide: '÷',
  NumpadEnter: '=', NumpadEqual: '=', NumpadBackspace: 'back', NumpadClear: 'clear', NumpadParenLeft: '(', NumpadParenRight: ')',
};

/* The rest of the keyboard, once the calculator has focus. */
const KEYS = {
  '.': '.', ',': '.', '+': '+', '-': '−', '−': '−', '*': '×', x: '×', X: '×', '×': '×', '/': '÷', '÷': '÷', '^': '^', '(': '(', ')': ')',
  '=': '=', Enter: '=', Backspace: 'back', Escape: 'clear', Delete: 'clear', e: 'E', E: 'E', q: '²', Q: '²', r: '⁻¹', R: '⁻¹',
  '@': '√', a: 'Ans', A: 'Ans',
};

/* Where a number-pad key means typing in that box, not the calculator. */
const TYPING = 'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, '
  + '[contenteditable]:not([contenteditable="false"])';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function modalOpen() {
  try { return !!document.querySelector(':modal'); } catch { return !!document.querySelector('dialog[open]'); }
}

/**
 * panel: the empty <section> to build in. toggle: the top-bar button. anchor: the element to open beside (the board).
 */
export function initCalculator({ panel, toggle, anchor }) {
  let state = initialCalc();
  panel.innerHTML = `
    <header class="calc-head" title="Drag to move">
      <h2>Calculator</h2>
      <button class="close" type="button" data-calc-close aria-label="Close the calculator" title="Close">×</button>
    </header>
    <div class="calc-lcd">
      <div class="calc-top"></div>
      <div class="calc-main"></div>
    </div>
    <span class="calc-sr" aria-live="polite"></span>
    <div class="calc-pad">${PAD.map(([key, label = key, cls = 'num', title = '']) =>
      `<button type="button" tabindex="-1" class="${cls}" data-key="${esc(key)}"${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`).join('')}</div>`;
  const top = panel.querySelector('.calc-top');
  const main = panel.querySelector('.calc-main');
  const sr = panel.querySelector('.calc-sr');
  const head = panel.querySelector('.calc-head');

  function render() {
    let t = '', m, err = false;
    if (state.error) { t = state.error; m = state.expr; err = true; }
    else if (state.fresh) { t = `${state.last.expr} =`; m = formatNumber(state.last.value); }
    else { t = state.ans !== 0 ? `Ans = ${formatNumber(state.ans)}` : ''; m = state.expr || '0'; }
    top.textContent = t;
    top.classList.toggle('err', err);
    main.textContent = m;
    main.classList.toggle('typing', !state.fresh && !err);
    main.classList.toggle('long', m.length > 12);
    main.classList.toggle('longer', m.length > 20);
  }

  function apply(key) {
    const before = state;
    state = press(state, key);
    if (state.error && state.error !== before.error) sr.textContent = state.error;
    else if (state.fresh && state !== before && !before.fresh) sr.textContent = `equals ${formatNumber(state.last.value)}`;
    render();
  }

  function flash(key) {
    const b = panel.querySelector(`.calc-pad [data-key="${CSS.escape(key)}"]`);
    if (!b) return;
    b.classList.add('down');
    setTimeout(() => b.classList.remove('down'), 110);
  }

  /* ---- position: beside the board's top-right corner at first, then wherever it was dragged */
  function place(x, y) {
    const w = panel.offsetWidth, h = panel.offsetHeight;
    x = Math.min(Math.max(4, x), Math.max(4, innerWidth - w - 4));
    y = Math.min(Math.max(4, y), Math.max(4, innerHeight - h - 4));
    panel.style.left = `${Math.round(x)}px`;
    panel.style.top = `${Math.round(y)}px`;
  }
  function savePos() {
    const r = panel.getBoundingClientRect();
    try { localStorage.setItem(POS_KEY, JSON.stringify({ x: r.left, y: r.top })); } catch { /* private mode */ }
  }
  function startPos() {
    try {
      const p = JSON.parse(localStorage.getItem(POS_KEY));
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return place(p.x, p.y);
    } catch { /* fall through */ }
    const r = anchor.getBoundingClientRect();
    place(r.right - panel.offsetWidth - 12, r.top + 12);
  }

  function open() {
    panel.hidden = false;
    toggle.setAttribute('aria-pressed', 'true');
    startPos();
    render();
    panel.focus({ preventScroll: true });
  }
  function close() {
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    toggle.setAttribute('aria-pressed', 'false');
    if (hadFocus) toggle.focus({ preventScroll: true });
  }

  toggle.addEventListener('click', () => (panel.hidden ? open() : close()));
  panel.querySelector('[data-calc-close]').addEventListener('click', close);

  // Clicking a key keeps the focus on the panel, so the keyboard keeps working.
  panel.addEventListener('mousedown', (e) => { if (e.target.closest('.calc-pad button')) e.preventDefault(); });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('.calc-pad button');
    if (!b) return;
    apply(b.dataset.key);
    if (document.activeElement !== panel) panel.focus({ preventScroll: true });
  });

  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    panel.focus({ preventScroll: true });
    const r = panel.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture(e.pointerId);
    const move = (ev) => place(ev.clientX - dx, ev.clientY - dy);
    const up = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', up);
      head.removeEventListener('pointercancel', up);
      savePos();
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
    head.addEventListener('pointercancel', up);
  });
  addEventListener('resize', () => {
    if (panel.hidden) return;
    const r = panel.getBoundingClientRect();
    place(r.left, r.top);
  });

  // Capture phase, so the bench's own shortcuts (Delete, R, W, Esc) don't fire while you're using the calculator.
  addEventListener('keydown', (e) => {
    if (panel.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const inside = panel.contains(e.target);
    let key = NUMPAD[e.code] || (e.code === 'NumLock' && e.key === 'Clear' ? 'clear' : null);   // a Mac keypad's Clear
    if (!inside) {
      if (!key || (e.target.closest && e.target.closest(TYPING)) || modalOpen()) return;
    } else if (!key) {
      key = /^[0-9]$/.test(e.key) ? e.key : KEYS[e.key] || null;
    }
    if (!key) {
      if (inside && e.key !== 'Tab') {
        e.stopPropagation();
        if (e.key === ' ') e.preventDefault();
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    apply(key);
    flash(key);
    if (!inside) panel.focus({ preventScroll: true });
  }, true);

  render();
  return { open, close, get state() { return state; } };
}
