"""Continue existing PR73 exchange using its preserved actual model and data.
A distinct class-balanced, regularized logistic model and a deterministic held-out subset exercise identity
changes; no independent dataset, hosted provider, Canadian residency or superiority claim.
"""
import argparse, hashlib, json, pathlib
import numpy as np
import onnxruntime as ort
import onnx
from sklearn.linear_model import LogisticRegression
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType
def read(p): return json.loads(p.read_text(encoding='utf8'))
def digest(p): return 'sha256:'+hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v): p.write_text(json.dumps(v,sort_keys=True,separators=(',',':'),allow_nan=False)+'\n',encoding='utf8')
def run(model,heldout):
 s=ort.InferenceSession(str(model),providers=['CPUExecutionProvider'])
 pred,prob=s.run(None,{s.get_inputs()[0].name:np.asarray(heldout['features'],dtype=np.float32)})
 return {'predictions':pred.tolist(),'probabilities':prob[:,1].astype(float).tolist()}
def train(old,out):
 out.mkdir(parents=True,exist_ok=True)
 data=read(old/'dataset.json');split=read(old/'split.json');heldout=read(old/'heldout-input.json');receipt=read(old/'runtime-receipt.json')
 for key,name in [('modelHash','model.onnx'),('datasetHash','dataset.json'),('inputHash','heldout-input.json'),('actualOutputHash','runtime-output.json')]: assert receipt[key]==digest(old/name)
 assert len(split['train'])==105 and len(split['test'])==45 and not set(split['train'])&set(split['test'])
 assert heldout['rowIds']==split['test'] and heldout['features']==[data['rows'][i] for i in split['test']] and heldout['labels']==[data['labels'][i] for i in split['test']]
 x=np.asarray(data['rows'],dtype=np.float32);y=np.asarray(data['labels'],dtype=np.int64)
 m=LogisticRegression(C=0.1,class_weight='balanced',random_state=42,solver='lbfgs',max_iter=1000).fit(x[split['train']],y[split['train']])
 graph=convert_sklearn(m,initial_types=[('features',FloatTensorType([None,4]))],options={id(m):{'zipmap':False}},target_opset=17)
 onnx.checker.check_model(graph);(out/'replacement.onnx').write_bytes(graph.SerializeToString())
 assert digest(out/'replacement.onnx')!=receipt['modelHash']
 ids=heldout['rowIds'][:30]
 cohort={'sourceDatasetHash':receipt['datasetHash'],'selection':'First 30 ascending original holdout row IDs; no training rows','rowIds':ids,'features':[data['rows'][i] for i in ids],'labels':[data['labels'][i] for i in ids]}
 write(out/'cohort.json',cohort);write(out/'cohort-input.json',{k:cohort[k] for k in ('rowIds','features','labels')})
 for name,model,inp in [('replacement',out/'replacement.onnx',heldout),('cohort',out/'replacement.onnx',cohort)]:
  actual=run(model,inp);assert actual['predictions']==m.predict(np.asarray(inp['features'],dtype=np.float32)).tolist()
  write(out/(name+'-output.json'),actual)
def verify(old,out):
 receipt=read(old/'runtime-receipt.json');heldout=read(old/'heldout-input.json');cohort=read(out/'cohort.json')
 oldactual=run(old/'model.onnx',heldout);oldoutput=read(old/'runtime-output.json')
 assert oldactual['predictions']==oldoutput['predictions'] and np.max(np.abs(np.asarray(oldactual['probabilities'])-oldoutput['probabilities']))<1e-5
 assert cohort['sourceDatasetHash']==receipt['datasetHash'] and cohort['rowIds']==heldout['rowIds'][:30]
 for name,inp in [('replacement',heldout),('cohort',cohort)]:
  actual=run(out/'replacement.onnx',inp);expected=read(out/(name+'-output.json'))
  assert actual['predictions']==expected['predictions'] and np.max(np.abs(np.asarray(actual['probabilities'])-expected['probabilities']))<1e-5
 write(out/'refresh-receipt.json',{'schema':'aegis.model-refresh.v1','priorRuntimeReceiptHash':digest(old/'runtime-receipt.json'),'oldModelHash':digest(old/'model.onnx'),'sourceDatasetHash':digest(old/'dataset.json'),'replacementModelHash':digest(out/'replacement.onnx'),'fullInputHash':digest(old/'heldout-input.json'),'replacementOutputHash':digest(out/'replacement-output.json'),'cohortDatasetHash':digest(out/'cohort.json'),'cohortInputHash':digest(out/'cohort-input.json'),'cohortOutputHash':digest(out/'cohort-output.json'),'replacementEstimator':'LogisticRegression C=0.1 class_weight=balanced; fixed after decision-tree converter incompatibility, not selected by observed scores','fullRows':45,'cohortRows':30,'independentProcessReadback':True,'sovereignHostingVerified':False})
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('mode',choices=['train','verify']);p.add_argument('old',type=pathlib.Path);p.add_argument('out',type=pathlib.Path);a=p.parse_args();(train if a.mode=='train' else verify)(a.old,a.out)
