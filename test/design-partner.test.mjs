import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
for(const file of ['commercial.html','commercial-fr.html'])test(file+' offers free guided evaluation without removing paid pilot',()=>{
 const s=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
 assert.match(s,/href="#design-partner"/);
 const section=s.slice(s.indexOf('id="design-partner"'),s.indexOf('id="pilot"'));
 assert.match(section,/25 minutes/);
 assert.match(section,/utm_campaign=founding-design-partner#collab-apply/);
 assert.match(section,/https:\/\/www\.noetfield\.com\/work-with-us\//);
 assert.doesNotMatch(section,/href="\/(?:workbench|login)(?:[?#\/"]|$)|<form/);
 assert.match(section,/href="\/api\/public\/workbench-report\?lang=(?:en|fr)&amp;scenario=combined"/);
 assert.match(section,/href="\/product-evidence\.json"/);
 assert.match(s,/id="pilot"/);assert.match(s,/utm_campaign=reliability-pilot#collab-apply/);
});
