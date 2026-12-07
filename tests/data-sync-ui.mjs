import {chromium,webkit} from '@playwright/test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';
const dir=await mkdtemp(path.join(os.tmpdir(),'worklog-sync-')),base='http://127.0.0.1:43257';
const server=spawn(process.execPath,['server/index.js'],{env:{...process.env,PORT:'43257',DATA_DIR:dir},stdio:'pipe'});let browser;
const task=(id,title=id)=>({id,title,content:title,notes:'',project:'',due:'',dueTime:'',status:'next',priority:'normal',recordId:'',createdAt:'2026-10-21T01:00:00.000Z',autoSyncRecord:false,attachments:[]});
const read=async()=>(await (await fetch(base+'/api/data')).json());
async function update(change){const {data,revision}=await read();change(data);const r=await fetch(base+'/api/data',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,revision})});assert.equal(r.status,200,await r.text());}
const nav=async(p,name)=>{await p.locator('.sidebar [data-page='+name+']').click();await p.locator('#'+name+'-page').waitFor({state:'visible'});};
try{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);});await mkdir('artifacts/live-sync',{recursive:true});
 for(const [name,engine,options] of [['chromium',chromium,{channel:'msedge'}],['webkit',webkit,{}]]){
  await update(d=>{d.records=[];d.routines=[];d.tasks=[task('original','原有待办')];});
  browser=await engine.launch({headless:true,...options});
  const context=await browser.newContext({timezoneId:'Asia/Shanghai',locale:'zh-CN',viewport:{width:1400,height:1000},reducedMotion:'reduce'});
  const p=await context.newPage(),other=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));other.on('pageerror',e=>errors.push(e.message));
  await p.goto(base);await nav(p,'tasks');await p.locator('#task-input').fill('正在输入的草稿，不应丢失');
  const input=await p.locator('#task-input').elementHandle();await input.focus();
  await other.goto(base);await nav(other,'tasks');
  await p.bringToFront();
  await update(d=>d.tasks.push(task('external','外部刚添加的待办')));
  await p.locator('#tasks [data-entry-id="external"]').waitFor({timeout:10000});
  assert.equal(await p.locator('#task-input').inputValue(),'正在输入的草稿，不应丢失');assert.equal(await input.evaluate(el=>el===document.activeElement),true);
  await other.bringToFront();await other.locator('#tasks [data-entry-id="external"]').waitFor({timeout:10000});await p.bringToFront();
  // Force a write between the user's click and its PUT, reproducing the screenshot's 409.
  let injected=false,injections=0;
  await p.route('**/api/data',async route=>{
   if(route.request().method()==='PUT'&&!injected){injected=true;const id=injections++?'racing-again':'racing';await update(d=>d.tasks.push(task(id,'点击同一瞬间新增')));}
   await route.continue();
  });
  await p.locator('#tasks [data-task="original"] .task-check').dblclick();
  await p.waitForFunction(()=>document.querySelector('#toast span')?.textContent==='已完成');
  let saved=(await read()).data;assert.equal(saved.tasks.find(t=>t.id==='original').status,'done');assert.ok(saved.tasks.find(t=>t.id==='racing'));assert.ok(saved.tasks.find(t=>t.id==='external'));
  await other.bringToFront();await other.locator('[data-task-filter=done]').click();await other.locator('#tasks [data-entry-id="original"]').waitFor({timeout:10000});await p.bringToFront();
  assert.equal(await p.locator('#task-input').inputValue(),'正在输入的草稿，不应丢失');
  // An older editing draft must not silently overwrite a remote edit of the same text.
  await p.locator('#tasks [data-entry-id="external"]').click();await p.getByRole('menuitem',{name:'修改',exact:true}).click();
  await p.locator('#task-input').fill('本地正在改的正文');
  await update(d=>{const t=d.tasks.find(t=>t.id==='external');Object.assign(t,{title:'远端更新的正文',content:'远端更新的正文'});});
  await p.locator('#tasks').getByText('远端更新的正文',{exact:true}).waitFor({timeout:7000});assert.equal(await p.locator('#task-input').inputValue(),'本地正在改的正文');
  await p.locator('#new-task').click();await p.waitForFunction(()=>document.querySelector('#toast span')?.textContent.includes('这条内容也在另一窗口修改'));
  saved=(await read()).data;assert.equal(saved.tasks.find(t=>t.id==='external').content,'远端更新的正文');assert.equal(await p.locator('#task-input').inputValue(),'本地正在改的正文');
  await p.screenshot({path:'artifacts/live-sync/'+name+'-draft-preserved.png'});
  await p.locator('#task-form .cancel-edit').click();
  assert.equal(await p.locator('#task-input').inputValue(),'正在输入的草稿，不应丢失');
  // This intentionally ambiguous draft needs a destination before saving.
  await p.locator('#task-form .capture-results > summary').click();
  await p.locator('#task-form .capture-line > summary').first().click();
  await p.locator('#task-form [data-field=kind]').first().selectOption('task');
  await p.locator('#new-task').click();await p.waitForFunction(()=>document.querySelector('#task-input').value===''&&!document.querySelector('#new-task').disabled);
  saved=(await read()).data;assert.ok(saved.tasks.find(t=>t.title==='正在输入的草稿，不应丢失'));
  // Completion still generates exactly one linked work record after a stale-save retry.
  await update(d=>d.tasks.push({...task('mirror','同步记录待办'),autoSyncRecord:true}));
  await p.locator('#tasks [data-entry-id="mirror"]').waitFor({timeout:7000});injected=false;
  await p.locator('#tasks [data-task="mirror"] .task-check').dblclick();await p.waitForFunction(()=>document.querySelector('#toast span')?.textContent==='已完成，已加入工作记录');
  saved=(await read()).data;assert.equal(saved.records.filter(r=>r.sourceTaskId==='mirror').length,1);
  assert.deepEqual(errors,[]);console.log('PASS '+name+': two open windows sync without reload; draft/focus preserved; stale completion retries without lost additions; true text conflict preserves both versions; linked record exactly once.');
  await context.close();await browser.close();browser=null;
 }
 await writeFile('artifacts/live-sync/verification.json',JSON.stringify({twoWindows:true,noReload:true,focusAndDraftPreserved:true,staleSaveReconciled:true,sameFieldConflictProtected:true,linkedRecordExactlyOnce:true,engines:['Chromium','WebKit']},null,2));
}finally{await browser?.close();server.kill();}
