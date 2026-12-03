#!/usr/bin/env python3
"""Staged offline map maintenance. Default is read-only. Uses Supabase Storage API."""
import argparse
import json
import os
import urllib.request
import urllib.parse
import urllib.error
import re

KEY = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]pmtiles")
def safe_key(key):
    if not isinstance(key,str) or not KEY.fullmatch(key):
        raise ValueError("Unexpected object key")
    return key

class Api:
    def __init__(self):
        self.url = os.environ["SUPABASE_URL"].rstrip("/")
        key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
        self.headers = {"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json"}
    def request(self,path,method="GET",body=None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.url+path,data=data,headers=self.headers,method=method)
        with urllib.request.urlopen(req,timeout=60) as res:
            raw=res.read()
            return json.loads(raw) if raw else None
    def rpc(self,name,**args):
        return self.request("/rest/v1/rpc/"+name,"POST",args)
    def pending(self):
        return self.rpc("offline_map_cleanup_ready")
    def stale_processing(self):
        return self.request("/rest/v1/offline_map_jobs?select=id,github_run_id,started_at,created_at&status=eq.processing&github_run_id=not.is.null&limit=100")
    def terminal_run(self,run_id):
        # No privileged Supabase credentials are sent to GitHub.
        token=os.environ.get("GITHUB_TOKEN")
        repo=os.environ.get("GITHUB_REPOSITORY")
        if not token or not repo or not isinstance(run_id,int) or run_id<=0:
            return False
        req=urllib.request.Request(f"https://api.github.com/repos/{repo}/actions/runs/{run_id}",
            headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","User-Agent":"Travel-Planner-maintenance"})
        try:
            with urllib.request.urlopen(req,timeout=30) as res:
                data=json.load(res)
        except (urllib.error.URLError,TimeoutError,ValueError):
            return False
        return (data.get("id")==run_id and data.get("status")=="completed"
            and data.get("path","").split("@",1)[0]==".github/workflows/build-offline-map.yml")
    def remove(self,key):
        return self.request("/storage/v1/object/offline-maps/"+urllib.parse.quote(safe_key(key),safe="/"),"DELETE")

def maintain(api,apply=False):
    candidates = api.rpc("offline_map_cleanup_plan")
    pending = api.pending()
    # Do not log full archived jobs / requester IDs.
    print(json.dumps({"mode":"apply" if apply else "dry-run","candidates":[{k:r[k] for k in ("object_key","reason","size_bytes")} for r in candidates],"pending":pending},ensure_ascii=False))
    if not apply:
        return
    print("Expired queued jobs:",api.rpc("expire_offline_map_queue"))
    for r in api.stale_processing():
        if api.terminal_run(r["github_run_id"]):
            print("Reconcile processing",r["id"],api.rpc("expire_offline_map_processing",p_job=r["id"],p_run=r["github_run_id"]))
    for r in candidates[:100]:
        key=safe_key(r["object_key"])
        print("Stage",key,api.rpc("stage_offline_map_cleanup",p_key=key))
    for r in pending:
        key=safe_key(r["object_key"])
        # If previous deletion succeeded but its finalization failed, reconcile.
        if api.rpc("finish_offline_map_cleanup",p_key=key) is True:
            print("Already absent",key)
            continue
        if api.rpc("offline_map_cleanup_allowed",p_key=key) is not True:
            print("Protected",key)
            continue
        api.remove(key)
        if api.rpc("finish_offline_map_cleanup",p_key=key) is not True:
            raise RuntimeError("Storage removal could not be confirmed: "+key)
        print("Deleted",key)

if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--apply",action="store_true")
    args=p.parse_args()
    if args.apply and os.environ.get("OFFLINE_MAP_CLEANUP_ENABLED")!="true":
        raise SystemExit("Cleanup not enabled; refusing writes")
    maintain(Api(),args.apply)
