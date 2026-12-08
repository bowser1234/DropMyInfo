const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('dropmyinfo-preview.html','utf8'),fragment=fs.readFileSync('dropmyinfo-map.html','utf8');
assert(html.includes(fragment));assert(!/<script[^>]+src=/i.test(html));
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1],rasterOps=[];
const canvas2d=new Proxy({}, {get(obj,k){if(k in obj)return obj[k];if(k==='measureText')return t=>({width:t.length*10});if(k==='createRadialGradient')return ()=>({addColorStop(){}});return (...args)=>{if(k==='fillText')rasterOps.push(args[0]);};}});
class El{
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.events={};this.attrs={};this.style={setProperty(){}};this.classList={toggle(){},add(){},remove(){}};this.textContent='';}
 append(...els){this.children.push(...els);}replaceChildren(...els){this.children=els;}
 get lastChild(){return this.children.at(-1)}get firstChild(){return this.children[0]}
 set innerHTML(s){this.children=[new El('svg')];}setAttribute(k,v){this.attrs[k]=v;}
 getBoundingClientRect(){return {width:880,height:480,left:0,top:0};}
 getContext(type){return type==='2d'?canvas2d:null;}get isConnected(){return true;}
 addEventListener(e,fn){this.events[e]=fn;}contains(){return false;}focus(){} setPointerCapture(){}
}
const root=new El(),entries=new Map(),modes=['3','2'].map(m=>{const e=new El('button');e.dataset.mode=m;return e;});
root.querySelector=s=>{if(!entries.has(s)){const token=s.startsWith('.')?'class="':s.startsWith('[')?s.slice(1,-1):'<'+s;
 if(s.startsWith('.'))assert(html.includes(s.slice(1)),s);else assert(html.includes(token),s);
 entries.set(s,new El());}return entries.get(s);};root.querySelectorAll=s=>s==='[data-mode]'?modes:[];
const doc={getElementById:()=>root,createElement:t=>new El(t),createElementNS:(ns,t)=>new El(t)};
const quiet={log(){},warn(){},error(){}},sandbox={assert,Math,Date,Map,Set,console:quiet,document:doc,performance:{now:()=>100},
 matchMedia:()=>({matches:true}),requestAnimationFrame:()=>1,ResizeObserver:class{observe(){}},rasterOps};
sandbox.window=sandbox;sandbox.self=sandbox;
const tests=`
assert.equal(THREE.REVISION,'170');assert.equal(nodes.size,22);assert.equal(documents,12);assert.equal(groupCount,3);assert.equal(folderCount,6);
assert.equal(visibleEdges.length,22);assert.equal(visibleEdges.filter(e=>e[2]).length,1);
draw(120);assert(hits.length===22);assert(rasterOps.includes('전체 자료'));assert(rasterOps.includes('학교'));
const center=hits.find(p=>p.n.id==='s');assert(hitAt(center.x,center.y).id==='s');
surface.onpointerdown({button:0,pointerId:1,clientX:center.x,clientY:center.y});
surface.onpointerup({pointerId:1,clientX:center.x,clientY:center.y});
assert.equal(active.id,'s');assert.equal(active.count,4);
openNode('brief');assert.deepEqual([...route],['s','cap','brief']);
openNode('brief','brand');assert.deepEqual([...route],['w','brand','brief']);
openNode('cap');assert.equal(linkedChildren(active).length,3);openNode('brief');assert.equal(route[1],'cap');
const panel=$('.details');const toggle=panel.children.find(el=>el.tag==='button');toggle.onclick();
assert(panel.children.some(el=>el.tag==='blockquote'&&el.textContent.includes('캡스톤')));
up();assert.equal(active.id,'cap');openNode('');assert.equal(visible.length,22);
const before={...view};surface.onkeydown({key:'w',preventDefault(){}});assert.notEqual(view.z,before.z);
action('rotate').onclick();assert(spin);const yaw=view.yaw;draw(180);assert(view.yaw!==yaw);
action('in').onclick();assert(!spin);assert(view.d<before.d);
root.querySelectorAll('[data-mode]')[1].onclick();assert.equal(mode,2);assert.equal(action('rotate').hidden,true);
const oldX=view.x;surface.onpointerdown({button:0,pointerId:1,clientX:200,clientY:200});
surface.onpointermove({pointerId:1,clientX:270,clientY:210});surface.onpointerup({pointerId:1});assert.notEqual(oldX,view.x);
surface.onpointerdown({button:0,pointerId:1,clientX:100,clientY:100});surface.onpointerdown({button:0,pointerId:2,clientX:140,clientY:100});
const pinch=view.d;surface.onpointermove({pointerId:2,clientX:200,clientY:100});assert(view.d<pinch);surface.onpointerup({pointerId:2});surface.onpointerup({pointerId:1});assert.equal(active,mid);
const files=['책상/보고서/자료/회의.txt','책상/보고서/자료/원가.pdf','책상/보고서/회의.txt','책상/메모.txt'].map(path=>({name:path.split('/').pop(),webkitRelativePath:path,type:'',size:40}));
directory.files=files;directory.onchange();assert.equal(folderName,'책상');assert.equal(documents,4);assert.equal(groupCount,1);assert.equal(folderCount,1);assert.equal(visible.length,7);assert.equal(visibleEdges.length,6);
openNode('/보고서/자료/회의.txt');assert.equal(active.file,files[0]);assert.equal(route.length,3);assert.notEqual(nodes.get('/보고서/회의.txt'),active);
action('sample').onclick();assert.equal(documents,12);assert.equal(folderName,'');assert.equal(active,mid);
renderer={};scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(43,w/h,.1,150000);rebuildGraph();
assert.equal(graph.children.filter(m=>m.isInstancedMesh).reduce((a,m)=>a+m.count,0),22);
assert.equal(graph.children.filter(m=>m.isLineSegments).length,2);assert(graph.children.find(m=>m.material.isLineDashedMaterial));
const cameraPoint=nodes.get('brief');mode=3;fit(true);const o=orientation();
camera.position.set(view.x+view.d*o.sn*o.cp,view.y+view.d*o.sp,view.z+view.d*o.cs*o.cp);camera.lookAt(view.x,view.y,view.z);camera.updateMatrixWorld();
const ndc=new THREE.Vector3(cameraPoint.x,cameraPoint.y,cameraPoint.z).project(camera),projected=project(cameraPoint,o);
assert(Math.abs((1+ndc.x)*w/2-projected.x)<1e-6);assert(Math.abs((1-ndc.y)*h/2-projected.y)<1e-6);
openNode('cap');assert(graph.children.filter(m=>m.isInstancedMesh).reduce((a,m)=>a+m.count,0)===4);
`;
try{vm.runInNewContext(js.replace(/\}\)\(\);\s*$/,()=>tests+'\n})();'),sandbox,{filename:'atlas-verify.js'});console.log('PASS: offline entry, Three.js geometry, camera projection, 22 nodes and 22 edges, node picking, both shared-document routes, excerpt, orbit, fly, zoom, 2D pan, pinch, directory import, sample reset.');}
catch(e){console.error(e.name+': '+e.message);console.error(String(e.stack).split('\n').filter(line=>line.trim().startsWith('at ')).slice(0,6).join('\n'));process.exitCode=1;}