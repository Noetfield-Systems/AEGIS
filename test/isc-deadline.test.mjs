import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DEADLINE} from '../model.mjs';
test('ISC deadline matches ISED challenge page modified 2026-11-24',async()=>{assert.equal(DEADLINE,'2026-12-08T14:00:00-05:00');const matrix=JSON.parse(await readFile(new URL('../ops/isc-e1-e6-matrix.json',import.meta.url),'utf8'));assert.equal(matrix.deadline,DEADLINE)});
