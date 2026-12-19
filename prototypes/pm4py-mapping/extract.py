"""Extract automation-relevant pm4py outputs from the Order Management OCEL2 log.
Flattens on 'orders' for an order-to-cash story. Writes outputs.json."""
import json, pm4py, pandas as pd, numpy as np
from pathlib import Path

HERE = Path(__file__).resolve().parent
DB = str(HERE.parents[1] / "data" / "order_management.sqlite")
OUT = str(HERE / "outputs.json")
OTYPE = "items"

ocel = pm4py.read_ocel2_sqlite(DB)
ots = pm4py.ocel_get_object_types(ocel)

flat = pm4py.ocel_flattening(ocel, OTYPE)
CASE, ACT, TS = "case:concept:name", "concept:name", "time:timestamp"
flat[TS] = pd.to_datetime(flat[TS])
flat = flat.sort_values(TS)

g = flat.groupby(CASE)
seqs = g[ACT].apply(list)
n_cases = len(seqs)

# --- Variants ---
variants = seqs.apply(tuple)
vc = variants.value_counts()
total_variants = int(len(vc))
top_variant_cov = float(vc.iloc[0] / n_cases)
top_variants = [
    {"variant": " -> ".join(v), "n_activities": len(v), "count": int(c),
     "pct": round(c / n_cases * 100, 2)}
    for v, c in vc.head(8).items()
]

# --- Activity frequencies ---
act_freq = flat[ACT].value_counts()
activity_frequencies = [{"activity": a, "count": int(c)} for a, c in act_freq.items()]

# --- Start / end activities ---
starts = g[ACT].first().value_counts()
ends = g[ACT].last().value_counts()
start_activities = [{"activity": a, "count": int(c)} for a, c in starts.items()]
end_activities = [{"activity": a, "count": int(c)} for a, c in ends.items()]

# --- Throughput over time: cases started per month (by first event) ---
case_start = g[TS].min()
by_month = case_start.dt.to_period("M").value_counts().sort_index()
throughput = [{"period": str(p), "cases_started": int(c)} for p, c in by_month.items()]

# --- Case duration (max-min per case), hours & days ---
dur = (g[TS].max() - g[TS].min()).dt.total_seconds() / 3600.0  # hours
dur_days = dur / 24.0
quant = lambda q: float(np.quantile(dur_days, q))
duration = {
    "unit": "days",
    "mean": round(float(dur_days.mean()), 2),
    "p50": round(quant(0.50), 2),
    "p75": round(quant(0.75), 2),
    "p90": round(quant(0.90), 2),
    "p99": round(quant(0.99), 2),
    "max": round(float(dur_days.max()), 2),
    # histogram buckets (days) for the distribution chart
}
# duration histogram (capped buckets)
edges = [0, 5, 10, 15, 20, 25, 30, 40, 1e9]
labels = ["0-5", "5-10", "10-15", "15-20", "20-25", "25-30", "30-40", "40+"]
cats = pd.cut(dur_days, bins=edges, labels=labels, right=False)
hist = cats.value_counts().reindex(labels).fillna(0).astype(int)
duration_hist = [{"bucket": b + "d", "cases": int(c)} for b, c in hist.items()]

# --- Rework ---
rework_mask = seqs.apply(lambda s: len(s) != len(set(s)))
rework_pct = float(rework_mask.mean() * 100)
# top repeated activities: count extra occurrences beyond first, per case, summed
from collections import Counter
repeat_counter = Counter()
cases_with_repeat_of = Counter()
for s in seqs:
    c = Counter(s)
    for a, cnt in c.items():
        if cnt > 1:
            repeat_counter[a] += (cnt - 1)
            cases_with_repeat_of[a] += 1
top_repeated = [
    {"activity": a, "extra_occurrences": int(repeat_counter[a]),
     "cases_affected": int(cases_with_repeat_of[a])}
    for a, _ in repeat_counter.most_common(8)
]

