"""Stream an OCEL 2.0 JSON (inside a zip) and keep a deterministic 1-in-N sample of cases, with *all* events of
those cases and every object those events reference. Writes OCEL 2.0 JSON.

Two ways to say which events belong to a case:
  trim_bpi.py <zip> <root_object_type> <N> <out>             events linked directly to an object of that type (BPIC19)
  trim_bpi.py <zip> attr:<event_attribute> <N> <out>         the event attribute names the case (BPIC17: `case`)
BPIC17 needs the second form: Offer and Workflow events link only to their own objects, but every
event carries the application it belongs to in its `case` attribute, so no event is dropped.
Runs in two streaming passes (events, then objects); memory stays small even for the 2.4 GB BPIC17 file."""
import collections
import json
import sys
import zipfile
import zlib

import ijson

src, root, n, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
zf = zipfile.ZipFile(src)
name = zf.namelist()[0]
by_attr = root.startswith("attr:")
attr_name = root[5:] if by_attr else None


def keep_key(k: str) -> bool:
    return zlib.crc32(k.encode()) % n == 0


head = {
    "objectTypes": list(ijson.items(zf.open(name), "objectTypes.item", use_float=True)),
    "eventTypes": list(ijson.items(zf.open(name), "eventTypes.item", use_float=True)),
}
otype = {}
if not by_attr:  # need the object -> type map to find each event's root object
    for o in ijson.items(zf.open(name), "objects.item", use_float=True):
        otype[o["id"]] = o["type"]

kept, used_objs = [], set()
first_case = {}  # activity -> first case (key) seen with it, used to cover rare activities
total = 0
no_root = collections.Counter()
kept_types = collections.Counter()
for e in ijson.items(zf.open(name), "events.item", use_float=True):
    total += 1
    if by_attr:
        vals = [a["value"] for a in e.get("attributes") or [] if a["name"] == attr_name]
        key = str(vals[0]) if vals else None
        ok = key is not None and keep_key(key)
        if key is not None:
            first_case.setdefault(e["type"], key)
        if key is None:
            no_root[e["type"]] += 1
    else:
        rel = e.get("relationships") or []
        roots = [r["objectId"] for r in rel if otype.get(r["objectId"]) == root]
        if not roots:
            no_root[e["type"]] += 1
        ok = any(keep_key(r) for r in roots)
    if ok:
        kept.append(e)
        kept_types[e["type"]] += 1
        used_objs.update(r["objectId"] for r in e.get("relationships") or [])
extra = set()
if by_attr:  # make sure every activity appears: add the whole first case that contains each missing one
    extra = {c for a, c in first_case.items() if a not in kept_types}
    if extra:
        for e in ijson.items(zf.open(name), "events.item", use_float=True):
            vals = [a["value"] for a in e.get("attributes") or [] if a["name"] == attr_name]
            if vals and str(vals[0]) in extra:
                kept.append(e)
                kept_types[e["type"]] += 1
                used_objs.update(r["objectId"] for r in e.get("relationships") or [])
if by_attr:
    objs = [o for o in ijson.items(zf.open(name), "objects.item", use_float=True) if o["id"] in used_objs]
else:
    objs = [{"id": i, "type": otype[i]} for i in sorted(used_objs) if i in otype]
doc = {
    "objectTypes": head["objectTypes"],
    "eventTypes": [t for t in head["eventTypes"] if t["name"] in kept_types],
    "objects": objs,
    "events": kept,
}
json.dump(doc, open(out, "w"), default=float)
print(json.dumps({
    "total_events": total, "kept_events": len(kept), "kept_objects": len(objs),
    "objects_by_type": collections.Counter(o["type"] for o in objs),
    "events_without_case": dict(no_root.most_common(10)),
    "extra_cases_added": sorted(extra), "activities_kept": len(set(kept_types)), "activities_total": len(head["eventTypes"]),
}, indent=1))
