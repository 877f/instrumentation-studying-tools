"""DC Circuits & Components: every kind of problem, as a generator plus a solver.

Givens are plain numbers in base units (volts, amps, ohms) so the browser can send them back;
valid() range-checks every one. Answers are core.elec.Elec: shown to 3 significant figures with an
SI prefix, accepted within 1 %. Question text and hints never contain a formula (no =, ×, ÷, /, ^);
the worked steps, shown after Check, do.

Sections are numbered in the order the topics were added to the site:
  1  Basics: Ohm's law, power, series and parallel, voltage and current dividers
  2  Wheatstone bridge: the unknown resistor at balance, the output when unbalanced
"""
import math

from core.elec import Elec, eng, eng3
from core.fmt import fmt_num
from core.study import Solution, Type, keys

E12 = (1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2)
SUPPLIES = (5, 6, 9, 12, 15, 18, 24, 30, 48)
NICE_MA = (1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100)


# --------------------------------------------------------------- helpers

def resistor(rng, lo=100, hi=100e3):
    """A standard E12 value between lo and hi ohms."""
    choices = [m * 10 ** d for d in range(0, 7) for m in E12 if lo <= m * 10 ** d <= hi]
    return round(rng.choice(choices), 6)


def num(p, key, lo, hi):
    """A given from the browser: a real number (not a bool) in [lo, hi]. ValueError otherwise."""
    v = p[key]
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not (lo <= v <= hi):
        raise ValueError(key)
    return float(v)


def R(x):
    return eng(x, "Ω")


def V(x):
    return eng(x, "V")


def A(x):
    return eng(x, "A")


def W(x):
    return eng(x, "W")


def mid(x, unit):
    """An in-between value in the worked steps: 4 significant figures."""
    return eng(x, unit, 4)


def par(rs):
    return 1 / sum(1 / r for r in rs)


def names(n):
    return [f"R{i + 1}" for i in range(n)]


def listed(rs):
    """'R1 (1 kΩ), R2 (2.2 kΩ) and R3 (470 Ω)'"""
    parts = [f"{n} ({R(r)})" for n, r in zip(names(len(rs)), rs)]
    return ", ".join(parts[:-1]) + " and " + parts[-1]


# ====================================================================== 1. Basics

# --- Ohm's law: find I, R or V -----------------------------------------------

def ohm_gen(rng):
    find = rng.choice(("I", "R", "V"))
    if find == "I":
        return {"find": "I", "v": rng.choice(SUPPLIES), "r": resistor(rng, 100, 47e3)}
    if find == "R":
        return {"find": "R", "v": rng.choice(SUPPLIES), "i": rng.choice(NICE_MA) / 1000}
    # at most 50 mA × 1 kΩ = 50 V, a bench-sized answer
    return {"find": "V", "i": rng.choice([x for x in NICE_MA if x <= 50]) / 1000, "r": resistor(rng, 47, 1e3)}


def ohm_valid(p):
    f = p["find"]
    if f == "I":
        keys(p, "find", "v", "r")
        num(p, "v", 0.1, 1000), num(p, "r", 1, 1e7)
    elif f == "R":
        keys(p, "find", "v", "i")
        num(p, "v", 0.1, 1000), num(p, "i", 1e-6, 10)
    elif f == "V":
        keys(p, "find", "i", "r")
        num(p, "i", 1e-6, 10), num(p, "r", 1, 1e7)
    else:
        return False
    return True


def ohm_view(p):
    f = p["find"]
    if f == "I":
        return {"text": f"A {V(p['v'])} supply is connected across a {R(p['r'])} resistor. How much current flows?",
                "hint": "Ohm's law, solved for the current."}
    if f == "R":
        return {"text": f"A resistor has {V(p['v'])} across it and {A(p['i'])} flowing through it. What is its resistance?",
                "hint": "Ohm's law, solved for the resistance."}
    return {"text": f"{A(p['i'])} flows through a {R(p['r'])} resistor. What is the voltage across it?",
            "hint": "Ohm's law gives the voltage straight away."}


