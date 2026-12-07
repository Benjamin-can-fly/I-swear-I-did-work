import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {applyCapture} from '../src/lib/capture.js';
import {structuredCapture} from '../server/capture-structured.js';
import {requestCaptureModel} from '../server/capture-model.js';

const day='2026-12-07',raw='明天六点开始到八点整理笔记';
const data=()=>({version:1,records:[],tasks:[],routines:[]});
const task=patch=>({kind:'task',text:'整理笔记',date:'2026-12-08',time:'08:00',when:'due',scheduledDate:'2026-12-08',scheduledTime:'06:00',...patch});
test('capture rejects orphan clocks and reversed bounds before changing any saved data',()=>{
 for(const patch of [{date:''},{scheduledDate:''},{scheduledDate:'2026-12-09'},{scheduledTime:'09:00'},{time:'29:00'}]){
  const before=data();assert.throws(()=>applyCapture(before,[task(patch)],raw));assert.deepEqual(before,data());
 }
 const saved=applyCapture(data(),[task({priority:'high'})],raw).tasks[0];
 assert.equal(saved.scheduledDate,'2026-12-08');assert.equal(saved.scheduledTime,'06:00');
 assert.equal(saved.due,'2026-12-08');assert.equal(saved.dueTime,'08:00');assert.equal(saved.priority,'high');assert.equal(saved.captureRaw,raw);
});
test('model schedule-only fields normalize to the visible clock; contradictory ranges fail',()=>{
 const row=structuredCapture({rows:[{kind:'task',text:'整理笔记',scheduledDate:'2026-12-08',scheduledTime:'06:00'}]},raw,day).rows[0];
 assert.equal(row.date,'2026-12-08');assert.equal(row.time,'06:00');assert.equal(row.scheduledDate,undefined);
 for(const patch of [{scheduledDate:'2026-12-09'},{scheduledTime:'09:00'},{when:'scheduled'}])assert.throws(()=>structuredCapture({rows:[task(patch)]},raw,day));
});
test('HTTP transport checks credentials/body, non-JSON auth/quota failures, malformed success, cancellation and retry',async()=>{
 const received=[];let status=200,body={choices:[{message:{content:'{"rows":[]}'}}]},hold=false;
 const server=http.createServer(async(req,res)=>{let raw='';for await(const part of req)raw+=part;received.push({headers:req.headers,body:JSON.parse(raw)});if(hold)return;res.writeHead(status,{'Content-Type':'application/json'});res.end(typeof body==='string'?body:JSON.stringify(body));});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const config={provider:'siliconflow',url:'http://127.0.0.1:'+server.address().port+'/mock',apiKey:'isolated-test-key-never-real'};
 try{
  const request={messages:[{role:'user',content:'用户原话\n不丢中文和换行'}],temperature:0};
  assert.deepEqual(await requestCaptureModel(config,request),body);assert.deepEqual(received[0].body,request);assert.equal(received[0].headers.authorization,'Bearer '+config.apiKey);
  for(const [httpStatus,error] of [[400,'MODEL_AUTH'],[401,'MODEL_AUTH'],[403,'MODEL_AUTH'],[429,'MODEL_QUOTA'],[500,'MODEL_NETWORK_FAILED']]){
   status=httpStatus;body='<html>proxy error without JSON</html>';await assert.rejects(requestCaptureModel(config,request),{code:error});
  }
  status=200;body='not json';await assert.rejects(requestCaptureModel(config,request),{code:'MODEL_INVALID_RESPONSE'});
  const preCancelled=new AbortController();preCancelled.abort();const count=received.length;await assert.rejects(requestCaptureModel(config,request,preCancelled.signal),{code:'MODEL_CANCELLED'});assert.equal(received.length,count);
  hold=true;const cancel=new AbortController(),pending=requestCaptureModel(config,request,cancel.signal);setTimeout(()=>cancel.abort(),100);await assert.rejects(pending,{code:'MODEL_CANCELLED'});
  hold=false;body={choices:[{message:{content:'{"rows":[{"kind":"task","text":"重试成功"}]}'}}]};assert.deepEqual(await requestCaptureModel(config,request),body);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
