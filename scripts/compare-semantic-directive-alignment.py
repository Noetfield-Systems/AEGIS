"""Retrospective semantic alignment triage, not legal equivalence.
Frozen identity/renumber/removal/edit controls on captured bilingual clauses.
No tuning on historical targets; actual historical mapping has no expert labels.
"""
import collections, hashlib, json, pathlib, sys
import numpy as np
import torch
from transformers import AutoTokenizer, AutoModel, __version__ as transformers_version
from huggingface_hub import snapshot_download
from align_directive_clauses import align, normalized
MODEL="intfloat/multilingual-e5-small"
REV="fd1525a9fd15316a2d503bf26ab031a61d056e98"
WEIGHTS="1a55775f53449dac10a2bcbc312469fac40b96d53198c407081a831f81c98477"
torch.set_num_threads(2)
torch.manual_seed(0)
src,out=map(pathlib.Path,sys.argv[1:])
raw=src.read_bytes()
assert hashlib.sha256(raw).hexdigest()=="0497977d559c6a73138865524786fa50e49cfcb1f24cf7031216d2bd8f2d5532"
pairs=json.loads(raw)["pairs"]
snapshot=pathlib.Path(snapshot_download(MODEL,revision=REV,allow_patterns=["config.json","model.safetensors","tokenizer.json","tokenizer_config.json","special_tokens_map.json","sentencepiece.bpe.model"]))
with (snapshot/"model.safetensors").open("rb") as f: assert hashlib.file_digest(f,"sha256").hexdigest()==WEIGHTS
tokenizer=AutoTokenizer.from_pretrained(snapshot,local_files_only=True,trust_remote_code=False)
model=AutoModel.from_pretrained(snapshot,local_files_only=True,trust_remote_code=False,use_safetensors=True).eval()
cache={}
def encode(clauses):
 texts=[normalized(c) for c in clauses]
 pending=sorted(set(texts)-cache.keys())
 with torch.inference_mode():
  for i in range(0,len(pending),8):
   part=pending[i:i+8]
   batch=tokenizer(["query: "+t for t in part],padding=True,truncation=True,max_length=512,return_tensors="pt")
   h=model(**batch).last_hidden_state
   mask=batch["attention_mask"].unsqueeze(-1)
   vectors=torch.nn.functional.normalize((h*mask).sum(1)/mask.sum(1).clamp_min(1),dim=1).cpu().numpy()
   cache.update(zip(part,vectors))
 return np.stack([cache[t] for t in texts])
def lexical(left,right):
 statuses={"EXACT_UNCHANGED","FORMAT_NORMALIZED_MATCH","RENUMBERED_NORMALIZED_MATCH","LEXICAL_CHANGE_CANDIDATE_SAME_ID","LEXICAL_CHANGE_CANDIDATE_RENUMBERED"}
 return {(r["beforeId"],r["afterId"]) for r in align(left,right) if r["status"] in statuses}
def semantic(left,right):
 scores=encode(left)@encode(right).T
 # Exact same-id normalized identity first. For remaining clauses, mutual unique
 # nearest-neighbor; no score is a probability. Conservative fixed margin .02.
 a={c["id"]:i for i,c in enumerate(left)};b={c["id"]:i for i,c in enumerate(right)}
 used_a=set();used_b=set();matches={}
 for k in sorted(a.keys()&b.keys()):
  i,j=a[k],b[k]
  if normalized(left[i])==normalized(right[j]) and normalized(left[i]):
   matches[(k,k)]=1.;used_a.add(i);used_b.add(j)
 aa=[i for i in range(len(left)) if i not in used_a];bb=[j for j in range(len(right)) if j not in used_b]
 def best(indices,fn):
  rank=sorted(indices,key=lambda i:(-float(fn(i)),i))
  if not rank:return None
  if float(fn(rank[0]))<.80:return None
  if len(rank)>1 and float(fn(rank[0])-fn(rank[1]))<.02:return None
  return rank[0]
 for i in aa:
  j=best(bb,lambda j:scores[i,j])
  if j is not None and best(aa,lambda k:scores[k,j])==i:
   matches[(left[i]["id"],right[j]["id"])]=round(float(scores[i,j]),6)
 return matches
def compare(left,right):
 l=lexical(left,right);s=semantic(left,right)
 return {"lexical":l,"semantic":set(s),"consensus":l&set(s)},s
