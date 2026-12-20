"""Cost model (#7): synthetic labour from handling minutes x role rates, plus a real-money overlay.

labor/case  = sum over activities of occurrences/case x minutes/60 x rate[role]
annual vol  = cases / log days x 365
labor saved = labor/case(automated activities) x annual volume x (1 - exception rate)
cash        = sum of the money attribute over the *distinct owning objects* in scope (never average x count)
Labour and cash are separate tiles and are never added together.
"""
from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import Any

import yaml

from observe.analyses.catalog import RawBlock, SqlRunner, _noun
from observe.config import BACKEND_DIR, DatasetConfig
from observe.taxonomy import Taxonomy


@dataclass
class CostOutput:
    action: str
    blocks: list[RawBlock]
    digest: list[str]
    assumptions: dict[str, Any]
    assumptions_changed: bool = False
    what_if: dict[str, Any] | None = None   # the editable inputs behind an estimate (the UI's what-if card)


def load_defaults(dataset_id: str) -> dict[str, Any]:
    path = BACKEND_DIR / "cost_defaults" / f"{dataset_id}.yaml"
    if not path.exists():
        return {"currency": "currency units", "exception_rate": 0.15,
                "fallback": {"role": "Operations clerk", "minutes": 3}, "roles": {"Operations clerk": 40}, "activities": {}}
    return yaml.safe_load(path.read_text())


def _merge(defaults: dict[str, Any], overrides: dict[str, Any] | None) -> tuple[dict[str, Any], set[str]]:
    """Effective assumptions and the set of keys changed by the user."""
    eff = copy.deepcopy(defaults)
    changed: set[str] = set()
    ov = overrides or {}
    for role, rate in (ov.get("role_rates") or {}).items():
        eff["roles"][role] = float(rate)
        changed.add(f"rate:{role}")
    for act, m in (ov.get("handling_minutes") or {}).items():
        eff["activities"].setdefault(act, {"role": eff["fallback"]["role"]})["minutes"] = float(m)
        changed.add(f"min:{act}")
    for act, role in (ov.get("activity_roles") or {}).items():
        eff["activities"].setdefault(act, {"minutes": eff["fallback"]["minutes"]})["role"] = role
        eff["roles"].setdefault(role, eff["roles"].get(eff["fallback"]["role"], 40))
        changed.add(f"role:{act}")
    if ov.get("exception_rate") is not None:
        eff["exception_rate"] = float(ov["exception_rate"])
        changed.add("exception_rate")
    return eff, changed


def _fmt_rate(x: float) -> str:
    return str(int(x)) if float(x).is_integer() else f"{x:g}"


