import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const fail = e => { const el=document.querySelector('#error');el.style.display='block';el.textContent='The scene could not start. '+(e.message||e);document.querySelector('#loading').hidden=true;};
try {
const scene=new THREE.Scene();scene.background=new THREE.Color('#c8d7d6');
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;document.body.prepend(renderer.domElement);
const camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,.2,1000);const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.07;controls.minDistance=14;controls.maxDistance=550;controls.maxPolarAngle=Math.PI*.465;controls.target.set(0,1,0);
const hemi=new THREE.HemisphereLight('#d4e7ed','#b3a68b',2.1);scene.add(hemi);const sun=new THREE.DirectionalLight('#ffe6bb',3.5);sun.position.set(-42,68,32);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-85,right:85,top:85,bottom:-85,near:1,far:180});sun.shadow.bias=-.00025;sun.shadow.normalBias=.045;sun.shadow.radius=3;scene.add(sun);
let seed=381;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
const mat=(color,roughness=.86,extra={})=>new THREE.MeshStandardMaterial({color,roughness,...extra});
const M={stone:mat('#d7d0bb'),edge:mat('#aaa991'),grass:mat('#829166'),darkgrass:mat('#687e51'),sand:mat('#c3b299'),asphalt:mat('#586169'),white:mat('#e8e1cd'),wood:mat('#947053'),metal:mat('#414e49'),glass:mat('#446568',.28,{metalness:.28}),water:mat('#517c79',.19,{metalness:.48}),soil:mat('#6e6c4e'),bark:mat('#73644b'),mark:mat('#c7cabd')};
const cube=new THREE.BoxGeometry(1,1,1),sphere=new THREE.SphereGeometry(1,12,9),cylinder=new THREE.CylinderGeometry(1,1,1,10);
function box(x,y,z,w,h,d,m,parent=scene){const o=new THREE.Mesh(cube,m);o.position.set(x,y,z);o.scale.set(w,h,d);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o}
function ball(x,y,z,w,h,d,m,parent=scene){const o=new THREE.Mesh(sphere,m);o.position.set(x,y,z);o.scale.set(w,h,d);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o}
function cyl(x,y,z,r,h,m,parent=scene){const o=new THREE.Mesh(cylinder,m);o.position.set(x,y,z);o.scale.set(r,h,r);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o}
function line(a,b,r,m,parent=scene){const v=new THREE.Vector3(...a),w=new THREE.Vector3(...b);const o=new THREE.Mesh(cylinder,m);o.position.copy(v).add(w).multiplyScalar(.5);o.scale.set(r,v.distanceTo(w),r);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),w.sub(v).normalize());o.castShadow=true;parent.add(o);return o}
function patch(points,y,m){const s=new THREE.Shape();points.forEach(([x,z],i)=>i?s.lineTo(x,-z):s.moveTo(x,-z));s.closePath();const o=new THREE.Mesh(new THREE.ShapeGeometry(s,40),m);o.rotation.x=-Math.PI/2;o.position.y=y;o.receiveShadow=true;scene.add(o);return o}
function ellipse(x,z,rx,rz,y,m){return patch(Array.from({length:80},(_,i)=>{const a=i/80*Math.PI*2;return[x+Math.cos(a)*rx,z+Math.sin(a)*rz]}),y,m)}
function path(points,width,y,m,closed=false){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p[0],y,p[1])),closed,'centripetal');const ps=curve.getPoints(100),verts=[],idx=[];for(let i=0;i<ps.length;i++){const t=curve.getTangent(i/100),n=new THREE.Vector3(-t.z,0,t.x).multiplyScalar(width/2);verts.push(ps[i].x+n.x,y,ps[i].z+n.z,ps[i].x-n.x,y,ps[i].z-n.z);if(i<ps.length-1){const k=i*2;idx.push(k,k+2,k+1,k+1,k+2,k+3)}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.setIndex(idx);g.computeVertexNormals();const o=new THREE.Mesh(g,m);o.receiveShadow=true;scene.add(o);return curve}
// A finished urban block. The street, frontage and park all meet at one edge.
box(0,-.62,0,140,1.2,120,mat('#bdbbad'));box(0,-.025,0,140,.12,120,M.stone);
box(0,.055,0,106,.1,90,M.asphalt);box(0,.12,0,90,.13,74,M.edge);box(0,.205,0,89,.1,73,M.stone);box(0,.26,0,82,.06,66,M.grass);
// Continuous curb and a restrained ring of road markings.
for(let x=-46;x<48;x+=7){box(x,.12,41,3,.012,.12,M.mark);box(x,.12,-41,3,.012,.12,M.mark)}for(let z=-31;z<34;z+=7){box(49,.12,z,.12,.012,3,M.mark);box(-49,.12,z,.12,.012,3,M.mark)}
for(const z of [-38,38])for(let k=-3;k<=3;k++)box(k*.85,.125,z,.42,.015,5.8,M.white);
// The main promenade bends around a generous, deliberately enclosed lawn.
const loop=[[-34,19],[-31,-13],[-19,-25],[9,-26],[30,-15],[33,9],[20,24],[-10,25]];
path(loop,4.4,.32,M.stone,true);path([[-41,5],[-25,4],[-8,2],[7,7],[20,23],[20,36]],3.4,.33,M.stone);path([[0,-36],[-3,-23],[-9,-12],[-8,2]],3.1,.34,M.stone);path([[41,-8],[30,-9],[20,-7]],3,.34,M.stone);
// Water garden and its limestone terrace.
ellipse(15,-6,11.5,8.4,.36,M.edge);ellipse(15,-6,10.8,7.7,.385,M.water);ellipse(15,-6,10.1,7.1,.39,M.water);
patch([[17,-18],[33,-18],[34,-4],[28,1],[24,-1],[26,-7],[22,-13]],.41,M.stone);
// Low retaining seats accentuate the basin without fencing it off.
for(let i=0;i<16;i++){const a=1.7+i*.075;const o=box(15+11.7*Math.cos(a),.58,-6+8.5*Math.sin(a),1,.4,.55,M.stone);o.rotation.y=-a-Math.PI/2}
// A small timber pavilion, open toward the water.
box(29,1.85,-15,9,3,5.5,mat('#ae9b7a'));box(29,1.9,-12.2,8.5,2.6,.12,M.glass);box(29,3.5,-14.5,11,.32,7.7,M.wood);box(29,3.7,-14.5,10.6,.1,7.3,M.darkgrass);
for(let x=24;x<=34;x+=2)box(x,1.9,-10.9,.14,3.25,.14,M.wood);for(let x=24;x<=34;x+=.5)box(x,3.4,-10.5,.13,.16,3.4,M.wood);box(29,.44,-10.8,11,.17,5.7,M.wood);
function bench(x,z,a=0){const g=new THREE.Group();g.position.set(x,.34,z);g.rotation.y=a;scene.add(g);for(const p of [-.75,.75]){box(p,.25,0,.1,.5,.55,M.metal,g);box(p,.7,-.24,.08,.7,.08,M.metal,g)}for(let j=0;j<4;j++)box(0,.51,-.23+j*.15,2,.09,.12,M.wood,g);for(let j=0;j<3;j++)box(0,.78+j*.14,-.28,2,.1,.07,M.wood,g);return g}
bench(-19,22,.1);bench(-32,-7,Math.PI/2);bench(4,25,0);bench(25,10,-1);bench(-3,-25,Math.PI);
function table(x,z){cyl(x,.8,z,.07,1,M.metal);cyl(x,1.33,z,.7,.08,M.wood);for(let a=0;a<6.2;a+=Math.PI){cyl(x+Math.cos(a),.61,z+Math.sin(a),.26,.07,M.wood);line([x+Math.cos(a),.34,z+Math.sin(a)],[x+Math.cos(a),.6,z+Math.sin(a)],.045,M.metal)}}table(27,-8);table(31,-7);table(30,-4);
// Plant beds occupy edges, with low grasses and dark mulch under mature crowns.
const foliage=['#526d4b','#657d50','#788c59','#42675a'].map(c=>mat(c));let treeCount=0;const crowns=[];
function tree(x,z,scale=1,type=0){const g=new THREE.Group();g.position.set(x,.29,z);scene.add(g);const h=5.7*scale;line([0,0,0],[.15,h,0],.16*scale,M.bark,g);const crown=new THREE.Group();g.add(crown);for(let i=0;i<9;i++){const a=i*2.399;const r=(.45+rand()*1.8)*scale;const px=Math.cos(a)*r,pz=Math.sin(a)*r,py=h+(.5+rand()*1.6)*scale;line([.1,h*.65,0],[px,py,pz],.055*scale,M.bark,g);ball(px,py,pz,(1.2+rand()*.6)*scale,(.85+rand()*.8)*scale,(1.1+rand()*.6)*scale,foliage[(type+i%2)%4],crown)}crowns.push(crown);treeCount++;}
function bed(x,z,rx,rz,count=15){ellipse(x,z,rx,rz,.31,M.soil);for(let i=0;i<count;i++){const a=rand()*6.283,r=Math.sqrt(rand());ball(x+Math.cos(a)*r*rx,.5+rand()*.2,z+Math.sin(a)*r*rz,.35+rand()*.25,.23+rand()*.2,.35+rand()*.3,foliage[i%4])}}
const groves=[[-34,23,4,5],[-31,-21,6,4],[-16,-27,6,3],[18,-27,6,3],[35,17,3,7],[-36,4,3,7]];groves.forEach(([x,z,rx,rz],i)=>{bed(x,z,rx,rz,24);tree(x,z,1.05+(i%3)*.12,i%4);tree(x+2.7,z-2,0.8,i%4)});
for(const p of [[-20,-10,1.3],[-17,-6,.95],[-19,-2,.8],[1,16,1.3],[4,17,.8],[31,-1,.85]])tree(...p);
// Residential frontages: varied masses, inhabited terraces and deep balcony shadows.
const facades=['#dbd4bf','#c8b6a0','#b2b5a8','#c6c8bc'];let buildingCount=0;
function building(x,z,w,d,floors,angle,style){const g=new THREE.Group();g.position.set(x,.12,z);g.rotation.y=angle;scene.add(g);const h=floors*2.9+1,wall=mat(facades[style%4]);box(0,h/2,0,w,h,d,wall,g);box(0,h+.15,0,w+.25,.3,d+.25,M.stone,g);box(0,h+.32,0,w-.7,.1,d-.7,M.darkgrass,g);box(w*.25,h+.6,0,w*.23,.65,d*.35,M.metal,g);
// The front facade has recesses, balcony decks and warm privacy screens.
const bays=Math.floor(w/3.1);for(let f=0;f<floors;f++)for(let b=0;b<bays;b++){const bx=-w/2+1.6+b*(w-3.2)/Math.max(1,bays-1),by=2+f*2.9;box(bx,by,d/2+.04,1.8,1.9,.09,M.glass,g);box(bx+.28,by,d/2+.11,.065,1.9,.05,M.edge,g);if((b+style)%3===0&&f>0){box(bx,by-1,d/2+.68,2.55,.15,1.5,M.stone,g);box(bx,by-.55,d/2+1.37,2.45,.72,.08,M.metal,g);box(bx-1.22,by,d/2+.68,.12,2.15,1.5,wall,g);box(bx+.6,by-.72,d/2+.8,.6,.35,.38,M.wood,g);ball(bx+.6,by-.4,d/2+.8,.45,.25,.3,foliage[1],g)}}
for(const side of [-1,1])for(let f=0;f<floors;f++)for(let b=0;b<3;b++)box(side*(w/2+.02),2+f*2.9,-d/2+2+b*(d-4)/2,.06,1.65,1.1,M.glass,g);
box(0,1.5,d/2+.1,1.55,2.7,.15,M.metal,g);box(0,3,d/2+.6,3,.13,1.3,M.wood,g);box(0,.1,d/2+2,3,.1,4,M.stone,g);buildingCount++;return g}
building(-25,-51,20,11,5,0,0);building(0,-52,19,11,6,0,2);building(25,-51,18,11,4,0,1);
building(-61,-20,13,11,4,Math.PI/2,1);building(-61,11,18,11,5,Math.PI/2,0);building(61,-19,17,11,5,-Math.PI/2,2);building(61,14,18,11,4,-Math.PI/2,0);
// Lower buildings on the arrival side let the park remain the subject.
building(-31,51,17,10,3,Math.PI,2);building(30,51,18,10,3,Math.PI,1);
for(const x of [-38,-12,12,38]){bed(x,-46,2.5,1,10);tree(x,-46,.65,1)}for(const z of [-31,-1,31]){tree(-55,z,.75,2);tree(55,z,.75,2)}
// Small forecourts, rather than buildings floating in grass.
for(const x of [-25,0,25])box(x,.16,-45,14,.1,5,M.stone);for(const x of [-60,60])for(const z of [-20,12])box(x,.15,z,15,.08,22,M.stone);
function lamp(x,z){cyl(x,2.05,z,.055,3.9,M.metal);line([x,3.9,z],[x+.7,3.9,z],.045,M.metal);box(x+.6,3.87,z,.75,.08,.28,M.white)}for(const p of [[-42,-26],[-42,22],[42,-25],[42,22],[-15,35],[17,-35]])lamp(...p);
function car(x,z,a,color){const g=new THREE.Group();g.position.set(x,.13,z);g.rotation.y=a;scene.add(g);const paint=mat(color,.35,{metalness:.15});box(0,.63,0,1.8,.65,4.1,paint,g);box(0,1.12,-.15,1.65,.63,2.2,M.glass,g);box(0,1.47,-.1,1.7,.12,1.9,paint,g);for(const sx of [-.86,.86])for(const zz of [-1.2,1.2]){const o=cyl(sx,.4,zz,.34,.2,M.metal,g);o.rotation.z=Math.PI/2}box(0,.7,2.06,1.5,.15,.04,M.white,g)}car(-21,-39,Math.PI/2,'#b4b4a2');car(32,39,Math.PI/2,'#62776f');car(-47,12,0,'#c2a189');car(47,-22,0,'#cccac0');
// A few residents, scaled to their surroundings.
const walkers=[];const skin=mat('#b98d6c');function person(x,z,color,angle=0,moving=false){const g=new THREE.Group();g.position.set(x,.35,z);g.rotation.y=angle;scene.add(g);const cloth=mat(color);ball(0,1.55,0,.14,.17,.14,skin,g);box(0,1.12,0,.36,.57,.23,cloth,g);line([-.11,.87,0],[-.14,.08,.05],.065,M.metal,g);line([.11,.87,0],[.14,.08,-.08],.065,M.metal,g);line([-.2,1.35,0],[-.26,.82,.08],.05,cloth,g);line([.2,1.35,0],[.28,.82,-.1],.05,cloth,g);if(moving)walkers.push({g,x,z});return g}person(-25,4,'#c58762',.5,true);person(-23,4.3,'#e3d8bc',.5,true);person(4,5,'#556a6d',1.5,true);person(27,-6,'#b16e50');person(30,-9,'#ddd1af');person(-18,21.6,'#50666a',Math.PI);person(18,22,'#bb9c65',2);person(-6,-20,'#d0b69a',0,true);
// Grasses beside the basin, with modest seed-head variation.
for(let i=0;i<65;i++){const a=3.3+rand()*1.2,x=15+11.6*Math.cos(a),z=-6+8.3*Math.sin(a);line([x,.36,z],[x+(rand()-.5)*.4,.7+rand()*.7,z],.019,foliage[i%4])}
const ripples=[];for(let i=0;i<4;i++){const g=new THREE.RingGeometry(1,1.018,64);const o=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:'#9dbdb0',transparent:true,opacity:.2,side:THREE.DoubleSide}));o.rotation.x=-Math.PI/2;o.position.set(16,.402,-5);scene.add(o);ripples.push(o)}
// Batch static architecture and planting: keep detailed surroundings affordable.
scene.updateMatrixWorld(true);
const animatedRoots=new Set([...crowns,...walkers.map(w=>w.g),...ripples]);
const batches=new Map();
scene.traverse(o=>{if(!o.isMesh)return;let p=o;while(p){if(animatedRoots.has(p))return;p=p.parent}const key=o.geometry.uuid+'|'+o.material.uuid+'|'+o.castShadow+'|'+o.receiveShadow;if(!batches.has(key))batches.set(key,[]);batches.get(key).push(o)});
for(const items of batches.values()){if(items.length<3)continue;const first=items[0],batch=new THREE.InstancedMesh(first.geometry,first.material,items.length);batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;items.forEach((o,i)=>batch.setMatrixAt(i,o.matrixWorld));items.forEach(o=>o.removeFromParent());batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();scene.add(batch)}

