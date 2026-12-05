"""Frozen bilingual retrieval comparison: local pretrained semantic model and conservative agreement.
No training, target labels in ranking, threshold tuning, or private data transmission.
"""
import importlib.util, pathlib, json, sys, hashlib, time
import numpy as np
import torch
from transformers import AutoTokenizer, AutoModel, __version__ as transformers_version
from huggingface_hub import snapshot_download
spec=importlib.util.spec_from_file_location("lexical",pathlib.Path(__file__).with_name("benchmark-heldout-source-retrieval.py"))
lexical=importlib.util.module_from_spec(spec);spec.loader.exec_module(lexical)
MODEL="intfloat/multilingual-e5-small"
REV="fd1525a9fd15316a2d503bf26ab031a61d056e98"
torch.set_num_threads(2)
torch.manual_seed(0)
root,fr,old,out=sys.argv[1:]
docs=lexical.corpus(root,fr,old)
pack=json.loads(pathlib.Path("fixtures/heldout-source-queries-v1.json").read_text())
assert lexical.hashobj(pack)=="71682cd6ad1185518a656d4c34a87cf14dfd885977f6008687a148e682480774"
queries=pack["queries"]
assert len(docs)==392 and len(queries)==26
snapshot=pathlib.Path(snapshot_download(MODEL,revision=REV,allow_patterns=["config.json","model.safetensors","tokenizer.json","tokenizer_config.json","special_tokens_map.json","sentencepiece.bpe.model"]))
assert snapshot.name==REV
weights=snapshot/"model.safetensors"
with weights.open("rb") as stream: weight_hash=hashlib.file_digest(stream,"sha256").hexdigest()
tokenizer=AutoTokenizer.from_pretrained(snapshot,local_files_only=True,trust_remote_code=False)
model=AutoModel.from_pretrained(snapshot,local_files_only=True,trust_remote_code=False,use_safetensors=True).eval()
def encode(texts,prefix):
 vectors=[]
 with torch.inference_mode():
  for i in range(0,len(texts),8):
   batch=tokenizer([prefix+x for x in texts[i:i+8]],padding=True,truncation=True,max_length=512,return_tensors="pt")
   hidden=model(**batch).last_hidden_state
   mask=batch["attention_mask"].unsqueeze(-1)
   pooled=(hidden*mask).sum(1)/mask.sum(1).clamp_min(1)
   vectors.append(torch.nn.functional.normalize(pooled,p=2,dim=1).cpu().numpy())
 return np.concatenate(vectors)
class Combined:
 def __init__(self,ds):
  self.docs=ds;self.lex=lexical.Index(ds)
  self.ids=[d["id"] for d in ds]
  self.vectors=encode([d["text"] for d in ds],"passage: ")
 def rank(self,q,method):
  if method=="hybrid":return self.lex.rank(q,"hybrid")
  vector=encode([q],"query: ")[0]
  scores=self.vectors@vector
  order=sorted(range(len(self.ids)),key=lambda i:(-float(scores[i]),self.ids[i]))
  semantic=[self.ids[i] for i in order[:3]]
  if method=="semantic":return semantic
  if method!="section-consensus":raise ValueError(method)
  lexical_rank=self.lex.rank(q,"hybrid")
  # Fixed, label-free abstention: require identical first section, not just
  # agreement on a policy title. Return only candidates from the agreed source.
  if not lexical_rank or lexical_rank[0]!=semantic[0]:return []
  source=semantic[0].split(":")[0]
  return [x for x in lexical_rank if x.split(":")[0]==source]
start=time.perf_counter()
indices={lang:Combined([d for d in docs if d["locale"]==lang]) for lang in ("en","fr")}
build_seconds=time.perf_counter()-start
methods={}
for method in ("hybrid","semantic","section-consensus"):
 results=[lexical.measure(indices,queries,method) for _ in range(2)]
 hashes=[lexical.hashobj([{k:v for k,v in row.items() if k!="ms"} for row in result["rows"]]) for result in results]
 assert hashes[0]==hashes[1]
 result=results[0]
 result["outputHash"]=hashes[0]
 result["reproducibility"]=2
 result["positiveCoverage"]=sum(bool(row["retrieved"]) for row in result["rows"] if row["expected"])/result["positive"]
 result["answeredWrongSourceRate"]=result["incorrectSourceAttribution"]/sum(bool(row["retrieved"]) for row in result["rows"] if row["expected"]) if result["positiveCoverage"] else None
 methods[method]=result
report={"schema":"aegis.semantic-retrieval-comparison.v1","queryHash":lexical.hashobj(pack),"corpusHash":lexical.hashobj(docs),"model":MODEL,"revision":REV,"weightsSha256":weight_hash,"runtime":{"torch":torch.__version__,"transformers":transformers_version,"numpy":np.__version__},"documents":len(docs),"indexBuildSeconds":build_seconds,"methods":methods,"limitations":["Frozen historical internally authored query set, not independent prospective ground truth. No fine tuning or threshold fit. Results exploratory because earlier lexical scores were known.","Semantic arm always returns candidates; consensus abstains unless exact top section agrees. Report coverage and wrong-source errors together; abstention is not a correct positive.","Local pretrained model reads only already public captured text. Retrieval candidates are not legal interpretations or approved evidence. No production integration implied.","Model truncates at 512 tokens; no claim of complete instrument coverage."] }
path=pathlib.Path(out);path.mkdir(exist_ok=True,parents=True)
(path/"semantic-retrieval-comparison.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
print("AEGIS_SEMANTIC_RETRIEVAL "+json.dumps({**report,"methods":{k:{a:b for a,b in v.items() if a!="rows"} for k,v in methods.items()}},ensure_ascii=False))
