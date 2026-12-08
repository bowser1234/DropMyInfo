// The local server uses the user's existing ChatGPT login. No credentials enter the browser.
const lectureExtensions=/\.(pdf|pptx|docx|hwpx|txt|md|markdown)$/i;
const summaryTasks=new Map();
function validateLecture(entry){
 if(!lectureExtensions.test(entry.name))throw new Error('PDF, PPTX, DOCX, HWPX, TXT, MD를 지원합니다. HWP/PPT는 PDF로 변환해 주세요.');
 if(!entry.source?.size)throw new Error('빈 파일입니다. 내용이 있는 파일을 선택해 주세요.');
 if(entry.source.size>20*1024*1024)throw new Error('파일당 최대 20 MB까지 업로드할 수 있습니다.');
}
async function checkAiConnection(){
 const status=$('[data-ai="status"]'),retryButton=action('check-ai');
 status.textContent='ChatGPT 연결 확인 중…';retryButton.disabled=true;
 try{
  if(!/^https?:$/.test(window.location?.protocol||''))throw new Error('서버 실행 후 http://127.0.0.1:8000 에서 열어 주세요.');
  const response=await fetch('/api/health',{signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('로컬 서버에 연결할 수 없습니다. 실행 상태를 확인해 주세요.');
  const result=await response.json();
  status.textContent=result.message;status.classList.toggle('done',result.configured);
  $('[data-ai="setup"]').hidden=result.configured;
 }catch(error){status.classList.remove('done');status.textContent=error.message||'ChatGPT 연결을 확인해 주세요.';$('[data-ai="setup"]').hidden=false;}
 finally{retryButton.disabled=false;}
}
async function requestLectureAI(entry,operation){
 validateLecture(entry);
 if(!/^https?:$/.test(window.location?.protocol||''))throw new Error('ChatGPT 연결을 위해 서버를 실행하고 http://127.0.0.1:8000 에서 열어 주세요.');
 const bytes=new Uint8Array(await entry.source.arrayBuffer());
 let binary='';for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
 const knownCourses=[...new Set(mapJobs(jobMapId(entry)).map(j=>j.result?.classification?.course).filter(Boolean))].slice(0,100);
 let response;
 try{
  response=await fetch('/api/'+operation,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({name:entry.name,data:btoa(binary),known_courses:knownCourses}),signal:AbortSignal.timeout(200000)});
 }catch(error){throw new Error(error.name==='TimeoutError'?'ChatGPT 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.':'서버에 연결할 수 없습니다. 서버 실행 상태를 확인하고 다시 시도해 주세요.');}
 let result;try{result=await response.json();}catch{throw new Error('분석 결과를 읽지 못했습니다. 다시 시도해 주세요.');}
 if(!response.ok)throw new Error(result.error||'ChatGPT 분석에 실패했습니다.');
 return result;
}
function classificationChips(classification){
 const wrap=element('div','lecture-tags');
 for(const label of [classification.course,classification.topic,classification.material_type,classification.week].filter(Boolean))wrap.append(element('span','lecture-tag',label));
 if(classification.confidence<.65)wrap.append(element('span','lecture-tag needs-review','분류 확인 필요'));
 return wrap;
}
async function summarizeLecture(entry,retry=false){
 const prior=summaryTasks.get(entry.id);
 if(entry.summary?.revision===entry.revision||prior?.revision===entry.revision&&(!retry||prior.state==='loading'))return;
 summaryTasks.set(entry.id,{revision:entry.revision,state:'loading'});
 if(retry&&active?.jobId===entry.id)renderPanel();
 try{
  const result=await requestLectureAI(entry,'summarize');
  const current=jobs.get(entry.id);
  if(!current||current.revision!==entry.revision||current.state!=='done')return;
  await commit(current,{summary:{...result,revision:entry.revision,generatedAt:Date.now()}});
  summaryTasks.delete(entry.id);
 }catch(error){
  if(error instanceof JobConflict&&error.current)keepRecord(error.current);
  summaryTasks.set(entry.id,{revision:entry.revision,state:'failed',error:errorReason(error)});
 }finally{
  if(jobs.get(entry.id)?.revision!==entry.revision&&summaryTasks.get(entry.id)?.revision===entry.revision)summaryTasks.delete(entry.id);
  if(inputState.screen==='map'&&active?.jobId===entry.id)renderPanel();
 }
}
function renderLectureSummary(panel,entry){
 const section=element('section','lecture-summary');section.setAttribute('aria-label','강의자료 AI 요약');
 section.append(element('h3','','AI 학습 요약'));
 const summary=entry.summary?.revision===entry.revision?entry.summary:null;
 if(summary){
  section.append(element('p','summary-overview',summary.overview));
  const addList=(title,items)=>{if(!items?.length)return;section.append(element('h3','',title));const list=element('ul','summary-list');for(const text of items)list.append(element('li','',text));section.append(list);};
  addList('핵심 내용',summary.key_points);
  addList('핵심 용어',summary.key_terms.map(item=>item.term+' — '+item.definition));
  addList('복습 질문',summary.study_questions);
  if(summary.limitations)section.append(element('p','summary-limit',summary.limitations));
  section.append(element('p','summary-caption','ChatGPT 요약 · 저장된 결과 · 중요한 내용은 원문과 함께 확인하세요.'));
 }else{
  const task=summaryTasks.get(entry.id),failed=task?.revision===entry.revision&&task.state==='failed';
  const status=element('p',failed?'job-error':'summary-loading',failed?task.error:'ChatGPT가 강의 내용을 요약하고 있습니다…');status.setAttribute('role','status');section.append(status);
  if(failed)section.append(button('요약 다시 시도',()=>summarizeLecture(jobs.get(entry.id),true),'quiet'));
  else{section.setAttribute('aria-busy','true');void summarizeLecture(entry);}
 }
 panel.append(section);
}
