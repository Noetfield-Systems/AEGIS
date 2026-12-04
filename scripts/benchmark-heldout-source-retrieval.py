"""Extend PR54: locate sections, not interpret law. No labels used in ranking."""
import collections, hashlib, json, math, pathlib, re, sys, time, unicodedata
from html.parser import HTMLParser
import importlib.util
spec=importlib.util.spec_from_file_location('prior',pathlib.Path(__file__).with_name('benchmark-governance-corpus.py')); prior=importlib.util.module_from_spec(spec);spec.loader.exec_module(prior)
hashobj=prior.hashobj

class Text(HTMLParser):
 def __init__(self): super().__init__(convert_charrefs=True);self.parts=[]
 def handle_data(self,data): self.parts.append(data)
def tok(s):
 normalized=''.join(x for x in unicodedata.normalize('NFKD',s.lower()) if not unicodedata.combining(x))
 return [x for x in re.findall(r"[^\W_]+",normalized,re.UNICODE) if len(x)>2 and x not in STOP]
STOP=set('the and for that this with are was were from can may which what where how when does about into each their will les des une est sont pour dans avec par sur aux qui que quel quelle quels quelles dont cette ces leur entre doit des ses plus tous tout peut non'.split())
def corpus(root,frroot,prior_path):
 old=json.loads(pathlib.Path(prior_path).read_text());known={(x['sourceId'],x['section']) for x in old['entries']}
 docs=[]
 for locale,directory in [('en',root),('fr',frroot)]:
  directory=pathlib.Path(directory);manifest=json.loads((directory/'manifest.json').read_text())
  for rec in manifest['records']:
   if rec['id'] not in ('DIRECTIVE_ADM','POLICY_SERVICE_DIGITAL'):continue
   raw=(directory/rec['filename']).read_bytes();assert 'sha256:'+hashlib.sha256(raw).hexdigest()==rec['sourceDigest']
   for match in re.finditer(rb'<li\b[^>]*\bid="cla([0-9.]+)"[^>]*>',raw):
    end=re.search(rb'<(?:ul|ol)\b|</li>',raw[match.end():],re.I)
    if not end:continue
    segment=raw[match.end():match.end()+end.start()];p=Text();p.feed(segment.decode('utf8'));text=' '.join(' '.join(p.parts).split())
    sec=match[1].decode();doc={'id':rec['id']+':'+sec,'locale':locale,'text':text,'source':rec['id'],'section':sec,'sourceDigest':rec['sourceDigest'],'byteStart':match.end(),'byteEndExclusive':match.end()+end.start(),'heldOutFromPR54':(rec['id'],sec) not in known}
    if len(tok(text))>2:docs.append(doc)
 assert len({(d['id'],d['locale']) for d in docs})==len(docs)
 return docs
def charv(s):
 s=' '.join(tok(s));return collections.Counter(s[i:i+3] for i in range(max(0,len(s)-2)))
class Index:
 def __init__(self,docs):
  self.docs=docs;self.words=[collections.Counter(tok(x['text'])) for x in docs];self.chars=[charv(x['text']) for x in docs]
  self.n=len(docs);self.avg=sum(sum(x.values()) for x in self.words)/self.n;self.df=collections.Counter(k for x in self.words for k in x)
  self.idf={k:math.log(1+(self.n-n+.5)/(n+.5)) for k,n in self.df.items()}
 def rank(self,query,method):
  q=tok(query);qc=charv(query);scores=[]
  for i,d in enumerate(self.docs):
   w=self.words[i];dl=sum(w.values());bm=sum(self.idf.get(k,0)*(w[k]*2.2)/(w[k]+1.2*(.25+.75*dl/self.avg)) for k in set(q) if w[k])
   ch=prior.cos(qc,self.chars[i]);kw=len(set(q)&w.keys());scores.append((i,bm,ch,kw))
  if method=='bm25':rank=sorted(scores,key=lambda x:(-x[1],self.docs[x[0]]['id']));accept=rank[0][1]>=2
  elif method=='keyword':rank=sorted(scores,key=lambda x:(-x[3],self.docs[x[0]]['id']));accept=rank[0][3]>=2
  elif method=='trigram':rank=sorted(scores,key=lambda x:(-x[2],self.docs[x[0]]['id']));accept=rank[0][2]>=.15
  else:
   # Source-aware retrieval: preserve language and exact authoritative section attribution.
   # Hybrid RRF over BM25 and trigram rankings; no expected labels or source hints supplied.
   br=sorted(scores,key=lambda x:(-x[1],self.docs[x[0]]['id']));cr=sorted(scores,key=lambda x:(-x[2],self.docs[x[0]]['id']))
   ranks=[{x[0]:j for j,x in enumerate(rr)} for rr in (br,cr)]
   rank=sorted(scores,key=lambda x:(-sum(1/(20+1+rr[x[0]]) for rr in ranks),self.docs[x[0]]['id']))
   accept=rank[0][1]>=2 and rank[0][2]>=.08
  return [self.docs[x[0]]['id'] for x in rank[:3]] if accept else []
