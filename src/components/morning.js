import {tr,language} from '../lib/i18n.js';
import {esc} from '../lib/ui.js';
import {todayTasks} from '../lib/daily.js';
import {localDate,prettyDate} from '../lib/dates.js';
import {taskListOrder,taskDeadlineLabel,deadlineTone} from '../lib/deadlines.js';

export function morningItems(data,day=localDate()){
 const groups=todayTasks(data.tasks,day);
 return taskListOrder([...groups.ordinary,...groups.daily].filter(t=>['next','today'].includes(t.status)),day);
}
const addressKey='worklog.address';
export function readAddress(){try{return (localStorage.getItem(addressKey)||'').trim().slice(0,40);}catch{return '';}}
export function morningGreeting(name=readAddress()){
 const prefix=name?name+(language==='en'?', ':'，'):'';
 return prefix+tr('早上好。今天的安排已备好，世界暂时可以等一等。');
}
export async function askAddress(){
 if(!window.workJournalDesktop||readAddress())return;
 const dialog=document.createElement('dialog');dialog.className='address-card';
 dialog.innerHTML=`<form><span class="address-kicker">WORK LOG</span><h2>${tr('该怎么称呼您？')}</h2><p>${tr('名字、昵称，或者沿用一点老派礼节。')}</p><div class="address-options"><button type="button" data-address="Sir">Sir</button><button type="button" data-address="Madam">Madam</button></div><input maxlength="40" aria-label="${tr('您的称呼')}" placeholder="${tr('填写名字或昵称')}" autocomplete="nickname"><button class="primary" type="submit">${tr('就这么称呼我')}</button><button class="text-button" type="button" data-address-skip>${tr('暂时不填')}</button></form>`;
 document.body.append(dialog);dialog.showModal();
 await new Promise(resolve=>{
  const done=value=>{try{if(value)localStorage.setItem(addressKey,value);}catch{}dialog.close();dialog.remove();resolve();};
  dialog.querySelectorAll('[data-address]').forEach(b=>b.onclick=()=>{dialog.querySelector('input').value=b.dataset.address;dialog.querySelectorAll('[data-address]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));});
  dialog.querySelector('form').onsubmit=e=>{e.preventDefault();const input=dialog.querySelector('input');if(!input.value.trim()){input.focus();return;}done(input.value.trim().slice(0,40));};
  dialog.querySelector('[data-address-skip]').onclick=()=>done('');dialog.oncancel=e=>{e.preventDefault();done('');};
 });
}
export function installMorningSetting(){

 const style=document.createElement('link');style.rel='stylesheet';style.href='/src/styles/morning.css';document.head.append(style);
 const section=document.createElement('section');section.className='settings-section';
 section.innerHTML=`<div class="setting-label"><h3>${tr('早间速览')}</h3><p>${tr('每天 05:00–12:00，首次登录或唤醒解锁时显示。每天一次。')}</p></div><label class="morning-toggle"><input type="checkbox" ${window.workJournalMorningEnabled?'checked':''}>${tr('开机显示今日事项')}</label>`;
 if(window.workJournalPlatform==='windows')document.querySelector('#settings-page').append(section);
 const address=document.createElement('section');address.className='settings-section';address.innerHTML=`<div class="setting-label"><h3>${tr('您的称呼')}</h3></div><input maxlength="40" aria-label="${tr('您的称呼')}" value="${esc(readAddress())}" placeholder="Sir / Madam">`;address.querySelector('input').onchange=e=>{try{localStorage.setItem(addressKey,e.target.value.trim().slice(0,40));}catch{}};document.querySelector('#settings-page').append(address);
 section.querySelector('input').onchange=e=>window.chrome?.webview?.postMessage({type:'morning-setting',enabled:e.target.checked});
}
export function showMorning(data){
 if(!window.workJournalMorning||document.querySelector('.morning-card'))return;
 const day=localDate(),items=morningItems(data,day),groups=todayTasks(data.tasks,day),dialog=document.createElement('dialog');
 dialog.className='morning-card';dialog.setAttribute('aria-label',tr('今天该做些什么'));
 dialog.innerHTML=`<header><span>WORK LOG / ${tr('早间速览')}</span><button class="icon-button" data-morning-close aria-label="${tr('关闭窗口')}">×</button></header><div class="morning-intro"><p>${esc(prettyDate(day))}</p><h1>${tr('今天该做些什么')}</h1><p>${esc(morningGreeting())}</p></div><div class="morning-count"><strong>${items.length}</strong> ${tr('今日待办')}${groups.overdue.length?`<span>${tr('已逾期')} ${groups.overdue.length}</span>`:''}</div><div class="morning-items">${items.map((t,i)=>`<article data-urgency="${deadlineTone(t)}"><span class="morning-number">${String(i+1).padStart(2,'0')}</span><div><strong>${esc(t.title)}</strong><small>${esc(taskDeadlineLabel(t)||t.scheduledTime||tr('未设截止时间'))}</small></div>${t.priority==='high'?`<span class="morning-priority">${tr('优先')}</span>`:''}</article>`).join('')}</div><footer><button class="secondary" data-morning-close>${tr('稍后再看')}</button><button class="primary" autofocus data-morning-open>${tr('打开今日')}</button></footer>`;
 document.body.append(dialog);dialog.showModal();
 const close=()=>{if(window.workJournalMorningWindow)window.chrome?.webview?.postMessage({type:'window',action:'close'});else{dialog.close();dialog.remove();window.workJournalMorning=false;}};
 dialog.querySelectorAll('[data-morning-close]').forEach(b=>b.onclick=close);
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 dialog.querySelector('[data-morning-open]').onclick=()=>{dialog.close();dialog.remove();window.workJournalMorning=false;window.chrome?.webview?.postMessage({type:'morning-open'});document.querySelector('nav [data-page="today"]')?.click();};
 window.chrome?.webview?.postMessage({type:'morning-seen'});
}
