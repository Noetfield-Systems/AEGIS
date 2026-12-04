import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
for(const [file,label] of [['commercial.html','Public synthetic policy-change demonstration'],['commercial-fr.html','Démonstration publique synthétique de changement de politique']]){
 test(file+' contains meaningful static scenario and no-JS evidence links',()=>{
  const html=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
  assert.ok(html.includes(label));
  assert.match(html,/<p id="preview-detail" class="ae-muted">[^<]+<\/p>/);
  assert.match(html,/<noscript>[\s\S]*?href="\/product-evidence\.json"[\s\S]*?href="\/api\/public\/demo"[\s\S]*?<\/noscript>/);
  for(const id of ['preview-label','preview-value','preview-detail','preview-status'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 });
}
