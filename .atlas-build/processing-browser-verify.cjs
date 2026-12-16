const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const folder=path.join(__dirname,'../.review-processing');fs.mkdirSync(folder,{recursive:true});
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
 await call('Browser.getVersion');const target=await call('Target.createTarget',{url:'about:blank'});session=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
 await call('Page.enable');await call('Runtime.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:1365,height:1000,deviceScaleFactor:1,mobile:false});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`window.testRequests=[];window.testHold=false;const originalFetch=window.fetch;window.fetch=async(url,options)=>{if(!['/api/classify','/api/summarize','/api/cancel'].includes(url))return originalFetch(url,options);const payload=JSON.parse(options.body);window.testRequests.push({url,...payload});if(url==='/api/classify'&&window.testHold)await new Promise((resolve,reject)=>{window.releaseTest=resolve;options.signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')))});return {ok:true,json:async()=>url==='/api/classify'?{course:'테스트 과목',topic:'OCR 옵션',material_type:'강의자료',week:'',tags:[],reason:'검증',confidence:.9}:url==='/api/cancel'?{cancelled:true}:{overview:'자동 요약 완료',key_points:[],key_terms:[],study_questions:[],limitations:''}}};`});
 await call('Page.navigate',{url:'http://127.0.0.1:8000'});
 await until("document.querySelector('[data-map=select]')?.options.length>0");await click('[data-action=upload-lectures]');
 await until("!document.querySelector('[data-screen=inbox]').hidden");
 await js("document.querySelector('[data-upload-ocr]').value='off';document.querySelector('[data-upload-summary]').value='now';var dt=new DataTransfer();dt.items.add(new File(['lecture'],'options.txt'));document.querySelector('[data-input=files]').files=dt.files;document.querySelector('[data-input=files]').dispatchEvent(new Event('change'))");
 await until("document.querySelector('.job-row')?.innerText.includes('완료') && window.testRequests.some(r=>r.url==='/api/summarize')");
 if(!await js("window.testRequests.filter(r=>r.url!=='/api/cancel').every(r=>r.use_ocr===false)"))throw Error('OCR flag missing');
 await js("window.testHold=true;document.querySelector('[data-upload-summary]').value='later';var dt=new DataTransfer();dt.items.add(new File(['lecture'],'pause.txt'));document.querySelector('[data-input=files]').files=dt.files;document.querySelector('[data-input=files]').dispatchEvent(new Event('change'))");
 await until("window.testRequests.some(r=>r.name==='pause.txt')");
 await js("[...document.querySelectorAll('.job-row')].find(r=>r.innerText.includes('pause.txt')).querySelector('.job-buttons button').click()");
 await until("[...document.querySelectorAll('.job-row')].find(r=>r.innerText.includes('pause.txt'))?.innerText.includes('중지됨')");
 await shot('options-paused');await call('Page.reload');await click('[data-view=inbox]');
 await until("[...document.querySelectorAll('.job-row')].some(r=>r.innerText.includes('중지됨'))");
 await js("[...document.querySelectorAll('.job-row')].find(r=>r.innerText.includes('pause.txt')).querySelector('.job-buttons button').click()");
 await until("[...document.querySelectorAll('.job-row')].find(r=>r.innerText.includes('pause.txt'))?.innerText.includes('AI 분류 완료')");
 await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await until('document.documentElement.scrollWidth<=390');await shot('mobile');
 console.log('PASS browser: upload options, automatic summary, active pause, reload persistence, resume, mobile layout. AI mocked.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>proc.kill());
