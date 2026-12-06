import json, pathlib, sys
from mlflow import MlflowClient
root=pathlib.Path(sys.argv[1]).resolve()
f=json.loads(pathlib.Path(__file__).with_name("scenario.json").read_text())
client=MlflowClient(tracking_uri="sqlite:///"+str(root/"tracking.db"))
experiment=client.create_experiment("threshold-capability",artifact_location=(root/"artifacts").as_uri())
def evaluate(s,v):
    expired=s["validUntil"]<v["effectiveOn"]
    value=sum(a==b for a,b in zip(s["labels"],s["predictions"]))/len(s["labels"])
    threshold=v["threshold"] if s["control"]==f["changedControl"] else f["unaffectedControl"]["threshold"]
    finding="UNABLE_TO_DETERMINE" if expired else ("MET" if value>=threshold else "NOT_MET")
    run=client.create_run(experiment,tags={"system_id":s["id"],"control_id":s["control"],"policy_version":v["id"],"effective_on":v["effectiveOn"],"recorded_at":v["recordedAt"],"valid_until":s["validUntil"],"evidence_state":"EXPIRED" if expired else "VALID","finding":finding})
    rid=run.info.run_id
    client.log_param(rid,"threshold",threshold)
    client.log_metric(rid,"accuracy",value)
    client.log_dict(rid,{"labels":s["labels"],"predictions":s["predictions"]},"input.json")
    client.set_terminated(rid)
    return rid
for s in f["systems"]: evaluate(s,f["versions"][0])
# Search uses the native tracking tag filter; the regulatory interpretation and tag schema are custom.
old=client.search_runs([experiment],filter_string="tags.control_id = '"+f["changedControl"]+"' AND tags.policy_version = 'v1'")
affected=sorted(r.data.tags["system_id"] for r in old)
for s in f["systems"]:
    if s["id"] in affected: evaluate(s,f["versions"][1])
def query(v):
    runs=client.search_runs([experiment],filter_string="tags.control_id = '"+f["changedControl"]+"' AND tags.effective_on <= '"+v["effectiveOn"]+"' AND tags.recorded_at <= '"+v["recordedAt"]+"'")
    result={}
    for run in runs:
        r=client.get_run(run.info.run_id)
        t=r.data.tags
        if t["system_id"] not in result or t["effective_on"]>result[t["system_id"]]["tags"]["effective_on"]:
            result[t["system_id"]]={"run_id":r.info.run_id,"tags":dict(t),"params":dict(r.data.params),"metrics":dict(r.data.metrics),"run_status":r.info.status}
    return result
before=query(f["versions"][0]); after=query(f["versions"][1])
result={"tool":"MLflow","affected":affected,"before":{k:r["tags"]["finding"] for k,r in before.items()},"after":{k:r["tags"]["finding"] for k,r in after.items()},"evidenceAfter":{k:r["tags"]["evidence_state"] for k,r in after.items()},"raw_before":before,"raw_after":after,"classification":{"impact":"custom regulatory binding and tag query using native search","staleVsFailed":"custom expiry and threshold logic; native run state separate","validAtTime":"custom effective/knowledge-time selection over persisted run tags"}}
print(json.dumps(result,indent=2,sort_keys=True))
for k in ["affected","before","after","evidenceAfter"]: assert result[k]==f["expected"][k],k
