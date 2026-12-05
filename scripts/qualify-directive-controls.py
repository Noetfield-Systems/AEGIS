"""Execute controlled identity/edit checks on each preserved EN/FR capture.
These are tests of textual behavior, not independently labelled legal equivalence."""
import copy,hashlib,json,pathlib,subprocess,sys
from align_directive_clauses import align
src,out=map(pathlib.Path,sys.argv[1:])
raw=src.read_bytes()
data=json.loads(raw)
results=[]
for pair in data['pairs']:
    for side in ('before','after'):
        original=pair[side]['clauses']
        identity=align(original,copy.deepcopy(original))
        assert len(identity)==len(original) and all(x['status']=='EXACT_UNCHANGED' for x in identity)
        edit=copy.deepcopy(original)
        edit[0]['text']+=' [Constructed test edit; not an official obligation.]'
        rows=align(original,edit)
        changes=[x for x in rows if x['status']!='EXACT_UNCHANGED']
        assert len(changes)==1 and changes[0]['beforeId']==changes[0]['afterId']==original[0]['id'],changes
        assert not any(x['semanticEquivalenceAsserted'] for x in rows)
        results.append({'locale':pair['locale'],'side':side,'sourceDigest':pair[side]['sourceDigest'],'clauses':len(original),'identicalChanges':0,'knownEditChanges':1,'knownEditStatus':changes[0]['status']})
assert len(results)==4
native=json.loads(subprocess.check_output(['node','scripts/control-native-policy-diff.mjs',str(src)],text=True))
report={'schema':'aegis.directive-controlled-pair-qualification.v1','sourcePairFileSha256':'sha256:'+hashlib.sha256(raw).hexdigest(),'lexicalAlignment':results,'nativeSameIdDiff':native,'controlledChecks':16,'passed':16,'independentLabels':False,'semanticLegalAccuracyEstablished':False,'limitations':['Identical and single constructed text edits on preserved bilingual extracted clauses; not independent legal ground truth.','No conclusion about actual historical semantic changes, extraction completeness or bilingual equivalence.','The historical 81 candidate records remain textual same-ID records, not adjudicated changed obligations.']}
out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print('AEGIS_DIRECTIVE_CONTROL_PAIR_PASS '+json.dumps(report))
