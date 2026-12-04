"""Actual mainstream ML lifecycle exchange: scikit-learn -> ONNX -> ONNX Runtime.
Public Iris data; binary one-vs-rest experiment, not a government decision model.
Separate train and readback processes; no external service, credential or private data.
"""
import argparse, hashlib, json, pathlib, sys
import numpy as np
import sklearn
import onnxruntime as ort
import onnx
import skl2onnx
from sklearn.datasets import load_iris
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from skl2onnx.common.data_types import FloatTensorType

def raw(p):
    return 'sha256:'+hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,v):
    p.write_text(json.dumps(v,sort_keys=True,separators=(',',':'),allow_nan=False)+'\n',encoding='utf-8')
def read(p):
    return json.loads(p.read_text(encoding='utf-8'))
def train(out):
    out.mkdir(parents=True,exist_ok=True)
    iris=load_iris()
    x=iris.data.astype(np.float32)
    y=(iris.target==1).astype(np.int64)
    train,test=train_test_split(np.arange(len(y)),test_size=.30,random_state=42,stratify=y)
    train,test=np.sort(train),np.sort(test)
    assert not set(train)&set(test) and len(train)+len(test)==len(y)
    dataset={'source':'https://archive.ics.uci.edu/dataset/53/iris','distribution':'scikit-learn load_iris bundled public data','featureNames':list(iris.feature_names),'labelDefinition':'Iris versicolor versus all other Iris classes','rows':x.tolist(),'labels':y.tolist()}
    write(out/'dataset.json',dataset)
    write(out/'split.json',{'train':train.tolist(),'test':test.tolist(),'method':'stratified 70/30, random_state=42'})
    model=LogisticRegression(random_state=42,solver='lbfgs',max_iter=1000).fit(x[train],y[train])
    graph=skl2onnx.convert_sklearn(model,initial_types=[('features',FloatTensorType([None,4]))],options={id(model):{'zipmap':False}},target_opset=17)
    onnx.checker.check_model(graph)
    (out/'model.onnx').write_bytes(graph.SerializeToString())
    write(out/'heldout-input.json',{'rowIds':test.tolist(),'features':x[test].tolist(),'labels':y[test].tolist()})
    write(out/'training-predictions.json',{'predictions':model.predict(x[test]).tolist(),'probabilities':model.predict_proba(x[test])[:,1].tolist()})
    write(out/'training-receipt.json',{'schema':'aegis.ml-exchange.training.v1','datasetHash':raw(out/'dataset.json'),'splitHash':raw(out/'split.json'),'modelHash':raw(out/'model.onnx'),'inputHash':raw(out/'heldout-input.json'),'outputHash':raw(out/'training-predictions.json'),'modelFamily':'scikit-learn LogisticRegression','runtimeVersions':{'python':sys.version.split()[0],'numpy':np.__version__,'scikit-learn':sklearn.__version__,'skl2onnx':skl2onnx.__version__,'onnx':onnx.__version__,'onnxruntime':ort.__version__},'trainingRows':len(train),'holdoutRows':len(test),'governmentEnvironment':False})
def verify(out):
    receipt=read(out/'training-receipt.json')
    for k,p in [('datasetHash','dataset.json'),('splitHash','split.json'),('modelHash','model.onnx'),('inputHash','heldout-input.json'),('outputHash','training-predictions.json')]:
        assert receipt[k]==raw(out/p),k
    d,split,h,p=map(lambda p:read(out/p),['dataset.json','split.json','heldout-input.json','training-predictions.json'])
    assert not set(split['train'])&set(split['test'])
    assert h['rowIds']==split['test'] and h['features']==[d['rows'][i] for i in split['test']] and h['labels']==[d['labels'][i] for i in split['test']]
    # Load exchanged portable model in a distinct mainstream execution runtime.
    sess=ort.InferenceSession(str(out/'model.onnx'),providers=['CPUExecutionProvider'])
    labels,probs=sess.run(None,{sess.get_inputs()[0].name:np.asarray(h['features'],dtype=np.float32)})
    assert labels.tolist()==p['predictions']
    max_diff=float(np.max(np.abs(probs[:,1]-np.asarray(p['probabilities']))))
    assert max_diff<1e-5,max_diff
    write(out/'runtime-output.json',{'predictions':labels.tolist(),'probabilities':probs[:,1].astype(float).tolist()})
    write(out/'runtime-receipt.json',{'schema':'aegis.ml-exchange.runtime.v1','trainingReceiptHash':raw(out/'training-receipt.json'),'modelHash':raw(out/'model.onnx'),'datasetHash':raw(out/'dataset.json'),'inputHash':raw(out/'heldout-input.json'),'actualOutputHash':raw(out/'runtime-output.json'),'runtime':'onnxruntime','runtimeVersion':ort.__version__,'provider':sess.get_providers(),'exactLabelAgreement':True,'maxProbabilityDifference':max_diff,'independentProcessReadback':True,'independentOrganization':False,'sovereignHostingVerified':False})
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('mode',choices=['train','verify']);p.add_argument('out',type=pathlib.Path);a=p.parse_args()
    (train if a.mode=='train' else verify)(a.out)
