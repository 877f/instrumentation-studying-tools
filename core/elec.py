"""Electrical answers for study-guide chapters about circuits (content/study/dc-circuits/).

Reading   core/grader's parser: 2500, 2.5e3, 2.5 x 10^3, 2.5k, 4.7 kohm, 4.7 kΩ, 556 uA, 3.3 mA.
          Prefix case matters only where it changes the meaning: m = milli, M = mega.
          Units are optional; a typed unit must be the right kind (mA for a voltage is wrong).
Accepted  within 1 % (the problem sets' tolerance), so a correctly rounded 3-figure answer always counts.
Shown     3 significant figures with an SI prefix, trailing zeros kept: 4.70 kΩ, 500 mA, 24.0 V.
"""
import math

from core.fmt import fmt_eng, fmt_sf
from core.grader import ASCII_PREFIX, close, parse
from core.units import ENG_PREFIX, PREFIX_CHARS, QUANTITIES

TOL = 0.01
NO_PREFIX = {"temperature"}     # 50.0 °C, never "50.0 m°C" style prefixes


def eng(x, unit, sig=3):
    """A value for problem text and worked steps: SI prefix, no trailing zeros (4.7 kΩ, 12 V, 2.55 mA)."""
    return fmt_eng(x, unit, sig) if x else f"0 {unit}"


def eng3(x, unit):
    """A final answer: exactly 3 significant figures with an SI prefix (4.70 kΩ, 24.0 V)."""
    return fmt_sf(x, unit) if x else f"0 {unit}"


def _res(status, message=None, read_as=None):
    return {"status": status, "message": message, "read_as": read_as}


class Elec:
    """One electrical answer: a value in base units (V, A, Ω, W, s, ...) and its quantity key in
    core/units.QUANTITIES. `slips`: [(wrong value, message)] for known mistakes.
    `signed`: the sign is part of the answer (a bridge output can be negative)."""

    kind = "elec"

    def __init__(self, value, quantity, slips=(), signed=False):
        self.value = float(value)
        if not math.isfinite(self.value):
            raise ValueError("answer must be finite")
        self.quantity = quantity
        q = QUANTITIES[quantity]
        self.unit = q.unit
        self.label = q.label
        self.slips = list(slips)
        self.signed = signed

    def shown(self):
        if self.quantity in NO_PREFIX:
            return fmt_sf(self.value, self.unit, prefix=False) if self.value else f"0 {self.unit}"
        return eng3(self.value, self.unit)

    def number(self):
        return self.shown()

    def unrounded(self):
        """The fuller value when the 3-figure answer rounds it noticeably."""
        if self.value == 0:
            return None
        full = fmt_eng(self.value, self.unit, 6)
        short = fmt_eng(self.value, self.unit, 3)
        return None if full == short else full

    def check(self, raw):
        p = parse(raw, self.quantity)
        if p.error:
            return _res("unparsed", p.error)
        unit = QUANTITIES[p.unit_q or self.quantity].unit
        read = eng(p.value, unit, 4)
        if p.unit_q is not None and p.unit_q != self.quantity:
            return _res("incorrect", f"Wrong kind of unit: {unit} is a {QUANTITIES[p.unit_q].label} unit, but this asks for "
                                     f"{self.label} in {QUANTITIES[self.quantity].unit_name}.", read)
        if self._ok(p.value):
            return _res("correct", None, read)
        for wrong, msg in self.slips:
            if close(p.value, wrong, TOL):
                return _res("incorrect", msg, read)
        return _res("incorrect", self._diagnose(p, raw), read)

    def _ok(self, v):
        if self.value == 0:
            return abs(v) < 1e-12
        return close(v, self.value, TOL)

    def _diagnose(self, p, raw):
        v, want = p.value, self.value
        q = QUANTITIES[self.quantity]
        if v == 0:
            return "Your answer is zero."
        if want != 0 and close(-v, want, TOL):
            return ("Right size, wrong sign. Check which end is + when you subtract." if self.signed
                    else "Right size, wrong sign: this answer should be positive.")
        if not self.signed and v < 0:
            return "This answer should be positive."
        if want == 0:
            return "Not right. Compare your steps with the worked steps."
        if p.prefix in ("m", "M"):
            other = "M" if p.prefix == "m" else "m"
            if close(v / PREFIX_CHARS[p.prefix] * PREFIX_CHARS[other], want, TOL):
                return (f'Prefix case slip: "m" is milli (10^-3) and "M" is mega (10^6). Your digits are right, '
                        f'but you wanted "{other}".')
        r = v / want
        if r > 0:
            k = round(math.log10(r))
            if k and close(r, 10.0 ** k, TOL):
                size = "too big" if k > 0 else "too small"
                msg = (f"Off by a power of 10: your answer is 10^{abs(k)} times {size}. The digits are right, "
                       "so check a prefix (k, m, µ) or a conversion.")
                if p.unit_q is None and p.prefix is None and -k in ENG_PREFIX:
                    pre = ENG_PREFIX[-k]
                    word = "ohm" if q.unit == "Ω" else q.unit
                    msg += f' If you meant {raw.strip()} {pre}{q.unit}, type the prefix too: "{raw.strip()} {ASCII_PREFIX.get(pre, pre)}{word}".'
                return msg
        if abs(abs(r) - 1) <= 0.05:
            return "Close, but outside the 1 % tolerance. Keep full digits until the last step, then round."
        return "Not within 1 % of the right answer. Compare your steps with the worked steps."
