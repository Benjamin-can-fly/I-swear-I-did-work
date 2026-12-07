import assert from 'node:assert/strict';
import {webkit} from '@playwright/test';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url)),directory=await mkdtemp(path.join(tmpdir(),'work-log-deadline-webkit-'));
const socket=createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
const base=`http://127.0.0.1:${port}`,server=spawn(process.execPath,['server/index.js'],{cwd:root,windowsHide:true,stdio:'pipe',env:{...process.env,PORT:String(port),DATA_DIR:directory,WORKLOG_CAPTURE_CONFIG:path.join(directory,'capture.json'),WORKLOG_CAPTURE_OFFLINE:'1',GEMINI_API_KEY:'',SILICONFLOW_API_KEY:'',PARENT_PID:'',INSTANCE_TOKEN:'deadline-webkit'}});
let browser;
const get=async()=>{const response=await fetch(base+'/api/data');assert.equal(response.status,200);return response.json();};
async function fresh(reducedMotion='no-preference'){
 const {revision}=await get(),cleared=await fetch(base+'/api/data',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,data:{version:1,records:[],tasks:[]}})});assert.equal(cleared.status,200);
 const context=await browser.newContext({viewport:{width:1440,height:960},timezoneId:'Asia/Shanghai',reducedMotion}),page=await context.newPage();page.setDefaultTimeout(10000);
 await page.addInitScript(()=>{
  window.workJournalDesktop=true;window.workJournalPlatform='mac';window.__bridgeMessages=[];window.__validationEvents=[];window.__pageErrors=[];
  const listeners=new Set();window.chrome={webview:{addEventListener:(type,callback)=>{if(type==='message')listeners.add(callback);},postMessage:message=>{
   window.__bridgeMessages.push({type:message.type,at:performance.now()});if(message.type==='app-ready')window.__workLogReady=true;
   // Only the transport acknowledgement is simulated. This test does not
   // exercise macOS PDF creation, notifications, signing, or native WKWebView.
   if(message.type==='export-report')setTimeout(()=>{for(const callback of listeners)callback({data:{type:'report-result',success:true,message:'Test bridge acknowledgement'}});},25);
  }}};
  document.addEventListener('invalid',event=>window.__validationEvents.push({type:'invalid',name:event.target.name,message:event.target.validationMessage,at:performance.now()}),true);
  document.addEventListener('submit',event=>window.__validationEvents.push({type:'submit',form:event.target.id,at:performance.now()}),true);
  window.addEventListener('error',event=>window.__pageErrors.push(event.message));
 });
 await page.goto(base);await page.waitForFunction(()=>window.__workLogReady===true&&document.querySelector('#record-form'));
 return {context,page};
}
const idle=page=>page.waitForFunction(()=>{const form=document.querySelector('#task-form'),button=form.querySelector('[type=submit]');return !form.inert&&!button.disabled&&!button.hasAttribute('aria-busy');});
const state=page=>page.evaluate(()=>{const form=document.querySelector('#task-form'),button=form.querySelector('[type=submit]');return {title:form.querySelector('.composer-title').textContent,content:form.elements.content.value,minute:form.elements.deadlineMinute.value,dueTime:form.elements.dueTime.value,disabled:button.disabled,inert:form.inert,busy:button.getAttribute('aria-busy'),toast:document.querySelector('#toast span').textContent,events:window.__validationEvents,errors:window.__pageErrors};});
const results=[];
try{
 await new Promise((resolve,reject)=>{let output='';const timeout=setTimeout(()=>reject(Error('Test server startup timed out')),10000);server.stdout.on('data',chunk=>{output+=chunk;if(output.includes('WORKJOURNAL_READY deadline-webkit')){clearTimeout(timeout);resolve();}});server.once('error',reject);});
 browser=await webkit.launch({headless:true});
 const source=await readFile(path.join(root,'tests/desktop-smoke.js'),'utf8');
 for(const reducedMotion of ['no-preference','reduce']){
  const {context,page}=await fresh(reducedMotion);
  await page.evaluate(source);await page.waitForFunction(()=>window.__desktopTestDone===true,null,{timeout:50000});
  const result=await page.evaluate(()=>{const {success,records,error}=window.__desktopTestResult;return {success,records,...(error?{error}:{})};});results.push({scenario:'desktop smoke source',reducedMotion,result,state:await state(page)});
  await context.close();
 }
 // Use real visible-button interaction as well as the native smoke's DOM click.
 const {context,page}=await fresh();
 if(await page.locator('[data-address-skip]').isVisible())await page.locator('[data-address-skip]').click();
 await page.route('**/api/data',async route=>{
  if(route.request().method()!=='PUT')return route.continue();
  const response=await route.fetch();await new Promise(resolve=>setTimeout(resolve,350));await route.fulfill({response});
 });
 await page.locator('.sidebar [data-page=tasks]').click();
 await page.locator('#task-input').fill('今天16:32前核对截止日期');await page.locator('#new-task').click();
 const whileCreating=await state(page);assert.equal(whileCreating.disabled,true);assert.equal(whileCreating.inert,true);assert.equal(whileCreating.busy,'true');assert.ok(whileCreating.content);
 await page.waitForFunction(()=>document.querySelector('#task-input').value==='');await idle(page);
 const saved=(await get()).data.tasks.find(task=>task.title==='核对截止日期');assert.ok(saved);assert.equal(saved.dueTime,'16:32');
 await page.locator(`#tasks [data-task="${saved.id}"] [data-entry-menu]`).click();await page.locator('#entry-menu button').filter({hasText:/^修改$/}).click();
 await page.waitForFunction(()=>document.querySelector('#task-form .composer-title').textContent.includes('编辑'));
 const mirrors=await page.evaluate(()=>{
  const form=document.querySelector('#task-form'),fields=new FormData(form);
  return {fields:['due','dueTime'].map(name=>({name,type:form.elements[name].type,willValidate:form.elements[name].willValidate,value:form.elements[name].value,serialized:fields.get(name)})),formNoValidate:form.noValidate,buttonNoValidate:form.querySelector('[type=submit]').formNoValidate,startedAtWillValidate:form.elements.startedAt.willValidate,recordTimeType:document.querySelector('#record-form').elements.time.getAttribute('type')};
 });
 assert.deepEqual(mirrors.fields,[{name:'due',type:'hidden',willValidate:false,value:saved.due,serialized:saved.due},{name:'dueTime',type:'hidden',willValidate:false,value:'16:32',serialized:'16:32'}]);
 assert.equal(mirrors.formNoValidate,false);assert.equal(mirrors.buttonNoValidate,false);assert.equal(mirrors.startedAtWillValidate,true);assert.equal(mirrors.recordTimeType,'time');
 await page.locator('[name=deadlineMinute]').fill('');assert.equal(await page.locator('[name=dueTime]').inputValue(),'');
 assert.equal(await page.evaluate(()=>new FormData(document.querySelector('#task-form')).get('dueTime')),'');
 const before=(await get()).revision;
 await page.locator('#new-task').click();
 await page.waitForFunction(()=>document.querySelector('#toast span').textContent.includes('补上日期和时间')||window.__validationEvents.some(event=>event.type==='invalid'));
 const rejected=await state(page);assert.ok(rejected.title.includes('编辑'));assert.equal(rejected.minute,'');assert.equal((await get()).revision,before);
 assert.ok(rejected.toast.includes('补上日期和时间'),'the visible save button must reach the missing-minute validation');assert.deepEqual(rejected.errors,[]);
 assert.equal((await get()).data.tasks.find(task=>task.id===saved.id).dueTime,'16:32');
 await page.locator('[name=deadlineHour]').fill('17');await page.locator('[name=deadlineMinute]').fill('05');await page.locator('#new-task').click();
 const whileUpdating=await state(page);assert.equal(whileUpdating.disabled,true);assert.equal(whileUpdating.inert,true);assert.equal(whileUpdating.busy,'true');assert.equal(whileUpdating.title,'编辑待办');
 await page.waitForFunction(()=>document.querySelector('#task-input').value==='');await idle(page);
 assert.equal((await get()).data.tasks.find(task=>task.id===saved.id).dueTime,'17:05');
 results.push({scenario:'deadline mirrors serialize without native validation; visible controls still reject partial input and save repaired minutes',result:{success:true},mirrors,whileCreating,rejected,whileUpdating,finished:await state(page)});await context.close();
 console.log(JSON.stringify({scope:'isolated headless WebKit, mocked native bridge acknowledgement only',results},null,2));
 assert.ok(results.every(result=>result.result.success),'Desktop smoke must pass in both motion preferences');
 assert.ok(results.every(result=>(result.state||result.finished).errors.length===0),'No uncaught browser errors');
}finally{
 await browser?.close();if(server.exitCode===null&&server.signalCode===null){const exited=new Promise(resolve=>server.once('exit',resolve));server.kill();await exited;}
 assert.equal(path.dirname(directory),path.resolve(tmpdir()));assert.ok(path.basename(directory).startsWith('work-log-deadline-webkit-'));await rm(directory,{recursive:true,force:true});
}
