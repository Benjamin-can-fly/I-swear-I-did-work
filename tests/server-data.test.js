import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
const fixture=id=>({version:1,records:[],tasks:[{id,title:id,notes:'',project:'',due:'',priority:'normal',status:'next',recordId:'',createdAt:'2026-12-07T00:00:00Z'}]});
const waitMessage=(child,type)=>new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>finish(Error('Server test did not reach '+type)),5000);
 const message=value=>{if(value?.type===type)finish(null,value);};
 const error=err=>finish(err);
 function finish(err,value){clearTimeout(timer);child.off('message',message);child.off('error',error);err?reject(err):resolve(value);}
 child.on('message',message);child.on('error',error);
});

test('a concurrent GET returns a data snapshot matching its revision and stale saves cannot discard updates', {timeout:20000},async t=>{
 const directory=await mkdtemp(path.join(tmpdir(),'work-log-server-test-'));
 let child;
 t.after(async()=>{
  if(child&&child.exitCode===null){const exited=new Promise(resolve=>child.once('exit',resolve));child.kill();await exited;}
  assert.equal(path.dirname(directory),path.resolve(tmpdir()));assert.ok(path.basename(directory).startsWith('work-log-server-test-'));
  await rm(directory,{recursive:true,force:true});
 });
 const socket=createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
 const hook=path.join(directory,'hold-read.mjs');
 // Hold one completed filesystem read before delivery, reproducing an I/O
 // completion that reaches GET after a concurrent PUT has already committed.
 await writeFile(hook,`import fs from 'node:fs/promises';
import path from 'node:path';
import {syncBuiltinESMExports} from 'node:module';
const read=fs.readFile;let hold=false,release;
process.on('message',m=>{if(m.type==='hold-next-read'){hold=true;process.send({type:'hold-ready'});}if(m.type==='release-read')release?.();});
fs.readFile=async(...args)=>{const value=await read(...args);if(hold&&path.resolve(String(args[0]))===path.join(process.env.DATA_DIR,'journal.json')){hold=false;await new Promise(resolve=>{release=resolve;process.send({type:'read-held'});});}return value;};
syncBuiltinESMExports();
`);
 await writeFile(path.join(directory,'journal.json'),JSON.stringify(fixture('original')));
 child=fork(path.join(root,'server/index.js'),[],{cwd:root,silent:true,windowsHide:true,execArgv:['--import',pathToFileURL(hook).href],env:{...process.env,PORT:String(port),DATA_DIR:directory,WORKLOG_CAPTURE_CONFIG:path.join(directory,'capture-provider.json'),GEMINI_API_KEY:'',SILICONFLOW_API_KEY:'',PARENT_PID:'',INSTANCE_TOKEN:'data-race-test'}});
 await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Test server startup timed out')),5000);child.stdout.on('data',part=>{output+=part;if(output.includes('WORKJOURNAL_READY data-race-test')){clearTimeout(timer);resolve();}});child.once('error',err=>{clearTimeout(timer);reject(err);});});
 const url=`http://127.0.0.1:${port}/api/data`,get=()=>fetch(url).then(async response=>{assert.equal(response.status,200);return response.json();});
 const put=(data,revision)=>fetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,revision})});
 const initial=await get();assert.equal(initial.revision,0);
 const armed=waitMessage(child,'hold-ready');child.send({type:'hold-next-read'});await armed;
 const held=waitMessage(child,'read-held'),pendingRead=get();await held;
 const updated=fixture('committed-in-another-window');const write=await put(updated,0);assert.equal(write.status,200);assert.equal((await write.json()).revision,1);
 child.send({type:'release-read'});
 const snapshot=await pendingRead;
 assert.deepEqual(snapshot,{data:updated,revision:1});
 const stale=await put(fixture('stale-window'),initial.revision);assert.equal(stale.status,409);
 assert.deepEqual(await get(),{data:updated,revision:1});
 const merged={...snapshot.data,tasks:[...snapshot.data.tasks,...fixture('new-task').tasks]};
 const saved=await put(merged,snapshot.revision);assert.equal(saved.status,200);
 assert.deepEqual(await get(),{data:merged,revision:2});
});
