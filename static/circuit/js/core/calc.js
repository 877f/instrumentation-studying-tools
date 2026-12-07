/* The bench calculator's logic: what each key does to the entry line, and evaluating it.
   No DOM here, so it runs under Node (tests/circuit/calc.test.mjs).

   The entry line is an expression in display characters: − × ÷ for minus, times and divide, ² and ⁻¹ after a
   value, √( before one, E inside a number (4.7E3 = 4700), and Ans for the last answer. Order of operations
   applies, missing ) are closed at the end, and a number or ( right after a value multiplies: 2(3) = 6. */

export const MAX_LEN = 80;

const BINARY = new Set(['+', '−', '×', '÷', '^']);
const POSTFIX = ['²', '⁻¹'];

/** A fresh calculator: nothing typed, Ans = 0. */
export const initialCalc = () => ({ expr: '', ans: 0, last: null, fresh: false, error: null });

/** What the last thing typed was, to decide what a key may do next. */
function tail(expr) {
  if (!expr) return 'start';
  if (expr.endsWith('Ans') || expr.endsWith('²') || expr.endsWith('⁻¹') || expr.endsWith(')')) return 'value';
  const c = expr[expr.length - 1];
  if (/[0-9.]/.test(c)) return 'number';
  if (c === 'E') return 'exp';
  if ((c === '−' || c === '+') && expr[expr.length - 2] === 'E') return 'exp-sign';
  if (BINARY.has(c)) return 'op';
  return 'open';   // ( or √(
}

/** The number being typed at the end of expr ('' if there isn't one), e.g. '4.7E−3'. */
function trailingNumber(expr) {
  const m = expr.match(/(?:\d*\.?\d*E[−+]?\d*|\d*\.?\d*)$/);
  return m ? m[0] : '';
}

/** Remove the last key's worth of text. */
function backspace(expr) {
  for (const t of ['Ans', '√(', '⁻¹']) if (expr.endsWith(t)) return expr.slice(0, -t.length);
  return expr.slice(0, -1);
}

/**
 * Apply one key. key: '0'–'9', '.', '+', '−', '×', '÷', '^', '(', ')', '²', '⁻¹', '√', 'E', 'Ans', '=', 'back', 'clear'.
 * Returns a new state; the old one is left alone.
 */
export function press(state, key) {
  const s = { ...state, error: null };
  if (key === 'clear') return { ...s, expr: '', fresh: false, last: null };
  if (key === 'back') {
    if (s.fresh) return { ...s, fresh: false };
    return { ...s, expr: backspace(s.expr) };
  }
  if (key === '=') {
    if (s.fresh || !s.expr) return s;
    const r = evaluate(s.expr, s.ans);
    if (r.error) return { ...s, error: r.error };
    return { ...s, ans: r.value, last: { expr: r.expr, value: r.value }, expr: '', fresh: true };
  }

  // After an answer: a number starts over, an operator carries on from Ans.
  let expr = s.expr;
  if (s.fresh) {
    expr = '';
    if (BINARY.has(key) || POSTFIX.includes(key)) expr = 'Ans';
    else if (key === ')') return s;
  } else if (!expr && ((BINARY.has(key) && key !== '−') || POSTFIX.includes(key))) {
    expr = 'Ans';
  }
  const next = { ...s, fresh: false };
  const at = tail(expr);
  let add = key;

  if (/^[0-9]$/.test(key)) {
    // fine anywhere: after a value it multiplies
  } else if (key === '.') {
    const num = trailingNumber(expr);
    if (num.includes('.') || num.includes('E')) return { ...next, expr };
    if (!/\d$/.test(expr)) add = '0.';
  } else if (key === 'E') {
    if (trailingNumber(expr).includes('E')) return { ...next, expr };
    if (expr.endsWith('.')) expr = expr.slice(0, -1);
  } else if (BINARY.has(key)) {
    if (at === 'exp' && (key === '−' || key === '+')) {
      // the exponent's sign: 4.7E−3
    } else if (at === 'exp' || at === 'exp-sign') {
      return { ...next, expr };
    } else if (at === 'op' || at === 'start' || at === 'open') {
      if (key === '−' && !expr.endsWith('−')) {
        // a minus sign: 5×−2, (−3), −4
      } else if (at === 'op') {
        expr = expr.replace(/[+−×÷^]+$/, '');   // change your mind about the operator
        if (!expr) return { ...next, expr };
      } else {
        return { ...next, expr };
      }
    }
  } else if (POSTFIX.includes(key)) {
    if (at !== 'number' && at !== 'value') return { ...next, expr };
    if (expr.endsWith('.')) expr = expr.slice(0, -1);
  } else if (key === '√') {
    add = '√(';
  } else if (key === ')') {
    const open = (expr.match(/\(/g) || []).length - (expr.match(/\)/g) || []).length;
    if (open <= 0 || (at !== 'number' && at !== 'value')) return { ...next, expr };
  } else if (key !== '(' && key !== 'Ans') {
    return s;
  }
  if (at === 'exp' || at === 'exp-sign') {
    // only digits (and the sign, above) may follow E
    if (!/^[0-9]$/.test(key) && !(at === 'exp' && (key === '−' || key === '+'))) return { ...next, expr };
  }
  if ((expr + add).length > MAX_LEN) return { ...next, expr };
  return { ...next, expr: expr + add };
}

