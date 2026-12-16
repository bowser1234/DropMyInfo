const materialDialog=$('[data-material-dialog]');
let managingMaterial=null,materialBusy=false;
function materialFolders(job){
 if(job.manualFolders)return job.manualFolders;
 const c=job.result?.classification;
 return job.kind==='note'?['메모']:c?[c.course,c.topic]:['미분류'];
}
const materialOrder=(a,b)=>(a.order??a.created)-(b.order??b.created)||a.created-b.created||a.id.localeCompare(b.id);
function materialSiblings(entry,mapId=jobMapId(entry),folders=materialFolders(entry)){
 return mapJobs(mapId).filter(j=>JSON.stringify(materialFolders(j))===JSON.stringify(folders)).sort(materialOrder);
}
async function saveMaterialChanges(changes){
 for(const [old] of changes)if(jobGroup(old)==='working'||pendingChanges.has(old.id))throw new Error('처리가 완료된 뒤 다시 시도해 주세요.');
 const next=changes.map(([old,patch])=>patch.deleted?{id:old.id,stamp:old.stamp+1,deleted:true}:({...old,...patch,stamp:old.stamp+1}));
 if(inputState.db)await new Promise((resolve,reject)=>{
  const tx=inputState.db.transaction('jobs','readwrite'),table=tx.objectStore('jobs');let conflict,remaining=changes.length;
  tx.oncomplete=resolve;tx.onabort=()=>reject(conflict||tx.error||new Error('변경 사항을 저장하지 못했습니다.'));
  for(const [old] of changes){const read=table.get(old.id);read.onsuccess=()=>{
   if((read.result?.stamp||0)!==old.stamp){conflict=new Error('자료가 다른 작업에서 변경되었습니다. 다시 열어 주세요.');tx.abort();return;}
   if(--remaining===0)for(const item of next)table.put(item);
  };}
 });
 else for(const [old] of changes)if(jobs.get(old.id)?.stamp!==old.stamp)throw new Error('자료가 변경되었습니다. 다시 열어 주세요.');
 for(const item of next)keepRecord(item);
 mapFromJobs();renderJobs();if(inputState.screen==='summary')renderSummaryTab();
}
async function moveMaterial(id,mapId,category,topic,position){
 const entry=jobs.get(id);if(!entry)throw new Error('자료를 찾을 수 없습니다.');
 if(!mapLibrary.has(mapId))throw new Error('대상 지도를 찾을 수 없습니다.');
 const folders=[category.trim(),topic.trim()].filter(Boolean);
 if(!category.trim()||folders.some(v=>v.length>80))throw new Error('분류 이름을 1~80자로 입력해 주세요.');
 const peers=materialSiblings(entry,mapId,folders).filter(j=>j.id!==id);
 const index=position==='first'?0:position==='last'?peers.length:peers.findIndex(j=>j.id===position);
 if(index<0)throw new Error('순서가 변경되었습니다. 이동 창을 다시 열어 주세요.');
 peers.splice(index,0,entry);
 await saveMaterialChanges(peers.map((j,i)=>[j,{order:i,...(j.id===id?{mapId,manualFolders:folders}:{})}]));
}
async function reorderMaterial(id,direction){
 const entry=jobs.get(id);if(!entry)return;
 const peers=materialSiblings(entry),index=peers.findIndex(j=>j.id===id),target=index+direction;
 if(target<0||target>=peers.length)return;
 [peers[index],peers[target]]=[peers[target],peers[index]];
 await saveMaterialChanges(peers.map((j,i)=>[j,{order:i}]));
}
async function deleteMaterial(id){
 const entry=jobs.get(id);if(!entry)throw new Error('이미 삭제된 자료입니다.');
 await saveMaterialChanges([[entry,{deleted:true}]]);
 summaryTasks.delete(id);
}
function materialControls(entry){
 const bar=element('div','material-actions');
 const disabled=jobGroup(entry)==='working';
 const move=button('위치 이동',()=>openMaterialDialog(entry.id,'move'),'quiet');
 const remove=button('삭제',()=>openMaterialDialog(entry.id,'delete'),'quiet danger');
 const peers=materialSiblings(entry),index=peers.findIndex(j=>j.id===entry.id);
 const change=direction=>reorderMaterial(entry.id,direction).catch(error=>mapMessage(errorReason(error)));
 const up=button('↑ 앞',()=>change(-1),'quiet'),down=button('↓ 뒤',()=>change(1),'quiet');
 up.title='같은 분류에서 앞으로 이동';down.title='같은 분류에서 뒤로 이동';
 move.disabled=remove.disabled=disabled;up.disabled=disabled||index<=0;down.disabled=disabled||index===peers.length-1;
 bar.append(move,up,down,remove);return bar;
}
function openMaterialDialog(id,mode){
 const entry=jobs.get(id);if(!entry||jobGroup(entry)==='working')return;
 managingMaterial={id,mode};
 $('[data-material="title"]').textContent=mode==='delete'?'자료 삭제':'자료 위치 이동';
 $('[data-material="name"]').textContent=entry.name;
 $('[data-material="error"]').textContent='';
 $('[data-material="move-fields"]').hidden=mode==='delete';
 $('[data-material="delete-note"]').hidden=mode!=='delete';
 action('save-material').textContent=mode==='delete'?'삭제하기':'이동하기';
 const picker=$('[data-material="map"]');picker.replaceChildren();
 for(const map of mapLibrary.values()){const option=element('option','',map.name);option.value=map.id;picker.append(option);}
 picker.value=jobMapId(entry);
 const folders=materialFolders(entry);$('[data-material="category"]').value=folders[0];$('[data-material="topic"]').value=folders.slice(1).join(' / ');
 updateMaterialPositions();materialDialog.showModal();action('cancel-material').focus();
}
function updateMaterialPositions(){
 const entry=jobs.get(managingMaterial?.id);if(!entry)return;
 const folders=[$('[data-material="category"]').value.trim(),$('[data-material="topic"]').value.trim()].filter(Boolean);
 const picker=$('[data-material="position"]');picker.replaceChildren();
 for(const [value,label] of [['last','맨 뒤'],['first','맨 앞'],...materialSiblings(entry,$('[data-material="map"]').value,folders).filter(j=>j.id!==entry.id).map(j=>[j.id,j.name+' 앞'])]){
  const option=element('option','',label);option.value=value;picker.append(option);
 }
 picker.value='last';
 const suggestions=$('[data-material="categories"]');suggestions.replaceChildren();
 for(const name of new Set(mapJobs($('[data-material="map"]').value).map(j=>materialFolders(j)[0])))suggestions.append(element('option','',name));
}
function wireMaterialActions(){
 for(const field of ['map','category','topic'])$('[data-material="'+field+'"]').oninput=updateMaterialPositions;
 action('cancel-material').onclick=()=>materialDialog.close();
 materialDialog.addEventListener('cancel',e=>{if(materialBusy)e.preventDefault();});
 $('[data-material-form]').onsubmit=async e=>{
  e.preventDefault();if(materialBusy||!managingMaterial)return;
  materialBusy=true;action('save-material').disabled=action('cancel-material').disabled=true;
  try{
   if(managingMaterial.mode==='delete')await deleteMaterial(managingMaterial.id);
   else await moveMaterial(managingMaterial.id,$('[data-material="map"]').value,$('[data-material="category"]').value,$('[data-material="topic"]').value,$('[data-material="position"]').value);
   materialDialog.close();mapMessage(managingMaterial.mode==='delete'?'자료를 삭제했습니다.':'자료 위치와 순서를 변경했습니다.');
  }catch(error){$('[data-material="error"]').textContent=errorReason(error);}
  finally{materialBusy=false;action('save-material').disabled=action('cancel-material').disabled=false;}
 };
}
