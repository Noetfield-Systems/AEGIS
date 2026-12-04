import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import net from 'node:net';import {randomBytes} from 'node:crypto';
test('startup production qualification exercises actual private HTTP and isolated restore', {timeout:20000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'aegis-qualify-'));const port=await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})});
 const proc=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,ADMIN_PASSWORD:'ci-'+randomBytes(20).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex'),AEGIS_QUALIFY_ON_START:'1'},stdio:['ignore','pipe','pipe']});
 t.after(async()=>{proc.kill('SIGTERM');await rm(dir,{recursive:true,force:true})});
 const result=await new Promise((resolve,reject)=>{let s='',err='';proc.stderr.on('data',x=>err+=x.toString());proc.stdout.on('data',x=>{s+=x.toString();const l=s.split('\n').find(x=>x.startsWith('AEGIS_PRODUCTION_QUALIFICATION '));if(l)resolve(JSON.parse(l.slice('AEGIS_PRODUCTION_QUALIFICATION '.length)))});proc.once('exit',code=>reject(Error('Process exited '+code+' '+err)))});
 assert.equal(result.status,'PASS',JSON.stringify(result));assert.equal(result.steps.length,15);assert.equal(result.privateDataLogged,false);
});
