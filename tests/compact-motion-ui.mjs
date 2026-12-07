import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

// Serve only a disposable fixture and the real source assets; no app data or model starts.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const styles=['app','responsive','motion','insights','refinements','timeline','usability','appearance','today','settings','quiet'];
const icon='<span class="assemble-icon"><i></i><i></i><i></i><i></i></span>';
const fixture=`<!doctype html><meta charset="utf-8">${styles.map(name=>`<link rel="stylesheet" href="/src/styles/${name}.css">`).join('')}
<style>body{display:block;padding:24px}.fixture{display:flex;gap:18px;align-items:center}button{min-height:36px}.fixture svg{width:16px;height:16px}</style>
<form class="fixture"><button id="organize" type="button" class="primary">${icon}<span class="action-label">Save</span></button>
<button id="send" type="submit" class="primary">${icon}<span class="action-label">Send</span></button>
<button id="new-task" type="button" class="primary"><span class="add-glyph">+</span>Create</button>
<button id="close" type="button" class="icon-button" data-close><svg viewBox="0 0 16 16"><path d="m4 4 8 8m0-8-8 8"/></svg></button>
<button id="today" type="button" class="today-add" data-new-today><svg viewBox="0 0 16 16"><path d="m4 12 8-8"/></svg>Today</button></form>
<script type="module">
import * as motion from '/src/lib/motion.js';
window.motion=motion;window.motionLog=[];
const animate=Element.prototype.animate;
Element.prototype.animate=function(frames,options){const animation=animate.call(this,frames,options);motionLog.push({id:this.id,className:this.className,frames,duration:animation.effect.getTiming().duration});return animation;};
document.querySelector('form').addEventListener('submit',e=>e.preventDefault());
motion.installMotion();window.ready=true;
</script>`;
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end(fixture);return;}
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=path.resolve(root,'.'+name);
  if(!file.startsWith(path.join(root,'src')+path.sep)){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':file.endsWith('.css')?'text/css':'text/javascript'});res.end(await readFile(file));
 }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1100,height:500},reducedMotion:'no-preference'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForFunction(()=>window.ready);
 async function sample(selector){
  return page.locator(selector).evaluate(el=>{
   const animations=el.getAnimations({subtree:true});animations.forEach(animation=>animation.pause());
   const samples=[];
   for(const progress of [0,.15,.35,.6,.85,1]){
    animations.forEach(animation=>animation.currentTime=animation.effect.getTiming().duration*progress);
    const style=getComputedStyle(el),matrix=new DOMMatrixReadOnly(style.transform);
    const glyph=el.querySelector('.assemble-icon');
    const gm=glyph?new DOMMatrixReadOnly(getComputedStyle(glyph).transform):null;
    samples.push({x:Math.hypot(matrix.a,matrix.b),y:Math.hypot(matrix.c,matrix.d),dy:matrix.f,radius:style.borderRadius,angle:gm?Math.atan2(gm.b,gm.a)*180/Math.PI:0});
   }
   animations.forEach(animation=>animation.finish());return samples;
  });
 }
 for(const selector of ['#organize','#send','#new-task']){
  const button=page.locator(selector),radius=await button.evaluate(el=>getComputedStyle(el).borderRadius);
  await button.hover();await page.mouse.down();
  const press=await sample(selector);await page.mouse.up();const release=await sample(selector);
  for(const entry of [...press,...release]){
   assert.ok(Math.abs(entry.x-entry.y)<.001,selector+' preserves proportions');
   assert.ok(entry.x>=.979&&entry.x<=1.001,selector+' stays within a subtle uniform press');
   assert.ok(Math.abs(entry.dy)<=1.01,selector+' moves at most one pixel');
   assert.equal(entry.radius,radius,selector+' preserves corners');
   assert.ok(Math.abs(entry.angle)<=8.1,selector+' icon tilts without spinning');
  }
  assert.ok(press.some(entry=>entry.x<.995),selector+' has visible feedback');
  assert.ok(Math.abs(release.at(-1).x-1)<.001,selector+' returns to full size');
 }
 // Interrupt an in-flight release repeatedly and ensure no held-down shape remains.
 await page.evaluate(()=>{
  const button=document.querySelector('#send');
  for(let i=0;i<12;i++){
   button.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}));
   button.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,pointerId:1}));
   button.click();
  }
 });
 await page.waitForFunction(()=>document.querySelector('#send').getAnimations({subtree:true}).length===0);
 assert.equal(await page.locator('#send').evaluate(el=>getComputedStyle(el).transform),'none');
 await page.evaluate(async()=>{await motion.newTaskFeedback(document.querySelector('#today'));await motion.scatterIcon(document.querySelector('#send'),true);});
 const log=await page.evaluate(()=>motionLog);
 assert.ok(log.length>0&&log.every(entry=>entry.duration<=180),'all click feedback completes within 180 ms');
 assert.equal(log.some(entry=>entry.className==='action-label'),false,'labels remain aligned');
 assert.ok(log.some(entry=>entry.frames.some(frame=>frame.opacity===0)),'successful save has a brief exit cue');
 await page.emulateMedia({reducedMotion:'reduce'});
 const count=await page.evaluate(()=>motionLog.length);
 await page.locator('#send').click();
 await page.evaluate(async()=>{await motion.waitForJelly(document.querySelector('#send'));await motion.scatterIcon(document.querySelector('#send'),true);await motion.newTaskFeedback(document.querySelector('#today'));});
 assert.equal(await page.evaluate(()=>motionLog.length),count,'reduced motion creates no animations');
 assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
 assert.deepEqual(errors,[]);
 console.log('PASS compact motion: save/send/create proportions and corners, <=1 px/.98 feedback, <=180 ms, small icon tilt, rapid clicks settle, labels aligned, exit cue, reduced motion.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
