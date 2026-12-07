import {resizeTextareas} from './autosize.js';
import {refreshDateHints} from './date-hints.js';
import {taskCheck} from '../components/tasks.js';
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const running=new WeakMap(),folds=new WeakMap();
const interactive='button,summary,a[href],input,select,textarea,[role="button"],.file-button';
const selectors=[['new-today','[data-new-today]'],['organize','#organize'],['summary','#generate-summary'],['complete','.task-check'],['chart','[data-chart-date]'],['nav','.nav-item,.brand'],['create','#new-task'],['save','button[type=submit],[data-suggest]'],['close','[data-close],.cancel-edit,.attachment-remove,.clear-composer'],['danger','.danger'],['date-arrow','[data-shift],[data-task-shift],[data-history-shift],[data-inline-date-shift],[data-calendar-shift],[data-data-offset]'],['date','[data-calendar],#go-today,#calendar-open'],['segment','[data-view],[data-task-view],[data-history-layout],[data-task-filter],[data-stat-days],[data-data-tab],[data-calendar-mode],[data-calendar-unit],[data-calendar-layout]'],['fold','summary'],['checkbox','input[type=checkbox]'],['select','select'],['field','input,textarea'],['download','#export-json,#export-md'],['upload','.file-button'],['edit','[data-edit-record],[data-edit-task]'],['link','[data-link-record],.recap-entry,.next-task'],['secondary','.secondary'],['text','.text-button,button,a']];
const classify=el=>el.id==='export-report-pdf'?'save':el.hasAttribute('data-report-close')?'close':el.matches('button,input')&&el.form&&el.type==='submit'?'save':selectors.find(([,s])=>el.matches(s))?.[0]||'text';
const target=e=>{const el=e.target.closest(interactive)||e.target.closest('label')?.querySelector('input,select,textarea');return el?.closest('.file-button')||el;};
function play(el,frames,duration=180,options={}){
 if(!el||reduced())return null;
 running.get(el)?.cancel();const a=el.animate(frames,{duration,easing:'cubic-bezier(.22,1,.36,1)',...options});running.set(el,a);return a;
}
const finished=a=>a?.finished.catch(()=>{});
const jelly=new WeakMap();
const pressed='translateY(1px) scale(.98)',resting='translateY(0) scale(1)';
function jellyPress(el){
 const animation=play(el,[{transform:getComputedStyle(el).transform},{transform:pressed}],80,{fill:'forwards',easing:'ease-out'});
 jelly.set(el,{animation,phase:'press'});
}
export function jellyRelease(el){
 if(reduced())return;
 const current=jelly.get(el);if(current?.phase==='release'&&current.animation?.playState==='running')return current.animation;
 const frames=[{transform:getComputedStyle(el).transform}];
 if(current?.phase!=='press')frames.push({transform:pressed,offset:.25});
 frames.push({transform:resting});
 const animation=play(el,frames,160,{easing:'ease-out'});
 void scatterIcon(el);
 jelly.set(el,{animation,phase:'release'});return animation;
}
export async function waitForJelly(el){await finished(jelly.get(el)?.animation);}
export async function scatterIcon(button,exit=false){
 const glyph=button.querySelector('.assemble-icon');
 if(!exit){await finished(play(glyph,[{transform:'rotate(-8deg)'},{transform:'rotate(-3deg)',offset:.35},{transform:'rotate(-8deg)'}],160));return;}
 await Promise.all([...button.querySelectorAll('.assemble-icon i')].map(piece=>finished(play(piece,[{opacity:getComputedStyle(piece).opacity,transform:'translateY(0)'},{opacity:0,transform:'translateY(-1px)'}],120))));
}
function resolve(el){
 if(el.isConnected)return el;
 if(el.id)return document.getElementById(el.id);
 const key=[...el.attributes].find(a=>a.name.startsWith('data-')&&a.name!=='data-motion');
 return key?document.querySelector(`[${key.name}="${CSS.escape(key.value)}"]`):null;
}
function glider(group){
 const selected=group?.querySelector('button.selected');if(!selected)return;
 let slider=group.querySelector('.segment-glider');if(!slider){slider=document.createElement('span');slider.className='segment-glider';slider.setAttribute('aria-hidden','true');group.prepend(slider);}
 group.classList.add('has-glider');
 Object.assign(slider.style,{left:selected.offsetLeft+'px',top:selected.offsetTop+'px',width:selected.offsetWidth+'px',height:selected.offsetHeight+'px'});
 return slider;
}
function underline(el){
 el.classList.remove('ink-action');void el.offsetWidth;el.classList.add('ink-action');
 setTimeout(()=>el.classList.remove('ink-action'),180);
}
function activate(el,kind,previous){
 if(reduced()||!el)return;
 el.dataset.lastMotion=kind;
 switch(kind){
  case 'close':play(el.querySelector('svg')||el,[{transform:'rotate(0)'},{transform:'rotate(-4deg)',offset:.35},{transform:'rotate(0)'}],160);break;
  case 'segment':{const slider=glider(el.closest('.segmented'));if(slider&&previous){const now=el.getBoundingClientRect();play(slider,[{transform:`translateX(${previous.left-now.left}px) scaleX(${previous.width/now.width})`},{transform:'translateX(0) scaleX(1)'}],180);}break;}
  case 'date-arrow':{const n=Number(el.dataset.shift||el.dataset.taskShift||el.dataset.historyShift||el.dataset.inlineDateShift||el.dataset.calendarShift||1);play(el,[{transform:'translateX(0)'},{transform:`translateX(${n<0?-1:1}px)`,offset:.35},{transform:'translateX(0)'}],160);break;}
  case 'chart':{const svg=el.closest('svg'),point=svg?.querySelector(`circle[data-date="${el.dataset.chartDate}"]`);play(point,[{transform:'scale(.55)',opacity:.5},{transform:'scale(1.35)',opacity:1,offset:.55},{transform:'scale(1)'}],340);play(document.querySelector('.chart-readout'),[{opacity:.35},{opacity:1}],220);break;}
  case 'create':jellyRelease(el);play(el.querySelector('.add-glyph'),[{transform:'rotate(0)'},{transform:'rotate(5deg)',offset:.35},{transform:'rotate(0)'}],160);break;
  case 'organize':jellyRelease(el);if(el.dataset.state!=='working')play(el.querySelector('svg'),[{transform:'rotate(0)'},{transform:'rotate(5deg)',offset:.35},{transform:'rotate(0)'}],160);break;
  case 'summary':jellyRelease(el);break;
  case 'save':jellyRelease(el);play(el.querySelector('.submit-glyph'),[{transform:'translateY(0)'},{transform:'translateY(-1px)',offset:.35},{transform:'translateY(0)'}],160);break;
  case 'date':play(el,[{backgroundColor:'var(--accent-soft)'},{backgroundColor:getComputedStyle(el).backgroundColor}],180);break;
  case 'checkbox':play(el,[{transform:'scale(.98)'},{transform:'scale(1)'}],160);break;
  case 'field':play(el,[{boxShadow:'inset 0 -2px var(--accent-readable)',backgroundColor:'var(--accent-soft)'},{boxShadow:getComputedStyle(el).boxShadow,backgroundColor:getComputedStyle(el).backgroundColor}],180);break;
  case 'select':play(el,[{borderColor:'var(--accent-line)',backgroundColor:'var(--accent-soft)'},{borderColor:getComputedStyle(el).borderColor,backgroundColor:getComputedStyle(el).backgroundColor}],180);break;
  case 'download':case 'upload':play(el.querySelector('svg')||el,[{translate:'0 0',opacity:1},{translate:`0 ${kind==='download'?1:-1}px`,opacity:.8,offset:.35},{translate:'0 0',opacity:1}],180);break;
  case 'edit':case 'link':underline(el);break;
  case 'danger':play(el,[{backgroundColor:'var(--danger-soft)',color:'var(--danger-ink)'},{backgroundColor:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color}],180);break;
  case 'secondary':play(el,[{boxShadow:'inset 0 0 0 1px var(--accent-line)',backgroundColor:'var(--accent-soft)'},{boxShadow:getComputedStyle(el).boxShadow,backgroundColor:getComputedStyle(el).backgroundColor}],180);break;
  case 'text':underline(el);break;
  // Navigation, completion, folding and closing animate the affected content.
 }
}
async function fold(summary){
 const details=summary.parentElement,old=folds.get(details),open=!(old?.open??details.open),start=details.getBoundingClientRect().height;
 old?.animation?.cancel();
 if(reduced()){details.open=open;return;}
 details.open=true;const end=open?details.scrollHeight:summary.getBoundingClientRect().height;
 details.style.overflow='hidden';details.dataset.folding=open?'open':'closed';
 const animation=play(details,[{height:start+'px'},{height:end+'px'}],280);const state={animation,open};folds.set(details,state);await finished(animation);
 if(folds.get(details)!==state)return;
 details.open=open;details.style.overflow='';delete details.dataset.folding;folds.delete(details);
}
function navGlider(){const nav=document.querySelector('.sidebar nav'),active=nav?.querySelector('.nav-item.active'),slider=nav?.querySelector('.nav-indicator');if(active&&slider)Object.assign(slider.style,{transform:`translate(${active.offsetLeft}px,${active.offsetTop}px)`,width:active.offsetWidth+'px',height:active.offsetHeight+'px'});}
export function refreshMotion(){refreshDateHints();document.querySelectorAll(interactive).forEach(el=>el.dataset.motion=classify(el));document.querySelectorAll('.segmented').forEach(glider);navGlider();resizeTextareas();}
export function installMotion(){
 refreshMotion();
 document.addEventListener('pointerdown',e=>{const el=target(e);if(!el||el.disabled)return;if(['organize','save','create','summary'].includes(classify(el))){if(e.button===0)try{el.setPointerCapture(e.pointerId);}catch{}jellyPress(el);}});
 const release=e=>{const el=target(e);if(el&&['organize','save','create','summary'].includes(classify(el)))jellyRelease(el);};
 document.addEventListener('pointerup',release);document.addEventListener('pointercancel',release);
 document.addEventListener('pointerout',e=>{const el=target(e);if(e.buttons&&el&&!el.contains(e.relatedTarget))release(e);});
 document.addEventListener('click',e=>{
  const el=target(e);if(!el||el.disabled||el.hasAttribute('data-window'))return;const kind=classify(el);
  if(e.detail===0&&['organize','save','create','summary'].includes(kind))jelly.delete(el);
  if(kind==='fold'){e.preventDefault();void fold(el);return;}
  const previous=kind==='segment'?el.closest('.segmented')?.querySelector('button.selected')?.getBoundingClientRect():null;
  queueMicrotask(()=>activate(resolve(el),kind,previous));
 },true);
 document.addEventListener('change',e=>{const el=target(e);if(el)queueMicrotask(()=>activate(resolve(el),classify(el)));},true);
 window.addEventListener('resize',()=>{document.querySelectorAll('.segmented').forEach(glider);navGlider();});
}

