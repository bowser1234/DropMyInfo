const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const html=fs.readFileSync('dropmyinfo-preview.html','utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const markup=html.split('<script>')[0].replace(/<style>[\s\S]*?<\/style>/g,'');
const pause=()=>new Promise(resolve=>setImmediate(resolve));
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.dataset={};this.events={};this._text='';this.className='';this.value='';this.style={setProperty(){}};this.classList={toggle:(k,v)=>{this.className=this.className.split(/\s+/).filter(n=>n!==k).concat(v?[k]:[]).join(' ');},add:k=>this.classList.toggle(k,true),remove:k=>this.classList.toggle(k,false)};}
 set textContent(t){this._text=String(t);this.children=[];}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
 set innerHTML(v){this.replaceChildren(new Element('svg'));}get firstChild(){return this.children[0];}get lastChild(){return this.children.at(-1);}
 setAttribute(k,v){this.attrs[k]=String(v);if(k.slice(0,5)==='data-')this.dataset[k.slice(5).replace(/-([a-z])/g,(_,s)=>s.toUpperCase())]=v;if(k==='class')this.className=v;if(k==='hidden')this.hidden=true;}
 append(...children){for(let v of children){if(typeof v==='string'){const t=new Element('text');t.textContent=v;v=t;}v.remove();this.children.push(v);v.parent=this;}}
 prepend(v){this.insertBefore(v,this.firstChild||null);}
 replaceChildren(...items){while(this.children.length)this.children.pop().parent=null;this._text='';this.append(...items);}
 insertBefore(v,b){if(!b){this.append(v);return;}v.remove();const i=this.children.indexOf(b);this.children.splice(i,0,v);v.parent=this;}
 replaceWith(v){const p=this.parent,i=p.children.indexOf(this);p.children[i]=v;v.parent=p;this.parent=null;}
 remove(){if(this.parent){this.parent.children=this.parent.children.filter(v=>v!==this);this.parent=null;}}
 match(s){if(s.startsWith('.'))return this.className.split(' ').includes(s.slice(1));if(s[0]==='['){const a=s.slice(1,-1).split('=');return a[0] in this.attrs&&(a.length===1||this.attrs[a[0]]===a[1].replaceAll('"',''));}return this.tag===s;}
 querySelectorAll(s){const selectors=s.split(',');return this.children.flatMap(e=>[...(selectors.some(q=>e.match(q))?[e]:[]),...e.querySelectorAll(s)]);}
 querySelector(s){return this.querySelectorAll(s)[0]||null;}
 getBoundingClientRect(){return {width:850,height:440,left:0,top:0};}getContext(t){return t==='2d'?{setTransform(){}}:null;}
 addEventListener(type,fn){this.events[type]=fn;}
 focus(){}click(){this.onclick?.({});}contains(){return false;}scrollIntoView(){}showModal(){this.open=true;} close(){this.open=false;this.events.close?.();}reset(){for(const n of [...this.querySelectorAll('input'),...this.querySelectorAll('textarea')])n.value='';}
}
function dom(){
 const page=new Element('document'),stack=[page];
 for(const m of markup.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>/ig)){
  const [,close,tag,attrs]=m;
  if(close){if(stack.at(-1).tag===tag)stack.pop();continue;}
  const node=new Element(tag);for(const a of attrs.matchAll(/([^\s=]+)(?:="([^"]*)")?/g))node.setAttribute(a[1],a[2]||'');
  stack.at(-1).append(node);if(!['meta','input','br','hr','link'].includes(tag))stack.push(node);
 }return page.querySelector('section');
}
function storage(){
 const records=new Map(),state={fail:false};
 const api={records,state,open(){
  const r={};queueMicrotask(()=>{r.result={createObjectStore(){},close(){},transaction(){
   const tx={error:null};let aborted=false;tx.abort=()=>{aborted=true;queueMicrotask(()=>tx.onabort?.());};
   tx.objectStore=()=>({
    getAll(){const q={};queueMicrotask(()=>{q.result=Array.from(records.values(),r=>structuredClone(r));q.onsuccess();});return q;},
    get(k){const q={};queueMicrotask(()=>{q.result=structuredClone(records.get(k));q.onsuccess();});return q;},
    put(j){queueMicrotask(()=>{if(aborted)return;if(state.fail){tx.error=new DOMException('full','QuotaExceededError');tx.onabort();return;}records.set(j.id,structuredClone(j));tx.oncomplete();});}
   });return tx;
  }};r.onupgradeneeded?.();r.onsuccess();});return r;
 }};return api;
}
function boot(db){
 const root=dom(),doc={activeElement:null,getElementById:()=>root,createElement:t=>new Element(t),createTextNode:s=>{const n=new Element('text');n.textContent=s;return n;}};
 const env={document:doc,console:{warn(){},log(){},error(){}},crypto:globalThis.crypto,structuredClone,TextDecoder,DOMException,Blob,File,URL,performance,Date,Intl,requestAnimationFrame:()=>1,matchMedia:()=>({matches:true}),ResizeObserver:class{observe(){}},setTimeout,clearTimeout,indexedDB:db,location:{hash:''}};
 env.window=env;env.self=env;
 const expose='globalThis.testApp={jobs,ready:storeReady,get active(){return active;},get nodes(){return nodes;},get busy(){return draining;},showScreen,renderJobs,retry,inputState,editMemo,queueChange};';
 vm.runInNewContext(js.replace(/\}\)\(\);\s*$/,()=>expose+'})();'),env);
 const api=env.testApp;return {root,api,q:s=>root.querySelector(s),async settle(){await api.ready;for(let i=0;i<100;i++){await pause();if(!api.busy){api.renderJobs();return;}}throw Error('jobs did not settle');}};
}
(async()=>{
 const db=storage(), u=boot(db),e={preventDefault(){}};
 await u.settle();u.q('[data-view="inbox"]').click();
 assert(u.q('[data-screen="map"]').hidden);assert(u.q('[data-job-ui="list"]').textContent.includes('아직 추가'));
 const body=u.q('[data-note="body"]');body.value='   ';body.oninput();assert(u.q('[data-action="save-note"]').disabled);
 body.value='회의록\n다음 회의는 금요일';body.oninput();assert.equal(u.q('[data-action="save-note"]').disabled,false);
 u.q('[data-note-form="add"]').onsubmit(e);await u.settle();
 const note=[...u.api.jobs.values()][0];assert.equal(note.name,'회의록');assert.equal(note.result.lines,2);assert.equal(db.records.get(note.id).state,'done');
 u.q('.job-buttons').children.find(b=>b.textContent==='편집').click();
 const editbody=u.q('[data-note="edit-body"]');editbody.value='수정한 메모';u.q('[data-note="edit-title"]').value='일정';
 await u.q('[data-note-form="edit"]').onsubmit(e);await u.settle();
 let saved=u.api.jobs.get(note.id);assert.equal(saved.revision,2);assert.equal(saved.history[0].body,note.body);assert.equal(saved.body,'수정한 메모');assert.equal(u.api.jobs.size,1);
 u.q('.job-buttons').children.find(b=>b.textContent==='지도에서 열기').click();
 assert.equal(u.api.active.jobId,note.id);assert(u.q('.details').textContent.includes('수정한 메모'));
 const good=new File(['# 계획\n<img src=x>\n'], '보고서.MD',{type:'text/markdown'});
 const bad=new File([Uint8Array.from([255,250,253])], '깨진.md'),other=new File([new Uint8Array(8)],'서류.pdf');
 u.root.events.drop({...e,dataTransfer:{types:['Files'],files:[good,bad,other]}});await u.settle();
 let entries=[...u.api.jobs.values()],md=entries.find(j=>j.name===good.name),failed=entries.find(j=>j.name===bad.name);
 assert.equal(md.state,'done');assert.equal(md.result.preview,'# 계획\n<img src=x>\n');assert(failed.error.includes('인코딩'));assert.equal(failed.state,'failed');assert.equal(failed.checkpoint,'stored');assert(entries.find(j=>j.name==='서류.pdf').result.onlySource);
 u.q('[data-filter="failed"]').click();assert.equal(u.q('.queue-list').children.length,1);
 const row=u.q('.job-row');assert(row.textContent.includes('원본 보관 완료 · 내용 정리 실패'));assert(row.querySelector('details').textContent.includes('실패'));
 row.querySelectorAll('button').find(b=>b.textContent==='다시 시도').click();await u.settle();assert.equal(u.api.jobs.get(failed.id).attempt,2);assert.equal(u.api.jobs.get(failed.id).state,'failed');
 u.q('[data-filter="failed"]').click();u.q('.job-row').querySelectorAll('button').find(b=>b.textContent==='파일 다시 선택').click();
 const repair=u.q('[data-input="repair"]');repair.files=[new File(['# 복구'],bad.name)];repair.onchange();await u.settle();
 const fixed=u.api.jobs.get(failed.id);assert.equal(fixed.state,'done');assert.equal(fixed.attempt,3);assert.equal(fixed.history[0].name,bad.name);assert.equal(u.api.jobs.size,4);
 await u.api.retry(failed.id);assert.equal(u.api.jobs.get(failed.id).attempt,3);
 u.api.showScreen('map',md.id);assert.equal(u.api.active.jobId,md.id);assert.equal(u.q('.saved-body').textContent,md.result.preview);
 const restart=boot(db);await restart.settle();assert.equal(restart.api.jobs.size,4);assert.equal(restart.api.jobs.get(note.id).revision,2);assert.equal(restart.api.nodes.size,u.api.nodes.size);
 await assert.rejects(()=>restart.api.editMemo(note,'old','stale'));assert.equal(db.records.get(note.id).body,'수정한 메모');
 db.state.fail=true;u.q('[data-view="inbox"]').click();body.value='용량 초과 시 보존';u.q('[data-note-form="add"]').onsubmit(e);await u.settle();
 const quota=[...u.api.jobs.values()].find(j=>j.body==='용량 초과 시 보존');assert.equal(quota.state,'failed');assert(quota.error.includes('저장 공간'));db.state.fail=false;
 await u.api.retry(quota.id);await u.settle();assert.equal(u.api.jobs.get(quota.id).state,'done');assert.equal(u.api.jobs.size,5);
 db.records.set(quota.id,{...db.records.get(quota.id),state:'processing',checkpoint:'stored'});
 const resumed=boot(db);await resumed.settle();assert.equal(resumed.api.jobs.get(quota.id).state,'done');assert.equal(resumed.api.jobs.size,5);
 const session=boot(undefined);await session.settle();assert.equal(session.q('[data-job-ui="storage"]').hidden,false);
 console.log('PASS: controls, quick memo, edit history, graph, Markdown drop, literal HTML, mixed batch, per-item failure, retry and replacement, reload, interrupted job, quota recovery, stale edit, no-DB notice.');
})().catch(error=>{console.error(error);process.exitCode=1;});