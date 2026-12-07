(async()=>{
 const diagnostics=window.__desktopTestDiagnostics={userAgent:navigator.userAgent,nativePointer:Boolean(window.workJournalNativePointerTest),deadline:[],events:[],mutations:[]};
 const wait=async fn=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,100));}throw Error('等待界面超时: '+String(fn));};
 const click=s=>{const el=document.querySelector(s);if(!el)throw Error('未找到 '+s);if(el.disabled||el.closest('[inert]'))throw Error('点击目标尚未可用: '+s+' '+JSON.stringify({disabled:el.disabled,inert:Boolean(el.closest('[inert]')),busy:el.getAttribute('aria-busy')}));el.click();};
 const saved=async form=>wait(()=>{const button=form.querySelector('[type=submit]');return form.elements.content.value===''&&!form.inert&&!button.disabled&&!button.hasAttribute('aria-busy');});
 const afterPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,0))));
 let nativeRequest=0;
 const nativeClick=async selector=>{
  const button=document.querySelector(selector);if(!button)throw Error('原生点击目标不存在: '+selector);
  button.scrollIntoView({behavior:'instant',block:'center'});await afterPaint();
  const rect=button.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2,hit=document.elementFromPoint(x,y);
  if(!button.isConnected||button.disabled||button.closest('[inert]')||rect.width<=0||rect.height<=0||!button.contains(hit))throw Error('原生点击目标不可见或被遮挡: '+JSON.stringify({selector,hit:hit?.outerHTML,rect:rect.toJSON()}));
  const requestId='pointer-'+(++nativeRequest);
  const result=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('原生指针回执超时: '+requestId)),8000);
   chrome.webview.addEventListener('message',event=>{const value=event.data;if(value?.type==='test-pointer-result'&&value.requestId===requestId){clearTimeout(timer);value.success?resolve(value):reject(Error(value.error||'原生指针失败'));}});
   chrome.webview.postMessage({type:'test-pointer-click',requestId,x,y,viewportWidth:innerWidth,viewportHeight:innerHeight});
  });
  diagnostics.deadline.push({stage:'native-pointer-ack',result});
 };
 try{
  if(document.querySelector('#save-state')?.textContent.includes('数据读取失败'))throw Error('初始化失败：'+document.querySelector('#toast')?.textContent);
  if(!window.workJournalDesktop)throw Error('桌面桥接未注入');
  // Follow the same first-launch path as a person using the visible window.
  // DOM click alone would otherwise bypass the introductory modal dialog.
  if(document.querySelector('[data-address-skip]')){click('[data-address-skip]');await wait(()=>!document.querySelector('.address-card[open]'));}
  if(document.querySelector('#today-page').hidden||document.querySelector('#page-title').textContent!=='今天该做些什么')throw Error('今日首页未生效');
  if(document.title!=='Work Log')throw Error('名称未统一');
  click('.sidebar [data-page=settings]');await wait(()=>!document.querySelector('#settings-page').hidden);click('[data-accent="#3566a0"]');
  await wait(()=>getComputedStyle(document.documentElement).getPropertyValue('--green').trim()==='#3566a0');
  click('button[data-mode=dark]');await wait(()=>document.documentElement.dataset.mode==='dark');
  if(window.workJournalPlatform==='windows'&&document.querySelectorAll('.window-controls button').length!==3)throw Error('窗口按钮不完整');
  click('.sidebar [data-page=journal]');await wait(()=>!document.querySelector('#journal-page').hidden);
  const raw='刚完成了桌面保存验证，保留详细过程';
  const content=document.querySelector('#raw-input');content.value=raw;content.dispatchEvent(new Event('input',{bubbles:true}));click('#organize');await saved(content.form);
  const first=(await(await fetch('/api/data')).json()).data;
  if(first.records.length!==1||first.records[0].raw!==raw||!first.records[0].details.includes('保留详细过程'))throw Error('记录与原文未完整保存');
  click('.sidebar [data-page=tasks]');await wait(()=>!document.querySelector('#tasks-page').hidden);
  const taskForm=document.querySelector('#task-form');
  if(!taskForm.querySelector('.composer-fields').hidden)throw Error('新建事项的低频选项应默认折叠');
  taskForm.elements.content.value='今天16:32前核对截止日期';taskForm.elements.content.dispatchEvent(new Event('input',{bubbles:true}));
  click('#new-task');await saved(taskForm);
  const taskData=(await(await fetch('/api/data')).json()).data.tasks.find(t=>t.title==='核对截止日期');if(!taskData||taskData.dueTime!=='16:32')throw Error('桌面截止日期保存失败');
  click('#tasks [data-task="'+taskData.id+'"] [data-entry-menu]');
  const edit=[...document.querySelectorAll('#entry-menu button')].find(b=>b.textContent==='修改');if(!edit)throw Error('修改入口缺失');edit.click();
  await wait(()=>taskForm.querySelector('.composer-title').textContent.includes('编辑'));
  if(taskForm.querySelector('.composer-fields').hidden)click('#task-form .expand-fields');
  if(taskForm.elements.deadlineHour.value!=='16'||taskForm.elements.deadlineMinute.value!=='32')throw Error('修改未恢复分钟级时间');
  // WebKit may reject a partial native time value before dispatching submit.
  // Accept that real validation path too, but only for the deadline being edited.
  const deadlineNames=new Set(['due','dueTime','deadlineYear','deadlineMonth','deadlineDay','deadlineHour','deadlineMinute']);
  const invalidDeadline=new Set();let invalidEvents=0;
  const captureInvalid=e=>{if(!e.target.validity.valid){invalidDeadline.add(e.target.name);invalidEvents++;}};
  let deadlineSubmits=0;const captureSubmit=()=>{deadlineSubmits++;};
  const identify=element=>element?{tag:element.tagName,id:element.id,name:element.name,connected:element.isConnected}:null;
  const deadlineState=()=>{
   const button=document.querySelector('#new-task');
   return {submits:deadlineSubmits,invalidEvents,invalid:[...invalidDeadline],disabled:button?.disabled,disabledPseudo:button?.matches(':disabled'),inert:taskForm.inert,busy:button?.getAttribute('aria-busy'),applied:taskForm.querySelector('.apply-time').getAttribute('aria-checked'),frequency:taskForm.elements.repeatFrequency.value,due:taskForm.elements.due.value,dueTime:taskForm.elements.dueTime.value,minute:taskForm.elements.deadlineMinute.value,editing:taskForm.querySelector('.composer-title').textContent,toast:document.querySelector('#toast span').textContent,button:identify(button),buttonType:button?.type,owner:identify(button?.form),ownerMatches:button?.form===taskForm,formAttribute:button?.getAttribute('form'),formNoValidate:button?.formNoValidate,form:identify(taskForm),currentFormMatches:taskForm===document.querySelector('#task-form'),formNoValidateProperty:taskForm.noValidate,buttonCount:document.querySelectorAll('#new-task').length,formCount:document.querySelectorAll('#task-form').length,activeElement:identify(document.activeElement),openDialogs:[...document.querySelectorAll('dialog[open]')].map(identify),controls:[...taskForm.elements].filter(el=>el.validity).map(el=>({name:el.name,type:el.type,disabled:el.disabled,willValidate:el.willValidate,valid:el.validity.valid,badInput:el.validity.badInput,missing:el.validity.valueMissing,stepMismatch:el.validity.stepMismatch,message:el.validationMessage}))};
  };
  const surfaceState=()=>{const button=document.querySelector('#new-task'),rect=button.getBoundingClientRect(),style=getComputedStyle(button);return {rect:rect.toJSON(),hit:identify(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)),display:style.display,visibility:style.visibility,pointerEvents:style.pointerEvents,transform:style.transform,page:identify(button.closest('.page-panel')),hiddenAncestor:identify(button.closest('[hidden]')),animations:button.getAnimations().map(a=>({playState:a.playState,currentTime:a.currentTime}))};};
  const events=['pointerdown','mousedown','pointerup','mouseup','click','DOMActivate','submit','invalid'];
  const traceEvent=(event,phase)=>{
   const button=event.target.closest?.('#new-task');if(!button&&event.target!==taskForm&&!taskForm.contains(event.target))return;
   diagnostics.events.push({type:event.type,phase,at:performance.now(),trusted:event.isTrusted,prevented:event.defaultPrevented,detail:event.detail,target:identify(event.target),targetForm:identify(event.target.form),button:identify(button),owner:identify(button?.form),ownerMatches:button?.form===taskForm,buttonType:button?.type,disabled:button?.disabled,submitter:identify(event.submitter)});
  };
  const captureTrace=event=>traceEvent(event,'capture'),bubbleTrace=event=>traceEvent(event,'bubble');
  for(const name of events){document.addEventListener(name,captureTrace,true);window.addEventListener(name,bubbleTrace);}
  const observer=new MutationObserver(records=>{for(const record of records){if(record.target===taskForm||record.target.id==='new-task')diagnostics.mutations.push({at:performance.now(),target:identify(record.target),type:record.type,attribute:record.attributeName,old:record.oldValue,value:record.attributeName?record.target.getAttribute(record.attributeName):null});}diagnostics.mutations=diagnostics.mutations.slice(-80);});
  observer.observe(taskForm,{attributes:true,attributeOldValue:true,subtree:true,childList:true});
  taskForm.addEventListener('invalid',captureInvalid,true);
  taskForm.addEventListener('submit',captureSubmit,true);
  taskForm.elements.deadlineMinute.value='';taskForm.elements.deadlineMinute.dispatchEvent(new Event('input',{bubbles:true}));
  if(taskForm.elements.dueTime.value!=='')throw Error('缺失分钟未清空待保存的截止时间');
  diagnostics.deadline.push({stage:'before-immediate-dom-click',state:deadlineState()});
  click('#new-task');
  try{
   await new Promise(resolve=>setTimeout(resolve,100));
   diagnostics.deadline.push({stage:'after-immediate-dom-click',state:deadlineState(),surface:surfaceState()});
   if(!deadlineSubmits&&!invalidEvents){
    await afterPaint();click('#new-task');await new Promise(resolve=>setTimeout(resolve,100));
    diagnostics.deadline.push({stage:'after-painted-dom-click',state:deadlineState(),surface:surfaceState()});
   }
   if(window.workJournalNativePointerTest){
    const before={submits:deadlineSubmits,invalid:invalidEvents,event:diagnostics.events.length};
    try{
     await nativeClick('#new-task');
     await wait(()=>deadlineSubmits>before.submits||invalidEvents>before.invalid);
     if(!diagnostics.events.slice(before.event).some(event=>event.type==='click'&&event.trusted&&event.button?.id==='new-task'))throw Error('原生保存未产生真实可信 click');
     diagnostics.deadline.push({stage:'normal-native-click-passed',state:deadlineState(),surface:surfaceState()});
    }catch(nativeError){
     // Lock in the ordinary user-path failure before touching native validation.
     // The diagnostic below can add evidence, but cannot make this test pass.
     diagnostics.deadline.push({stage:'normal-native-click-failed',error:nativeError.message,state:deadlineState(),surface:surfaceState()});
     try{
      const button=document.querySelector('#new-task'),original=button.formNoValidate;
      try{button.formNoValidate=true;click('#new-task');}finally{button.formNoValidate=original;}
      await new Promise(resolve=>setTimeout(resolve,100));
      diagnostics.deadline.push({stage:'diagnostic-only-native-validation-bypass',state:deadlineState(),surface:surfaceState()});
     }catch(diagnosticError){diagnostics.deadline.push({stage:'validation-bypass-diagnostic-error',error:diagnosticError.message});}
     throw nativeError;
    }
   }
   await wait(()=>document.querySelector('#toast span').textContent.includes('补上日期和时间')||invalidDeadline.size>0);
  }
  catch(e){throw Error(e.message+'\n截止日期提交状态: '+JSON.stringify(deadlineState()));}
  finally{taskForm.removeEventListener('invalid',captureInvalid,true);taskForm.removeEventListener('submit',captureSubmit,true);for(const name of events){document.removeEventListener(name,captureTrace,true);window.removeEventListener(name,bubbleTrace);}observer.disconnect();}
  if([...invalidDeadline].some(name=>!deadlineNames.has(name)))throw Error('其他字段意外阻止截止日期校验: '+[...invalidDeadline].join(', '));
  if(!taskForm.querySelector('.composer-title').textContent.includes('编辑')||taskForm.elements.deadlineMinute.value!=='')throw Error('无效截止日期不应结束编辑或补填分钟');
  if((await(await fetch('/api/data')).json()).data.tasks.find(t=>t.id===taskData.id).dueTime!=='16:32')throw Error('不完整日期不应保存');
  for(const [key,value] of Object.entries({deadlineHour:'17',deadlineMinute:'05'})){const input=taskForm.elements[key];input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}
  if(window.workJournalNativePointerTest)await nativeClick('#new-task');else click('#new-task');await saved(taskForm);
  if((await(await fetch('/api/data')).json()).data.tasks.find(t=>t.id===taskData.id).dueTime!=='17:05')throw Error('分钟级修改未保存');
  click('.sidebar [data-page=timeline]');await wait(()=>document.querySelector('#open-report'));
  const now=new Date(),month=document.querySelector('#history-month');month.value=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');month.dispatchEvent(new Event('change',{bubbles:true}));click('#open-report');click('[data-report-unit=week]');click('[data-report-all]');
  const result=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('PDF timeout')),15000);chrome.webview.addEventListener('message',e=>{if(e.data.type==='report-result'){clearTimeout(timer);e.data.success?resolve(e.data):reject(Error(e.data.message));}});});
  click('#export-report-pdf');await result;
  chrome.webview.postMessage({type:'plan-reminder',message:'12:00 计划提醒测试'});
  const response=await fetch('/api/data'),data=(await response.json()).data;
  if(!data.records.some(r=>r.details.includes('桌面保存验证')))throw Error('保存未持久化');
  click('.sidebar [data-page=today]');await wait(()=>!document.querySelector('#today-page').hidden);await new Promise(r=>setTimeout(r,650));
  window.__desktopTestResult={success:true,records:data.records.length,message:'Native offline capture, raw preservation, deadline edit and validation, palette, integrated window controls and direct PDF verified'};
 }catch(e){window.__desktopTestResult={success:false,error:e.message+'\n'+e.stack};}
 window.__desktopTestDone=true;
})();