let pageAnimation,currentTransition,transitionVersion=0;
export function transitionPage(update,direction=1){
 const version=++transitionVersion;currentTransition?.skipTransition();
 if(reduced()||!document.startViewTransition){update();pageTransition(document.querySelector('.page-panel:not([hidden])'),direction);return;}
 document.documentElement.dataset.pageDirection=direction<0?'back':'forward';
 currentTransition=document.startViewTransition(()=>{if(version===transitionVersion)update();});currentTransition.ready.catch(()=>{});currentTransition.finished.catch(()=>{});
}
export function pageTransition(el,direction=1){pageAnimation?.cancel();pageAnimation=play(el,[{opacity:0,transform:`translateX(${direction*24}px)`},{opacity:1,transform:'translateX(0)'}],320);}
export function openDialog(dialog){
 dialog.showModal();refreshMotion();
 const mode=dialog.dataset.mode||'calendar';
 if(mode==='create'||mode==='edit'){
  const frame=(transform,offset,opacity=1)=>({transform,offset,opacity,easing:'cubic-bezier(.25,.55,.3,1)'});
  play(dialog,[frame('translateY(26px) scale(.91,.86)',0,0),frame('translateY(-5px) scale(1.025,1.045)',.36),frame('translateY(2px) scale(.99,.976)',.61),frame('translateY(-1px) scale(1.004,1.01)',.81),frame('translateY(0) scale(1,1)',1)],560,{easing:'linear'});
 }else play(dialog,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],240);
}
const closing=new WeakSet();
export async function closeDialog(dialog){if(closing.has(dialog))return;closing.add(dialog);try{await finished(play(dialog,[{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(8px)'}],170));dialog.close();}finally{closing.delete(dialog);}}
export function listTransition(el,kind='fade',direction=1){return play(el,kind==='date'?[{opacity:.2,transform:`translateX(${direction*18}px)`},{opacity:1,transform:'translateX(0)'}]:[{opacity:.35},{opacity:1}],220);}

export function beginProcessing(button,label){
 const caption=button.querySelector('.action-label'),old=caption.textContent,start=performance.now();jellyRelease(button);button.disabled=true;button.dataset.state='working';button.setAttribute('aria-busy','true');caption.textContent=label;
 return async(success=true)=>{
  if(success&&!reduced()){await waitForJelly(button);await new Promise(r=>setTimeout(r,Math.max(0,320-(performance.now()-start))));button.dataset.state='success';caption.textContent='已完成';await new Promise(r=>setTimeout(r,160));}
  delete button.dataset.state;button.removeAttribute('aria-busy');button.disabled=false;caption.textContent=old;
 };
}
export async function taskCompletion(row,done){
 if(!row||reduced())return;
 const button=row.querySelector('.task-check');if(!button)return;
 button.disabled=true;row.classList.toggle('finishing',done);
 if(done){button.innerHTML=taskCheck;button.setAttribute('aria-pressed','true');await finished(play(button.querySelector('path'),[{strokeDasharray:'28',strokeDashoffset:'28'},{strokeDasharray:'28',strokeDashoffset:'0'}],120));}
 // Fade at the original height, then collapse without changing the starting padding.
 await finished(play(row,[{opacity:1},{opacity:0}],120,{fill:'forwards'}));
 const style=getComputedStyle(row),height=row.getBoundingClientRect().height;
 row.style.overflow='hidden';row.style.boxSizing='border-box';row.style.opacity='0';
 await finished(play(row,[{height:height+'px',minHeight:0,paddingTop:style.paddingTop,paddingBottom:style.paddingBottom,marginTop:style.marginTop,marginBottom:style.marginBottom,borderTopWidth:style.borderTopWidth,borderBottomWidth:style.borderBottomWidth},{height:'0px',minHeight:0,paddingTop:0,paddingBottom:0,marginTop:0,marginBottom:0,borderTopWidth:0,borderBottomWidth:0}],180,{fill:'forwards'}));
}

export async function newTaskFeedback(button){
 button.dataset.lastMotion='new-today';
 play(button,[{transform:'scale(1)'},{transform:'scale(.98)',offset:.3},{transform:'scale(1)'}],160);
 await finished(play(button.querySelector('svg'),[{transform:'rotate(0)'},{transform:'rotate(-4deg)',offset:.3},{transform:'rotate(0)'}],160));
}
export function composerEntrance(form){return play(form,[{opacity:.65,transform:'translateY(8px) scale(.99)'},{opacity:1,transform:'translateY(-1px) scale(1.003)',offset:.7},{opacity:1,transform:'translateY(0) scale(1)'}],230);}
