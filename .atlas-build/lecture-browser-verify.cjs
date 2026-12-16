const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {pathToFileURL} = require('node:url');
if(!process.argv.includes('--live'))throw Error('Use --live to test the running server with your ChatGPT subscription.');
const folder=path.join(__dirname,'../.review-lecture');fs.mkdirSync(folder,{recursive:true});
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
async function until(expression){for(let i=0;i<700;i++){if(await js(expression))return;await new Promise(r=>setTimeout(r,250))}throw Error('Missing UI '+expression)}
async function click(sel){await js('document.querySelector('+JSON.stringify(sel)+').click()')}
async function shot(name){await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');let r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(folder,name+'.png'),Buffer.from(r.data,'base64'))}

(async()=>{
 await call('Browser.getVersion');
 const target=await call('Target.createTarget',{url:'about:blank'});session=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
 await call('Page.enable');await call('Runtime.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:1365,height:900,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:'http://127.0.0.1:8000'});
 await until("document.querySelector('[data-ai=status]')?.innerText.includes('구독 연결됨')");
 await shot('lecture-map-empty');
 await js(`(()=>{const dt=new DataTransfer();
 dt.items.add(new File(['생성형 AI 3주차 강의. Transformer의 self-attention은 Query, Key, Value로 문맥을 학습한다. Query와 Key의 내적을 softmax하여 Value의 가중합을 구한다. 실습은 attention 점수 계산이다.'], '생성형AI_3주차.txt',{type:'text/plain'}));
 dt.items.add(new File(['데이터베이스 2주차 강의. 관계형 데이터베이스의 정규화는 중복을 줄인다. 제1정규형은 원자값, 제2정규형은 부분 함수 종속 제거, 제3정규형은 이행 함수 종속 제거이다. 실습은 학생과 수강 테이블의 SQL JOIN이다.'],'데이터베이스_2주차.md',{type:'text/markdown'}));
 dt.items.add(new File(['unsupported'],'예전자료.hwp'));
 document.querySelector('#drop-map').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));})()`);
 await until("document.querySelector('[data-filter=working] strong')?.innerText==='0' && document.querySelector('[data-filter=all] strong')?.innerText==='3'");
 const counts=await js("[...document.querySelectorAll('[data-filter]')].map(x=>[x.dataset.filter,x.querySelector('strong').innerText])");
 if(!counts.some(([k,v])=>k==='done'&&v==='2'))throw Error('Classification failed: '+await js("document.querySelector('.queue-list').innerText"));
 if(!counts.some(([k,v])=>k==='failed'&&v==='1'))throw Error('Unsupported-file isolation failed');
 await shot('lecture-batch');
 await js("[...document.querySelectorAll('.job-row')].find(r=>r.innerText.includes('생성형AI_3주차')).querySelector('.job-buttons button').click()");
 await until("document.querySelector('.summary-overview')?.innerText.length>5");
 const summary=await js("document.querySelector('.summary-overview').innerText");
 const classification=await js("document.querySelector('.lecture-tags').innerText");
 console.log(JSON.stringify({classification,summary},null,2));
 await shot('lecture-summary');
 await call('Page.reload');
 await until("document.querySelector('.details h2')?.innerText==='내 자료'");
 await js("[...document.querySelectorAll('.details .item')].find(x=>x.innerText.includes('생성형')).click()");
 await until("document.querySelector('.details .item')");
 await js("document.querySelector('.details .item').click()");
 await until("document.querySelector('.details .item')");
 await js("document.querySelector('.details .item').click()");
 await js("[...document.querySelectorAll('.details button')].find(b=>b.innerText==='내용 요약 보기').click()");
 await until("document.querySelector('.summary-overview')?.innerText.length>5");
 if(await js("document.querySelector('.summary-overview').innerText")!==summary)throw Error('Cached summary changed after reload');
 await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 await until("document.documentElement.scrollWidth<=390");
 await js("document.querySelector('.lecture-summary').scrollIntoView({block:'start'})");
 await shot('lecture-summary-mobile');
 await click('[data-view=inbox]');await js('window.scrollTo(0,0)');await shot('lecture-inbox-mobile');
 console.log('PASS: real ChatGPT classification of two files, mixed-batch failure, graph navigation, automatic summary, persisted result after reload, mobile width.');
})().catch(e=>{console.error(e.stack||e.message);process.exitCode=1}).finally(async()=>{try{await Promise.race([call('Browser.close',{},null),new Promise(r=>setTimeout(r,700))])}catch{}proc.kill();for(const slot of pending.values())clearTimeout(slot.timer);});
