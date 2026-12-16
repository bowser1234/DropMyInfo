// Keep the original file and the latest processing result in the same transaction.
const jobs = new Map();
const inputState = { db: null, filter: 'all', screen: 'map', graph: 'sample', editing: null, replacing: null };
const makeId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const stageNames = { queued: '접수 대기', storing: '원본 보관 중', stored: '원본 보관 완료', processing: '내용 정리 중', done: '완료', failed: '실패', paused:'중지됨', cancelled:'취소됨' };
const jobGroup = job => ['failed','done','paused','cancelled'].includes(job.state) ? job.state : 'working';
const jobUi = key => $('[data-job-ui="'+key+'"]');
const noteInput = key => $('[data-note="'+key+'"]');
let storeReady, draining = false, renderTicket = 0, archiveDirty = true;
function displayJobs(){if(!renderTicket)renderTicket=requestAnimationFrame(()=>{renderTicket=0;renderJobs();if(inputState.screen==='summary')renderSummaryTab();});}
function announceJob(message){jobUi('message').textContent=message;}
function storeWarning(message){const note=jobUi('storage');note.textContent=message;note.hidden=!message;}
function keepRecord(job){if(job.deleted)jobs.delete(job.id);else jobs.set(job.id,job);archiveDirty=true;displayJobs();return job;}
function openStorage(){
 return new Promise((resolve,reject)=>{
  if(!window.indexedDB){reject(new Error('unavailable'));return;}
  const request=window.indexedDB.open('dropmyinfo-intake',2);
  request.onupgradeneeded=()=>{
   for(const name of ['jobs','maps','settings'])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name,{keyPath:'id'});
  };
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>storeWarning('보관함을 갱신하고 있습니다. 다른 DropMyInfo 탭을 닫거나 새로고침해 주세요.');
  request.onsuccess=()=>{storeWarning('');resolve(request.result);};
 });
}
function allStored(db,store='jobs'){
 return new Promise((resolve,reject)=>{
  const request=db.transaction(store).objectStore(store).getAll();
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
}
class JobConflict extends Error{
 constructor(current){super('다른 탭에서 이 자료가 변경되었습니다. 최신 내용으로 다시 열어 주세요.');this.current=current;}
}
async function commit(previous,patch){
 const next={...previous,...patch,stamp:previous.stamp+1};
 const db=inputState.db;
 if(db)await new Promise((resolve,reject)=>{
  const tx=db.transaction('jobs','readwrite'),table=tx.objectStore('jobs');
  let conflict;
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(conflict||tx.error||new Error('저장 작업이 중단되었습니다.'));
  const read=table.get(next.id);
  read.onsuccess=()=>{
   if((read.result?.stamp||0)!==previous.stamp){conflict=new JobConflict(read.result);tx.abort();return;}
   table.put(next);
  };
 });
 else if((jobs.get(next.id)?.stamp||0)!==previous.stamp)throw new JobConflict(jobs.get(next.id));
 return keepRecord(next);
}
function errorReason(error){
 if(error.name==='QuotaExceededError')return '저장 공간이 부족합니다. 공간을 확보한 뒤 다시 시도하세요.';
 if(error.name==='NotReadableError'||error.name==='NotFoundError')return '원본 파일을 읽을 수 없습니다. 파일을 다시 선택해 주세요.';
 if(error.name==='EncodingError')return '텍스트 인코딩을 읽을 수 없습니다. UTF-8로 저장한 파일을 다시 선택해 주세요.';
 return error.message||'자료를 저장할 수 없습니다. 다시 시도해 주세요.';
}
function newJob(kind,values){
 const now=Date.now();return {id:makeId(),mapId:selectedMapId,kind,state:'queued',stamp:0,revision:1,history:[],created:now,updated:now,attempt:1,checkpoint:'queued',error:'',...values};
}
function memoTitle(title,body){return title.trim()||body.split(/\r?\n/).map(line=>line.trim()).find(Boolean)?.slice(0,55)||'메모';}
function createMemo(title,body){
 if(!body.trim())return null;
 const entry=keepRecord(newJob('note',{name:memoTitle(title,body),userTitle:title.trim(),body}));
 drain();return entry;
}
function acceptFiles(fileList){
 const files=Array.from(fileList);
 if(files.length>10){
  const message='한 번에 최대 10개 파일까지 업로드할 수 있습니다. 현재 '+files.length+'개를 선택했습니다. 10개 이하로 나누어 올려 주세요.';
  announceJob(message);window.alert(message);return [];
 }
 const useOCR=$('[data-upload-ocr]')?.value!=='off',autoSummary=$('[data-upload-summary]')?.value==='now';
 const entries=files.map(file=>keepRecord(newJob('file',{useOCR,autoSummary,name:file.name,source:file,size:file.size,mime:file.type||'',path:file.webkitRelativePath||file.name})));
 if(entries.length){announceJob(entries.length+'개 파일을 접수했습니다.');drain();}
 return entries;
}
function isTextInput(entry){
 return /\.(md|markdown|txt|csv|tsv|json|xml|log|ya?ml)$/i.test(entry.name)||entry.mime?.startsWith('text/');
}
async function readTextResult(source){
 const signature=new Uint8Array(await source.slice(0,3).arrayBuffer());
 const encoding=signature[0]===255&&signature[1]===254?'utf-16le':signature[0]===254&&signature[1]===255?'utf-16be':'utf-8';
 const decoder=new TextDecoder(encoding,{fatal:true});
 const reader=source.stream().getReader();
 let preview='',length=0,lines=0,endsWithBreak=false;
 function accumulate(text){
  if(!text)return;
  if(text.includes('\u0000'))throw new DOMException('텍스트에 바이너리 데이터가 포함되어 있습니다.','EncodingError');
  if(preview.length<8192)preview+=text.slice(0,8192-preview.length);
  length+=text.length;lines+=text.split('\n').length-1;endsWithBreak=text.endsWith('\n');
 }
 try{
  while(true){
   const {value,done}=await reader.read();if(done)break;
   let decoded;try{decoded=decoder.decode(value,{stream:true});}catch{throw new DOMException('텍스트를 변환할 수 없습니다.','EncodingError');}
   accumulate(decoded);
  }
  let tail;try{tail=decoder.decode();}catch{throw new DOMException('불완전한 문자 데이터입니다.','EncodingError');}
  accumulate(tail);
 }finally{reader.releaseLock();}
 return {preview,length,lines:length?lines+Number(!endsWithBreak):0,onlySource:false};
}
async function organize(entry){
 if(entry.kind==='note')return {preview:entry.body.slice(0,8192),length:entry.body.length,lines:entry.body.split(/\r?\n/).length,onlySource:false};
 validateLecture(entry);
 const text=isTextInput(entry)?await readTextResult(entry.source):{onlySource:true};
 const classification=await requestLectureAI(entry,'classify');
 return {...text,classification};
}
const jobStops=new Map(),runningJobs=new Set();
async function stopJob(id,state='paused'){
 const entry=jobs.get(id);if(!entry||!['working','paused'].includes(jobGroup(entry)))return;
 jobStops.set(id,state);
 try{
  await cancelAI(id);
  if(!runningJobs.has(id)){
   const current=jobs.get(id);
   if(current)await commit(current,{state,error:state==='paused'?'중지했습니다. 재개하면 중단된 단계를 다시 처리합니다.':'취소했습니다. 원본과 완료된 분류는 보관합니다.'});
   jobStops.delete(id);
  }
 }catch(error){announceJob(errorReason(error));}
 displayJobs();
}
async function resumeJob(id){
 const entry=jobs.get(id);if(!entry||entry.state!=='paused'||runningJobs.has(id))return;
 jobStops.delete(id);await queueChange(entry,{});
}
async function runJob(initial){
 let entry=initial;runningJobs.add(entry.id);
 const check=()=>{if(jobStops.has(entry.id))throw new Error('처리를 중지했습니다.');};
 try{
  check();
  if(entry.checkpoint==='queued'){
   keepRecord({...entry,state:'storing'});
   entry=await commit(entry,{state:'stored',checkpoint:'stored',storedAt:Date.now(),error:''});
  }
  check();entry=await commit(entry,{state:'processing',error:''});
  let result=entry.result;
  if(entry.checkpoint!=='classified'){
   result=await organize(entry);check();
   entry=await commit(entry,{result,checkpoint:'classified'});
  }
  check();
  let summary=entry.summary;
  if(entry.kind==='file'&&entry.autoSummary&&summary?.revision!==entry.revision){
   const generated=await requestLectureAI(entry,'summarize');check();
   summary={...generated,revision:entry.revision,generatedAt:Date.now()};
  }
  check();await commit(entry,{state:'done',checkpoint:'done',finishedAt:Date.now(),result,summary,error:''});
 }catch(error){
  if(error instanceof JobConflict){if(error.current)keepRecord(error.current);return;}
  const stopped=jobStops.get(entry.id);
  const failure={state:stopped||'failed',error:stopped==='paused'?'중지했습니다. 재개하면 중단된 단계를 다시 처리합니다.':stopped==='cancelled'?'취소했습니다. 원본과 완료된 분류는 보관합니다.':errorReason(error),checkpoint:entry.checkpoint};
  try{await commit(entry,failure);}catch(writeError){
   if(writeError instanceof JobConflict&&writeError.current)keepRecord(writeError.current);
   else keepRecord({...entry,...failure,error:failure.error+' 이 탭을 닫기 전에 다시 시도하세요.'});
  }
 }finally{runningJobs.delete(entry.id);jobStops.delete(entry.id);displayJobs();}
}
async function drain(){
 if(draining)return;draining=true;
 try{
  await storeReady;
  for(;;){
   const entry=Array.from(jobs.values()).find(j=>jobGroup(j)==='working'&&!jobStops.has(j.id));
   if(!entry)break;
   await runJob(entry);
  }
 }finally{draining=false;if(inputState.screen==='map'&&inputState.graph==='mine'&&archiveDirty)mapFromJobs();}
}
const pendingChanges=new Set();
async function queueChange(entry,patch){
 if(!entry||pendingChanges.has(entry.id))return false;
 pendingChanges.add(entry.id);
 try{
  await commit(entry,{...patch,state:'queued',error:''});
  drain();return true;
 }catch(error){
  if(error instanceof JobConflict&&error.current)keepRecord(error.current);
  announceJob(errorReason(error));throw error;
 }finally{pendingChanges.delete(entry.id);displayJobs();}
}
async function retry(id,newFile){
 const entry=jobs.get(id);if(!entry||entry.state!=='failed')return false;
 const patch={attempt:entry.attempt+1};
 if(newFile)Object.assign(patch,{revision:entry.revision+1,history:[...entry.history,{revision:entry.revision,name:entry.name,source:entry.source}],source:newFile,size:newFile.size,name:newFile.name,mime:newFile.type,path:newFile.webkitRelativePath||newFile.name,checkpoint:'queued',updated:Date.now()});
 try{
  const accepted=await queueChange(entry,patch);
  if(accepted&&jobMapId(entry)===selectedMapId){if(inputState.filter==='failed')setFilter('all');announceJob(entry.name+' 다시 시도를 접수했습니다.');}
  return accepted;
 }catch{return false;}
}
async function editMemo(entry,title,body){
 if(entry.kind!=='note'||!body.trim()||jobGroup(entry)==='working')return false;
 if(entry.body===body&&entry.userTitle===title.trim())return true;
 const previous={revision:entry.revision,title:entry.userTitle,body:entry.body,updated:entry.updated};
 return queueChange(entry,{name:memoTitle(title,body),userTitle:title.trim(),body,revision:entry.revision+1,history:[...entry.history,previous],updated:Date.now(),checkpoint:'queued',attempt:1});
}
async function restoreIntake(){
 try{
  const db=await openStorage();
  const items=await allStored(db);inputState.db=db;
  db.onversionchange=()=>{db.close();storeWarning('보관함이 다른 탭에서 갱신되었습니다. 이 페이지를 다시 열어 주세요.');};
  for(const item of items)if(!jobs.has(item.id))keepRecord(item);
  await restoreMapLibrary(db);
 }catch{
  inputState.db?.close();inputState.db=null;
  storeWarning('이 환경에서는 지도와 자료를 현재 탭에만 보관합니다. 브라우저의 저장 공간과 권한을 확인해 주세요.');
 }
}
