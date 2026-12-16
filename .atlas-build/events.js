const action=name=>$('[data-action="'+name+'"]'),ui=name=>$('[data-ui="'+name+'"]');
function setSpin(value){spin=value;action('rotate').setAttribute('aria-pressed',String(value));schedule();}
function renderControls(){
 root.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.mode===mode)));
 action('rotate').hidden=mode!==3;ui('fly').hidden=mode!==3;ui('drag-label').textContent=mode===3?'회전':'이동';
 ui('source').textContent=(folderName||'예시 자료')+' · 문서 '+documents.toLocaleString('ko-KR')+'개';
 ui('cross-legend').hidden=!extraLinks.length;action('sample').hidden=!folderName;
 ui('note').textContent=mode===3&&!renderer?'호환 3D 보기':'';
 renderMapControls();
}
function refresh(){hover=null;surface.style.cursor='grab';surface.title='';setSpin(false);rebuildGraph();renderControls();renderPanel();fit();}
function manual(){tween=null;if(spin)setSpin(false);}
function zoom(factor){manual();view.d=clamp(view.d*factor,7,100000);schedule();}
function pan(dx,dy){const scale=2*view.d*tanFov/h;view.x-=dx*scale;view.y+=dy*scale;}
function moveThrough(side,forward){
 const o=orientation(),step=clamp(view.d*.065,1,1500);
 view.x+=step*(side*o.cs-forward*o.sn*o.cp);
 view.y-=step*forward*o.sp;
 view.z+=step*(-side*o.sn-forward*o.cs*o.cp);
}
const directory=$('[data-input="folder"]');
action('folder').onclick=()=>directory.click();
directory.onchange=()=>{const files=Array.from(directory.files);directory.value='';if(!files.length)return;readVersion++;setFilter('all');acceptFiles(files);showScreen('inbox');};
action('sample').onclick=()=>{readVersion++;inputState.graph='sample';sample();refresh();renderJobs();};
root.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{if(mode===+b.dataset.mode)return;mode=+b.dataset.mode;setSpin(false);renderControls();fit();});
action('rotate').onclick=()=>{tween=null;setSpin(!spin);};
action('in').onclick=()=>zoom(.8);action('out').onclick=()=>zoom(1.25);action('fit').onclick=()=>{setSpin(false);fit();};
surface.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY*(e.deltaMode===1?12:1),-160,160)*.002));},{passive:false});
const fingers=new Map();let moved=false;
function pinchDistance(){const [a,b]=fingers.values();return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));}
function nearby(e){const box=surface.getBoundingClientRect();return hitAt(e.clientX-box.left,e.clientY-box.top);}
surface.onpointerdown=e=>{
 if(e.button!==0)return;surface.focus({preventScroll:true});surface.setPointerCapture(e.pointerId);
 fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,total:0});moved=fingers.size>1;hover=null;schedule();
};
surface.onpointermove=e=>{
 const p=fingers.get(e.pointerId);
 if(!p){if(e.pointerType==='mouse'){const n=nearby(e)||null;if(n!==hover){hover=n;surface.style.cursor=n?'pointer':'grab';surface.title=n?.title||'';schedule();}}return;}
 const pre=fingers.size===2?pinchDistance():0,dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;p.total+=Math.hypot(dx,dy);
 if(pre){moved=true;zoom(pre/pinchDistance());return;}
 if(p.total<4)return;moved=true;manual();
 if(mode===3){view.yaw-=dx*.008;view.pitch=clamp(view.pitch+dy*.008,-1.48,1.48);}else pan(dx,dy);schedule();
};
surface.onpointerup=e=>{if(!fingers.has(e.pointerId))return;
 const click=!moved&&fingers.size===1;fingers.delete(e.pointerId);
 if(click){const n=nearby(e);if(n)openNode(n.id);}if(!fingers.size)moved=false;
};
surface.onlostpointercapture=surface.onpointercancel=e=>{if(fingers.has(e.pointerId)){fingers.delete(e.pointerId);moved=true;}};
surface.onpointerleave=()=>{hover=null;schedule();};
surface.onkeydown=e=>{
 const k=e.key.toLowerCase();if(e.ctrlKey||e.altKey||e.metaKey||!['arrowleft','arrowright','arrowup','arrowdown','w','s','a','d','+','=','-','home'].includes(k))return;e.preventDefault();manual();
 if(k==='+'||k==='=')zoom(.85);else if(k==='-')zoom(1.18);else if(k==='home')fit();
 else if(mode===3){if(k.startsWith('arrow')){view.yaw+=k==='arrowright'?.09:k==='arrowleft'?-.09:0;view.pitch=clamp(view.pitch+(k==='arrowup'?.09:k==='arrowdown'?-.09:0),-1.48,1.48);}
  else moveThrough(Number(k==='d')-Number(k==='a'),Number(k==='w')-Number(k==='s'));}
 else pan((Number(k==='arrowleft'||k==='a')-Number(k==='arrowright'||k==='d'))*20,(Number(k==='arrowup'||k==='w')-Number(k==='arrowdown'||k==='s'))*20);
 schedule();
};
root.addEventListener('keydown',e=>{if(e.key==='Escape'&&inputState.screen==='map'&&!editDialog.open&&!mapDialog.open&&!materialDialog.open&&!zipDialog.open&&route.length){e.preventDefault();up();surface.focus({preventScroll:true});}});
glCanvas.addEventListener('webglcontextlost',e=>{e.preventDefault();renderer=null;glCanvas.hidden=true;renderControls();schedule();});
glCanvas.addEventListener('webglcontextrestored',()=>{initializeGL();refresh();resize();});
sample();initializeGL();rebuildGraph();renderPanel();renderControls();resize();new ResizeObserver(()=>{if(!graphScreen.hidden)resize();}).observe(field);wireIntake();
})();
