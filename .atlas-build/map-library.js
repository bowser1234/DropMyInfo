// Legacy jobs without a mapId continue to belong to the original map.
const DEFAULT_MAP_ID='default';
const mapLibrary=new Map([[DEFAULT_MAP_ID,{id:DEFAULT_MAP_ID,name:'내 자료',created:0}]]);
let selectedMapId=DEFAULT_MAP_ID,mapsReady=false;
const mapDialog=$('[data-map-dialog]');
const jobMapId=job=>job.mapId||DEFAULT_MAP_ID;
const mapJobs=(id=selectedMapId)=>Array.from(jobs.values()).filter(job=>jobMapId(job)===id);
const currentMap=()=>mapLibrary.get(selectedMapId)||mapLibrary.get(DEFAULT_MAP_ID);
const normalizeMapName=name=>name.trim().replace(/\s+/g,' ');
function mapMessage(message){$('[data-map="message"]').textContent=message;}
async function restoreMapLibrary(db){
 const [maps,settings]=await Promise.all([allStored(db,'maps'),allStored(db,'settings')]);
 for(const map of maps)mapLibrary.set(map.id,map);
 const saved=settings.find(item=>item.id==='selectedMap')?.mapId;
 if(mapLibrary.has(saved))selectedMapId=saved;
}
function renderMapControls(){
 const picker=$('[data-map="select"]');
 picker.replaceChildren();
 for(const map of mapLibrary.values()){
  const option=element('option','',map.name+' · '+mapJobs(map.id).length+'개');option.value=map.id;picker.append(option);
 }
 picker.value=selectedMapId;picker.disabled=!mapsReady;action('new-map').disabled=!mapsReady;
 $('[data-map="destination"]').textContent='추가하는 자료는 “'+currentMap().name+'” 지도에 저장됩니다.';
 $('[data-map="preview"]').hidden=inputState.graph!=='sample';
}
async function rememberMap(id){
 if(!inputState.db)return;
 await new Promise((resolve,reject)=>{
  const tx=inputState.db.transaction('settings','readwrite');
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||new Error('지도 선택을 저장하지 못했습니다.'));
  tx.objectStore('settings').put({id:'selectedMap',mapId:id});
 });
}
async function selectMap(id,persist=true){
 if(!mapLibrary.has(id))return;
 selectedMapId=id;inputState.filter='all';rowLimit=40;readVersion++;route=[];
 inputState.graph='mine';mapFromJobs();renderMapControls();renderJobs();mapMessage('');if(inputState.screen==='summary')renderSummaryTab();
 if(persist)try{await rememberMap(id);}catch(error){mapMessage('현재 지도로 전환했습니다. '+errorReason(error));}
}
async function createMap(rawName){
 await storeReady;
 const name=normalizeMapName(rawName);
 if(!name)throw new Error('지도 이름을 입력해 주세요.');
 if(name.length>50)throw new Error('지도 이름은 50자 이내로 입력해 주세요.');
 const sameName=map=>map.name.normalize('NFKC').toLocaleLowerCase('ko')===name.normalize('NFKC').toLocaleLowerCase('ko');
 if(Array.from(mapLibrary.values()).some(sameName))throw new Error('같은 이름의 지도가 있습니다. 다른 이름을 입력해 주세요.');
 const map={id:makeId(),name,created:Date.now()};
 if(inputState.db)await new Promise((resolve,reject)=>{
  const tx=inputState.db.transaction(['maps','settings'],'readwrite');let conflict;
  tx.oncomplete=resolve;tx.onabort=()=>reject(conflict||tx.error||new Error('지도를 저장하지 못했습니다.'));
  const table=tx.objectStore('maps'),read=table.getAll();
  read.onsuccess=()=>{
   if(read.result.some(sameName)){conflict=new Error('같은 이름의 지도가 있습니다. 다른 이름을 입력해 주세요.');tx.abort();return;}
   table.put(map);tx.objectStore('settings').put({id:'selectedMap',mapId:map.id});
  };
 });
 mapLibrary.set(map.id,map);await selectMap(map.id,false);showScreen('map');
 mapMessage('“'+map.name+'” 지도를 만들었습니다. 강의자료를 추가해 보세요.');
 return map;
}
function renderEmptyMap(panel){
 const working=mapJobs().some(job=>jobGroup(job)==='working');
 const empty=element('div','map-empty');
 empty.append(element('strong','',working?'자료를 정리하고 있습니다':'첫 자료를 추가해 보세요'),
  element('p','',working?'완료된 자료가 이 지도에 표시됩니다.':'강의자료나 메모를 추가하면 이 지도에서 모아 볼 수 있습니다.'),
  button(working?'처리 현황 보기':'파일 업로드',()=>working?showScreen('inbox'):filePicker.click(),'primary'));
 panel.append(empty);
}
function wireMapLibrary(){
 wireZipExport();
 const name=$('[data-map="name"]'),form=$('[data-map-form]'),error=$('[data-map="error"]'),save=action('create-map');
 let saving=false;
 action('new-map').onclick=()=>{form.reset();error.textContent='';save.disabled=true;mapDialog.showModal();name.focus();};
 action('cancel-map').onclick=()=>mapDialog.close();
 name.oninput=()=>{if(!saving)save.disabled=!normalizeMapName(name.value);error.textContent='';};
 $('[data-map="select"]').onchange=e=>void selectMap(e.target.value);
 mapDialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
 form.onsubmit=async event=>{
  event.preventDefault();if(saving)return;
  saving=true;save.disabled=true;action('cancel-map').disabled=true;error.textContent='';
  try{await createMap(name.value);mapDialog.close();$('[data-map="select"]').focus();}
  catch(failure){error.textContent=errorReason(failure);}
  finally{saving=false;save.disabled=!normalizeMapName(name.value);action('cancel-map').disabled=false;}
 };
}
