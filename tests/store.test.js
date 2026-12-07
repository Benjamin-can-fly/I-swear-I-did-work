import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const task=(id)=>({id,title:id,notes:'',project:'',due:'',priority:'normal',status:'next',recordId:'',createdAt:'2026-12-07T00:00:00Z'});
const data=(id)=>({version:1,records:[],tasks:[task(id)]});
async function isolated(t){
 const directory=await mkdtemp(path.join(os.tmpdir(),'work-log-store-test-'));
 t.after(async()=>{assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));assert.ok(path.basename(directory).startsWith('work-log-store-test-'));await rm(directory,{recursive:true,force:true});});
 const prior=process.env.DATA_DIR;process.env.DATA_DIR=directory;
 try{return {directory,...await import('../server/store.js?test='+crypto.randomUUID())};}
 finally{if(prior===undefined)delete process.env.DATA_DIR;else process.env.DATA_DIR=prior;}
}

test('queued storage owns the validated snapshot and preserves the immediately previous save',async t=>{
 const store=await isolated(t),first=data('first'),second=data('second');
 const firstSave=store.saveData(first);first.tasks[0].title='changed after save';
 const secondSave=store.saveData(second);second.tasks.push({id:'invalid mutation'});
 await Promise.all([firstSave,secondSave]);
 assert.deepEqual(await store.readData(),data('second'));
 assert.deepEqual(JSON.parse(await readFile(path.join(store.directory,'journal.previous.json'),'utf8')),data('first'));
});

test('a failed write preserves saved data and the queue can save again',async t=>{
 const store=await isolated(t);await store.saveData(data('original'));
 const blockedTemporaryFile=path.join(store.directory,'journal.json.tmp');await mkdir(blockedTemporaryFile);
 await assert.rejects(store.saveData(data('rejected')));
 assert.deepEqual(await store.readData(),data('original'));
 await rm(blockedTemporaryFile,{recursive:true});
 await store.saveData(data('recovered'));assert.deepEqual(await store.readData(),data('recovered'));
 assert.deepEqual(JSON.parse(await readFile(path.join(store.directory,'journal.previous.json'),'utf8')),data('original'));
});

test('invalid writes and unreadable existing data never silently become an empty journal',async t=>{
 const store=await isolated(t);await store.saveData(data('preserved'));
 assert.throws(()=>store.saveData({version:1,records:[],tasks:[{id:'invalid'}]}));
 assert.deepEqual(await store.readData(),data('preserved'));
 const file=path.join(store.directory,'journal.json');await writeFile(file,'{broken JSON','utf8');
 await assert.rejects(store.readData(),/已保留原文件/);
 assert.equal(await readFile(file,'utf8'),'{broken JSON');
});
