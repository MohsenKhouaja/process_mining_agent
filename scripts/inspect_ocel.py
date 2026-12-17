"""Inspect an OCEL 2.0 SQLite file using only the stdlib. Usage: python inspect_ocel.py <path>"""
import sqlite3, sys, json

db = sys.argv[1]
con = sqlite3.connect(db)
cur = con.cursor()

def q(sql, args=()):
    return cur.execute(sql, args).fetchall()

tables = [r[0] for r in q("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
print("=" * 70)
print("FILE:", db)
print("TABLES (%d):" % len(tables))
for t in tables:
    try:
        n = q(f'SELECT COUNT(*) FROM "{t}"')[0][0]
    except Exception as e:
        n = f"err:{e}"
    print(f"  {t:40s} rows={n}")

def cols(t):
    return [(r[1], r[2]) for r in q(f'PRAGMA table_info("{t}")')]

# Object/event type maps (OCEL2 standard)
for mapt in ("object_map_type", "event_map_type"):
    if mapt in tables:
        print("\n%s:" % mapt)
        for r in q(f'SELECT * FROM "{mapt}"'):
            print("   ", r)

# Show columns + a sample row for each per-type table (to spot resource/price attrs)
print("\n--- PER-TYPE TABLE COLUMNS + SAMPLE (attributes live here) ---")
for t in tables:
    if t.startswith("object_") or t.startswith("event_"):
        if t in ("object_map_type", "event_map_type", "event_object", "object_object"):
            continue
        c = cols(t)
        print(f"\n[{t}] columns: {[name for name,_ in c]}")
        sample = q(f'SELECT * FROM "{t}" LIMIT 1')
        if sample:
            print("   sample:", dict(zip([name for name,_ in c], sample[0])))

# Relations
for rel, a, b in (("event_object", "ocel_event_id", "ocel_object_id"),
                  ("object_object", "ocel_source_id", "ocel_target_id")):
    if rel in tables:
        n = q(f'SELECT COUNT(*) FROM "{rel}"')[0][0]
        print(f"\n{rel}: {n} relations", "<-- O2O relations present!" if rel=="object_object" and n>0 else ("<-- NO O2O relations" if rel=="object_object" else ""))
        quals = q(f'SELECT DISTINCT ocel_qualifier FROM "{rel}"') if any(cc[0]=="ocel_qualifier" for cc in cols(rel)) else []
        if quals:
            print("   qualifiers:", [x[0] for x in quals][:20])

con.close()
