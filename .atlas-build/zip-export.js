const zipDialog=$('[data-zip-dialog]');
let zipMapId=null,zipBusy=false;
const zipCrcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function zipCrc(bytes){let crc=0xffffffff;for(const byte of bytes)crc=zipCrcTable[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
function zipSafeName(value,fallback='자료'){
 let name=String(value).normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').trim();
 if(!name||name==='.'||name==='..')name=fallback;
 if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))name='_'+name;
 return Array.from(name).slice(0,100).join('');
}
function zipDownloadName(value){return zipSafeName(value.trim().replace(/\.zip$/i,''),'untitled')+'.zip';}
function uniqueZipName(name,used){
 let candidate=name,index=2;const dot=name.lastIndexOf('.'),base=dot>0?name.slice(0,dot):name,ext=dot>0?name.slice(dot):'';
 while(used.has(candidate.toLowerCase()))candidate=base+' ('+index+++')'+ext;
 used.add(candidate.toLowerCase());return candidate;
}
function zipEntries(jobsToExport){
 // Reserve directory names separately from their original names to prevent collisions after sanitizing.
 const rootDir={used:new Set(),folders:new Map()},entries=[];
 for(const job of jobsToExport){
  let dir=rootDir,path=[];
  for(const folder of materialFolders(job)){
   if(!dir.folders.has(folder))dir.folders.set(folder,{name:uniqueZipName(zipSafeName(folder),dir.used),used:new Set(),folders:new Map()});
   dir=dir.folders.get(folder);path.push(dir.name);
  }
  const blob=job.kind==='note'?new Blob([job.body||''],{type:'text/plain;charset=utf-8'}):job.source;
  if(!blob?.arrayBuffer)throw new Error('“'+job.name+'”의 원본을 읽을 수 없습니다. 파일을 다시 선택해 주세요.');
  const name=uniqueZipName(zipSafeName(job.kind==='note'?job.name+'.txt':job.name),dir.used);
  entries.push({name:[...path,name].join('/'),blob,date:new Date(job.updated||job.created||Date.now())});
 }
 return entries;
}
async function createZip(entries,onProgress=()=>{}){
 if(entries.length>65535)throw new Error('한 번에 최대 65,535개 파일까지 다운로드할 수 있습니다.');
 if(entries.reduce((sum,item)=>sum+item.blob.size,0)>250*1024*1024)throw new Error('브라우저 메모리를 위해 원본 합계 250 MB까지 지원합니다. 지도를 나누어 다운로드해 주세요.');
 const encoder=new TextEncoder(),localParts=[],centralParts=[];let offset=0,centralSize=0;
 for(let index=0;index<entries.length;index++){
  const entry=entries[index],name=encoder.encode(entry.name),raw=new Uint8Array(await entry.blob.arrayBuffer());
  let data=raw,method=0;
  if(typeof CompressionStream!=='undefined'){
   let compressor;try{compressor=new CompressionStream('deflate-raw');}catch{}
   if(compressor){const compressed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(compressor)).arrayBuffer());if(compressed.length<raw.length){data=compressed;method=8;}}
  }
  const crc=zipCrc(raw),d=entry.date,year=Math.min(2107,Math.max(1980,d.getFullYear()));
  const time=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),date=((year-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  const local=new Uint8Array(30),l=new DataView(local.buffer);
  l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(8,method,true);l.setUint16(10,time,true);l.setUint16(12,date,true);l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,raw.length,true);l.setUint16(26,name.length,true);
  const central=new Uint8Array(46),c=new DataView(central.buffer);
  c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(10,method,true);c.setUint16(12,time,true);c.setUint16(14,date,true);c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,raw.length,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);
  localParts.push(local,name,data);centralParts.push(central,name);offset+=local.length+name.length+data.length;centralSize+=central.length+name.length;
  onProgress(index+1,entries.length);await new Promise(resolve=>setTimeout(resolve,0));
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
 return new Blob([...localParts,...centralParts,end],{type:'application/zip'});
}
function wireZipExport(){
 const filename=$('[data-zip="filename"]'),status=$('[data-zip="status"]');
 action('export-zip').onclick=()=>{
  zipMapId=selectedMapId;filename.value='';status.textContent='';$('[data-zip="map-name"]').textContent=currentMap().name;
  zipDialog.showModal();filename.focus();
 };
 action('cancel-zip').onclick=()=>zipDialog.close();
 zipDialog.addEventListener('cancel',event=>{if(zipBusy)event.preventDefault();});
 $('[data-zip-form]').onsubmit=async event=>{
  event.preventDefault();if(zipBusy)return;
  zipBusy=true;action('download-zip').disabled=action('cancel-zip').disabled=true;
  try{
   const all=mapJobs(zipMapId);
   if(all.some(job=>jobGroup(job)==='working'))throw new Error('자료 처리가 진행 중입니다. 완료된 뒤 다운로드해 주세요.');
   const entries=zipEntries(all.filter(availableOnMap).sort(materialOrder));
   if(!entries.length)throw new Error('다운로드할 자료가 없습니다. 먼저 파일이나 메모를 추가해 주세요.');
   const downloadName=zipDownloadName(filename.value);
   status.textContent='ZIP 파일을 만들고 있습니다…';
   const blob=await createZip(entries,(done,total)=>{status.textContent=done+' / '+total+'개 파일 압축 중…';});
   const url=URL.createObjectURL(blob),link=element('a');link.href=url;link.download=downloadName;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
   status.textContent=downloadName+' 다운로드를 시작했습니다.';
  }catch(error){status.textContent=errorReason(error);}
  finally{zipBusy=false;action('download-zip').disabled=action('cancel-zip').disabled=false;}
 };
}
