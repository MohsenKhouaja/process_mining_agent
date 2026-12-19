"""Stream an OCEL 2.0 JSON (inside a zip) and keep a deterministic 1-in-N sample of root objects
with every event linked to them and every object those events reference. Writes OCEL 2.0 JSON."""
import sys, zipfile, ijson, json, zlib, collections
src, root_type, n, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
zf = zipfile.ZipFile(src); name = zf.namelist()[0]
head = {}
f = zf.open(name)
head["objectTypes"] = list(ijson.items(zf.open(name), "objectTypes.item", use_float=True))
head["eventTypes"] = list(ijson.items(zf.open(name), "eventTypes.item", use_float=True))
otype = {}
for o in ijson.items(zf.open(name), "objects.item", use_float=True):
    otype[o["id"]] = o["type"]
keep_root = lambda oid: zlib.crc32(oid.encode()) % n == 0
kept, used_objs = [], set()
total = 0; no_root = collections.Counter(); kept_types = collections.Counter()
for e in ijson.items(zf.open(name), "events.item", use_float=True):
    total += 1
    rel = e.get("relationships") or []
    roots = [r["objectId"] for r in rel if otype.get(r["objectId"]) == root_type]
    if not roots: no_root[e["type"]] += 1; continue
    if any(keep_root(r) for r in roots):
        kept.append(e); kept_types[e["type"]] += 1
        used_objs.update(r["objectId"] for r in rel)
objs = [{"id": i, "type": otype[i]} for i in sorted(used_objs) if i in otype]
used_et = set(kept_types)
doc = {"objectTypes": head["objectTypes"],
       "eventTypes": [t for t in head["eventTypes"] if t["name"] in used_et],
       "objects": objs, "events": kept}
json.dump(doc, open(out, "w"), default=float)
print(json.dumps({"total_events": total, "kept_events": len(kept), "kept_objects": len(objs),
  "objects_by_type": collections.Counter(o["type"] for o in objs),
  "events_without_root_type": dict(no_root.most_common(10)),
  "activities_kept": len(used_et), "activities_total": len(head["eventTypes"])}, indent=1))