const views={arrival:{p:[86,69,102],t:[0,0,-2]},terrace:{p:[37,20,20],t:[18,1,-8]},plan:{p:[0,132,1],t:[0,0,0]}};let transition=null;let activePreset="arrival";function viewPose(name){const v=views[name],look=new THREE.Vector3(...v.t),position=new THREE.Vector3(...v.p),aspect=innerWidth/innerHeight;camera.fov=aspect<.8?55:42;camera.updateProjectionMatrix();const fovComp=Math.tan(THREE.MathUtils.degToRad(21))/Math.tan(THREE.MathUtils.degToRad(camera.fov/2));const fit=name==="terrace"?Math.max(1,Math.min(1.75,1.05/aspect))*fovComp:Math.max(1,1.32/aspect)*fovComp;position.sub(look).multiplyScalar(fit).add(look);return {p:position.toArray(),t:v.t}}function setView(name){if(!views[name])return;activePreset=name;const v=viewPose(name);transition={from:camera.position.clone(),target:controls.target.clone(),to:new THREE.Vector3(...v.p),look:new THREE.Vector3(...v.t),start:performance.now()};document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===name)))}let evening=false;function setLight(name){evening=name==='evening';sun.color.set(evening?'#ffbb79':'#ffe6bb');sun.intensity=evening?3.2:3.5;sun.position.set(evening?-65:-42,evening?30:68,32);hemi.intensity=evening?1.35:2.1;scene.background.set(evening?'#d5c4b0':'#c8d7d6');document.querySelector('#light').setAttribute('aria-pressed',String(evening));document.querySelector('#light').textContent=evening?'Afternoon':'Evening'}camera.position.fromArray(viewPose("arrival").p);controls.target.fromArray(views.arrival.t);controls.update();
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));document.querySelector('#light').onclick=()=>setLight(evening?'day':'evening');controls.addEventListener('start',()=>{transition=null;activePreset=null});
let stopped=false;const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;let last=0;function frame(t){if(stopped)return;requestAnimationFrame(frame);if(t-last<25)return;last=t;if(transition){const k=Math.min(1,(t-transition.start)/(motion?1100:1)),s=k*k*(3-2*k);camera.position.lerpVectors(transition.from,transition.to,s);controls.target.lerpVectors(transition.target,transition.look,s);if(k===1)transition=null}if(motion){crowns.forEach((c,i)=>c.rotation.z=Math.sin(t*.0006+i)*.008);ripples.forEach((r,i)=>{const s=((t*.0001+i*.65)%2.6)+.3;r.scale.setScalar(s);r.material.opacity=(1-(s-.3)/2.6)*.18});walkers.forEach((w,i)=>{w.g.position.x=w.x+Math.sin(t*.00007+i)*1.5;w.g.position.y=.35+Math.sin(t*.003+i)*.013})}controls.update();renderer.render(scene,camera)}requestAnimationFrame(frame);
const resize=()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);if(activePreset){const v=viewPose(activePreset);transition=null;camera.position.fromArray(v.p);controls.target.fromArray(v.t);controls.update()}};window.addEventListener('resize',resize);window.parkScene={ready:true,setView,setLight,stats:()=>({trees:treeCount,buildings:buildingCount,people:8,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles}),dispose:()=>{stopped=true;controls.dispose();renderer.dispose();window.removeEventListener('resize',resize);scene.traverse(o=>{o.geometry?.dispose();if(o.material){const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>m.dispose())}})}};document.querySelector('#loading').hidden=true;
} catch(e){fail(e);console.error(e)}