def ohm_solve(p):
    f = p["find"]
    if f == "I":
        i = p["v"] / p["r"]
        return Solution(Elec(i, "current", slips=[(p["r"] / p["v"], "That's R ÷ V. Current is voltage divided by resistance.")]),
                        ["Ohm's law for current: I = V ÷ R", f"I = {V(p['v'])} ÷ {R(p['r'])}", f"I = {eng3(i, 'A')}"])
    if f == "R":
        r = p["v"] / p["i"]
        return Solution(Elec(r, "resistance", slips=[(p["v"] * p["i"], "That's V × I, which is power. Resistance is V ÷ I.")]),
                        ["Ohm's law for resistance: R = V ÷ I", f"R = {V(p['v'])} ÷ {A(p['i'])}", f"R = {eng3(r, 'Ω')}"])
    v = p["i"] * p["r"]
    return Solution(Elec(v, "voltage"), ["Ohm's law: V = I × R", f"V = {A(p['i'])} × {R(p['r'])}", f"V = {eng3(v, 'V')}"])


# --- power from any two of V, I and R ------------------------------------------

def power_gen(rng):
    pair = rng.choice(("VI", "IR", "VR"))
    if pair == "VI":
        return {"pair": "VI", "v": rng.choice(SUPPLIES), "i": rng.choice(NICE_MA) / 1000}
    if pair == "IR":
        return {"pair": "IR", "i": rng.choice(NICE_MA) / 1000, "r": resistor(rng, 10, 2.2e3)}
    return {"pair": "VR", "v": rng.choice(SUPPLIES), "r": resistor(rng, 100, 22e3)}


def power_valid(p):
    pair = p["pair"]
    if pair not in ("VI", "IR", "VR"):
        return False
    keys(p, "pair", *pair.lower())
    if "v" in p:
        num(p, "v", 0.1, 1000)
    if "i" in p:
        num(p, "i", 1e-6, 10)
    if "r" in p:
        num(p, "r", 1, 1e7)
    return True


def power_view(p):
    pair = p["pair"]
    if pair == "VI":
        text = f"A resistor has {V(p['v'])} across it and {A(p['i'])} through it. How much power does it dissipate?"
    elif pair == "IR":
        text = f"{A(p['i'])} flows through a {R(p['r'])} resistor. How much power does it dissipate?"
    else:
        text = f"A {R(p['r'])} resistor has {V(p['v'])} across it. How much power does it dissipate?"
    return {"text": text, "hint": "Pick the power formula that uses exactly the two values you were given."}


def power_solve(p):
    pair = p["pair"]
    if pair == "VI":
        w = p["v"] * p["i"]
        steps = ["P = V × I", f"P = {V(p['v'])} × {A(p['i'])}"]
        slips = []
    elif pair == "IR":
        w = p["i"] ** 2 * p["r"]
        steps = ["With I and R: P = I² × R", f"P = ({A(p['i'])})² × {R(p['r'])}"]
        slips = [(p["i"] * p["r"], "That's I × R, which is the voltage. Power with I and R squares the current.")]
    else:
        w = p["v"] ** 2 / p["r"]
        steps = ["With V and R: P = V² ÷ R", f"P = ({V(p['v'])})² ÷ {R(p['r'])}"]
        slips = [(p["v"] / p["r"], "That's V ÷ R, which is the current. Power with V and R squares the voltage.")]
    return Solution(Elec(w, "power", slips=slips), steps + [f"P = {eng3(w, 'W')}"])


# --- series circuit: total resistance or current --------------------------------

def series_gen(rng):
    n = rng.choice((2, 3, 3, 4))
    return {"ask": rng.choice(("RT", "I")), "v": rng.choice(SUPPLIES), "rs": [resistor(rng, 100, 22e3) for _ in range(n)]}


def rs_ok(p, lo=2, hi=4):
    rs = p["rs"]
    if not (isinstance(rs, list) and lo <= len(rs) <= hi):
        raise ValueError("rs")
    for k in range(len(rs)):
        num({"r": rs[k]}, "r", 1, 1e7)
    return True


