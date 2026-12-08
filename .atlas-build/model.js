(() => {
'use strict';
const root=document.getElementById('drop-map');
const $=s=>root.querySelector(s);
const icons={
 upload:'<path d="M12 15V3 M7 8l5-5 5 5 M4 14v6h16v-6"/>',
 pen:'<path d="m4 16 11-11 4 4-11 11-5 1z M13 7l4 4"/>',
 check:'<path d="m4 12 5 5L20 6"/>',
 brand:'<path d="m12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5v5"/>',
 layers:'<path d="m12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5"/>',
 folder:'<path d="M3 7V5h7l2 2h8v3 M3 8h6l2 2h11l-3 10H4z"/>',
 doc:'<path d="M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 16h6"/>',
 database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v13c0 4 16 4 16 0V5 M4 11c0 4 16 4 16 0"/>',
 minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14 M12 5v14"/>',
 fit:'<path d="M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5"/>',
 orbit:'<ellipse cx="12" cy="12" rx="11" ry="5" transform="rotate(-30 12 12)"/><circle cx="12" cy="12" r="2.5"/>',
 mouse:'<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 3v5"/>',
 chevron:'<path d="m9 5 7 7-7 7"/>'
};
function icon(name){const item=document.createElement('span');item.innerHTML='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>';return item.firstChild;}
root.querySelectorAll('[data-icon]').forEach(el=>el.replaceChildren(icon(el.dataset.icon)));
function element(tag,cls='',value=''){const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=value;return el;}
function button(label,fn,cls=''){const el=element('button',cls,label);el.type='button';el.onclick=fn;return el;}
const colors=['#9fe4ce','#b3acfc','#f0b98a','#93c9fb','#ead584','#f1acbd'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mid={id:'',title:'전체 자료',parent:null,kind:'root',depth:0,x:0,y:0,z:0,color:'#d4f7ad'};
let nodes,children,extraLinks,folderName,visible,visibleEdges,route=[],active,opened=false,readVersion=0;
let documents=0,groupCount=0,folderCount=0;
function startData(name){nodes=new Map([['',mid]]);children=new Map([['',[]]]);extraLinks=[];folderName=name;documents=groupCount=folderCount=0;mid.count=0;mid.folderCount=0;}
function addNode(id,title,parent,kind,x=0,y=0,z=0){
 const p=nodes.get(parent),siblings=children.get(parent);
 const n={id,title,parent,kind,x,y,z,depth:p.depth+1,color:parent===''?colors[siblings.length%colors.length]:p.color,count:kind==='doc'?1:0,folderCount:0};
 nodes.set(id,n);siblings.push(n);children.set(id,[]);if(kind==='doc')documents++;else if(kind==='group')groupCount++;else folderCount++;return n;
}
function sample(){
 startData('');
 function add(id,title,parent,x,y,z,loc='',quote=''){
  const n=addNode(id,title,parent||'',!parent?'group':quote?'doc':'folder',x,y,z);
  n.loc=loc;n.quote=quote;
 }
__SAMPLE__
 extraLinks.push(['cap','brief']);finishData();
}
function loadFiles(files){
 if(!files.length)return;
 const paths=files.map(file=>({file,parts:(file.webkitRelativePath||file.name).split('/').filter(Boolean)}));
 paths.sort((a,b)=>(a.file.webkitRelativePath||a.file.name).localeCompare(b.file.webkitRelativePath||b.file.name,'ko',{numeric:true}));
 startData(paths[0].parts.length>1?paths[0].parts[0]:'선택한 자료');
 for(const {file,parts} of paths){
  let parent='';const relative=parts.length>1?parts.slice(1):parts;
  relative.forEach((title,k)=>{const id=parent+'/'+title,last=k===relative.length-1;
   if(!nodes.has(id)){const n=addNode(id,title,parent,last?'doc':parent?'folder':'group');if(last)n.file=file;}
   parent=id;
  });
 }
 finishData(true);
}
function finishData(layout=false){
 // A cross-linked document counts once, under its owning folder.
 for(const n of Array.from(nodes.values()).reverse()){if(n===mid)continue;const p=nodes.get(n.parent);p.count+=n.count;p.folderCount+=n.folderCount+Number(n.kind!=='doc');}
 if(layout)layoutFolder();
 route=[];opened=false;updateScope();
}
function layoutFolder(){
 const weights=new Map();
 for(const n of Array.from(nodes.values()).reverse()){weights.set(n.id,Math.max(1,children.get(n.id).reduce((sum,k)=>sum+weights.get(k.id),0)));}
 const stack=[[mid,0,Math.PI*2]];
 while(stack.length){
  const [p,start,span]=stack.pop();let offset=start;
  for(const n of children.get(p.id)){
   const arc=span*weights.get(n.id)/weights.get(p.id),angle=offset+arc/2+.4;
   const radius=55*n.depth;
   n.x=Math.cos(angle)*radius;n.y=Math.sin(angle)*radius*.84;n.z=(Math.sin(angle*2+n.depth*.86)*.36+(n.depth%2)*.12)*radius;
   stack.push([n,offset,arc]);offset+=arc;
  }
 }
}
function linkedChildren(n){return [...children.get(n.id),...extraLinks.filter(([from])=>from===n.id).map(([,to])=>nodes.get(to))];}
function updateScope(){
 active=nodes.get(route.at(-1)||'');
 if(active===mid){visible=Array.from(nodes.values());}
 else{
  const anchor=active.kind==='doc'?nodes.get(route.at(-2)||''):active,seen=new Set(),stack=[anchor];
  while(stack.length){const n=stack.pop();if(seen.has(n))continue;seen.add(n);for(const c of linkedChildren(n))stack.push(c);}
  visible=Array.from(seen);
 }
 const ids=new Set(visible.map(n=>n.id));visibleEdges=[];
 for(const n of visible){if(n!==mid&&ids.has(n.parent))visibleEdges.push([nodes.get(n.parent),n,false]);}
 for(const [a,b] of extraLinks)if(ids.has(a)&&ids.has(b))visibleEdges.push([nodes.get(a),nodes.get(b),true]);
}
function openNode(id,via){
 if(!nodes.has(id))return;
 if(!id)route=[];
 else if(route.includes(id)&&via===undefined)route=route.slice(0,route.indexOf(id)+1);
 else{
  const n=nodes.get(id);
  const related=extraLinks.find(([p,c])=>c===id&&(p===active.id||(!visible.includes(nodes.get(n.parent))&&visible.includes(nodes.get(p)))));
  const anchor=via!==undefined?via:(related?.[0]??n.parent);
  route=[id];let parent=anchor;
  while(parent){route.unshift(parent);parent=nodes.get(parent).parent;}
 }
 const moveFocus=root.contains(document.activeElement)&&document.activeElement!==surface;opened=false;readVersion++;updateScope();refresh();if(moveFocus)surface.focus({preventScroll:true});
}
function up(){openNode(route.at(-2)||'');}
function row(n,action=()=>openNode(n.id),count=true){
 const b=button('',action,'item'),tile=element('span','tile');
 b.style.setProperty('--node-color',n.color);tile.append(icon(n.kind==='doc'?'doc':'folder'));
 b.append(tile,element('span','name',n.title));if(count&&n.kind!=='doc')b.append(element('small','',String(n.count)));
 b.append(icon('chevron'));b.title=n.title;return b;
}
function metric(value,name){const el=element('div','metric');el.append(element('strong','',value.toLocaleString('ko-KR')),element('span','',name));return el;}
function readTextFile(file){return /\.(txt|md|csv|json|log|xml|ya?ml|tsv)$/i.test(file.name)||file.type.startsWith('text/');}
function docPanel(panel,n){
 if(n.jobId){storedDocument(panel,jobs.get(n.jobId));return;}
 const file=n.file,meta=file?[file.name.includes('.')?file.name.split('.').pop().toUpperCase():'파일',file.size<1024?file.size+' B':Math.round(file.size/1024).toLocaleString('ko-KR')+' KB'].join(' · '):n.loc;
 panel.append(element('p','docmeta',meta));
 if(!file||readTextFile(file)){
  const toggle=button(opened?'발췌 닫기':file?'텍스트 미리보기':'원문 발췌 보기',()=>{opened=!opened;renderPanel();},'quiet');
  toggle.setAttribute('aria-expanded',String(opened));panel.append(toggle);
  if(opened){const q=element('blockquote','',file?'읽는 중…':n.quote);panel.append(q);
   if(file){const version=++readVersion;file.slice(0,8192).text().then(t=>{if(version===readVersion&&q.isConnected)q.textContent=(t||'빈 문서입니다.')+(file.size>8192?'…':'');}).catch(()=>{if(q.isConnected)q.textContent='문서를 읽을 수 없습니다.';});}}
 }else panel.append(element('p','status','이 형식은 파일 정보만 표시합니다.'));
 const other=[n.parent,...extraLinks.filter(([,c])=>c===n.id).map(([p])=>p)].filter(p=>p!==(route.at(-2)||''));
 if(other.length){panel.append(element('h3','','다른 연결 경로'));const list=element('div','items');other.forEach(id=>list.append(row(nodes.get(id),()=>openNode(n.id,id),false)));panel.append(list);}
}
function renderPanel(){
 const nav=$('nav'),panel=$('.details'),n=active;
 nav.replaceChildren(button('전체 자료',()=>openNode('')));for(const id of route){nav.append(element('span','sep','/'),button(nodes.get(id).title,()=>openNode(id)));}
 nav.lastChild.setAttribute('aria-current','location');
 const kind={root:'전체 보기',group:'분류',folder:'하위 폴더',doc:'문서'};
 panel.replaceChildren(element('div','eyeline',kind[n.kind]),element('h2','',n===mid&&folderName?folderName:n.title));
 if(n.kind==='doc'){docPanel(panel,n);return;}
 if(n===mid&&inputState.graph==='mine'&&!documents){renderEmptyMap(panel);return;}
 const metrics=element('div','metrics');
 if(n===mid)metrics.append(metric(groupCount,'분류'),metric(folderCount,'하위 폴더'),metric(documents,'문서'));
 else metrics.append(metric(n.folderCount,'하위 폴더'),metric(n.count,'소속 문서'));
 panel.append(metrics,element('h3','',n===mid?'최상위 항목':'연결된 항목'));
 const list=element('div','items');for(const c of linkedChildren(n))list.append(row(c));
 panel.append(list);
}