def metric(pred,truth):
 tp=len(pred&truth);fp=len(pred-truth);fn=len(truth-pred)
 return {"truePairs":len(truth),"emitted":len(pred),"tp":tp,"fp":fp,"fn":fn,"precision":tp/len(pred) if pred else None,"recall":tp/len(truth) if truth else None}
controls=[];historical=[]
for pair in pairs:
 lang=pair["locale"]
 for side in ("before","after"):
  left=pair[side]["clauses"]
  right=[];truth=set()
  for i,c in enumerate(left):
   if i%7==0:continue
   # Reverse ordering and change all identifiers, retain source words;
   # deterministic deletion and explicit text edit, plus unrelated insertion.
   sec="999."+str(i+1);new={**c,"id":"CLA-"+sec,"section":sec,"text":normalized(c)}
   if i%11==0:new["text"]+=" "+("Controlled additional reporting requirement." if lang=="en" else "Exigence supplémentaire de rapport pour le test contrôlé.")
   right.append(new);truth.add((c["id"],new["id"]))
  right.reverse();right.append({"id":"CLA-999.999","section":"999.999","text":"Volcanic geology sample storage." if lang=="en" else "Stockage des échantillons de géologie volcanique."})
  methods,_=compare(left,right)
  controls.append({"locale":lang,"side":side,"sourceDigest":pair[side]["sourceDigest"],"before":len(left),"after":len(right),"truth":sorted(truth),"methods":{k:{**metric(v,truth),"pairs":sorted(v)} for k,v in methods.items()}})
 left=pair["before"]["clauses"];right=pair["after"]["clauses"];methods,ss=compare(left,right)
 candidates=[]
 for a,b in sorted(methods["lexical"]|methods["semantic"]):
  candidates.append({"beforeId":a,"afterId":b,"lexical":(a,b) in methods["lexical"],"semantic":(a,b) in methods["semantic"],"cosine":ss.get((a,b)),"legalApplicability":"UNDETERMINED","semanticEquivalenceAsserted":False,"requiresExpertReview":True})
 historical.append({"locale":lang,"sourceDigests":[pair["before"]["sourceDigest"],pair["after"]["sourceDigest"]],"before":len(left),"after":len(right),"counts":{k:len(v) for k,v in methods.items()},"candidates":candidates})
en,fr=({(r["beforeId"],r["afterId"]) for r in item["candidates"] if r["lexical"] and r["semantic"]} for item in sorted(historical,key=lambda x:x["locale"]))
union=en|fr
bilingual=[]
for a,b in sorted(union):
 conflict=any((c,d)!=(a,b) and (a==c or b==d) for c,d in union)
 bilingual.append({"beforeId":a,"afterId":b,"status":"CONFLICT_REVIEW" if conflict else "BOTH_LOCALES_CANDIDATE" if (a,b) in en&fr else "SINGLE_LOCALE_REVIEW","requiresExpertReview":True,"legalApplicability":"UNDETERMINED","semanticEquivalenceAsserted":False})
report={"schema":"aegis.semantic-directive-triage.v1","sourcePairHash":"sha256:"+hashlib.sha256(raw).hexdigest(),"model":MODEL,"revision":REV,"weightSha256":WEIGHTS,"runtime":{"torch":torch.__version__,"transformers":transformers_version,"numpy":np.__version__},"controlled":controls,"historical":historical,"bilingualReviewQueue":bilingual,"independentLabels":False,"legalAccuracyEstablished":False,"limitations":["Controlled renumber/reorder/delete/insert/edit mapping truth is constructed from original source identity, not an independent legal label.","Retrospective historical candidates are not adjudicated legal changes; no actual historical precision or recall can be calculated.","Fixed semantic similarity and margin are heuristic, not calibrated probabilities; negation, exceptions and split/merge require human review.","No runtime obligation activation; this is an offline experiment."]}
report["receiptHash"]="sha256:"+hashlib.sha256(json.dumps(report,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
print("AEGIS_SEMANTIC_DIRECTIVE "+json.dumps({"controls":[{**{k:v for k,v in c.items() if k not in ("truth","methods")},"methods":{k:{x:y for x,y in m.items() if x!="pairs"} for k,m in c["methods"].items()}} for c in controls],"historical":[{k:v for k,v in h.items() if k!="candidates"} for h in historical],"bilingual":dict(collections.Counter(r["status"] for r in bilingual)),"receiptHash":report["receiptHash"]}))
