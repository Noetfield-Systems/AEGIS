import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
for(const file of ['commercial.html','commercial-fr.html'])test(file+' offers only complimentary research evaluation during ISC application',()=>{
 const s=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
 assert.match(s,/href="#design-partner"/);
 const end=s.indexOf('id="research-program"');
 const start=s.indexOf('id="design-partner"');
 assert.ok(start>=0&&end>start,'research evaluation section missing or out of order');
 const section=s.slice(start,end);
 assert.match(section,/25 minutes/);
 assert.match(section,/mailto:operations@noetfield\.com/);
 assert.match(section,/workbench-report/);
 assert.match(section,/product-evidence\.json/);
 assert.match(s,/id="research-program"/);
 assert.doesNotMatch(s,/buy\.stripe\.com|dossier-checkout|reliability-pilot|US\$|3 500 \$ US/i);
});
