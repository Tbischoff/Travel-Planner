#!/usr/bin/env python3
"""Read-only review of offline map inventory. No network or deletion code."""
import argparse
import csv
import json
from datetime import datetime, timezone, timedelta
from pathlib import Path
import math

def rows(path, fields):
    with open(path, encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not set(fields).issubset(reader.fieldnames or []):
            raise ValueError(f"{path}: missing columns {set(fields)-set(reader.fieldnames or [])}")
        return list(reader)

def timestamp(value):
    try:
        dt = datetime.fromisoformat((value or "").replace("Z", "+00:00"))
        return dt if dt.tzinfo else None
    except ValueError:
        return None

def coverage(row):
    try:
        a,b,c,d,z = (float(row[k]) for k in ("min_lon","min_lat","max_lon","max_lat","max_zoom"))
        if all(map(math.isfinite,(a,b,c,d,z))) and -180<=a<c<=180 and -90<=b<d<=90 and z.is_integer() and 1<=z<=18:
            return (a,b,c,d,z)
    except (ValueError,TypeError,KeyError):
        pass
    return None

def covers(a,b):
    return bool(a and b and a[0]<=b[0] and a[1]<=b[1] and a[2]>=b[2] and a[3]>=b[3] and a[4]>=b[4])

def plan(jobs, objects, protected, now):
    files = {o["name"]:o for o in objects}
    if len(files)!=len(objects):
        raise ValueError("Duplicate object names in inventory")
    if len({j["id"] for j in jobs})!=len(jobs):
        raise ValueError("Duplicate job IDs in inventory")
    refs = {name:[] for name in files}
    valid = []
    missing = []
    stale = []
    expected = set()
    for j in jobs:
        path = j.get("map_url") or ""
        expected_path = f'{j["trip_id"]}/{j["id"]}.pmtiles'
        expected.add(expected_path)
        if path in refs:
            refs[path].append(j)
        if j["status"]=="ready":
            if path not in files:
                missing.append(j["id"])
            elif coverage(j) and path.startswith(j["trip_id"]+"/") and int(files[path]["size_bytes"])>0:
                valid.append(j)
        if j["status"] in ("queued","processing"):
            dt = timestamp(j.get("started_at") if j["status"]=="processing" and j.get("started_at") else j.get("created_at"))
            if dt and now-dt>=timedelta(hours=1):
                stale.append(j["id"])
    # Maximal coverage per trip; equal coverage: newest then ID. Never
    # recommend dropping a file on the strength of another review candidate.
    def key(j):
        return (timestamp(j.get("completed_at")) or timestamp(j.get("created_at")) or datetime.min.replace(tzinfo=timezone.utc),j["id"])
    keep=[]
    for j in valid:
        c=coverage(j)
        if not any(k["trip_id"]==j["trip_id"] and k["map_url"]!=j["map_url"]
            and covers(coverage(k),c) and (not covers(c,coverage(k)) or key(k)>key(j)) for k in valid):
            keep.append(j)
    keep_paths={j["map_url"] for j in keep}
    out=[]
    for path,o in sorted(files.items()):
        size=int(o["size_bytes"])
        if size<0:
            raise ValueError("Negative object size")
        linked=refs[path]
        age=timestamp(o.get("updated_at")) or timestamp(o.get("created_at"))
        replacements=set()
        decision="HOLD"
        reason="unknown or non-ready reference"
        if path in protected:
            reason="explicitly protected"
        elif not path.endswith(".pmtiles"):
            reason="not a PMTiles file"
        elif path in keep_paths:
            decision="KEEP";reason="maximal coverage or newest equivalent"
        elif not age or now-age<timedelta(hours=48):
            reason="recent or unknown timestamp"
        elif not linked and path not in expected:
            decision="REVIEW_ORPHAN";reason="no job URL or expected job path; verify all other references"
        elif linked and all(j in valid for j in linked):
            matches=[[k for k in keep if k["trip_id"]==j["trip_id"] and k["map_url"]!=path and covers(coverage(k),coverage(j))] for j in linked]
            if all(matches):
                replacements={k["map_url"] for group in matches for k in group}
                decision="REVIEW_DUPLICATE";reason="all known jobs covered by retained same-trip file"
        out.append({"name":path,"size_bytes":size,"decision":decision,"reason":reason,
                    "job_ids":[j["id"] for j in linked],"replacement_files":sorted(replacements)})
    totals={}
    for o in out:
        s=totals.setdefault(o["decision"],{"files":0,"bytes":0})
        s["files"]+=1;s["bytes"]+=o["size_bytes"]
    return {"generated_at":now.isoformat(),"dry_run":True,"totals":totals,
            "missing_ready_jobs":missing,"stale_jobs_review_only":stale,"objects":out,
            "warning":"Review candidates are not deletion authorizations. Verify full live inventory, all other references and active workflows before any Storage API deletion."}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jobs",required=True)
    parser.add_argument("--objects",required=True)
    parser.add_argument("--protected",help="Optional text file of additional object keys, one per line")
    args=parser.parse_args()
    jobs=rows(args.jobs,["id","trip_id","status","map_url","min_lon","min_lat","max_lon","max_lat","max_zoom","created_at","started_at","completed_at"])
    objects=rows(args.objects,["name","size_bytes","created_at","updated_at"])
    protected=set(Path(args.protected).read_text(encoding="utf-8").splitlines()) if args.protected else set()
    print(json.dumps(plan(jobs,objects,protected,datetime.now(timezone.utc)),ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
