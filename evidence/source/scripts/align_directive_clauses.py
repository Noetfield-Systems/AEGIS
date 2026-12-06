"""Conservative clause alignment for existing captured directive version pairs.
Exact text identity is not legal equivalence; lexical candidates never activate obligations.
"""
import collections
import difflib
import hashlib
import json
import pathlib
import re
import sys
import unicodedata

def normalized(clause):
    text = unicodedata.normalize('NFC', clause['text'])
    section = re.escape(clause['section'])
    # Remove only an explicit leading clause identifier, not numerals in the obligation.
    text = re.sub(r'^\s*' + section + r'(?:\s+|[.)]\s+)', '', text, count=1)
    return ' '.join(text.split())

def score(a,b):
    if not a or not b:
        return 0.0
    sa=set(re.findall(r'\w+',a.casefold()))
    sb=set(re.findall(r'\w+',b.casefold()))
    j=len(sa&sb)/len(sa|sb) if sa|sb else 0.0
    return round((j+difflib.SequenceMatcher(None,a,b,autojunk=False).ratio())/2,6)

def align(before,after):
    old={x['id']:x for x in before}
    new={x['id']:x for x in after}
    assert len(old)==len(before) and len(new)==len(after)
    left={k:normalized(v) for k,v in old.items()}
    right={k:normalized(v) for k,v in new.items()}
    lo=collections.defaultdict(list)
    rn=collections.defaultdict(list)
    for k,v in left.items():
        if v: lo[v].append(k)
    for k,v in right.items():
        if v: rn[v].append(k)
    rows=[];used_old=set();used_new=set()
    def emit(a,b,status,similarity=None):
        rows.append({'beforeId':a,'afterId':b,'status':status,'similarity':similarity,
                     'beforeTextHash':('sha256:'+hashlib.sha256(old[a]['text'].encode()).hexdigest()) if a else None,
                     'afterTextHash':('sha256:'+hashlib.sha256(new[b]['text'].encode()).hexdigest()) if b else None,
                     'legalApplicability':'UNDETERMINED','semanticEquivalenceAsserted':False})
        if a: used_old.add(a)
        if b: used_new.add(b)
    # Exact same-ID text is unambiguous even when a document repeats the same clause text.
    for a in sorted(set(old)&set(new)):
        if old[a]['text']==new[a]['text'] and left[a]:
            emit(a,a,'EXACT_UNCHANGED',1.0)
    # Resolve unique normalized matches globally before any same-ID modified candidates.
    for text, ids in sorted(lo.items()):
        if len(ids)==1 and len(rn.get(text,[]))==1:
            a,b=ids[0],rn[text][0]
            if a in used_old or b in used_new:continue
            status=('EXACT_UNCHANGED' if old[a]['text']==new[b]['text'] else 'FORMAT_NORMALIZED_MATCH') if a==b else 'RENUMBERED_NORMALIZED_MATCH'
            emit(a,b,status,1.0)
    remaining_old=[k for k in sorted(old) if k not in used_old]
    remaining_new=[k for k in sorted(new) if k not in used_new]
    # Mutual best lexical candidate with a margin; no semantic or legal conclusion.
    matrix={(a,b):score(left[a],right[b]) for a in remaining_old for b in remaining_new}
    def best(pairs):
        ranking=sorted(pairs,key=lambda x:(-x[1],x[0]))
        if not ranking:return None
        key,value=ranking[0]
        second=ranking[1][1] if len(ranking)>1 else 0
        return key if value>=.72 and value-second>=.08 else None
    for a in remaining_old:
        b=best([(b,matrix[a,b]) for b in remaining_new])
        if b and b not in used_new and best([(i,matrix[i,b]) for i in remaining_old])==a:
            emit(a,b,'LEXICAL_CHANGE_CANDIDATE_SAME_ID' if a==b else 'LEXICAL_CHANGE_CANDIDATE_RENUMBERED',matrix[a,b])
    # Do not silently promote same-ID text changes to equivalent clauses.
    for a in sorted(set(old)&set(new)):
        if a not in used_old and a not in used_new:
            emit(a,a,'SAME_ID_UNRESOLVED_TEXT_CHANGE',matrix.get((a,a),0.0))
    for a in sorted(old):
        if a not in used_old:emit(a,None,'UNRESOLVED_PRIOR_CLAUSE')
    for b in sorted(new):
        if b not in used_new:emit(None,b,'UNRESOLVED_CURRENT_CLAUSE')
    assert len(used_old)==len(old) and len(used_new)==len(new)
    return rows

