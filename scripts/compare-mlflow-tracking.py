"""Real MLflow Tracking REST readback on the frozen 26-case eligibility task.
Tracking availability is not a native governance finding. Explicit consumer policies are separate.
"""
import json,sys,hashlib,re,datetime,time,urllib.request
from pathlib import Path
import mlflow
from mlflow.tracking import MlflowClient
source,comparison,output,base=sys.argv[1:]
raw=Path(source).read_bytes();cases=json.loads(raw);previous=json.loads(Path(comparison).read_bytes())
assert cases['sourceReceiptHash']==previous['sourceReceiptHash']=='sha256:3b5948a6a047e81bee4ca670daffc150cc1ff714748ac64fbacacef728e891e7'
assert len(cases['cases'])==26 and mlflow.__version__=='3.1.4'
assert [x['event'] for x in cases['cases']]==[x['event'] for x in previous['rows']]
mlflow.set_tracking_uri(base);client=MlflowClient()
exp=client.create_experiment('aegis-frozen-evidence-eligibility')
keys=('modelHash','datasetHash','evaluationInputHash','actualOutputHash')
def valid_date(s):
    try:return isinstance(s,str) and datetime.date.fromisoformat(s).isoformat()==s
    except (ValueError,TypeError):return False
def valid_identity(x):
    return isinstance(x,dict) and set(x)==set(keys) and all(isinstance(v,str) and re.fullmatch(r'sha256:[a-f0-9]{64}',v) for v in x.values())
rows=[]
for case,ref in zip(cases['cases'],previous['rows']):
    evidence=case['evidence'];run_id=None;status=None;tags={};readback=False
    if evidence is not None:
        run=client.create_run(exp,tags={'mlflow.runName':case['event']});run_id=run.info.run_id
        for key in ('fixtureHash','validUntil','status','externalIdentity'):
            if key in evidence:client.set_tag(run_id,'evidence.'+key,json.dumps(evidence[key],sort_keys=True,separators=(',',':')))
        client.set_terminated(run_id,status='FINISHED')
        url=base+'/api/2.0/mlflow/runs/get?run_id='+run_id
        with urllib.request.urlopen(url,timeout=15) as resp:
            assert resp.status==200;observed=json.load(resp)['run']
        assert observed['info']['run_id']==run_id
        status=observed['info']['status']
        tags={x['key']:json.loads(x['value']) for x in observed['data']['tags'] if x['key'].startswith('evidence.')}
        assert tags=={'evidence.'+k:evidence[k] for k in ('fixtureHash','validUntil','status','externalIdentity') if k in evidence}
        readback=True
    # A finished run is a tracking state, not an MLflow verdict. Model a deliberately minimal consumer.
    lookup=status=='FINISHED'
    # Matched explicit policy consumes actual REST-read persisted tags; NOT an out-of-box MLflow feature.
    exp_date=tags.get('evidence.validUntil')
    conventional=bool(lookup and case['reviewerAuthorized'] is True and tags.get('evidence.status')=='VALID' and tags.get('evidence.fixtureHash')==case['expectedFixtureHash'] and valid_date(exp_date) and exp_date>=case['asOf'])
    identity=tags.get('evidence.externalIdentity');current=case['currentIdentity']
    bound=conventional and valid_identity(identity) and valid_identity(current) and identity==current
    assert bound==ref['dependencyAware'] and conventional==ref['conventional']
    rows.append({'event':case['event'],'origin':case['origin'],'expectedFresh':case['expectedFresh'],'aegis':ref['aegis'],'mlflowRunId':run_id,'mlflowRunStatus':status,'restReadback':readback,'finishedOnlyConsumer':lookup,'trackingPlusConventionalPolicy':conventional,'trackingPlusMatchedPolicy':bound})
def score(m):return {'correct':sum(r[m]==r['expectedFresh'] for r in rows),'falseAccept':sum(r[m] and not r['expectedFresh'] for r in rows),'falseReject':sum(not r[m] and r['expectedFresh'] for r in rows)}
result={'schema':'aegis.mlflow-tracking-reference.v1','tool':'MLflow Tracking','version':mlflow.__version__,'sourceReceiptHash':cases['sourceReceiptHash'],'caseExchangeSha256':hashlib.sha256(raw).hexdigest(),'actualRestRunReadbacks':sum(x['restReadback'] for x in rows),'cases':26,'scores':{m:score(m) for m in ('aegis','finishedOnlyConsumer','trackingPlusConventionalPolicy','trackingPlusMatchedPolicy')},'rows':rows,'limitations':['MLflow Tracking is not a regulatory assurance product. FINISHED is a run lifecycle state, not a native evidence-validity verdict. The finished-only consumer is a deliberately limited integration assumption, not an MLflow defect or accuracy metric.','Both explicit consumer policies are test code over persisted native tracking tags. The matched policy may equal AEGIS. No claim of superiority over MLflow as a whole or commercial governance competitors.','The 26 labels are internal; seven actual frozen model events and nineteen controlled perturbations. No independent ground truth. No elapsed comparison.']}
Path(output).write_text(json.dumps(result,indent=2)+'\n');print('AEGIS_MLFLOW_TRACKING_REFERENCE '+json.dumps({k:v for k,v in result.items() if k!='rows'}))
