import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {chromium} from '@playwright/test';
import {addDays} from '../src/lib/dates.js';

const dir=await mkdtemp(path.join(tmpdir(),'worklog-release-capture-')),port=44683,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['server/index.js'],{windowsHide:true,stdio:'pipe',env:{...process.env,PORT:String(port),DATA_DIR:dir,WORKLOG_NETWORK_MODE:'online',WORKLOG_CAPTURE_OFFLINE:'',WORKLOG_CAPTURE_CONFIG:path.join(dir,'provider.json'),SILICONFLOW_API_KEY:'',GEMINI_API_KEY:''}});
const out=path.resolve('artifacts/release-capture-audit');let browser;
try{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(Error('Server exit '+code)));});
 browser=await chromium.launch({channel:'msedge',headless:true});const page=await browser.newPage({timezoneId:'Asia/Shanghai',viewport:{width:1366,height:900},reducedMotion:'reduce'}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(10000);
 await page.clock.install({time:new Date('2026-12-07T16:00:00+08:00')});
 const form=page.locator('#task-form'),input=page.locator('#task-input');
 const read=async()=>(await(await fetch(base+'/api/data')).json()).data;
 const state=name=>form.locator('.capture-model-state[data-state="'+name+'"]').waitFor({state:'attached'});
 const open=async()=>{const summary=form.locator('.capture-results>summary');await summary.waitFor();if(await form.locator('.capture-results').getAttribute('open')===null)await summary.click();for(const line of await form.locator('.capture-line').all())if(await line.getAttribute('open')===null)await line.locator('summary').first().click();};
 const saved=()=>page.waitForFunction(()=>!document.querySelector('#task-input').value&&!document.querySelector('#task-form [type=submit]').disabled);
 const idle=()=>page.waitForFunction(()=>!document.querySelector('#task-form [type=submit]').disabled);
 await page.goto(base);await input.waitFor();
 // Calendar rollover refreshes automatic relative dates without discarding
 // explicitly edited titles or absolute dates from a previous day's draft.
 await input.fill('明天写报告');await state('unconfigured');await open();await form.locator('[data-field=text]').fill('跨天手工标题');await form.locator('[data-field=date]').fill('2026-12-10');
 await page.evaluate(()=>{const key=Object.keys(localStorage).find(key=>key.endsWith('-capture'));const saved=JSON.parse(localStorage.getItem(key));saved.day='2026-12-06';localStorage.setItem(key,JSON.stringify(saved));});
 await page.reload();await input.waitFor();await state('unconfigured');await open();assert.equal(await form.locator('[data-field=text]').inputValue(),'跨天手工标题');assert.equal(await form.locator('[data-field=date]').inputValue(),'2026-12-10');
 const raw='明天早上六点开始到八点整理笔记';await input.fill(raw);await state('unconfigured');await open();
 // A previous parser's automatic timestamps must not come back merely because
 // one title was manually edited. Only that explicit title correction survives.
 await page.evaluate(()=>{const key=Object.keys(localStorage).find(key=>key.endsWith('-capture'));const saved=JSON.parse(localStorage.getItem(key));saved.version=6;saved.rows[0].date='2026-12-07';saved.rows[0].time='18:00';saved.rows[0].scheduledDate='2026-12-07';saved.rows[0].scheduledTime='16:00';saved.rows[0].text='整理课堂笔记';saved.rows[0].corrected={text:true};localStorage.setItem(key,JSON.stringify(saved));});
 await page.reload();await input.waitFor();await state('unconfigured');await open();
 assert.equal(await form.locator('[data-field=text]').inputValue(),'整理课堂笔记');assert.equal(await form.locator('[data-field=date]').inputValue(),'2026-12-08');assert.equal(await form.locator('[data-field=time]').inputValue(),'08:00');assert.equal(await form.locator('[data-field=scheduledTime]').inputValue(),'06:00');
 await form.locator('[data-field=priority]').selectOption('high');await form.locator('[data-field=when]').selectOption('scheduled');
 assert.equal(await form.locator('[data-field=scheduledDate]').count(),0);await input.press('Enter');await saved();
 const first=(await read()).tasks[0];assert.equal(first.title,'整理课堂笔记');assert.equal(first.scheduledDate,'2026-12-08');assert.equal(first.scheduledTime,'08:00');assert.equal(first.due,'');assert.equal(first.priority,'high');assert.equal(first.captureRaw,raw);
 await input.fill(raw);await state('unconfigured');await open();await form.locator('[data-field=kind]').selectOption('record');await form.locator('[data-field=kind]').selectOption('task');assert.equal(await form.locator('[data-field=scheduledDate]').count(),0);assert.equal(await form.locator('[data-field=when]').inputValue(),'scheduled');assert.equal(await form.locator('[data-field=time]').inputValue(),'08:00');await form.locator('[data-field=kind]').selectOption('plan:daily');assert.equal(await form.locator('[data-field=start]').inputValue(),'2026-12-08');await input.fill('重新整理');
 // Invalid editing cannot silently drop a clock or persist a reversed range.
 const invalidRaw=raw.replace('整理笔记','整理记录');await input.fill(invalidRaw);await state('unconfigured');await open();await form.locator('[data-field=scheduledTime]').fill('09:00');await input.press('Enter');await idle();assert.equal((await read()).tasks.length,1);assert.equal(await input.inputValue(),invalidRaw);assert.match(await page.locator('#toast').innerText(),/开始时间不能晚于截止时间/);
 await form.locator('[data-field=scheduledTime]').fill('06:00');await form.locator('[data-field=date]').fill('');await input.press('Enter');await idle();assert.equal((await read()).tasks.length,1);assert.equal(await input.inputValue(),invalidRaw);
 // An old manually edited clause that no longer maps to a new parser row is
 // shown for explicit review; no previous automatic deadline is trusted.
 await input.fill('明天写报告');await state('unconfigured');await page.evaluate(()=>{const key=Object.keys(localStorage).find(key=>key.endsWith('-capture'));const saved=JSON.parse(localStorage.getItem(key));saved.version=5;saved.rows[0].source='旧解析器错误分句';saved.rows[0].text='我手工保留的内容';saved.rows[0].date='2026-12-07';saved.rows[0].corrected={text:true};localStorage.setItem(key,JSON.stringify(saved));});
 await page.reload();await input.waitFor();await state('unconfigured');await open();assert.equal(await form.locator('.capture-line').count(),2);assert.equal(await form.locator('[data-field=text]').nth(1).inputValue(),'我手工保留的内容');assert.equal(await form.locator('[data-field=kind]').nth(1).inputValue(),'review');await input.press('Enter');await idle();assert.equal((await read()).tasks.length,1);
 // Old row numbers can change after stale automatic clauses disappear. An
 // explicitly selected predecessor follows its clause, never its old index.
 await input.fill('明天写报告。明天检查报告');await state('unconfigured');await page.waitForFunction(()=>document.querySelectorAll('#task-form .capture-line').length===2);
 await page.evaluate(()=>{const key=Object.keys(localStorage).find(key=>key.endsWith('-capture')),saved=JSON.parse(localStorage.getItem(key));saved.version=6;saved.rows.forEach((row,i)=>{row.previewKey='capture-'+(i+1);});saved.rows[1].afterKey='capture-1';saved.rows[1].corrected={afterKey:true};saved.rows.unshift({kind:'task',text:'旧解析器多出来的内容',source:'stale-extra-clause',date:'',time:'',when:'scheduled',previewKey:'capture-0'});localStorage.setItem(key,JSON.stringify(saved));});
 await page.reload();await input.waitFor();await state('unconfigured');await open();assert.equal(await form.locator('.capture-line').count(),2);assert.equal(await form.locator('[data-field=afterKey]').inputValue(),'capture-0');
 // Connectivity changes retain edits; unedited drafts get a fresh model result.
 let online=false,calls=0;
 await page.route('**/api/capture-status',route=>route.fulfill({json:online?{available:true,online:true,mode:'model',provider:'siliconflow',engine:'test-model'}:{available:false,online:false,mode:'manual',provider:'siliconflow',engine:'rules',reason:'offline'}}));
 await page.route('**/api/capture-parse',route=>{calls++;const {text,day}=route.request().postDataJSON();return route.fulfill({json:{rows:[{kind:'task',text:'在线整理结果',source:text,date:addDays(day,1),time:'',when:'scheduled'}],mode:'model',engine:'test-model',provider:'siliconflow'}});});
 await page.evaluate(()=>window.dispatchEvent(new Event('offline')));await input.fill('明天整理课堂笔记');await state('offline');await open();await form.locator('[data-field=text]').fill('人工修改仍在');online=true;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await state('edited');assert.equal(await form.locator('[data-field=text]').inputValue(),'人工修改仍在');assert.equal(calls,0);
 await input.press('Enter');await saved();assert.equal((await read()).tasks.at(-1).title,'人工修改仍在');
 online=false;await page.evaluate(()=>window.dispatchEvent(new Event('offline')));await input.fill('明天整理资料');await state('offline');online=true;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await state('ready');assert.ok(calls>0);await open();assert.equal(await form.locator('[data-field=text]').inputValue(),'在线整理结果');assert.match(await form.locator('.capture-line summary span').innerText(),/明天/);assert.equal(await form.locator('[data-field=date]').inputValue(),'2026-12-08');
 await mkdir(out,{recursive:true});await form.screenshot({path:path.join(out,'verified-preview.png')});assert.deepEqual(errors,[]);
 await writeFile(path.join(out,'verification.json'),JSON.stringify({passed:true,browser:'headless Edge',temporaryDataDirectory:dir,checks:['cross-day title and absolute date corrections survive','legacy corrected draft migration','unmatched correction stays review','corrected predecessor follows clause after reindexing','deadline-to-schedule uses visible date','record-task category changes clear hidden start fields','recurring conversion preserves the future start date','priority and raw preserved','future date remains future','reversed and orphan times block saving','offline edits survive reconnect','unedited offline draft refreshes online'],pageErrors:errors},null,2));
 console.log('PASS: release capture draft, date, priority, validation, offline/reconnect checks.');
}finally{await browser?.close();server.kill();}
