import json,pathlib,hashlib,re,sys
from html.parser import HTMLParser
def digest(b):return 'sha256:'+hashlib.sha256(b).hexdigest()
class Text(HTMLParser):
 def __init__(self):super().__init__(convert_charrefs=True);self.parts=[]
 def handle_data(self,d):self.parts.append(d)
def read(root,rec):
 raw=(root/rec['filename']).read_bytes();assert digest(raw)==rec['sourceDigest'];out=[]
 for m in re.finditer(rb'<li\b[^>]*\bid="cla([0-9.]+)"[^>]*>',raw):
  end=re.search(rb'<(?:ul|ol)\b|</li>',raw[m.end():],re.I)
  if not end:continue
  data=raw[m.end():m.end()+end.start()];p=Text();p.feed(data.decode('utf8'));t=' '.join(' '.join(p.parts).split());sec=m[1].decode()
  if len(t)>len(sec)+1:out.append({'id':'CLA-'+sec,'section':sec,'text':t})
 assert len({x['id'] for x in out})==len(out) and 30<=len(out)<=100
 return {'sourceDigest':rec['sourceDigest'],'clauses':out}
orig,fr,arch,out=map(pathlib.Path,sys.argv[1:]);a=json.loads((arch/'manifest.json').read_text());pairs=[]
for locale,root in [('en',orig),('fr',fr)]:
 old=next((x for x in a['records'] if x['locale']==locale and x['status']=='CAPTURED_ARCHIVED_PUBLICATION'),None)
 if not old:continue
 current=next(x for x in json.loads((root/'manifest.json').read_text())['records'] if x['id']=='DIRECTIVE_ADM')
 pairs.append({'locale':locale,'before':{'version':'archive-2023-04-24',**read(arch,old)},'after':{'version':'current-captured-2025-06-24',**read(root,current)}})
(out/'policy-version-pairs.json').write_text(json.dumps({'pairs':pairs,'archiveAcquisition':a},ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'versionPairs':len(pairs),'clauses':[[x['locale'],len(x['before']['clauses']),len(x['after']['clauses'])] for x in pairs]}))
