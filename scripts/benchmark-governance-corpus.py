"""Bounded lexical retrieval benchmark, labels are prior candidate anchors, not independent legal ground truth."""
import json, pathlib, sys, re, math, time, hashlib, collections, unicodedata
def tokens(t): return re.findall(r"[^\W_]+",unicodedata.normalize("NFKC",t.lower()),re.UNICODE)
def vector(t):
 v=collections.Counter()
 for w in tokens(t):
  for i in range(max(1,len(w)-2)):v[w[i:i+3]]+=1
 return v
def cos(a,b):
 return sum(v*b.get(k,0) for k,v in a.items())/(math.sqrt(sum(v*v for v in a.values())*sum(v*v for v in b.values())) or 1)
def hashobj(x): return hashlib.sha256(json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
profiles={
"C-SCOPE":"scope applicability client administrative decision production portée clientèle",
"C-AIA-REVIEW":"algorithmic impact assessment review publish update évaluation incidence algorithmique",
"C-DECISION-RECORD":"document decisions assessments record documenting décisions consigner",
"C-TESTING":"testing accuracy unintended biases human rights essais exactitude biais",
"C-MONITOR":"monitoring outcomes scheduled surveillance résultats",
"C-DATA-QUALITY":"relevant accurate up to date training data pertinentes exactes jour",
"C-DATA-GOVERNANCE":"traceable protected accessed collected retained disposed données traçables conservation",
"C-PEER-REVIEW":"qualified experts peer review experts qualifiés",
"C-DATA-MODEL-INTEGRITY":"secure integrity tampering unauthorized modifications intégrité",
"C-OUTCOME-QUALITY":"efficient accountable unbiased efficientes responsables impartiales",
"C-TRANSPARENCY-RISK":"transparency disclosure risks transparence divulgation risques"
}
def predict(method,row):
 text=row["text"];words=set(tokens(text));rank=[]
 if method=="exact-section":
  # Changed-section detection alone cannot identify downstream control without mapping.
  return None
 for k,p in profiles.items():
  score=len(words&set(tokens(p))) if method=="keyword" else cos(vector(text),vector(p))
  rank.append((score,k))
 rank.sort(reverse=True);threshold=1 if method=="keyword" else .12
 if rank[0][0]<threshold or rank[0][0]==rank[1][0]:return None
 if method=="source-aware-vector" and row["kind"] not in ("POLICY_REQUIREMENT","DIRECTIVE_REQUIREMENT"):return None
 return rank[0][1]
def measure(method,rows):
 out=[{"id":r["id"],"label":r["label"],"prediction":predict(method,r)} for r in rows]
 positive=sum(x["label"] is not None for x in out);neg=len(out)-positive
 tp=sum(x["label"] is not None and x["prediction"]==x["label"] for x in out)
 fp=sum(x["prediction"] is not None and x["prediction"]!=x["label"] for x in out)
 fn=sum(x["label"] is not None and x["prediction"]!=x["label"] for x in out)
 tn=sum(x["label"] is None and x["prediction"] is None for x in out)
 return {"cases":len(out),"positive":positive,"negative":neg,"tp":tp,"fp":fp,"fn":fn,"tn":tn,"abstention":sum(x["prediction"] is None for x in out),"exactAgreement":tp+tn,"outputHash":hashobj(out),"rows":out}
def main():
 corpus=json.loads(pathlib.Path(sys.argv[1]).read_text());rows=[]
 for x in corpus["entries"]:
  for lang in ("en","fr"):
   if x[lang]: rows.append({"id":x["id"]+":"+lang,"text":x[lang]["text"],"kind":x["kind"],"label":x["candidateControlId"] if x["kind"] in ("POLICY_REQUIREMENT","DIRECTIVE_REQUIREMENT") else None})
 methods={}
 for method in ("exact-section","keyword","char-trigram-vector","source-aware-vector"):
  trials=[];results=[]
  for i in range(5):
   start=time.perf_counter_ns();result=measure(method,rows);trials.append((time.perf_counter_ns()-start)/1e6);results.append(result)
  assert all(x["outputHash"]==results[0]["outputHash"] for x in results)
  methods[method]={**results[0],"medianMs":sorted(trials)[2],"reproducibility":5,"auditFieldsPerPrediction":3}
 result={"schema":"aegis.corpus-comparator.v1","sourceCorpusReceipt":corpus["receiptHash"],"labelBasis":"previous internal candidate mappings; no independent labels","methods":methods,"limits":["Character trigram vectors are deterministic sparse lexical embeddings, not neural semantic embeddings.","Exact-section diff can detect changed sections but cannot infer controls alone; recorded abstention is not a diff accuracy result.","This compares candidate retrieval, not actual downstream impact accuracy or human analyst effort."]}
 pathlib.Path(sys.argv[2]).write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n");print(json.dumps({k:{m:v for m,v in a.items() if m!="rows"} for k,a in methods.items()}))
if __name__=="__main__":main()
