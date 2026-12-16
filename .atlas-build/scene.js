const field=$('.field'),surface=$('.overlay'),ctx=surface.getContext('2d'),glCanvas=$('.gl');
const view={x:0,y:0,z:0,d:300,yaw:-.16,pitch:.19};
const tanFov=Math.tan(43*Math.PI/360);
let mode=3,spin=false,w=1,h=1,dpr=1,frame=0,lastTime=0,tween=null,hits=[],hover=null;
let renderer,scene,camera,graph,resources=[];
const radius=n=>({root:6.5,group:5.7,folder:3.2,doc:2.1})[n.kind];
function initializeGL(){
 try{
  renderer=new THREE.WebGLRenderer({canvas:glCanvas,alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setClearColor(0x000000,0);scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(43,1,.1,150000);
  scene.add(new THREE.AmbientLight(0xffffff,1.65));
  const sun=new THREE.DirectionalLight(0xffffff,2.5);sun.position.set(-90,140,160);scene.add(sun);
 }catch{renderer=null;glCanvas.hidden=true;}
}
function rebuildGraph(){
 if(!renderer)return;
 if(graph){scene.remove(graph);resources.forEach(r=>r.dispose());}
 graph=new THREE.Group();resources=[];scene.add(graph);
 const transform=new THREE.Object3D(),tint=new THREE.Color();
 // One draw call per shape keeps the complete folder visible even for large imports.
 for(const isDoc of [false,true]){
  const items=visible.filter(n=>(n.kind==='doc')===isDoc);if(!items.length)continue;
  const shape=isDoc?new THREE.OctahedronGeometry(1.25):new THREE.SphereGeometry(1,18,12);
  const material=new THREE.MeshStandardMaterial({roughness:.47,metalness:.12});
  const mesh=new THREE.InstancedMesh(shape,material,items.length);
  items.forEach((n,i)=>{transform.position.set(n.x,n.y,n.z);transform.scale.setScalar(radius(n));transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);mesh.setColorAt(i,tint.set(n.color));});
  graph.add(mesh);resources.push(mesh,shape,material);
 }
 for(const dashed of [false,true]){
  const pos=[],rgb=[];
  for(const [a,b,cross] of visibleEdges){if(cross!==dashed)continue;
   const color=new THREE.Color(cross?'#dae7c8':b.color);pos.push(a.x,a.y,a.z,b.x,b.y,b.z);for(let i=0;i<2;i++)rgb.push(color.r,color.g,color.b);}
  if(!pos.length)continue;
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  const opts={vertexColors:true,transparent:true,opacity:dashed?.67:.52,depthWrite:false};
  const mat=dashed?new THREE.LineDashedMaterial({...opts,dashSize:2.4,gapSize:2.4}):new THREE.LineBasicMaterial(opts);
  const lines=new THREE.LineSegments(geo,mat);if(dashed)lines.computeLineDistances();graph.add(lines);resources.push(geo,mat);
 }
}
function orientation(yaw=view.yaw,pitch=view.pitch){return {cs:Math.cos(yaw),sn:Math.sin(yaw),cp:Math.cos(pitch),sp:Math.sin(pitch)};}
function cameraSpace(n,v,o){
 const x=n.x-v.x,y=n.y-v.y,z=n.z-v.z,along=o.sn*x+o.cs*z;
 return {x:o.cs*x-o.sn*z,y:o.cp*y-o.sp*along,z:o.sp*y+o.cp*along};
}
function fit(instant=false){
 const points=active.kind==='doc'?[active]:visible;
 let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
 for(const n of points){lx=Math.min(lx,n.x);hx=Math.max(hx,n.x);ly=Math.min(ly,n.y);hy=Math.max(hy,n.y);lz=Math.min(lz,n.z);hz=Math.max(hz,n.z);}
 const dest={x:(lx+hx)/2,y:(ly+hy)/2,z:(lz+hz)/2,yaw:mode===3?-.16:0,pitch:mode===3?.19:0,d:active.kind==='doc'?70:90};
 const o=orientation(dest.yaw,dest.pitch);
 const usableX=Math.max(.5,1-84/w),usableY=Math.max(.53,1-95/h);
 for(const n of points){const p=cameraSpace(n,dest,o),pad=radius(n)*1.5;
  dest.d=Math.max(dest.d,(mode===3?p.z:0)+Math.max((Math.abs(p.x)+pad)/((w/h)*tanFov*usableX),(Math.abs(p.y)+pad)/(tanFov*usableY)));}
 if(instant||matchMedia('(prefers-reduced-motion: reduce)').matches){Object.assign(view,dest);tween=null;}
 else tween={from:{...view,yaw:Math.atan2(Math.sin(view.yaw),Math.cos(view.yaw))},to:dest,t0:performance.now()};
 schedule();
}
function project(n,o){
 const p=mode===3?cameraSpace(n,view,o):{x:n.x-view.x,y:n.y-view.y,z:0},depth=view.d-p.z;
 const scale=h/(2*tanFov*Math.max(.1,depth));return {x:w/2+p.x*scale,y:h/2-p.y*scale,depth,r:radius(n)*scale,n};
}
function fallbackEdges(positions){
 for(const [a,b,dashed] of visibleEdges){const p=positions.get(a.id),q=positions.get(b.id);if(p.depth<=.1||q.depth<=.1)continue;
  ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.setLineDash(dashed?[4,4]:[]);ctx.strokeStyle=dashed?'#cbd8bd':b.color;ctx.globalAlpha=dashed?.7:.47;ctx.lineWidth=1.15;ctx.stroke();}
 ctx.globalAlpha=1;ctx.setLineDash([]);
}
function drawPoint(p,fallback){
 const {n,x,y}=p,r=clamp(p.r,1.4,155),primary=n.kind==='root'||n.kind==='group',selected=n===active,hot=n===hover;
 if(primary||selected||hot){
  const glow=ctx.createRadialGradient(x,y,r*.7,x,y,r*2.6+3);
  glow.addColorStop(0,n.color+'30');glow.addColorStop(1,n.color+'00');ctx.fillStyle=glow;ctx.beginPath();ctx.arc(x,y,r*2.6+3,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(x,y,r+4,0,Math.PI*2);ctx.strokeStyle=n.color+(hot||selected?'bb':'70');ctx.lineWidth=1.15;ctx.stroke();
 }
 if(!fallback)return;
 ctx.beginPath();
 if(n.kind==='doc'){ctx.moveTo(x,y-r*1.13);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r*1.13);ctx.lineTo(x-r,y);ctx.closePath();}
 else ctx.arc(x,y,r,0,Math.PI*2);
 const color=ctx.createRadialGradient(x-r*.33,y-r*.46,r*.04,x,y,r*1.1);color.addColorStop(0,'#f3f7e8');color.addColorStop(.39,n.color);color.addColorStop(1,n.color+'8a');ctx.fillStyle=color;ctx.fill();
}
function label(p,boxes){
 const n=p.n,major=n.kind==='root'||n.kind==='group';
 const font=major?'600 15px':'500 13px',title=n.title.length>23?n.title.slice(0,22)+'…':n.title;
 ctx.font=font+' "Malgun Gothic",system-ui,sans-serif';
 const tw=ctx.measureText(title).width,tx=clamp(p.x-tw/2,6,Math.max(6,w-tw-6)),ty=p.y+clamp(p.r,2,155)+ (major?23:17);
 if(ty>h-3||ty<14||boxes.some(b=>tx<b.x+b.w+5&&tx+tw+5>b.x&&ty-14<b.y+5&&ty+5>b.y-14))return;
 const box={x:tx,y:ty,w:tw};p.box=box;boxes.push(box);
 ctx.lineJoin='round';ctx.lineWidth=4;ctx.strokeStyle=root.dataset?.theme==='light'?'#f4f7f5':'#162024';ctx.strokeText(title,tx,ty);ctx.fillStyle=root.dataset?.theme==='light'?(major?'#182c25':'#344e43'):(major?'#f4f6ef':n.color);ctx.fillText(title,tx,ty);
}
root.addEventListener('themechange',()=>schedule());
function schedule(){if(!frame)frame=requestAnimationFrame(draw);}
function draw(now){
 frame=0;const dt=lastTime?Math.min(50,now-lastTime):0;lastTime=now;
 if(tween){const t=clamp((now-tween.t0)/490,0,1),f=1-Math.pow(1-t,3);
  for(const k of Object.keys(view))view[k]=tween.from[k]+(tween.to[k]-tween.from[k])*f;
  if(t===1)tween=null;else schedule();}
 if(mode===3&&spin&&!tween){view.yaw+=dt*.00012;schedule();}
 const o=orientation(),hardware=Boolean(renderer)&&mode===3;glCanvas.hidden=!hardware;
 if(hardware){
  camera.position.set(view.x+view.d*o.sn*o.cp,view.y+view.d*o.sp,view.z+view.d*o.cs*o.cp);camera.lookAt(view.x,view.y,view.z);renderer.render(scene,camera);
 }
 ctx.clearRect(0,0,w,h);const positions=new Map();
 for(const n of visible)positions.set(n.id,project(n,o));
 if(!hardware)fallbackEdges(positions);
 hits=Array.from(positions.values()).filter(p=>p.depth>.1&&p.x>-8&&p.x<w+8&&p.y>-8&&p.y<h+8).sort((a,b)=>b.depth-a.depth);
 for(const p of hits)drawPoint(p,!hardware);
 const order=hits.filter(p=>p.n===hover||p.n===active||p.n.kind==='root'||p.n.kind==='group'||(p.n.kind!=='doc'&&visible.length<60)||(active!==mid&&visible.length<40));
 const priority=n=>n===hover?-2:n===active?-1:n.depth;
 order.sort((a,b)=>priority(a.n)-priority(b.n)||a.depth-b.depth);
 const boxes=[];for(const p of order)label(p,boxes);
}
function resize(){
 const rect=field.getBoundingClientRect();w=Math.max(1,rect.width);h=Math.max(1,rect.height);dpr=Math.min(window.devicePixelRatio||1,2);
 surface.width=Math.round(w*dpr);surface.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
 if(renderer){renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
 fit(true);
}
function hitAt(x,y){
 let closest=null,score=Infinity;
 for(const p of hits){const d=Math.hypot(p.x-x,p.y-y);
  if(d<Math.max(9,p.r+4)&&(d<score||d===score&&p.depth<closest.depth)){closest=p;score=d;}}
 return closest?.n||hits.find(p=>p.box&&x>=p.box.x-2&&x<=p.box.x+p.box.w+2&&y>=p.box.y-15&&y<=p.box.y+4)?.n;
}