def measure(indices,queries,method):
 rows=[]
 for q in queries:
  start=time.perf_counter_ns();found=indices[q['locale']].rank(q['query'],method);ns=time.perf_counter_ns()-start;target=set(q['expected']);hits=[x in target for x in found]
  rows.append({'id':q['id'],'locale':q['locale'],'expected':q['expected'],'retrieved':found,'abstained':not found,'precision3':sum(hits)/3,'recall3':sum(hits)/len(target) if target else None,'rr':next((1/(i+1) for i,v in enumerate(hits) if v),0),'ndcg3':sum(v/math.log2(i+2) for i,v in enumerate(hits))/sum(1/math.log2(i+2) for i in range(min(3,len(target)))) if target else None,'wrongSource':bool(found and target and found[0].split(':')[0] not in {x.split(':')[0] for x in target}),'top1':bool(found and found[0] in target),'ms':ns/1e6})
 pos=[x for x in rows if x['expected']];neg=[x for x in rows if not x['expected']];answered=[x for x in rows if not x['abstained']]
 avg=lambda k:sum(x[k] for x in pos)/len(pos)
 return {'queries':len(rows),'positive':len(pos),'negative':len(neg),'top1Correct':sum(x['top1'] for x in pos),'precisionAt3':avg('precision3'),'recallAt3':avg('recall3'),'mrr':avg('rr'),'ndcgAt3':avg('ndcg3'),'abstained':sum(x['abstained'] for x in rows),'negativeAbstentions':sum(x['abstained'] for x in neg),'incorrectSourceAttribution':sum(x['wrongSource'] for x in pos),'selectiveTop1Accuracy':sum(x['top1'] for x in answered)/len(answered) if answered else None,'medianQueryMs':sorted(x['ms'] for x in rows)[len(rows)//2],'rows':rows}
def main():
 root,fr,old,out=sys.argv[1:];docs=corpus(root,fr,old);pack=json.loads(pathlib.Path('fixtures/heldout-source-queries-v1.json').read_text());queries=pack['queries']
 by={(x['locale'],x['id']):x for x in docs}
 assert all((q['locale'],id) in by and by[q['locale'],id]['heldOutFromPR54'] for q in queries for id in q['expected'])
 indices={lang:Index([x for x in docs if x['locale']==lang]) for lang in ('en','fr')}
 methods={}
 for method in ('keyword','bm25','trigram','hybrid'):
  runs=[measure(indices,queries,method) for _ in range(5)];hashes=[hashobj([{k:v for k,v in x.items() if k!='ms'} for x in run['rows']]) for run in runs];assert len(set(hashes))==1
  methods[method]={**runs[0],'medianQueryMs':sorted(x['medianQueryMs'] for x in runs)[2],'reproducibility':5,'outputHash':hashes[0]}
 report={'schema':'aegis.heldout-source-retrieval.v1','queryHash':hashobj(pack),'labelProvenance':pack['labelProvenance'],'documents':len(docs),'heldOutRelevantSections':len({id for q in queries for id in q['expected']}),'methods':methods,'embeddingBaseline':'NOT_EXECUTED: no qualified pretrained model available in existing runner; trigram is lexical, not semantic','limitations':['Frozen before execution by implementation agent, not independent or blind.','No tuning on held-out queries. Ranking corpus includes target sections because this is retrieval, not a training split.','Relevance labels identify source locations, not legal answers; incomplete judgments may penalize legitimate alternative sections.','Only two policy instruments, both languages; no assertion of full federal corpus coverage.']}
 path=pathlib.Path(out);path.mkdir(exist_ok=True,parents=True);(path/'heldout-source-retrieval.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');(path/'section-index.json').write_text(json.dumps(docs,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps({**report,'methods':{k:{a:b for a,b in v.items() if a!='rows'} for k,v in methods.items()}},ensure_ascii=False))
if __name__=='__main__':main()
