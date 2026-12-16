const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const folder=path.join(__dirname,'../.review-theme');fs.mkdirSync(folder,{recursive:true});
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
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
 await call('Page.navigate',{url:'http://127.0.0.1:8000'});
 await until("document.querySelector('#drop-map')?.dataset.theme==='light'");
 await shot('light');
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
 await until("document.querySelector('#drop-map').dataset.theme==='dark'");
 await js("const picker=document.querySelector('[data-theme-picker]');picker.value='light';picker.dispatchEvent(new Event('change'))");
 await call('Page.reload');await until("document.querySelector('#drop-map')?.dataset.theme==='light' && document.querySelector('[data-theme-picker]').value==='light'");
 await js("document.querySelector('[data-theme-picker]').value='system';document.querySelector('[data-theme-picker]').dispatchEvent(new Event('change'))");
 await until("document.querySelector('#drop-map').dataset.theme==='dark'");await shot('dark');
 await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 await until('document.documentElement.scrollWidth<=390');await shot('mobile');
 console.log('PASS: system default, live OS changes, explicit choice after reload, return to system, mobile overflow');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{proc.kill()});