# --- Deviation from happy path (top variant) ---
deviation_pct = float((n_cases - vc.iloc[0]) / n_cases * 100)
happy_path = " -> ".join(vc.index[0])

# --- Bottlenecks: avg waiting time per directly-follows transition ---
trans = {}
for s_df in [flat]:
    pass
# build per-case ordered (act, ts)
flat_sorted = flat.sort_values([CASE, TS])
prev_act = flat_sorted[ACT].shift(1)
prev_ts = flat_sorted[TS].shift(1)
prev_case = flat_sorted[CASE].shift(1)
same = flat_sorted[CASE] == prev_case
wait_hours = (flat_sorted[TS] - prev_ts).dt.total_seconds() / 3600.0
trans_df = pd.DataFrame({
    "src": prev_act[same].values,
    "dst": flat_sorted[ACT][same].values,
    "wait_h": wait_hours[same].values,
})
agg = trans_df.groupby(["src", "dst"])["wait_h"].agg(avg="mean", cnt="count").reset_index()
agg = agg.sort_values("avg", ascending=False)
bottlenecks = [
    {"transition": f"{r.src} -> {r.dst}", "src": r.src, "dst": r.dst,
     "avg_wait_days": round(r.avg / 24.0, 2), "n": int(r.cnt)}
    for r in agg.head(8).itertuples()
]

# --- Who cut: events per employee (via event-object relations) ---
rel = ocel.relations
emp_rel = rel[rel["ocel:type"] == "employees"]
emp_counts = emp_rel.groupby("ocel:oid")["ocel:eid"].nunique().sort_values(ascending=False)
resource_events = [{"employee": e, "events": int(c)} for e, c in emp_counts.head(12).items()]
# handovers by qualifier (role spread)
qual_counts = emp_rel["ocel:qualifier"].value_counts()
resource_roles = [{"role": q, "events": int(c)} for q, c in qual_counts.items()]

out = {
    "meta": {
        "dataset": "order_management.sqlite (OCEL 2.0, order-to-cash)",
        "flattened_object_type": OTYPE,
        "object_types": list(ots),
        "n_events_total": int(len(ocel.events)),
        "n_cases": int(n_cases),
        "n_events_flattened": int(len(flat)),
        "mean_events_per_case": round(float(seqs.apply(len).mean()), 2),
    },
    "stat_tiles": {
        "distinct_variants": total_variants,
        "deviation_pct": round(deviation_pct, 1),
        "rework_pct": round(rework_pct, 1),
        "mean_events_per_case": round(float(seqs.apply(len).mean()), 2),
        "n_cases": int(n_cases),
        "top_variant_coverage_pct": round(top_variant_cov * 100, 1),
    },
    "variants": {"total_distinct": total_variants,
                 "top_variant_coverage_pct": round(top_variant_cov * 100, 2),
                 "happy_path": happy_path, "top": top_variants},
    "activity_frequencies": activity_frequencies,
    "start_activities": start_activities,
    "end_activities": end_activities,
    "throughput": throughput,
    "duration": duration,
    "duration_hist": duration_hist,
    "rework": {"rework_pct": round(rework_pct, 2), "top_repeated": top_repeated},
    "deviation": {"deviation_pct": round(deviation_pct, 2),
                  "happy_path_pct": round(top_variant_cov * 100, 2),
                  "happy_path": happy_path},
    "bottlenecks": bottlenecks,
    "resources": {"events_per_employee": resource_events, "by_role": resource_roles},
}

with open(OUT, "w") as f:
    json.dump(out, f, indent=2)

print("WROTE", OUT)
print(json.dumps({k: (v if not isinstance(v, (list, dict)) else "...") for k, v in out["stat_tiles"].items()}, indent=2))
print("meta:", json.dumps(out["meta"], indent=2))
print("top bottleneck:", bottlenecks[0])
print("duration:", duration)
print("n start acts:", len(start_activities), "n end acts:", len(end_activities))
print("n employees total:", len(emp_counts))