class CostEngine:
    def __init__(self, runner: SqlRunner, tax: Taxonomy, cfg: DatasetConfig):
        self.sql, self.tax, self.cfg = runner, tax, cfg
        self.defaults = load_defaults(cfg.id)

    def _minutes_role(self, eff: dict[str, Any], act: str) -> tuple[float, str]:
        a = eff["activities"].get(act)
        if a:
            return float(a.get("minutes", eff["fallback"]["minutes"])), a.get("role", eff["fallback"]["role"])
        return float(eff["fallback"]["minutes"]), eff["fallback"]["role"]

    def _rate(self, eff: dict[str, Any], role: str) -> float:
        return float(eff["roles"].get(role, eff["roles"].get(eff["fallback"]["role"], 40)))

    def _table(self, eff: dict[str, Any], changed: set[str], acts: list[str], days: int, n_cases: int, case_type: str) -> RawBlock:
        rows: list[list[str]] = []
        used_roles: list[str] = []
        for a in acts:
            m, role = self._minutes_role(eff, a)
            used_roles.append(role)
            rows.append([f"Handling per {a} (min)", _fmt_rate(m), "you" if f"min:{a}" in changed else "default"])
        for role in dict.fromkeys(used_roles or [eff["fallback"]["role"]]):
            rows.insert(0, [f"{role} hourly rate", _fmt_rate(self._rate(eff, role)), "you" if f"rate:{role}" in changed else "default"])
        rows.append(["Exception rate", f"{eff['exception_rate'] * 100:g}%", "you" if "exception_rate" in changed else "default"])
        rows.append(["Annualized from", f"{days} days of log, {n_cases:,} {_noun(case_type)}s", "log"])
        rows.append(["Currency", eff["currency"], "default"])
        return RawBlock(
            {"type": "table", "title": "Assumptions (swap in your own)",
             "columns": [{"key": "assumption", "label": "Assumption"}, {"key": "value", "label": "Value"}, {"key": "source", "label": "Source"}]},
            ["assumption", "value", "source"], ["VARCHAR"] * 3, rows, total=len(rows))

    async def run(self, action: str, object_type: str | None = None, automate_activities: list[str] | None = None,
                  assumptions: dict[str, Any] | None = None, role_rates: dict[str, float] | None = None,
                  handling_minutes: dict[str, float] | None = None, activity_roles: dict[str, str] | None = None,
                  exception_rate: float | None = None) -> CostOutput:
        prior = assumptions or {}
        if action == "set":
            merged = {
                "role_rates": {**(prior.get("role_rates") or {}), **(role_rates or {})},
                "handling_minutes": {**(prior.get("handling_minutes") or {}), **(handling_minutes or {})},
                "activity_roles": {**(prior.get("activity_roles") or {}), **(activity_roles or {})},
                "exception_rate": exception_rate if exception_rate is not None else prior.get("exception_rate"),
            }
            merged = {k: v for k, v in merged.items() if v not in (None, {})}
            prior = merged
        eff, changed = _merge(self.defaults, prior)
        t = object_type or self.tax.case_type_for("money")
        if t not in self.tax.case_types:
            raise ValueError(f"object_type '{t}' is not a case notion; choose one of {', '.join(self.tax.case_types)}")
        days = int(self.tax.raw["time_span"]["days"]) or 1
        n_cases = (await self.sql.execute(f"select count(distinct case_id) from case_events_{t} where not case_suspect")).rows[0][0]
        acts = automate_activities or []
        known = set(self.tax.activities)
        bad = [a for a in acts if a not in known]
        if bad:
            near = [n for n in self.tax.activities if any(b.lower() == n.lower() for b in bad)]
            raise ValueError(f"Unknown activit{'y' if len(bad) == 1 else 'ies'}: {', '.join(repr(b) for b in bad)}"
                             + (f"; did you mean {', '.join(repr(n) for n in near)}? (case-sensitive)" if near else "; see get_schema"))
        if action in ("get", "set"):
            tbl = self._table(eff, changed, list(eff["activities"])[:4], days, n_cases, t)
            note = "Assumptions updated." if action == "set" else "Current assumptions."
            return CostOutput(action, [tbl], [note + " " + "; ".join(f"{r[0]} = {r[1]} ({r[2]})" for r in tbl.rows)],
                              prior, assumptions_changed=(action == "set"))
        if action != "estimate":
            raise ValueError("action must be get, set or estimate")
        if not acts:
            raise ValueError("estimate needs automate_activities (names from get_schema)")
        in_list = ", ".join("'" + a.replace("'", "''") + "'" for a in acts)
        occ = await self.sql.execute(
            f"select activity, count(*) as occurrences, count(distinct case_id) as cases from case_events_{t} "
            f"where not case_suspect and activity in ({in_list}) group by 1")
        occ_by = {r[0]: (r[1], r[2]) for r in occ.rows}
        affected = (await self.sql.execute(
            f"select count(distinct case_id) from case_events_{t} where not case_suspect and activity in ({in_list})")).rows[0][0]
        saving_total = 0.0
        for a in acts:
            m, role = self._minutes_role(eff, a)
            saving_total += occ_by.get(a, (0, 0))[0] * m / 60 * self._rate(eff, role)
        per_case = saving_total / n_cases if n_cases else 0.0
        annual_cases = n_cases / days * 365
        labor_year = per_case * annual_cases * (1 - eff["exception_rate"])
        # real-money overlay: distinct owning objects touched by the affected cases' events
        cash_rows: list[tuple[str, float, int, str]] = []
        for m in self.cfg.money:
            owners = (f"select distinct eo.object_id from case_events_{t} ce join event_objects eo on eo.event_id = ce.event_id "
                      f"where not ce.case_suspect and eo.object_type = '{m.object_type}' and ce.case_id in "
                      f"(select case_id from case_events_{t} where activity in ({in_list}))")
            r = await self.sql.execute(
                f"select coalesce(sum(c.{m.attribute}), 0), count(*) from {m.object_type}_current c where c.object_id in ({owners})")
            if r.rows and r.rows[0][1]:
                cash_rows.append((f"{m.object_type}.{m.attribute}", float(r.rows[0][0]), int(r.rows[0][1]), m.grain))
        cols = ["cases_affected", "labor_saving_year"]
        row: list[Any] = [affected, round(labor_year, 2)]
        types = ["BIGINT", "DOUBLE"]
        tiles = [{"valueKey": "cases_affected", "label": f"{_noun(t).capitalize()}s affected", "format": "integer", "line": "count"},
                 {"valueKey": "labor_saving_year", "label": "Labor saved / year (est.)", "format": "currency0", "line": "labor"}]
        if cash_rows:
            name, amount, n_owners, grain = cash_rows[0]
            cols.append("cash_at_stake")
            row.append(round(amount, 2))
            types.append("DOUBLE")
            tiles.append({"valueKey": "cash_at_stake", "label": f"Value in scope ({name}, {n_owners:,} distinct objects)", "format": "currency0", "line": "cash"})
        stat = RawBlock(
            {"type": "stat", "title": f"Automating: {', '.join(acts)}"[:80],
             "caption": f"Labor and cash are separate levers, never added. Currency: {eff['currency']}. Labor = occurrences x minutes x rate, annualised, less exceptions.",
             "tiles": tiles}, cols, types, [row], total=1)
        tbl = self._table(eff, changed, acts, days, n_cases, t)
        digest = [
            f"{affected:,} of {n_cases:,} {_noun(t)}s include {', '.join(acts)} "
            f"({sum(v[0] for v in occ_by.values()):,} occurrences). "
            f"Labor saving ≈ {labor_year:,.0f} {eff['currency']}/year after a {eff['exception_rate']*100:g}% exception rate "
            f"(= {saving_total:,.0f} over the {days}-day log, annualised). "
            + ("Cash in scope: " + "; ".join(f"{amt:,.0f} summed over {n:,} distinct {nm} ({g})" for nm, amt, n, g in cash_rows) + ". This is money involved (say \"money involved, not money lost\"), not a saving."
               if cash_rows else "No money attribute in this dataset; do not invent a currency figure."),
            "Assumptions: " + "; ".join(f"{r[0]} = {r[1]} ({r[2]})" for r in tbl.rows),
        ]
        roles = list(dict.fromkeys(self._minutes_role(eff, a)[1] for a in acts))
        what_if = {
            "objectType": t, "automateActivities": acts, "exceptionRate": float(eff["exception_rate"]), "currency": eff["currency"],
            "activities": [{"name": a, "minutes": self._minutes_role(eff, a)[0], "role": self._minutes_role(eff, a)[1]} for a in acts],
            "roles": [{"role": r, "rate": self._rate(eff, r)} for r in roles],
            "userSet": sorted(changed),
        }
        return CostOutput("estimate", [stat, tbl], digest, prior, what_if=what_if)