def series_valid(p):
    keys(p, "ask", "v", "rs")
    num(p, "v", 0.1, 1000)
    return p["ask"] in ("RT", "I") and rs_ok(p)


def series_view(p):
    what = "the total resistance" if p["ask"] == "RT" else "the current"
    text = f"{listed(p['rs'])} are in series across a {V(p['v'])} supply. Find {what}."
    hint = ("In series there's only one path, so the resistances simply add up." if p["ask"] == "RT"
            else "Find the total resistance first. Then Ohm's law with the supply voltage.")
    return {"text": text, "hint": hint}


def series_solve(p):
    rs = p["rs"]
    rt = sum(rs)
    steps = [f"In series: R_T = {' + '.join(names(len(rs)))}", f"R_T = {' + '.join(R(r) for r in rs)} = {mid(rt, 'Ω')}"]
    if p["ask"] == "RT":
        return Solution(Elec(rt, "resistance"), steps[:1] + [f"R_T = {' + '.join(R(r) for r in rs)}", f"R_T = {eng3(rt, 'Ω')}"])
    i = p["v"] / rt
    return Solution(Elec(i, "current", slips=[(p["v"] / rs[0], "That's the supply across R1 alone. In series, use the total resistance.")]),
                    steps + ["Ohm's law: I = V ÷ R_T", f"I = {V(p['v'])} ÷ {mid(rt, 'Ω')}", f"I = {eng3(i, 'A')}"],
                    ["The same current flows through every part in series."])


# --- parallel: total resistance ---------------------------------------------------

def parallel_gen(rng):
    n = rng.choice((2, 2, 3))
    return {"rs": [resistor(rng, 100, 47e3) for _ in range(n)]}


def parallel_valid(p):
    keys(p, "rs")
    return rs_ok(p, 2, 3)


def parallel_view(p):
    return {"text": f"{listed(p['rs'])} are connected in parallel. What is the total resistance?",
            "hint": "Add the reciprocals of the branch resistances, then flip the sum. "
                    "The answer is always less than the smallest branch."}


def parallel_solve(p):
    rs = p["rs"]
    rt = par(rs)
    ns = names(len(rs))
    if len(rs) == 2:
        a, b = rs
        steps = ["Two in parallel, product over sum: R_T = (R1 × R2) ÷ (R1 + R2)",
                 f"R_T = ({R(a)} × {R(b)}) ÷ ({R(a)} + {R(b)})", f"R_T = {eng3(rt, 'Ω')}"]
    else:
        steps = [f"In parallel: 1/R_T = {' + '.join('1/' + n for n in ns)}",
                 f"1/R_T = {' + '.join('1/' + R(r) for r in rs)} = {mid(1 / rt, 'S')}",
                 f"R_T = 1 ÷ {mid(1 / rt, 'S')}", f"R_T = {eng3(rt, 'Ω')}"]
    return Solution(Elec(rt, "resistance", slips=[(sum(rs), "That's the series total. Parallel resistance is smaller than any branch.")]),
                    steps, ["Check: the total is less than the smallest branch."])


# --- voltage divider (no load) ------------------------------------------------------

def vdiv_gen(rng):
    return {"vin": rng.choice(SUPPLIES), "r1": resistor(rng, 470, 47e3), "r2": resistor(rng, 470, 47e3)}


def vdiv_valid(p):
    keys(p, "vin", "r1", "r2")
    num(p, "vin", 0.1, 1000), num(p, "r1", 1, 1e7), num(p, "r2", 1, 1e7)
    return True


def vdiv_view(p):
    return {"text": f"A voltage divider has R1 ({R(p['r1'])}) on top and R2 ({R(p['r2'])}) on the bottom, across a "
                    f"{V(p['vin'])} supply. Nothing is connected to the output. What is the output voltage across R2?",
            "hint": "The output is the input times the bottom resistor's share of the total resistance."}


