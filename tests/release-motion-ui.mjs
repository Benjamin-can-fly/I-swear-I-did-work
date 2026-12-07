import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

// Real CSS and modules, disposable browser storage, and no application/data server.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.join(root,'artifacts','release-motion');
const styles=['app','responsive','motion','insights','refinements','timeline','usability','appearance','today','settings','quiet','morning'];
const fixture=`<!doctype html><html lang="zh-CN" data-mode="light"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${styles.map(name=>`<link rel="stylesheet" href="/src/styles/${name}.css">`).join('')}
<style>body{display:block;height:auto;overflow:auto;padding:24px}.fixture{max-width:1000px;margin:auto}.fixture h1{font-size:24px;margin-bottom:16px}.fixture h2{font-size:17px;margin:18px 0 12px}.fixture-controls{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:18px 0}.fixture .workspace{padding:0;min-height:0}.fixture .page-panel{padding:16px;background:var(--pale);border:1px solid var(--line);border-radius:12px}.fixture details{max-width:700px}.fixture .data-manager{margin:12px 0}.fixture .capture-line-fields{display:block;padding:12px}.fixture .segmented{display:flex;flex-wrap:wrap;width:max-content;max-width:100%}.fixture .segmented button{white-space:nowrap}.fixture .chart-readout{display:block}.fixture #completion{margin:20px 0}.fixture .task-row{min-height:92px}.fixture dialog .form-field{display:grid;gap:8px;margin:14px 0}.fixture .load-chart{width:200px;height:60px}.fixture .nav-indicator{position:relative;display:block;width:40px;height:4px;background:var(--green);transform:none}.fixture .sidebar{display:none}</style>
<main class="fixture"><h1>Work Log · 动效验收</h1><p>页面、弹窗、展开收起与任务完成使用真实样式和组件。</p>
<div class="fixture-controls"><button class="primary" id="new-task"><span class="add-glyph">+</span>新增待办</button><button id="date-control" data-calendar="2026-12-07" class="secondary">选择日期</button><button class="icon-button" data-close aria-label="关闭">×</button><button data-shift="1" class="icon-button">›</button><button class="text-button" data-edit-record="example">修改</button><label class="sync-option"><input type="checkbox"><span class="sync-track"></span>同步记录</label><button class="apply-time" aria-pressed="true"><span class="deadline-check">✓</span>应用时间</button></div>
<div class="segmented" id="segments"><button data-task-filter="pending" class="selected">待处理</button><button data-task-filter="done">已经完成的事项</button><button data-task-filter="all">全部</button></div>
<h2>展开和收起</h2>
<details id="plain" class="content-details"><summary>查看原文</summary><p>保留原始记录与附件。展开或收起时文字比例保持不变。</p></details>
<details id="padded" class="dashboard-card data-manager quiet-disclosure"><summary>数据明细 <small>2 条</small></summary><p>带边框、内边距和展开专属内边距的面板。</p><p>快速重复点击也应回到准确的原生高度。</p></details>
<details id="capture" class="capture-results"><summary>2 项 · 查看/修改</summary><p>整理后的内容仍可修改。</p><details id="line" class="capture-line"><summary><span>检查下一步计划</span></summary><div class="capture-line-fields">开始日期和提醒时间。</div></details></details>
<h2>页面与列表</h2><div class="workspace"><section class="page-panel" id="page-panel"><strong>工作记录</strong><p id="list">记录内容与日期视图切换。</p></section></div><div class="fixture-controls"><button class="secondary" id="switch-page">切换页面</button><button class="secondary" id="switch-list">切换日期</button><button class="secondary" id="show-toast">显示提示</button><span class="nav-indicator"></span></div>
<svg class="load-chart" viewBox="0 0 200 60"><g data-chart-date="2026-12-07" role="button" tabindex="0"><rect x="20" y="0" width="40" height="60" fill="transparent"/><circle data-date="2026-12-07" cx="40" cy="30" r="5" fill="currentColor"/></g></svg><span class="chart-readout">今日工作负荷</span>
<h2>先消失，再补位</h2><section id="completion"></section>
<dialog id="modal" data-mode="create"><div class="dialog-heading"><h2>新增待办</h2><button class="icon-button" data-close aria-label="关闭窗口">×</button></div><label class="form-field">事项内容<input value="核对发布内容与数据来源"></label><label class="form-field">补充说明<textarea>保留内容、入口与操作方式。</textarea></label><div class="dialog-actions"><button class="secondary" data-close>取消</button><button class="primary">保存</button></div></dialog>
<dialog id="legacy-modal"><h2>早间速览</h2><p>直接调用原生弹窗也使用统一的入场节奏。</p></dialog></main>
<script type="module">
import * as motion from '/src/lib/motion.js';
import {renderTasks} from '/src/components/tasks.js';
window.motion=motion;window.motionLog=[];window.tasks=[{id:'first',title:'核对发布内容',notes:'确认显示完整，动画完成后下一行补位。',status:'next',due:'2026-12-07',project:'发布检查',priority:'normal',createdAt:'2026-12-07T08:00:00Z'},{id:'second',title:'检查数据来源',notes:'保留撤销入口和顺序。',status:'next',due:'2026-12-07',project:'发布检查',priority:'normal',createdAt:'2026-12-07T08:00:00Z'}];
window.resetTasks=()=>{document.querySelector('#completion').innerHTML=renderTasks(tasks);motion.refreshMotion();};
const animate=Element.prototype.animate;Element.prototype.animate=function(frames,options){const animation=animate.call(this,frames,options);motionLog.push({id:this.id,className:this.getAttribute('class'),frames,duration:animation.effect.getTiming().duration,easing:animation.effect.getTiming().easing});if(window.freezeMotion)animation.pause();return animation;};
resetTasks();motion.installMotion();
document.querySelector('#segments').addEventListener('click',e=>{if(!e.target.matches('button'))return;document.querySelector('#segments .selected').classList.remove('selected');e.target.classList.add('selected');motion.refreshMotion();});
document.querySelector('#new-task').onclick=()=>motion.openDialog(document.querySelector('#modal'));
document.querySelector('#modal').addEventListener('click',e=>{if(e.target.closest('[data-close]'))void motion.closeDialog(document.querySelector('#modal'));});
document.querySelector('#modal').addEventListener('cancel',e=>{e.preventDefault();void motion.closeDialog(e.currentTarget);});
document.querySelector('#switch-page').onclick=()=>motion.transitionPage(()=>document.querySelector('#page-panel strong').textContent=document.querySelector('#page-panel strong').textContent==='工作记录'?'待办事项':'工作记录');
document.querySelector('#switch-list').onclick=()=>motion.listTransition(document.querySelector('#list'),'date');
document.querySelector('#show-toast').onclick=()=>{document.querySelector('#toast')?.remove();const toast=document.createElement('div');toast.id='toast';toast.className='toast';toast.innerHTML='已完成 · 可撤销 <button>撤销</button>';document.body.append(toast);};
window.ready=true;
</script></html>`;
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fixture);return;}
  const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
  if(!file.startsWith(path.join(root,'src')+path.sep)){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'application/octet-stream'});res.end(await readFile(file));
 }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;const report={checks:[],screenshots:[]};
