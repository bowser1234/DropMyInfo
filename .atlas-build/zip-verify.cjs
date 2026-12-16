const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'zip-export.js'),'utf8');
const api=codec=>new Function('$','materialFolders','CompressionStream',source+';return {createZip,zipEntries,zipDownloadName};')(()=>null,j=>j.manualFolders,codec);
const output=path.join(__dirname,'../.review-zip');fs.mkdirSync(output,{recursive:true});
(async()=>{
 for(const [mode,codec] of [['compressed',CompressionStream],['stored',undefined]]){
  const {createZip,zipEntries,zipDownloadName}=api(codec);
  assert.equal(zipDownloadName('   '),'untitled.zip');assert.equal(zipDownloadName('강의.zip'),'강의.zip');
  assert.equal(zipDownloadName('../자료'),'.._자료.zip');
  const jobs=[
   {name:'강의.txt',manualFolders:['학교','인공지능'],source:new Blob(['한글 내용\n'.repeat(500)])},
   {name:'강의.txt',manualFolders:['학교','인공지능'],source:new Blob(['동명이지만 다른 원본'])},
   {name:'binary.pdf',manualFolders:['학교','자료'],source:new Blob([new Uint8Array([0,255,127,128,1])])},
   {name:'메모',kind:'note',body:'기억할 내용',manualFolders:['메모']},
   {name:'../test.txt',manualFolders:['..','A/B'],source:new Blob(['safe'])},
   {name:'test.txt',manualFolders:['..','A:B'],source:new Blob(['separate folder'])}
  ];
  const entries=zipEntries(jobs);
  assert.equal(new Set(entries.map(e=>e.name.toLowerCase())).size,jobs.length);
  assert(entries.every(e=>!e.name.split('/').includes('..')));
  const archive=await createZip(entries);
  fs.writeFileSync(path.join(output,mode+'.zip'),Buffer.from(await archive.arrayBuffer()));
 }
 console.log('PASS: default/custom filenames, duplicate names, safe paths; ZIP fixtures ready for independent extraction.');
})().catch(error=>{console.error(error);process.exitCode=1;});
