const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const folder=path.join(__dirname,'../.review-materials');fs.mkdirSync(folder,{recursive:true});
const profile = fs.mkdtempSync(path.join(folder,'edge-'));
const exe = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const proc = spawn(exe,['--headless=new','--remote-debugging-pipe','--no-first-run','--disable-features=msEdgeSidebarV2','--disable-extensions','--disable-background-networking','--disable-component-update','--no-default-browser-check','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe','pipe','pipe']});
let remaining='',last=0,session,errors='';
const pending=new Map();
proc.stderr.on('data',d=>{errors=(errors+d.toString()).slice(-4000)});
proc.stdio[4].on('data',d=>{remaining+=d.toString('utf8');let pos;while((pos=remaining.indexOf('\0'))>=0){let str=remaining.slice(0,pos);remaining=remaining.slice(pos+1);if(!str)continue;let x=JSON.parse(str);let slot=pending.get(x.id);if(slot){clearTimeout(slot.timer);pending.delete(x.id);x.error?slot.reject(Error(x.error.message)):slot.resolve(x.result)}}});
proc.stdio[3].on('error',()=>{});
function call(method,params={},sid=session){return new Promise((resolve,reject)=>{let id=++last;const timer=setTimeout(()=>reject(Error('CDP timeout '+method+' '+errors.slice(-550))),9000);pending.set(id,{resolve,reject,timer});proc.stdio[3].write(JSON.stringify({id,method,params,...(sid?{sessionId:sid}:{})})+'\0')})}
async function js(expression){let r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression){for(let i=0;i<120;i++){if(await js(expression))return;await new Promise(r=>setTimeout(r,250))}throw Error('Missing UI '+expression)}
async function click(sel){await js('document.querySelector('+JSON.stringify(sel)+').click()')}
async function shot(name){await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');let r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(folder,name+'.png'),Buffer.from(r.data,'base64'))}


(async()=>{
 await call('Browser.getVersion');
 const target=await call('Target.createTarget',{url:'about:blank'});session=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
 await call('Page.enable');await call('Runtime.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:1365,height:1000,deviceScaleFactor:1,mobile:false});
 // Seed the previous v1 database to verify the real IndexedDB upgrade without touching user data.
 await call('Page.navigate',{url:'http://127.0.0.1:8000/seed-test'});
 await until("location.pathname==='/seed-test'");
 await js(`new Promise((resolve,reject)=>{const r=indexedDB.open('dropmyinfo-intake',1);r.onupgradeneeded=()=>r.result.createObjectStore('jobs',{keyPath:'id'});r.onsuccess=()=>{const db=r.result,tx=db.transaction('jobs','readwrite');tx.objectStore('jobs').put({id:'legacy-note',kind:'note',name:'기존 자료',userTitle:'기존 자료',body:'기존 메모를 보존합니다.',state:'done',stamp:1,revision:1,history:[],created:1,updated:1,attempt:1,checkpoint:'done',error:'',result:{preview:'기존 메모를 보존합니다.',length:14,lines:1,onlySource:false}});tx.oncomplete=()=>{db.close();resolve()};tx.onerror=reject};r.onerror=reject})`);
 // Intercept only AI analysis during UI testing; no subscription usage is needed for this change.
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`const realFetch=window.fetch.bind(window);window.fetch=async(url,options)=>{if(url==='/api/classify'){await new Promise(r=>setTimeout(r,700));return new Response(JSON.stringify({course:'생성형 AI',topic:'Transformer',material_type:'강의자료',week:'3주차',tags:['attention'],reason:'테스트 분류',confidence:.9}),{headers:{'Content-Type':'application/json'}})}return realFetch(url,options)}`});
 await call('Page.navigate',{url:'http://127.0.0.1:8000'});
 await until("document.querySelector('[data-action=new-map]')?.disabled===false");
 await until("document.querySelector('.details h2')?.innerText==='내 자료'");
 if(!(await js("document.querySelector('[data-map=select]').innerText.includes('1개')")))throw Error('Legacy record lost');
 await shot('maps-default');
 await click('[data-action=new-map]');await until("document.querySelector('[data-map-dialog]').open");await shot('maps-create-dialog');
 await js("document.querySelector('[data-map=name]').value='3학년 2학기';document.querySelector('[data-map=name]').dispatchEvent(new Event('input'));document.querySelector('[data-action=create-map]').click()");
 await until("document.querySelector('.details h2')?.innerText==='3학년 2학기' && !document.querySelector('[data-map-dialog]').open");
 const newId=await js("document.querySelector('[data-map=select]').value");
 if(!(await js("document.querySelector('.details').innerText.includes('첫 자료')")))throw Error('New map is not empty');
 await shot('maps-empty');
 await js(`(()=>{const dt=new DataTransfer();dt.items.add(new File(['생성형 AI 3주차 attention 강의'],'새지도강의.txt',{type:'text/plain'}));document.querySelector('#drop-map').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));})()`);
 await until("document.querySelector('[data-filter=working] strong').innerText==='1'");
 await js("document.querySelector('[data-map=select]').value='default';document.querySelector('[data-map=select]').dispatchEvent(new Event('change'))");
 await until("document.querySelector('[data-filter=all] strong').innerText==='1'");
 if(await js("document.querySelector('.queue-list').innerText.includes('새지도강의.txt')"))throw Error('Upload leaked to default map');
 await js(`document.querySelector('[data-map=select]').value=${JSON.stringify(newId)};document.querySelector('[data-map=select]').dispatchEvent(new Event('change'))`);
 await until("document.querySelector('[data-filter=done] strong').innerText==='1'");
 await js("document.querySelector('[data-note=body]').value='새 지도의 메모';document.querySelector('[data-note=body]').dispatchEvent(new Event('input'));document.querySelector('[data-action=save-note]').click()");
 await until("document.querySelector('[data-filter=done] strong').innerText==='2'");
 await click('[data-view=map]');await until("document.querySelector('.details h2')?.innerText==='3학년 2학기'");
 await shot('maps-populated');
 await click('[data-action=new-map]');await js("document.querySelector('[data-map=name]').value=' 3학년   2학기 ';document.querySelector('[data-map=name]').dispatchEvent(new Event('input'));document.querySelector('[data-action=create-map]').click()");
 await until("document.querySelector('[data-map=error]').innerText.includes('같은 이름')");await click('[data-action=cancel-map]');
 await call('Page.reload');await until(`document.querySelector('[data-map=select]')?.value===${JSON.stringify(newId)}`);
 await until("document.querySelector('.details h2')?.innerText==='3학년 2학기'");
 if(!(await js("document.querySelector('[data-map=select]').selectedOptions[0].innerText.includes('2개')")))throw Error('New map content not restored');
 await js("document.querySelector('[data-map=select]').value='default';document.querySelector('[data-map=select]').dispatchEvent(new Event('change'))");
 await until("document.querySelector('.details h2')?.innerText==='내 자료'");
 if(!(await js("document.querySelector('[data-map=select]').selectedOptions[0].innerText.includes('1개')")))throw Error('Old map changed');
 await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 await until("document.documentElement.scrollWidth<=390");await js('window.scrollTo(0,0)');await shot('maps-mobile');
 await click('[data-action=new-map]');await shot('maps-modal-mobile');
 await click('[data-action=cancel-map]');await click('[data-view=inbox]');
 await until("document.querySelector('.job-row .material-actions')");
 await js("[...document.querySelectorAll('.job-row .material-actions button')].find(b=>b.innerText==='위치 이동').click()");
 await until("document.querySelector('[data-material-dialog]').open");
 await js("document.querySelector('[data-material=category]').value='직접 정리';document.querySelector('[data-material=topic]').value='복습';document.querySelector('[data-material=category]').dispatchEvent(new Event('input'))");await shot('material-move-mobile');
 await click('[data-action=save-material]');await until("!document.querySelector('[data-material-dialog]').open");
 await click('[data-view=map]');await until("document.querySelector('.details').innerText.includes('직접 정리')");
 await click('[data-view=inbox]');await js("[...document.querySelectorAll('.job-row .material-actions button')].find(b=>b.innerText==='삭제').click()");
 await shot('material-delete-mobile');await click('[data-action=cancel-material]');
 if(!(await js("document.querySelector('.job-row').innerText.includes('기존 자료')")))throw Error('Cancel deleted the record');
 await js("[...document.querySelectorAll('.job-row .material-actions button')].find(b=>b.innerText==='삭제').click()");
 await click('[data-action=save-material]');await until("document.querySelector('[data-filter=all] strong').innerText==='0'");
 await call('Page.reload');await until("document.querySelector('[data-action=new-map]')?.disabled===false");
 if(!(await js("document.querySelector('[data-map=select]').selectedOptions[0].innerText.includes('0개')")))throw Error('Deletion not persisted');
 console.log('PASS: material move dialog, custom category, cancel deletion, confirmed deletion, reload persistence, mobile layout; existing map tests also passed.');
})().catch(e=>{console.error(e.stack||e.message);process.exitCode=1}).finally(async()=>{try{await Promise.race([call('Browser.close',{},null),new Promise(r=>setTimeout(r,700))])}catch{}proc.kill();for(const slot of pending.values())clearTimeout(slot.timer);});