def vdiv_solve(p):
    vin, r1, r2 = p["vin"], p["r1"], p["r2"]
    vout = vin * r2 / (r1 + r2)
    return Solution(Elec(vout, "voltage", slips=[(vin * r1 / (r1 + r2), "That's the voltage across R1, the top resistor. "
                                                                         "The output is across R2.")]),
                    ["Voltage divider: V_out = V_in × R2 ÷ (R1 + R2)",
                     f"V_out = {V(vin)} × {R(r2)} ÷ ({R(r1)} + {R(r2)})",
                     f"V_out = {V(vin)} × {fmt_num(r2 / (r1 + r2), 4)}",
                     f"V_out = {eng3(vout, 'V')}"],
                    [f"Check: the drop across R1 is {eng3(vin - vout, 'V')}, and the two drops add up to {V(vin)}."])


# --- current divider ---------------------------------------------------------------

def idiv_gen(rng):
    return {"it": rng.choice(NICE_MA) / 1000, "r1": resistor(rng, 100, 22e3), "r2": resistor(rng, 100, 22e3)}


def idiv_valid(p):
    keys(p, "it", "r1", "r2")
    num(p, "it", 1e-6, 10), num(p, "r1", 1, 1e7), num(p, "r2", 1, 1e7)
    return True


def idiv_view(p):
    return {"text": f"A total current of {A(p['it'])} splits between R1 ({R(p['r1'])}) and R2 ({R(p['r2'])}) in parallel. "
                    "How much current flows through R1?",
            "hint": "Each branch's share uses the OTHER branch's resistance. The smaller resistor takes the bigger share."}


def idiv_solve(p):
    it, r1, r2 = p["it"], p["r1"], p["r2"]
    i1 = it * r2 / (r1 + r2)
    return Solution(Elec(i1, "current", slips=[(it * r1 / (r1 + r2), "That's the current in R2. For R1's share, multiply by "
                                                                       "the other resistor, R2.")]),
                    ["Current divider: I1 = I_T × R2 ÷ (R1 + R2)",
                     f"I1 = {A(it)} × {R(r2)} ÷ ({R(r1)} + {R(r2)})",
                     f"I1 = {eng3(i1, 'A')}"],
                    [f"Check: I2 = {eng3(it - i1, 'A')}, and I1 + I2 = {A(it)}."])


# ====================================================================== 2. Wheatstone bridge
# Left leg R1 (top) over R2, midpoint A; right leg R3 (top) over R4, midpoint B. Output = V_A − V_B.

ROLES = ("r1", "r2", "r3", "r4")
BALANCE = {"r1": ("r2", "r3", "r4"), "r2": ("r1", "r4", "r3"), "r3": ("r1", "r4", "r2"), "r4": ("r3", "r2", "r1")}


def legs_text(p, unknown=None):
    """'The left leg is R1 (1 kΩ) on top and R2 (2.2 kΩ) on the bottom; the right leg is R3 (…) on top and R4 (…) on the bottom.'"""
    def one(k):
        return f"{k.upper()} (unknown)" if k == unknown else f"{k.upper()} ({R(p[k])})"
    return (f"The left leg is {one('r1')} on top and {one('r2')} on the bottom; "
            f"the right leg is {one('r3')} on top and {one('r4')} on the bottom.")


def rx_gen(rng):
    find = rng.choice(ROLES)
    while True:                       # keep the unknown a believable resistor, 47 Ω to 100 kΩ
        p = {"find": find, **{k: resistor(rng, 100, 10e3) for k in ROLES if k != find}}
        if 47 <= rx_solve(p).answer.value <= 100e3:
            return p


def rx_valid(p):
    find = p["find"]
    if find not in ROLES:
        return False
    keys(p, "find", *[k for k in ROLES if k != find])
    for k in ROLES:
        if k != find:
            num(p, k, 1, 1e7)
    return True


def rx_view(p):
    return {"text": f"A Wheatstone bridge is balanced: the meter across its midpoints reads 0 V. {legs_text(p, p['find'])} "
                    f"What is {p['find'].upper()}?",
            "hint": "At balance both legs split the supply in the same ratio. Set the left leg's ratio equal to the right "
                    "leg's and solve for the unknown."}


