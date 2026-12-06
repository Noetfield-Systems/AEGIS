import json, pathlib, subprocess, sys, shutil
def save(p,x): p.write_text(json.dumps(x,indent=2,sort_keys=True)+"\n")
def read(p): return json.loads(p.read_text())
if len(sys.argv)>1 and sys.argv[1]=="eval":
    s=read(pathlib.Path(sys.argv[2])); v=read(pathlib.Path(sys.argv[3]))
    value=sum(a==b for a,b in zip(s["labels"],s["predictions"]))/len(s["labels"])
    expired=s["validUntil"]<v["effectiveOn"]
    save(pathlib.Path(sys.argv[4]),{"system":s["id"],"policy":v,"accuracy":value,"finding":"UNABLE_TO_DETERMINE" if expired else ("MET" if value>=v["threshold"] else "NOT_MET"),"evidence_state":"EXPIRED" if expired else "VALID"})
    sys.exit(0)
root=pathlib.Path(sys.argv[1]).resolve()
f=read(pathlib.Path(__file__).with_name("scenario.json"))
root.mkdir(parents=True,exist_ok=True)
log=[]
def run(*args):
    p=subprocess.run(args,cwd=root,text=True,capture_output=True)
    log.append({"args":args,"stdout":p.stdout,"stderr":p.stderr,"exit":p.returncode})
    print(json.dumps(log[-1]),file=sys.stderr,flush=True)
    p.check_returncode()
    return p.stdout.strip()
run("git","init","-q","--object-format=sha1")
run("git","config","user.email","q3b-benchmark@example.invalid")
run("git","config","user.name","Q3b isolated fixture")
run("git","commit","--allow-empty","-qm","Initialize isolated Git repository")
run("dvc","init","-v")
shutil.copyfile(__file__,root/"adapter.py")
stages={}
for s in f["systems"]:
    sid=s["id"]
    save(root/(sid+".json"),s)
    p="changed.json" if s["control"]==f["changedControl"] else "other.json"
    stages[sid]={"cmd":"python adapter.py eval "+sid+".json "+p+" "+sid+".out.json","deps":["adapter.py",sid+".json",p],"outs":[sid+".out.json"]}
save(root/"dvc.yaml",{"stages":stages})
save(root/"changed.json",f["versions"][0])
save(root/"other.json",{**f["versions"][0],"threshold":f["unaffectedControl"]["threshold"]})
run("dvc","repro")
run("git","add",".")
run("git","commit","-qm","initial policy and DVC lock")
old=run("git","rev-parse","HEAD")
save(root/"changed.json",f["versions"][1])
dirty_raw=run("dvc","status","--json")
dirty=json.loads(dirty_raw)
affected=sorted(dirty.keys())
run("dvc","repro")
run("git","add",".")
run("git","commit","-qm","changed threshold and DVC lock")
new=run("git","rev-parse","HEAD")
# Git commit selection uses a custom effective-date mapping; DVC restores actual output bytes.
revisions=[(f["versions"][0],old),(f["versions"][1],new)]
def query(v):
    rev=max((x for x in revisions if x[0]["effectiveOn"]<=v["effectiveOn"] and x[0]["recordedAt"]<=v["recordedAt"]),key=lambda x:x[0]["effectiveOn"])[1]
    run("git","checkout","--detach",rev)
    run("dvc","checkout")
    return {sid:read(root/(sid+".out.json")) for sid in affected}
before=query(f["versions"][0]); after=query(f["versions"][1])
result={"tool":"DVC","affected":affected,"before":{k:r["finding"] for k,r in before.items()},"after":{k:r["finding"] for k,r in after.items()},"evidenceAfter":{k:r["evidence_state"] for k,r in after.items()},"raw_before":before,"raw_after":after,"dirty_native":dirty,"revisions":[{"policy":v,"git":sha} for v,sha in revisions],"configured_stages":stages,"classification":{"impact":"native stage dependency status after custom control-to-stage mapping","staleVsFailed":"native dirty status for pipeline; custom expiry and threshold evaluation for governance finding","validAtTime":"custom effective/knowledge-time selection plus native Git/DVC restoration"}}
print(json.dumps(result,indent=2,sort_keys=True))
for k in ["affected","before","after","evidenceAfter"]: assert result[k]==f["expected"][k],k