try{
 await mkdir(output,{recursive:true});browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1240,height:1000},reducedMotion:'no-preference'});page.setDefaultTimeout(10000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/`);await page.waitForFunction(()=>window.ready);
 const shot=async name=>{await page.screenshot({path:path.join(output,name),fullPage:true});report.screenshots.push(name);};
 const finish=async selector=>page.locator(selector).evaluate(el=>el.getAnimations({subtree:true}).forEach(a=>a.finish()));
 const sample=async selector=>page.locator(selector).evaluate(el=>{
  const animations=el.getAnimations();animations.forEach(a=>a.pause());const values=[];
  for(const t of [0,.15,.35,.6,.85,1]){
   animations.forEach(a=>a.currentTime=Number(a.effect.getTiming().duration)*Math.min(t,.99));
   const s=getComputedStyle(el),m=new DOMMatrixReadOnly(s.transform),r=el.getBoundingClientRect();
   values.push({x:Math.hypot(m.a,m.b),y:Math.hypot(m.c,m.d),tx:m.e,ty:m.f,opacity:Number(s.opacity),height:r.height,width:r.width});
  }
  animations.forEach(a=>a.finish());window.freezeMotion=false;return values;
 });
 for(const mode of ['create','edit','calendar']){
  await page.evaluate(mode=>{const d=document.querySelector('#modal');d.dataset.mode=mode;motion.openDialog(d);},mode);
  const opening=await sample('#modal');for(const s of opening){assert.equal(s.x,1,mode+' dialog has no scale');assert.equal(s.y,1);assert.ok(s.ty>=-.01&&s.ty<=6.01);}
  assert.ok(opening.every((s,i)=>!i||s.ty<=opening[i-1].ty+.01),'dialog does not rebound');
  if(mode==='create')await shot('dialog-desktop.png');
  await page.evaluate(()=>{window.closePromise=motion.closeDialog(document.querySelector('#modal'));});await sample('#modal');await page.evaluate(()=>closePromise);assert.equal(await page.locator('#modal').evaluate(d=>d.open),false);
 }
 await page.evaluate(async()=>{const d=document.querySelector('#modal');motion.openDialog(d);const closing=motion.closeDialog(d);motion.openDialog(d);await closing;});
 assert.equal(await page.locator('#modal').evaluate(d=>d.open),true,'a prior close cannot close a reopened dialog');await finish('#modal');
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#modal').open);
 await page.evaluate(()=>document.querySelector('#legacy-modal').showModal());const direct=await sample('#legacy-modal');assert.ok(direct.every(s=>s.x===1&&s.y===1&&s.ty>=0&&s.ty<=6.01));await page.evaluate(()=>document.querySelector('#legacy-modal').close());
 report.checks.push('create/edit/calendar/native dialog: 180 ms, no scaling/rebound, Escape and reopen race');

 for(const id of ['plain','padded','capture','line']){
  if(id==='line')await page.evaluate(()=>document.querySelector('#capture').open=true);
  const original=await page.locator('#'+id).evaluate(d=>{d.open=false;const closed=d.getBoundingClientRect().height;d.open=true;const open=d.getBoundingClientRect().height;d.open=false;return {closed,open};});
  await page.evaluate(()=>window.freezeMotion=true);await page.locator('#'+id+'>summary').click();const expand=await sample('#'+id);await page.waitForFunction(id=>!document.getElementById(id).dataset.folding,id);
  assert.ok(Math.abs(expand[0].height-original.closed)<1,id+' starts from exact closed height');assert.ok(Math.abs(expand.at(-1).height-original.open)<1,id+' expands to native height');
  await page.evaluate(()=>window.freezeMotion=true);await page.locator('#'+id+'>summary').click();const collapse=await sample('#'+id);await page.waitForFunction(id=>!document.getElementById(id).dataset.folding,id);
  assert.ok(Math.abs(collapse.at(-1).height-original.closed)<1,id+' includes border/padding when closing '+JSON.stringify({original,collapse}));assert.equal(await page.locator('#'+id).evaluate(d=>d.open),false);
  for(const samples of [expand,collapse])assert.ok(samples.every(s=>s.x===1&&s.y===1),id+' text does not scale');
  await page.evaluate(id=>{const d=document.getElementById(id);d.querySelector('summary').click();d.getAnimations().forEach(a=>{a.pause();a.currentTime=70;});d.querySelector('summary').click();d.querySelector('summary').click();},id);
  await finish('#'+id);await page.waitForFunction(id=>!document.getElementById(id).dataset.folding,id);
  assert.ok(await page.locator('#'+id).evaluate(d=>d.open&&d.style.overflow===''&&d.style.boxSizing===''),id+' repeated reversals restore styles');
 }
 report.checks.push('four disclosure styles: exact native heights, border/padding, nested panels and rapid reversal');

 await page.locator('#segments [data-task-filter=done]').click();const segment=await sample('#segments .segment-glider');assert.ok(segment.every(s=>s.x===1&&s.y===1),'selection indicator resizes its box without scaleX distortion');
 await page.locator('#switch-list').click();const list=await sample('#list');assert.ok(list.every(s=>s.x===1&&s.y===1&&s.tx>=0&&s.tx<=6.01));
 await page.evaluate(()=>motion.pageTransition(document.querySelector('#page-panel'),-1));const fallback=await sample('#page-panel');assert.ok(fallback.every(s=>s.x===1&&s.y===1&&s.tx>=-8.01&&s.tx<=0));
 await page.locator('#switch-page').click();await page.waitForFunction(()=>document.querySelector('#page-panel strong').textContent==='待办事项');
 await page.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));});
 await page.locator('[data-chart-date]').click();const chart=await sample('circle[data-date]');assert.ok(chart.every(s=>Math.abs(s.x-s.y)<.001&&s.x>=.899&&s.x<=1.001),'chart selection has no overshoot');
 await page.locator('#show-toast').click();const toast=await sample('#toast');assert.ok(toast.every(s=>s.x===1&&s.y===1));
 const css=await page.evaluate(()=>({nav:getComputedStyle(document.querySelector('.nav-indicator')).transitionDuration,view:getComputedStyle(document.documentElement,'::view-transition-new(workspace)').animationDuration,toast:getComputedStyle(document.querySelector('#toast')).animationDuration}));
 assert.equal(css.nav.split(',')[0],'0.18s');assert.equal(css.view,'0.18s');assert.equal(css.toast,'0.18s');
 report.checks.push('page view transition/fallback, list, segmented indicator, chart, toast and navigation <= 180 ms');

 const completion=await page.evaluate(async()=>{
  resetTasks();const row=document.querySelector('[data-task=first]'),next=document.querySelector('[data-task=second]'),height=row.getBoundingClientRect().height,top=next.getBoundingClientRect().top;
  const done=motion.taskCompletion(row,true),tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  row.querySelector('path').getAnimations().forEach(a=>a.finish());await tick();
  const fade=row.getAnimations().find(a=>a.effect.getKeyframes().some(f=>f.opacity!==undefined));fade.pause();fade.currentTime=60;
  const halfway={height:row.getBoundingClientRect().height,nextTop:next.getBoundingClientRect().top,opacity:Number(getComputedStyle(row).opacity)};
  fade.finish();await tick();const collapse=row.getAnimations().find(a=>a.effect.getKeyframes().some(f=>f.height!==undefined));collapse.pause();collapse.currentTime=90;
  const duringCollapse={height:row.getBoundingClientRect().height,nextTop:next.getBoundingClientRect().top,opacity:Number(getComputedStyle(row).opacity)};
  collapse.finish();await done;return {height,top,halfway,duringCollapse};
 });
 assert.equal(completion.halfway.height,completion.height,'fade retains full row height');assert.equal(completion.halfway.nextTop,completion.top,'next row waits for disappearance');assert.ok(completion.halfway.opacity>0&&completion.halfway.opacity<1);
 assert.equal(completion.duringCollapse.opacity,0,'collapse starts only after row is invisible');assert.ok(completion.duringCollapse.height<completion.height);assert.ok(completion.duringCollapse.nextTop<completion.top);
 await page.evaluate(()=>resetTasks());report.checks.push('task completion: check mark, full-height fade, invisible collapse, next-row fill order');
 await shot('overview-desktop.png');
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{document.querySelector('#segments').style.width='220px';motion.refreshMotion();});
 await page.locator('#segments [data-task-filter=all]').click();const wrapped=await sample('#segments .segment-glider');assert.ok(wrapped.every(s=>s.x===1&&s.y===1));
 await page.evaluate(()=>motion.openDialog(document.querySelector('#modal')));await finish('#modal');await shot('dialog-mobile.png');
 assert.ok(await page.locator('#modal').evaluate(d=>{const r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),'mobile dialog stays in viewport');
 await page.evaluate(()=>motion.closeDialog(document.querySelector('#modal')));await shot('overview-mobile.png');
 report.checks.push('390 px mobile dialog and wrapped selection indicator');

 await page.evaluate(()=>{const b=document.querySelector('#new-task');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}));b.getAnimations().forEach(a=>a.finish());});
 await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.getAnimations().length===0);
 assert.equal(await page.locator('#new-task').evaluate(el=>getComputedStyle(el).transform),'none','enabling reduced motion releases held animations');
 const before=await page.evaluate(()=>motionLog.length);
 await page.locator('#plain>summary').click();await page.locator('#switch-page').click();await page.locator('#switch-list').click();
 await page.evaluate(()=>motion.openDialog(document.querySelector('#modal')));assert.equal(await page.evaluate(()=>document.getAnimations().length),0,'reduced-motion dialog and backdrop have no animation');
 await page.evaluate(async()=>{await motion.closeDialog(document.querySelector('#modal'));await motion.taskCompletion(document.querySelector('[data-task=first]'),true);motion.composerEntrance(document.querySelector('#list'));});
 assert.equal(await page.evaluate(()=>motionLog.length),before,'reduced motion creates no new animations');assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
 const reducedPage=await browser.newPage({reducedMotion:'reduce'});await reducedPage.goto(`http://127.0.0.1:${server.address().port}/`);await reducedPage.waitForFunction(()=>window.ready);await reducedPage.locator('#new-task').click();
 assert.equal(await reducedPage.evaluate(()=>document.getAnimations().length),0,'initial reduced-motion load has no dialog or backdrop animation');assert.equal(await reducedPage.evaluate(()=>motionLog.length),0);await reducedPage.close();
 report.checks.push('reduced motion initially enabled and changed mid-press: no stranded transform, backdrop or ongoing animations');
 const log=await page.evaluate(()=>motionLog);assert.ok(log.every(entry=>entry.duration<=180),'all finite JavaScript animation phases <= 180 ms');
 assert.equal(log.some(entry=>entry.frames.some(frame=>/scale\([^)]*,/.test(frame.transform||''))),false,'no non-uniform scale frames');
 assert.deepEqual(errors,[]);report.animationCount=log.length;report.errors=errors;report.completion=completion;report.css=css;
 await writeFile(path.join(output,'verification.json'),JSON.stringify(report,null,2));
 console.log('PASS release motion: '+report.checks.join('; ')+'. Evidence: '+output);
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
