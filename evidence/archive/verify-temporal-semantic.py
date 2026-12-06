#!/usr/bin/env python3
"""Verify original public AEGIS archive outputs and their fixed receipt anchors.
Only public evidence. No credentials, external legal claim or scientific re-execution.
Requires Python 3.9+ standard library.
"""
import argparse, hashlib, json, pathlib, tempfile, urllib.request

ORIGIN="https://aegis.noetfield.com"
FILES=(
    "directive-input/policy-version-pairs.json",
    "semantic-directive/semantic-directive-triage.json",
    "temporal-exchange/institutional-temporal-exchange.json",
    "temporal-exchange/institutional-technical-impact.json",
    "temporal-exchange/institutional-oscal-observations.json",
)
def digest(data):return "sha256:"+hashlib.sha256(data).hexdigest()
def load(p):return json.loads(p.read_bytes())
def receipt(body):
    value={k:v for k,v in body.items() if k!="receiptHash"}
    return digest(json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode())

def verify(stage):
    stage=pathlib.Path(stage)
    semantic_dir=stage/"semantic-directive"
    temporal_dir=stage/"temporal-exchange"
    assert digest((stage/FILES[0]).read_bytes())=="sha256:0497977d559c6a73138865524786fa50e49cfcb1f24cf7031216d2bd8f2d5532"
    semantic=load(semantic_dir/"semantic-directive-triage.json")
    assert semantic["receiptHash"]==receipt(semantic)=="sha256:362ef43bc6b79573de4b43598ad8e28bec91f1328f0c224d371834651011baf3"
    assert semantic["sourcePairHash"]=="sha256:0497977d559c6a73138865524786fa50e49cfcb1f24cf7031216d2bd8f2d5532"
    assert semantic["independentLabels"] is False and semantic["legalAccuracyEstablished"] is False
    assert len(semantic["controlled"])==4
    for method in ("lexical","semantic","consensus"):
        rows=[x["methods"][method] for x in semantic["controlled"]]
        assert sum(x["tp"] for x in rows)==206
        assert sum(x["fp"]+x["fn"] for x in rows)==0
    assert {x["locale"]:x["counts"] for x in semantic["historical"]}=={"en":{"lexical":21,"semantic":37,"consensus":20},"fr":{"lexical":9,"semantic":37,"consensus":9}}
    assert len(semantic["bilingualReviewQueue"])==21
    temporal=load(temporal_dir/"institutional-temporal-exchange.json")
    assert temporal["receiptHash"]==receipt(temporal)=="sha256:f4d475cbbbd6b6d73f16f17ccbd35e118ef23672e7699d82ab2c0386c8f12328"
    assert temporal["priorFinding"]=="NOT_MET" and temporal["currentFinding"]=="UNABLE_TO_DETERMINE"
    assert len(temporal["checks"])==7 and not any(temporal[k] for k in ("observationsPersisted","independentReviewer","sovereignHostingVerified"))
    impact=load(temporal_dir/"institutional-technical-impact.json")
    assert impact["statementHash"]==temporal["impactStatementHash"]==digest(json.dumps(impact["statement"],ensure_ascii=False,sort_keys=True,separators=(",",":")).encode())
    assert impact["signed"] is False and impact["openVexConformant"] is False
    assert impact["statement"]["predicate"]["priorReceipt"]==temporal["priorReceipt"]
    assert impact["statement"]["predicate"]["currentReceipt"]==temporal["currentReceipt"]
    assert len(impact["statement"]["subject"])==2 and set(impact["artifacts"])=={"prior.json","current.json"}
    for subject in impact["statement"]["subject"]:
        assert digest(impact["artifacts"][subject["name"]].encode())=="sha256:"+subject["digest"]["sha256"]
    assert digest((temporal_dir/"institutional-oscal-observations.json").read_bytes())=="sha256:"+temporal["oscalDocumentSha256"]
    return {"semanticReceipt":semantic["receiptHash"],"temporalReceipt":temporal["receiptHash"],"controlledMatchesPerMethod":206,"historicalLabelsIndependent":False,"temporalChecks":7,"independentValidation":False,"files":{n:digest((stage/n).read_bytes()) for n in FILES}}

def fetch(path):
    uri=ORIGIN+path
    req=urllib.request.Request(uri,headers={"User-Agent":"AEGIS-public-evidence-verifier/1","Accept":"application/json","Cache-Control":"no-cache"})
    with urllib.request.urlopen(req,timeout=20) as response:
        assert response.status==200 and response.geturl()==uri,uri
        raw=response.read(8_388_609)
    assert len(raw)<=8_388_608,path
    return raw

def live():
    index=json.loads(fetch("/evidence/index.json"))
    by_path={x["path"]:x for x in index["entries"]}
    with tempfile.TemporaryDirectory() as tmp:
        stage=pathlib.Path(tmp)
        for name in FILES:
            route="/evidence/archive/"+name
            entry=by_path[route]
            data=fetch(route)
            assert digest(data)==entry["sha256"] and len(data)==entry["bytes"],route
            assert entry["artifactOrigin"]["encoding"]=="identity"
            assert digest(data)==entry["artifactOrigin"]["originalSha256"]
            target=stage/name
            target.parent.mkdir(parents=True,exist_ok=True)
            target.write_bytes(data)
        result=verify(stage)
    result["origin"]=ORIGIN
    result["publisherCommit"]=index["publisherCommit"]
    return result

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--local",type=pathlib.Path,help="directory containing original public archive files; omit for signed-out live verification")
    args=p.parse_args()
    if not __debug__:raise SystemExit("Run without Python optimization; assertions are required")
    result=verify(args.local) if args.local else live()
    print("AEGIS_PUBLIC_ARCHIVE_VERIFICATION_PASS "+json.dumps(result,sort_keys=True))