def bilingual_review_queue(results):
    """Corroboration is a triage signal, never semantic equivalence or an approved mapping."""
    per_locale={}
    for result in results:
        per_locale[result['locale']]={(r['beforeId'],r['afterId']):r for r in result['rows']
            if r['status'].startswith('LEXICAL_CHANGE_CANDIDATE') or r['status'] in
            ('EXACT_UNCHANGED','FORMAT_NORMALIZED_MATCH','RENUMBERED_NORMALIZED_MATCH')}
    en,fr=per_locale.get('en',{}),per_locale.get('fr',{})
    queue=[]
    for key in sorted(set(en)|set(fr)):
        a,b=key
        both=key in en and key in fr
        conflict=any(k!=key and (k[0]==a or k[1]==b) for k in set(en)|set(fr))
        status='CONFLICT_REVIEW' if conflict else 'BILINGUAL_CANDIDATE_CORROBORATED' if both else 'SINGLE_LOCALE_ABSTAIN'
        queue.append({'beforeId':a,'afterId':b,'status':status,'locales':[l for l,rows in [('en',en),('fr',fr)] if key in rows],
                      'semanticEquivalenceAsserted':False,'legalApplicability':'UNDETERMINED','requiresExpertReview':True})
    return queue

def main(input_path,out_path):
    source=pathlib.Path(input_path).read_bytes()
    data=json.loads(source);results=[]
    for pair in data['pairs']:
        before,after=pair['before']['clauses'],pair['after']['clauses']
        rows=align(before,after)
        # Baseline: same identifier plus exact raw text only.
        baseline={x['id']:x['text'] for x in before}
        same_id_exact=sum(baseline.get(x['id'])==x['text'] for x in after)
        counts=dict(sorted(collections.Counter(x['status'] for x in rows).items()))
        results.append({'locale':pair['locale'],'sourceDigests':[pair['before']['sourceDigest'],pair['after']['sourceDigest']],
          'oldClauses':len(before),'newClauses':len(after),'sameIdExactTextBaseline':same_id_exact,'counts':counts,'rows':rows})
    report={'schema':'aegis.directive-clause-alignment.v1','sourcePairsDigest':'sha256:'+hashlib.sha256(source).hexdigest(),
      'results':results,'independentLabels':False,'legalApplicabilityValidated':False,'limitations':['Normalized textual identity is not legal or semantic equivalence; exact source bytes retained separately.','Lexical scores are candidates only; duplicates, split/merged clauses, exceptions and ambiguous matches require expert review.','Agent03 frozen cases evaluate controlled findings and authorization, not independently labelled clause alignment. No precision/recall or semantic-superiority claim.']}
    queue=bilingual_review_queue(results)
    report['bilingualReviewQueue']=queue
    report['bilingualReviewCounts']=dict(sorted(collections.Counter(x['status'] for x in queue).items()))
    raw=json.dumps(report,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
    report['receiptHash']='sha256:'+hashlib.sha256(raw).hexdigest()
    pathlib.Path(out_path).write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print('AEGIS_DIRECTIVE_ALIGNMENT '+json.dumps({'results':[{k:v for k,v in x.items() if k!='rows'} for x in results],'bilingualReviewCounts':report['bilingualReviewCounts'],'receiptHash':report['receiptHash']}))

if __name__=='__main__':
    main(*sys.argv[1:])