def rx_solve(p):
    f = p["find"]
    a, b, c = BALANCE[f]
    x = p[a] * p[b] / p[c]
    F, A_, B_, C_ = f.upper(), a.upper(), b.upper(), c.upper()
    wrong = p[c] * p[b] / p[a] if a != c else None
    slips = [(wrong, "That's the ratio upside down. Write R1 ÷ R2 = R3 ÷ R4 first, then solve for the unknown.")] if wrong else []
    return Solution(Elec(x, "resistance", slips=slips),
                    ["Balance: R1 ÷ R2 = R3 ÷ R4",
                     f"Solve for {F}: {F} = {A_} × {B_} ÷ {C_}",
                     f"{F} = {R(p[a])} × {R(p[b])} ÷ {R(p[c])}",
                     f"{F} = {eng3(x, 'Ω')}"],
                    ["A balanced bridge doesn't depend on the supply voltage, so it isn't given."])


def bout_gen(rng):
    while True:
        p = {"vs": rng.choice((5, 10, 12, 15, 24)), **{k: resistor(rng, 470, 10e3) for k in ROLES}}
        left, right = p["r1"] / p["r2"], p["r3"] / p["r4"]
        if abs(left - right) > 0.05 * max(left, right) and abs(bout(p)) >= 0.01:
            return p


def bout(p):
    return p["vs"] * (p["r2"] / (p["r1"] + p["r2"]) - p["r4"] / (p["r3"] + p["r4"]))


def bout_valid(p):
    keys(p, "vs", *ROLES)
    num(p, "vs", 0.1, 1000)
    for k in ROLES:
        num(p, k, 1, 1e7)
    return abs(bout(p)) > 1e-9


def bout_view(p):
    return {"text": f"A Wheatstone bridge runs from a {V(p['vs'])} supply. {legs_text(p)} A voltmeter has its red lead on the "
                    "left midpoint and its black lead on the right midpoint. What does it read?",
            "hint": "Each leg is a voltage divider. Find each midpoint's voltage from the bottom rail, then subtract the "
                    "black lead's voltage from the red lead's."}


def bout_solve(p):
    vs, r1, r2, r3, r4 = p["vs"], p["r1"], p["r2"], p["r3"], p["r4"]
    va, vb = vs * r2 / (r1 + r2), vs * r4 / (r3 + r4)
    out = va - vb
    note = ("Negative means the right midpoint is the higher one: swap the leads and the meter reads "
            f"+{eng3(-out, 'V')}." if out < 0 else "Positive means the left midpoint is the higher one.")
    return Solution(Elec(out, "voltage", signed=True),
                    [f"Left midpoint: V_A = V_s × R2 ÷ (R1 + R2) = {V(vs)} × {R(r2)} ÷ ({R(r1)} + {R(r2)}) = {mid(va, 'V')}",
                     f"Right midpoint: V_B = V_s × R4 ÷ (R3 + R4) = {V(vs)} × {R(r4)} ÷ ({R(r3)} + {R(r4)}) = {mid(vb, 'V')}",
                     f"Reading: V_A − V_B = {mid(va, 'V')} − {mid(vb, 'V')}",
                     f"V_out = {eng3(out, 'V')}"],
                    [note])


TYPES = [
    Type("ohm", "1", "Ohm's law: find I, R or V", ohm_gen, ohm_valid, ohm_view, ohm_solve),
    Type("power", "1", "Power from two of V, I and R", power_gen, power_valid, power_view, power_solve),
    Type("series", "1", "Series circuit", series_gen, series_valid, series_view, series_solve),
    Type("parallel", "1", "Parallel resistance", parallel_gen, parallel_valid, parallel_view, parallel_solve),
    Type("vdiv", "1", "Voltage divider", vdiv_gen, vdiv_valid, vdiv_view, vdiv_solve),
    Type("idiv", "1", "Current divider", idiv_gen, idiv_valid, idiv_view, idiv_solve),
    Type("bridge_rx", "2", "Bridge: the unknown resistor at balance", rx_gen, rx_valid, rx_view, rx_solve),
    Type("bridge_out", "2", "Bridge: output voltage when unbalanced", bout_gen, bout_valid, bout_view, bout_solve),
]
