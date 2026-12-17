"""Confirm pm4py loads an OCEL2 sqlite and measure 'messiness'. Usage: python messiness.py <path> <flatten_object_type>"""
import sys, pm4py, pandas as pd

path, otype = sys.argv[1], sys.argv[2]
print("=" * 60)
print("LOAD:", path)
ocel = pm4py.read_ocel2_sqlite(path)
ots = pm4py.ocel_get_object_types(ocel)
print("pm4py loaded OK. object types:", ots)
print("events:", len(ocel.events), " objects:", len(ocel.objects), " relations:", len(ocel.relations))

print(f"\nFlattening on '{otype}' ...")
flat = pm4py.ocel_flattening(ocel, otype)  # DataFrame
case_col = "case:concept:name"
flat = flat.sort_values("time:timestamp")
seqs = flat.groupby(case_col)["concept:name"].apply(list)
n = len(seqs)
variants = seqs.apply(tuple)
vc = variants.value_counts()
top = vc.iloc[0]
rework = seqs.apply(lambda s: len(s) != len(set(s))).mean()
avg_len = seqs.apply(len).mean()

print(f"\n--- MESSINESS ({otype}: {n} cases) ---")
print(f"distinct variants         : {len(vc)}")
print(f"top variant covers        : {top}/{n} = {top/n:.0%}")
print(f"cases NOT in top variant  : {(n-top)/n:.0%}   <-- the 'left the documented path' share")
print(f"cases with rework (repeat): {rework:.0%}")
print(f"avg events per case       : {avg_len:.1f}")
print("\ntop 5 variants:")
for v, cnt in vc.head(5).items():
    print(f"  {cnt:5d}  {' -> '.join(v)[:120]}")
