"""Build a versioned candidate corpus from preserved original bytes, not a legal interpretation."""
import argparse, hashlib, html, json, re, pathlib, urllib.parse
from html.parser import HTMLParser
def digest(b): return "sha256:"+hashlib.sha256(b).hexdigest()
def canon(x): return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()
class Text(HTMLParser):
 def __init__(self): super().__init__(convert_charrefs=True);self.parts=[]
 def handle_data(self,data): self.parts.append(data)
def plain(s):
 p=Text();p.feed(s);return " ".join(" ".join(p.parts).split())
def read_capture(directory,manifest):
 out={}
 for row in manifest["records"]:
  name=row["filename"];assert pathlib.Path(name).name==name
  raw=(directory/name).read_bytes();assert digest(raw)==row["sourceDigest"]
  out[row["id"]]=(row,raw)
 return out
def passage(raw,anchor,section,kind):
 needle=anchor.encode();offset=raw.find(needle)
 if offset<0 or raw.find(needle,offset+len(needle))>=0: raise ValueError("Missing or ambiguous anchor "+anchor)
 if anchor.startswith('id="cla'):
  begin=raw.rfind(b"<",0,offset); end=raw.find(b"</li>",offset)
  if begin<0 or end<0: raise ValueError("Clause boundary missing "+section)
  segment=raw[begin:end+5]; start=begin
 elif kind=="DATA_FIELD":
  start=offset;segment=needle
 else:
  start=offset;segment=needle
 return {"byteStart":start,"byteEndExclusive":start+len(segment),"passageDigest":digest(segment),"text":plain(segment.decode("utf-8"))}
def main():
 p=argparse.ArgumentParser();p.add_argument("capture");p.add_argument("french");p.add_argument("output");args=p.parse_args()
 root=pathlib.Path(args.capture); frroot=pathlib.Path(args.french)
 en=read_capture(root,json.loads((root/"manifest.json").read_text()))
 fr=read_capture(frroot,json.loads((frroot/"manifest.json").read_text()))
 mapping=json.loads(pathlib.Path("ops/policy-mappings/FEDERAL_trace_v1.json").read_text())
 rows=[]
 for item in mapping["entries"]:
  sid=item["sourceId"];record,raw=en[sid]
  a=passage(raw,item["anchor"],item["section"],item["kind"])
  row={"id":sid+":"+item["section"]+":"+item["controlId"],"sourceId":sid,"section":item["section"],"kind":item["kind"],"candidateControlId":item["controlId"],"status":"CANDIDATE_ONLY","en":{**a,"sourceDigest":record["sourceDigest"],"sourceUrl":record["finalUrl"]},"fr":None,"alignment":"PENDING"}
  if sid in fr and item["anchor"].startswith('id="cla'):
   frec,fraw=fr[sid]
   try:
    fa=passage(fraw,item["anchor"],item["section"],item["kind"])
    row["fr"]={**fa,"sourceDigest":frec["sourceDigest"],"sourceUrl":frec["finalUrl"]};row["alignment"]="SAME_SECTION_ID_NOT_HUMAN_VALIDATED"
   except ValueError: pass
  rows.append(row)
 sources=[]
 for sid,(record,raw) in en.items():
  sources.append({"id":sid,"en":{"url":record["finalUrl"],"digest":record["sourceDigest"],"bytes":len(raw)},"fr":({"url":fr[sid][0]["finalUrl"],"digest":fr[sid][0]["sourceDigest"],"bytes":len(fr[sid][1])} if sid in fr else None),"authority":"OFFICIAL_PUBLICATION_BYTES","effectiveVersion":None})
 result={"schema":"aegis.canadian-governance-corpus.v1","version":"2026-12-04.1","sources":sources,"entries":rows,"legalApplicability":"UNDETERMINED","humanApproval":False,"limitations":["French documents are captured separately; same-section alignment is not a translation-equivalence review.","Non-clause anchors are contextual references, not extracted normative clauses.","No inference of current effective version or legal compliance."]}
 result["receiptHash"]=digest(canon(result));out=pathlib.Path(args.output);out.mkdir(parents=True,exist_ok=True);(out/"governance-corpus.json").write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
 print(json.dumps({"englishSources":len(en),"frenchSources":len(fr),"anchors":len(rows),"alignedSections":sum(x["fr"] is not None for x in rows),"receiptHash":result["receiptHash"]}))
if __name__=="__main__":main()
