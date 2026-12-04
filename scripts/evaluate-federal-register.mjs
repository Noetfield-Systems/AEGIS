/** Execute native data quality metrics on original public AI Register CSV bytes.
 * No model decisions, individual labels or legal applicability inferred from inventory metadata.
 */
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {digest} from './capture-federal-sources.mjs';
import {evaluateData} from '../assurance/native.mjs';
import {contentHash} from '../assurance/replay.mjs';
export function parseCsv(text){
 if(typeof text!=='string'||text.length>20_000_000)throw TypeError('CSV size');
 text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],field='',quoted=false,closed=false;
 const emit=()=>{row.push(field);field='';closed=false;};
 const finish=()=>{emit();rows.push(row);row=[];};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
  if(c===','){emit();continue;}
  if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;finish();continue;}
  if(closed)throw TypeError('Invalid character after CSV quote');
  if(c==='"'){if(field.length)throw TypeError('Unexpected CSV quote');quoted=true;continue;}
  field+=c;
 }
 if(quoted)throw TypeError('Unclosed CSV quote');
 if(field.length||row.length||closed)finish();
 if(rows.length<2)throw TypeError('CSV requires a header and records');
 return rows;
}
export function evaluateRegister(bytes,sourceDigest){
 if(!Buffer.isBuffer(bytes)||digest(bytes)!==sourceDigest)throw TypeError('Register byte digest mismatch');
 const [header,...raw]=parseCsv(bytes.toString('utf8'));
 if(header.length<2||header.length>250||header.some(x=>!x.trim())||new Set(header).size!==header.length)throw TypeError('Invalid CSV header');
 const malformed=raw.filter(r=>r.length!==header.length).length;
 const valid=raw.filter(r=>r.length===header.length);
 if(!valid.length||valid.length>100_000)throw TypeError('Register row limit');
 const seen=new Set();let duplicates=0;
 for(const row of valid){const h=contentHash(row);if(seen.has(h))duplicates++;else seen.add(h);}
 const fields=[];const chunkReceipts=[];
 for(let offset=0;offset<header.length;offset+=40){
  const indexes=header.slice(offset,offset+40).map((_,i)=>offset+i);
  const schema=Object.fromEntries(indexes.map(i=>['field_'+i,'string']));
  const totals=Object.fromEntries(indexes.map(i=>['field_'+i,{missing:0,typeErrors:0}]));
  for(let start=0;start<valid.length;start+=500){
   const records=valid.slice(start,start+500).map(row=>Object.fromEntries(indexes.map(i=>['field_'+i,row[i].trim()])));
   const native=evaluateData({schema,records});
   chunkReceipts.push({rowStart:start,fieldStart:offset,inputHash:native.inputHash,metricReceipt:contentHash(native)});
   for(const [k,v] of Object.entries(native.metrics.fields)){totals[k].missing+=v.missing;totals[k].typeErrors+=v.typeErrors;}
  }
  for(const i of indexes){const m=totals['field_'+i];fields.push({column:header[i],...m,missingRate:Number((m.missing/valid.length).toFixed(6))});}
 }
 const result={kind:'aegis-public-register-native-data-quality',sourceDigest,rows:raw.length,validRows:valid.length,malformedRows:malformed,columns:header.length,exactDuplicateRows:duplicates,fields,chunkReceipts,independentLabelsVerified:false,representativeFederalOperationalEnvironment:false,iscEvidenceCredited:false,limitations:['Public inventory metadata, not AI model inputs or observed decision outcomes.','Native measurements quantify blank cells and CSV shape; blank does not imply noncompliance.','CSV cells are strings; no semantic validation or model accuracy is inferred.']};
 return {...result,receiptHash:contentHash(result)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const dir=process.argv[2];if(!dir)throw Error('Usage: node scripts/evaluate-federal-register.mjs CAPTURE_DIRECTORY');
 const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));
 const rec=manifest.records.find(r=>r.id==='GC_AI_REGISTER_MVP');
 if(!manifest.complete||rec?.status!=='CAPTURED_PUBLIC_BYTES'||!rec.filename||basename(rec.filename)!==rec.filename)throw Error('Verified register capture required');
 const result=evaluateRegister(await readFile(join(dir,rec.filename)),rec.sourceDigest);
 const file=join(dir,'register-native-evaluation.json');
 await writeFile(file,JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({kind:result.kind,rows:result.rows,validRows:result.validRows,malformedRows:result.malformedRows,columns:result.columns,exactDuplicateRows:result.exactDuplicateRows,receiptHash:result.receiptHash,sourceDigest:result.sourceDigest,iscEvidenceCredited:false}));
}
