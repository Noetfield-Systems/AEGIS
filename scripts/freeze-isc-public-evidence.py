"""One-time, public-only ISC evidence snapshot. No credentials used in HTTP fetches."""
import argparse, concurrent.futures, hashlib, json, pathlib, re, urllib.request
ORIGIN="https://aegis.noetfield.com"
MAX_FILE=8*1024*1024
MAX_TOTAL=96*1024*1024
def digest(b):return "sha256:"+hashlib.sha256(b).hexdigest()
def allowed(p):
    return isinstance(p,str) and bool(re.fullmatch(r"/[A-Za-z0-9._/-]+",p)) and all(x not in ("",".","..") for x in p[1:].split("/")) and (p.startswith("/evidence/") or p.startswith("/.well-known/") or p in ("/llms.txt","/llms-full.txt","/review.md","/review.html","/review.css","/tour.md","/trust.md","/developers.md","/technical-evidence-v1.json","/product-evidence.json"))
def fetch(p,limit):
    assert allowed(p),p
    u=ORIGIN+p
    req=urllib.request.Request(u,headers={"User-Agent":"AEGIS-ISC-frozen-release/1","Accept-Encoding":"identity","Cache-Control":"no-cache"})
    with urllib.request.urlopen(req,timeout=25) as r:
        assert r.status==200 and r.geturl()==u
        b=r.read(limit+1)
    assert len(b)<=limit,p
    return b
def freeze(out,publisher):
    assert re.fullmatch("[a-f0-9]{40}",publisher)
    raw=fetch("/evidence/index.json",MAX_FILE);idx=json.loads(raw)
    assert idx["classification"]=="PUBLIC_ONLY" and idx["canonicalOrigin"]==ORIGIN
    assert idx["privateEvidenceIncluded"] is False and idx["publisherCommit"]==publisher
    assert idx["manifestVersion"]=="2026-12-05.2"
    entries=idx["entries"];by={e["path"]:e for e in entries}
    assert len(by)==len(entries) and len(entries)<=200
    for e in entries:
        assert allowed(e["path"]) and e["path"]!="/evidence/index.json"
        assert e["url"]==ORIGIN+e["path"] and type(e["bytes"]) is int and 0<=e["bytes"]<=MAX_FILE
        assert re.fullmatch("sha256:[a-f0-9]{64}",e["sha256"])
    assert sum(e["bytes"] for e in entries)<=MAX_TOTAL
    required={"/evidence/evaluator-pack.md","/evidence/pr/108.md","/evidence/pr/110.md","/evidence/pr/111.md","/evidence/pr/112.md","/evidence/pr/114.md","/evidence/archive/semantic-directive/semantic-directive-triage.json","/evidence/archive/temporal-exchange/institutional-oscal-observations.json","/evidence/mcp-conformance.json","/evidence/provenance/technical-evidence.sigstore.json"}
    assert required<=by.keys(),sorted(required-by.keys())
    out.mkdir(parents=True,exist_ok=False)
    def save(p,b):
        dst=out/p.lstrip("/");dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(b)
    def copy(e):
        b=fetch(e["path"],e["bytes"])
        assert len(b)==e["bytes"] and digest(b)==e["sha256"],e["path"]
        save(e["path"],b)
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(copy,entries))
    assert fetch("/evidence/index.json",MAX_FILE)==raw,"Release changed during snapshot"
    save("/evidence/index.json",raw)
    receipt={"schema":"aegis.immutable-public-evidence-snapshot.v1","publisherCommit":publisher,"productSourceCommit":idx["sourceCommit"],"manifestVersion":idx["manifestVersion"],"indexSha256":digest(raw),"verifiedEntries":len(entries),"totalBytes":sum(e["bytes"] for e in entries),"independentCertification":False}
    (out/"SNAPSHOT.json").write_text(json.dumps(receipt,indent=2)+"\n")
    (out/"README.md").write_text("# AEGIS frozen public evidence\n\nExact bytes copied from the signed-out branded release and checked against its index. Use this Git commit, not the moving branch name, for reproducible reference. Original absolute links in copied documents remain navigational links to the live site; the matching bytes are retained here. Verify every file against evidence/index.json and SNAPSHOT.json. No independent scientific certification or government acceptance.\n")
    print("AEGIS_IMMUTABLE_SNAPSHOT_READY "+json.dumps(receipt))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("out",type=pathlib.Path);p.add_argument("publisher");a=p.parse_args();freeze(a.out,a.publisher)
