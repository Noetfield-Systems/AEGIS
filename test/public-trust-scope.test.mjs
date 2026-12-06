import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
test('public trust states the named-tenant QA scope and unverified Canadian residency in both languages',async()=>{
const [en,fr]=await Promise.all(['trust.html','trust-fr.html'].map(n=>readFile(new URL('../public/'+n,import.meta.url),'utf8')));
assert.match(en,/authenticated named-tenant Workbench/);assert.match(en,/cross-tenant denial/);assert.match(en,/residency are not established/);assert.doesNotMatch(en,/current workspace is a single-administrator/);
assert.match(fr,/locataires nommés/);assert.match(fr,/refus d’accès interlocataire/);assert.match(fr,/n’est pas établie/);assert.doesNotMatch(fr,/espace actuel est un environnement de recherche à administrateur unique/);
for(const p of [en,fr])assert.match(p,/SOC 2/);
});