/* ---------------------------------------------------------------- evaluating */

class CalcError extends Error {}

function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    const num = rest.match(/^(?:(\d+\.?\d*|\.\d+)(E[−+-]?\d*)?|E[−+-]?\d*)/);
    if (num && num[0]) {
      const text = num[0];
      const [mant, exp] = text.split('E');
      if (exp !== undefined && !/\d/.test(exp)) throw new CalcError('Finish the number after E.');
      const value = Number((mant || '1') + (exp !== undefined ? 'e' + exp.replace('−', '-') : ''));
      out.push({ t: 'num', value });
      i += text.length;
      continue;
    }
    if (rest.startsWith('Ans')) { out.push({ t: 'ans' }); i += 3; continue; }
    if (rest.startsWith('⁻¹')) { out.push({ t: 'inv' }); i += 2; continue; }
    const c = src[i];
    const sym = { '+': '+', '−': '-', '-': '-', '×': '*', '*': '*', '÷': '/', '/': '/', '^': '^', '(': '(', ')': ')', '²': 'sq', '√': 'sqrt' }[c];
    if (!sym) throw new CalcError(`The calculator can't read "${c}".`);
    out.push({ t: sym });
    i += 1;
  }
  return out;
}

/** Evaluate an entry line. Returns { value, expr } (expr with any missing ) added) or { error } in words. */
export function evaluate(src, ans = 0) {
  const opens = (src.match(/\(/g) || []).length - (src.match(/\)/g) || []).length;
  const expr = src + ')'.repeat(Math.max(0, opens));
  let toks, pos = 0;
  const peek = () => toks[pos] && toks[pos].t;
  const take = (t) => (peek() === t ? toks[pos++] : null);

  const finite = (v) => {
    if (Number.isNaN(v)) throw new CalcError("That doesn't have a real-number answer.");
    if (!Number.isFinite(v)) throw new CalcError("That's too big for the calculator.");
    return v;
  };
  const divide = (a, b) => {
    if (b === 0) throw new CalcError("Can't divide by zero.");
    return finite(a / b);
  };

  function sum() {
    let v = product();
    for (;;) {
      if (take('+')) v = finite(v + product());
      else if (take('-')) v = finite(v - product());
      else return v;
    }
  }
  function product() {
    let v = signed();
    for (;;) {
      if (take('*')) v = finite(v * signed());
      else if (take('/')) v = divide(v, signed());
      else if (['num', 'ans', '(', 'sqrt'].includes(peek())) v = finite(v * signed());   // 2(3), 2Ans, 3√(4)
      else return v;
    }
  }
  function signed() {
    if (take('-')) return -signed();
    if (take('+')) return signed();
    return power();
  }
  function power() {
    const base = postfix();
    if (!take('^')) return base;
    const exp = signed();   // right to left: 2^3^2 = 2^9, and 2^−1 works
    if (base === 0 && exp < 0) throw new CalcError("Can't divide by zero.");
    return finite(base ** exp);
  }
  function postfix() {
    let v = primary();
    for (;;) {
      if (take('sq')) v = finite(v * v);
      else if (take('inv')) v = divide(1, v);
      else return v;
    }
  }
  function primary() {
    const tok = toks[pos++];
    if (!tok) throw new CalcError('Finish the expression first.');
    if (tok.t === 'num') return tok.value;
    if (tok.t === 'ans') return ans;
    if (tok.t === '(') {
      if (peek() === ')') throw new CalcError('Finish the expression first.');   // ( closed for you at the end
      const v = sum();
      if (!take(')')) throw new CalcError('Finish the expression first.');
      return v;
    }
    if (tok.t === 'sqrt') {
      const v = primary();   // √(9)² is (√9)²
      if (v < 0) throw new CalcError("Can't take the square root of a negative number.");
      return Math.sqrt(v);
    }
    if (tok.t === ')') throw new CalcError('There is a ) with no ( before it.');
    throw new CalcError('Finish the expression first.');
  }

  try {
    toks = tokenize(expr);
    if (!toks.length) throw new CalcError('Type something first.');
    const value = sum();
    if (pos < toks.length) {
      throw new CalcError(peek() === ')' ? 'There is a ) with no ( before it.' : "The calculator can't read that.");
    }
    return { value: finite(value) === 0 ? 0 : value, expr };
  } catch (e) {
    if (e instanceof CalcError) return { error: e.message };
    throw e;
  }
}

/* ---------------------------------------------------------------- showing numbers */

/**
 * A result the way a calculator shows it: 10 significant figures, commas in the whole part,
 * and E notation below 0.001 or from 10 billion up (5.56E−4). Minus is −.
 */
export function formatNumber(v) {
  if (!Number.isFinite(v)) return 'Error';
  if (v === 0) return '0';
  const a = Math.abs(v);
  let s;
  if (a < 1e-3 || a >= 1e10) {
    const [m, e] = v.toExponential(9).split('e');
    s = `${trimZeros(m)}E${Number(e)}`;
  } else {
    const [whole, frac] = String(Number(v.toPrecision(10))).split('.');
    s = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac : '');
  }
  return s.replace(/-/g, '−');
}

function trimZeros(s) {
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}
