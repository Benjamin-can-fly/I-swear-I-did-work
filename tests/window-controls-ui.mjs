import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {chromium} from '@playwright/test';

const dir=await mkdtemp(path.join(tmpdir(),'worklog-window-controls-'));
const out='artifacts/release-window-controls',base='http://127.0.0.1:43341';
const server=spawn(process.execPath,['server/index.js'],{windowsHide:true,env:{...process.env,PORT:'43341',DATA_DIR:dir,WORKLOG_CAPTURE_HOME:path.join(dir,'no-model')},stdio:'pipe'});
let browser;
try{
 await once(server.stdout,'data');await mkdir(out,{recursive:true});
 browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'no-preference'}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.workJournalDesktop=true;window.workJournalPlatform='windows';window.nativeMessages=[];
  window.chrome.webview={postMessage:m=>window.nativeMessages.push(m),addEventListener:()=>{}};
 });
 await page.goto(base);await page.locator('[data-window=close]').waitFor();
 const assertControls=async label=>{
  const width=page.viewportSize().width,box=await page.locator('[data-window=close]').boundingBox();
  assert.ok(box.y>=0&&box.y<2,`${label}: close button moved to ${box.y}`);
  assert.ok(box.x+box.width<=width&&box.x+box.width>=width-20,`${label}: close not at window edge`);
  assert.equal(await page.locator('.window-controls').count(),1,`${label}: only one native control group`);
  for(const action of ['minimize','maximize','close']){
   await page.locator(`[data-window=${action}]`).click();
   assert.equal(await page.evaluate(()=>window.nativeMessages.at(-1)?.action),action);
  }
 };
 // The first-run name prompt must never hide the only way to close the window.
 await page.locator('.address-card[open]').waitFor();await assertControls('first-run address prompt');
 assert.ok(await page.locator('.address-card .window-controls').evaluate(el=>el.matches(':popover-open')));
 await page.screenshot({path:out+'/first-run-modal-controls.png'});
 await page.locator('[data-address-skip]').click();await page.locator('.topbar>.window-controls').waitFor();
 await assertControls('after first-run prompt');
 await page.locator('.sidebar [data-page=journal]').click();
 for(const modal of [{open:'#calendar-open',dialog:'#date-picker'},{open:'#backup-open',dialog:'#backup'}]){
  await page.locator(modal.open).click();await page.locator(modal.dialog+'[open] .window-controls').waitFor();
  // Hold the modal halfway through its entrance and give it scroll clipping.
  // The window buttons must stay fixed even while their ancestor is transformed.
  await page.locator(modal.dialog).evaluate(d=>{d.getAnimations().forEach(a=>{a.pause();a.currentTime=60;});d.style.overflow='auto';d.style.maxHeight='320px';d.scrollTop=d.scrollHeight;});
  await assertControls(modal.dialog+' animated/scrolled modal');
  await page.screenshot({path:out+'/'+modal.dialog.slice(1)+'-modal-controls.png'});
  await page.setViewportSize({width:620,height:600});await assertControls(modal.dialog+' narrow window');await page.setViewportSize({width:1280,height:720});
  await page.locator(modal.dialog).evaluate(d=>{d.getAnimations().forEach(a=>a.finish());d.style.maxHeight='';d.style.overflow='';d.scrollTop=0;});
  await page.locator(modal.dialog+' [data-close]').click();await page.locator('.topbar>.window-controls').waitFor();await assertControls(modal.dialog+' closed');
 }
 await page.evaluate(async()=>{const motion=await import('/src/lib/motion.js');motion.openDialog(document.querySelector('#date-picker'));motion.openDialog(document.querySelector('#backup'));});
 await page.locator('#backup[open]>.window-controls').waitFor();await assertControls('stacked backup modal');
 await page.locator('#backup [data-close]').click();await page.locator('#date-picker[open]>.window-controls').waitFor();await assertControls('underlying calendar modal');
 await page.locator('#date-picker [data-close]').click();await page.locator('.topbar>.window-controls').waitFor();
 await page.emulateMedia({reducedMotion:'reduce'});
 for(const width of [1280,900,620]){
  await page.setViewportSize({width,height:600});
  for(const section of ['today','journal','tasks','timeline','dashboard','settings']){
   await page.locator(`.sidebar [data-page=${section}]`).click();
   await page.locator(`#${section}-page`).waitFor({state:'visible'});
   // Model a long populated list without touching the live user's data.
   await page.evaluate(()=>{document.querySelector('#scroll-fixture')?.remove();const e=document.createElement('div');e.id='scroll-fixture';e.style.height='1600px';document.querySelector('.workspace').append(e);window.scrollTo({top:document.body.scrollHeight,behavior:'instant'});});
   await page.waitForFunction(()=>window.scrollY>500);
   await assertControls(`${section}/${width}`);
   if(width===1280&&section==='today')await page.screenshot({path:out+'/window-controls-scrolled.png'});
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  }
 }
 assert.deepEqual(errors,[]);console.log('PASS: first-run, calendar and backup modal controls remain fixed and clickable during modal animation/scroll and narrow resize; nested modal controls follow the active dialog and restore after close; all six pages at 1280 / 900 / 620 px retain controls during document scrolling.');
}finally{await browser?.close();server.kill();}
