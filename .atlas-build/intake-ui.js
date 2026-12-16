const graphScreen=$('[data-screen="map"]'),inboxScreen=$('[data-screen="inbox"]');
const editDialog=$('.memo-modal'),filePicker=$('[data-input="files"]'),repairPicker=$('[data-input="repair"]');
let rowLimit=40;
const cachedRows=new Map();
function availableOnMap(job){return Boolean(job.result?.classification)||job.state==='done'||(job.state==='failed'&&job.checkpoint==='stored');}
function mapFromJobs(){
 const previous=inputState.graph==='mine'?active?.id:null;
 inputState.graph='mine';startData(currentMap().name);
 const source=mapJobs().filter(availableOnMap).sort(materialOrder);
 for(const job of source){
  const classification=job.result?.classification;
  const folders=materialFolders(job);
  let parent='';
  for(const name of folders){
   const key=parent+'/intake:'+encodeURIComponent(name);
   if(!nodes.has(key))addNode(key,name,parent,parent?'folder':'group');
   parent=key;
  }
  const n=addNode('job:'+job.id,job.name,parent,'doc');n.jobId=job.id;
 }
 finishData(true);archiveDirty=false;
 if(previous&&nodes.has(previous))openNode(previous);else refresh();
}
function originalDownload(entry){
 const blob=entry.kind==='file'?entry.source:new Blob([entry.body],{type:'text/plain;charset=utf-8'});
 if(!blob)return;
 const url=URL.createObjectURL(blob),link=element('a');
 link.href=url;link.download=entry.kind==='file'?entry.name:entry.name+'.txt';link.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function storedDocument(panel,entry){
 if(!entry)return;
 const isNote=entry.kind==='note';
 panel.append(element('p','docmeta',isNote?'메모 · 버전 '+entry.revision:(entry.path||entry.name)));
 const bar=element('div','archive-actions');
 if(isNote)bar.append(button('메모 편집',()=>beginEdit(entry),'quiet'));
 bar.append(button('원본 받기',()=>originalDownload(entry),'quiet'),
          button('처리 현황',()=>showScreen('inbox'),'quiet'));
 panel.append(bar,materialControls(entry));
 if(!isNote&&entry.history.length){
  const history=element('details','memo-history');history.append(element('summary','','교체 전 원본 '+entry.history.length+'개'));
  for(const past of [...entry.history].reverse())history.append(button('v'+past.revision+' · '+past.name,()=>originalDownload({kind:'file',source:past.source,name:past.name}),'quiet'));
  panel.append(history);
 }
 if(entry.state==='failed'){panel.append(element('p','job-error',entry.error));return;}
 if(!isNote&&entry.state==='done'){
  if(entry.result?.classification){
   panel.append(classificationChips(entry.result.classification),element('p','classification-reason',entry.result.classification.reason));
  }else{
   panel.append(button('AI로 분류하기',()=>queueChange(jobs.get(entry.id),{checkpoint:'stored',result:null,summary:null}).catch(()=>{}),'quiet'));
  }
  if(lectureExtensions.test(entry.name))panel.append(button('내용 요약 보기',()=>showScreen('summary',entry.id),'primary'));
 }
 if(entry.result?.onlySource){panel.append(element('p','status','원본 파일을 보관했습니다.'));return;}
 const preview=isNote?entry.body:entry.result?.preview||'';
 if(isNote)panel.append(element('pre','saved-body',preview||'빈 문서입니다.'));
 else{const original=element('details','original-preview');original.append(element('summary','','원문 미리보기'),element('pre','saved-body',preview||'빈 문서입니다.'));panel.append(original);}
 if(!isNote&&entry.result?.length>preview.length)panel.append(element('p','status','앞부분을 표시했습니다. 전체 내용은 원본에서 확인할 수 있습니다.'));
 if(isNote&&entry.history.length){
  const versions=element('details','memo-history');versions.append(element('summary','','이전 버전 '+entry.history.length+'개'));
  for(const past of [...entry.history].reverse()){
   const v=element('details');v.append(element('summary','','버전 '+past.revision+' · '+(past.title||memoTitle('',past.body))),element('pre','saved-body',past.body));versions.append(v);
  }
  panel.append(versions);
 }
}
function showScreen(name,docId){
 if(docId&&jobs.has(docId)&&jobMapId(jobs.get(docId))!==selectedMapId)void selectMap(jobMapId(jobs.get(docId)));
 const wasMap=inputState.screen==='map';
 inputState.screen=name;
 const showMap=name==='map';
 graphScreen.hidden=!showMap;inboxScreen.hidden=name!=='inbox';$('[data-screen="summary"]').hidden=name!=='summary';
 root.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===name)));
 if(showMap){
  const hasArchive=mapJobs().some(availableOnMap);
  if(docId||(hasArchive&&archiveDirty&&inputState.graph!=='folder'))mapFromJobs();
  if(!wasMap)resize();
  if(docId)openNode('job:'+docId);
 }else{setSpin(false);if(name==='summary')renderSummaryTab(docId);else renderJobs();}
}
function formatJobTime(time){return new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(time);}
function jobType(entry){
 if(entry.kind==='note')return '메모';
 const suffix=entry.name.match(/\.([^.]+)$/);
 return suffix?suffix[1].toUpperCase():'파일';
}
function makeJobRow(entry){
 const wrap=element('article','job-row'),head=element('div','job-top'),lower=element('div','job-lower'),ops=element('div','job-buttons');
 const badge=element('span','job-icon'+(entry.kind==='note'?' memo':''));
 badge.append(icon(entry.kind==='note'?'pen':'doc'));
 const labels=element('div','job-labels');labels.append(element('div','job-name',entry.name),element('div','job-meta',jobType(entry)+' · '+formatJobTime(entry.updated)+(entry.kind==='note'?' · v'+entry.revision:'')));
 const group=jobGroup(entry),pill=element('span','status-pill '+group);
 pill.append(element('i','phase-dot'),document.createTextNode(stageNames[entry.state]));
 head.append(badge,labels,pill);wrap.append(head);
 let detail='';
 if(entry.state==='done')detail=entry.result.classification?'AI 분류 완료 · '+entry.result.classification.course+' / '+entry.result.classification.topic:entry.result.onlySource?'원본 파일 보관 완료':'본문 '+entry.result.lines.toLocaleString('ko-KR')+'줄 정리 완료';
 else if(entry.state==='paused'||entry.state==='cancelled')detail=entry.error;
 else if(entry.state==='failed')detail=entry.checkpoint==='stored'?'원본 보관 완료 · 내용 정리 실패':'원본 보관 실패';
 else detail=entry.state==='queued'?'처리 순서를 기다리고 있습니다.':entry.state==='storing'?'원본을 보관하고 있습니다.':entry.state==='stored'?'AI 분류를 기다리고 있습니다.':entry.kind==='file'?(entry.checkpoint==='classified'?'ChatGPT가 요약을 생성하고 있습니다.':'본문·이미지를 읽고 과목과 주제를 분류하고 있습니다.'):'메모를 정리하고 있습니다.';
 const status=element('div','job-stage',detail);
 if(entry.state!=='done'){
  const bars=element('span','stage-bars');bars.setAttribute('aria-hidden','true');
  const steps=entry.checkpoint==='stored'?2:1;
  for(let i=0;i<3;i++)bars.append(element('i',i<steps?'lit '+group:''));
  status.prepend(bars);
 }
 if(entry.attempt>1)status.append(' · '+entry.attempt+'번째 시도');
 if(group==='working'){
  ops.append(button('중지',()=>stopJob(entry.id),'quiet'),button('취소',()=>stopJob(entry.id,'cancelled'),'quiet danger'));
 }
 if(entry.state==='paused')ops.append(button('재개',()=>resumeJob(entry.id).catch(e=>announceJob(errorReason(e))),'quiet'),button('취소',()=>stopJob(entry.id,'cancelled'),'quiet danger'));
 if(entry.state==='failed'){
  const again=button('다시 시도',()=>retry(entry.id),'quiet retry');again.disabled=pendingChanges.has(entry.id);ops.append(again);
  if(entry.kind==='file'){
   ops.append(button('파일 다시 선택',()=>{inputState.replacing=entry.id;repairPicker.click();},'quiet'));
   if(entry.checkpoint==='stored')ops.append(button('원본 받기',()=>originalDownload(entry),'quiet'));
  }
 }
 if(entry.kind==='note'&&group!=='working')ops.append(button('편집',()=>beginEdit(entry),'quiet'));
 if(entry.state==='done')ops.append(button(entry.kind==='file'?'내용 요약 보기':'지도에서 열기',()=>showScreen(entry.kind==='file'?'summary':'map',entry.id),'quiet'));
 lower.append(status,ops);wrap.append(lower,materialControls(entry));
 if(entry.error)wrap.append(element('p','job-error',entry.error));
 const steps=element('details','job-steps');steps.append(element('summary','','처리 단계'));
 const timeline=element('ol');
 const stored=entry.checkpoint==='stored'||entry.state==='done';
 const states=['완료',stored?'완료':entry.state==='failed'?'실패':entry.state==='storing'?'진행 중':'대기',entry.state==='done'?(entry.result.onlySource?'원본만 보관':'완료'):entry.state==='failed'&&stored?'실패':entry.state==='processing'?'진행 중':'대기',entry.state==='done'?'완료':'대기'];
 ['접수','원본 보관','내용 정리','지도 반영'].forEach((name,i)=>{const li=element('li');li.append(element('span','',name),element('span',states[i]==='실패'?'failed':states[i]==='대기'?'':'done',states[i]));timeline.append(li);});
 steps.append(timeline);wrap.append(steps);
 return wrap;
}
function renderJobs(){
 renderMapControls();
 const list=jobUi('list'),all=mapJobs().sort((a,b)=>b.updated-a.updated||b.created-a.created);
 const counts={all:all.length,working:0,done:0,failed:0,paused:0,cancelled:0};
 for(const entry of all)counts[jobGroup(entry)]++;
 root.querySelectorAll('[data-filter]').forEach(b=>{
  const key=b.dataset.filter;b.querySelector('strong').textContent=String(counts[key]);b.setAttribute('aria-pressed',String(key===inputState.filter));
 });
 inboxScreen.classList.toggle('has-jobs',all.length>0);
 const counter=$('.nav-count');counter.textContent=String(counts.working||counts.failed||'');counter.hidden=!counter.textContent;
 action('retry-all').hidden=counts.failed<2;
 action('mine').hidden=inputState.graph==='mine';
 if(inputState.screen!=='inbox')return;
 const filtered=all.filter(e=>inputState.filter==='all'||jobGroup(e)===inputState.filter);
 jobUi('count').textContent=filtered.length+'건';
 const items=filtered.slice(0,rowLimit),wanted=new Set(items.map(v=>v.id));
 for(const [id,slot] of cachedRows)if(!wanted.has(id)){slot.node.remove();cachedRows.delete(id);}
 list.querySelectorAll('.queue-empty,.more-rows').forEach(e=>e.remove());
 if(!items.length){
  const empty=element('div','queue-empty'),glyph=element('div','empty-icon');glyph.append(icon(inputState.filter==='failed'?'check':'layers'));
  const emptyTitle={all:'아직 추가한 자료가 없습니다',working:'처리 중인 자료가 없습니다',done:'완료된 자료가 없습니다',failed:'실패한 자료가 없습니다',paused:'중지한 자료가 없습니다',cancelled:'취소한 자료가 없습니다'};
  empty.append(glyph,element('strong','',emptyTitle[inputState.filter]));
  if(!all.length)empty.append(element('p','','파일을 놓거나 빠른 메모로 첫 자료를 추가하세요.'));
  list.append(empty);return;
 }
 items.forEach((entry,i)=>{
  let slot=cachedRows.get(entry.id);
  if(!slot||slot.entry!==entry){
   const node=makeJobRow(entry);if(slot){node.querySelector('details').open=slot.node.querySelector('details').open;slot.node.replaceWith(node);}
   slot={entry,node};cachedRows.set(entry.id,slot);
  }
  if(list.children[i]!==slot.node)list.insertBefore(slot.node,list.children[i]||null);
 });
 if(filtered.length>items.length)list.append(button('더 보기 ('+(filtered.length-items.length)+')',()=>{rowLimit+=40;renderJobs();},'quiet more-rows'));
}
function beginEdit(entry){
 if(entry.kind!=='note'||jobGroup(entry)==='working')return;
 inputState.editing=entry;
 noteInput('edit-title').value=entry.userTitle||'';noteInput('edit-body').value=entry.body;
 jobUi('edit-error').textContent='';action('commit-edit').disabled=false;
 editDialog.showModal();noteInput('edit-body').focus();
}
function setFilter(filter){inputState.filter=filter;rowLimit=40;renderJobs();}
function wireIntake(){
 wireMapLibrary();wireMaterialActions();
 action('pause-all').onclick=()=>Promise.all(mapJobs().filter(j=>jobGroup(j)==='working').map(j=>stopJob(j.id)));
 action('cancel-all').onclick=()=>Promise.all(mapJobs().filter(j=>['working','paused'].includes(jobGroup(j))).map(j=>stopJob(j.id,'cancelled')));
 action('resume-all').onclick=async()=>{for(const entry of mapJobs().filter(j=>j.state==='paused'))await resumeJob(entry.id);};
 $('[data-summary="select"]').onchange=e=>renderSummaryTab(e.target.value);
 action('upload-lectures').onclick=()=>{showScreen('inbox');$('.intake-tools').scrollIntoView({block:'start'});$('[data-upload-ocr]').focus();};
 action('check-ai').onclick=checkAiConnection;
 void checkAiConnection();
 root.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showScreen(b.dataset.view));
 root.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>setFilter(b.dataset.filter));
 action('mine').onclick=()=>{mapFromJobs();showScreen('map');};
 action('pick-files').onclick=()=>filePicker.click();
 action('jump-input').onclick=()=>{action('pick-files').focus();$('.intake-tools').scrollIntoView({block:'start'});};
 const acceptSelected=files=>{if(!files.length)return;setFilter('all');acceptFiles(files);showScreen('inbox');};
 filePicker.onchange=()=>{acceptSelected(Array.from(filePicker.files));filePicker.value='';};
 repairPicker.onchange=()=>{const f=repairPicker.files[0],id=inputState.replacing;inputState.replacing=null;repairPicker.value='';if(f&&id)retry(id,f);};
 let enters=0;
 const fileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
 root.addEventListener('dragenter',e=>{if(!fileDrag(e))return;e.preventDefault();enters++;root.classList.add('is-over');});
 root.addEventListener('dragleave',()=>{if(--enters<=0){enters=0;root.classList.remove('is-over');}});
 root.addEventListener('dragover',e=>{if(fileDrag(e)){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
 root.addEventListener('drop',e=>{
  if(!fileDrag(e)&&!e.dataTransfer?.files?.length)return;e.preventDefault();enters=0;root.classList.remove('is-over');
  acceptSelected(Array.from(e.dataTransfer.files));
 });
 const addForm=$('[data-note-form="add"]'),editForm=$('[data-note-form="edit"]');
 noteInput('body').oninput=()=>{action('save-note').disabled=!noteInput('body').value.trim();};
 addForm.onsubmit=e=>{
  e.preventDefault();const note=createMemo(noteInput('title').value,noteInput('body').value);
  if(!note)return;setFilter('all');addForm.reset();action('save-note').disabled=true;announceJob('메모를 접수했습니다.');noteInput('body').focus();
 };
 editForm.onsubmit=async e=>{
  e.preventDefault();const entry=inputState.editing,body=noteInput('edit-body').value;
  if(!entry||!body.trim()||action('commit-edit').disabled)return;
  action('commit-edit').disabled=true;
  try{
   const saved=await editMemo(entry,noteInput('edit-title').value,body);
   if(saved){editDialog.close();announceJob('메모 변경 사항을 반영했습니다.');}
  }catch(error){jobUi('edit-error').textContent=errorReason(error);}
  finally{action('commit-edit').disabled=!noteInput('edit-body').value.trim();}
 };
 noteInput('edit-body').oninput=()=>{action('commit-edit').disabled=!noteInput('edit-body').value.trim();};
 for(const form of [addForm,editForm])form.addEventListener('keydown',e=>{
  if(!e.isComposing&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();form.requestSubmit();}
 });
 action('cancel-edit').onclick=()=>editDialog.close();
 editDialog.addEventListener('close',()=>{inputState.editing=null;});
 action('retry-all').onclick=async()=>{
  const failed=mapJobs().filter(j=>j.state==='failed');action('retry-all').disabled=true;
  try{for(const entry of failed)await retry(entry.id);}finally{action('retry-all').disabled=false;}
 };
 storeReady=restoreIntake();
 storeReady.then(()=>{
  mapsReady=true;mapFromJobs();renderMapControls();
  if(window.location?.hash==='#processing')showScreen('inbox');
  renderJobs();drain();
 });
}
