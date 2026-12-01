'use strict';
(()=>{
 const $=s=>document.querySelector(s),canvas=$('#orbitalCanvas'),ctx=canvas.getContext('2d');
 const SAVE='rounddoor-orbital-v1',TAU=Math.PI*2;
 const stages=[
  {name:'地月发射环',size:'50 m',launches:4,turns:2.2},
  {name:'月球转运门',size:'200 m',launches:8,turns:3.1},
  {name:'火星中继门',size:'1 km',launches:12,turns:4.2},
  {name:'超光速深空门',size:'8 km',launches:16,turns:5.2}
 ];
 const stageStarts=[0,4,12,24],stageEnds=[4,12,24,40],towTurns=[12,10,8];
 const constellations=[
  {name:'近地星群',count:4,cx:44,cy:40}, {name:'月行者',count:5,cx:150,cy:35},
  {name:'火星航路',count:4,cx:88,cy:88}, {name:'猎户座',count:5,cx:187,cy:104},
  {name:'天琴座',count:5,cx:48,cy:157}, {name:'仙女座',count:5,cx:150,cy:183},
  {name:'远航者',count:5,cx:91,cy:244}
 ];
 const shipNames=['月神号','轨道邮船','曙光探测器','红土快艇','远日巡航舰','静海测绘船','猎户座穿梭机','白帆货运艇','逐光者','深空实验舱','星尘拖船','远征者','彗星观光船','黎明号','小行星采样器','银河摆渡船'];
 const initial={launches:0,charge:0,stars:0,ships:0,credits:0,motorLevel:0,towLevel:0,blocked:false,towProgress:0,blockSeen:false,completed:false,destination:'moon',bestTurns:0};
 function load(){try{const x=JSON.parse(localStorage.getItem(SAVE));if(x&&typeof x==='object')return {...initial,...x}}catch(_){}return {...initial}}
 let o=load(),active=false,dragAngle=null,hold=false,rotation=0,velocity=0,turnBuffer=0,launchAnim=0,launchDestination='moon',time=0,last=performance.now(),uiTime=0,statusTime=0;
 const destinations={moon:'月球',mars:'火星',deep:'深空'};
 function currentStage(){return Math.min(3,stageStarts.reduce((n,start,i)=>o.launches>=start?i:n,0))}
 function chargeTarget(){return stages[currentStage()].turns*TAU}
 function towTarget(){return towTurns[Math.min(2,o.towLevel)]}
 let saveTimer=0;
 function persist(){try{localStorage.setItem(SAVE,JSON.stringify(o))}catch(_){}}
 function save(){clearTimeout(saveTimer);persist();updateUI()}
 function scheduleSave(){if(!saveTimer)saveTimer=setTimeout(()=>{saveTimer=0;persist()},350)}
 function message(text){const el=$('#orbitStatus');el.textContent=text;el.classList.add('show');statusTime=2.2}
 function chartMarkup(){
  let svg=[],idx=0;
  constellations.forEach((group,g)=>{
   let pts=[];
   for(let j=0;j<group.count;j++){
    const a=(j/group.count)*TAU+g*.74,spread=12+(j%3)*5,x=group.cx+Math.cos(a)*spread,y=group.cy+Math.sin(a)*spread*.62;
    pts.push({x,y,index:idx++});
   }
   for(let j=1;j<pts.length;j++)svg.push(`<line class="orbit-chart-line" x1="${pts[j-1].x}" y1="${pts[j-1].y}" x2="${pts[j].x}" y2="${pts[j].y}"/>`);
   pts.forEach(p=>svg.push(`<circle class="orbit-star ${p.index<Math.min(33,o.launches)?'found':'hidden'}" data-star="${p.index}" cx="${p.x}" cy="${p.y}" r="${p.index<Math.min(33,o.launches)?3.1:2.5}"/>`));
   svg.push(`<text class="orbit-constellation" x="${group.cx}" y="${group.cy+31}" text-anchor="middle">${group.name}</text>`);
  });
  return svg.join('');
 }
 function updateUI(){
  const stage=currentStage(),info=stages[stage],progress=Math.max(0,Math.min(1,(o.launches-stageStarts[stage])/(stageEnds[stage]-stageStarts[stage]))),percent=Math.min(100,o.charge/chargeTarget()*100);
  $('#orbitStageLabel').textContent=`STAGE ${stage+1} / 4`;
  $('#orbitGateName').textContent=info.name;$('#orbitGateSize').textContent=info.size;
  $('#orbitChargeText').textContent=`${Math.floor(percent)}%`;$('#orbitChargeFill').style.width=percent+'%';
  $('#orbitStageProgress').textContent=o.completed?'星门工程完成 · 33 颗星已记录':`本阶段发射 ${o.launches-stageStarts[stage]} / ${stageEnds[stage]-stageStarts[stage]} 艘 · 下一阶段 ${Math.floor(progress*100)}%`;
  const nextShip=shipNames[Math.min(15,o.ships)];$('#orbitShipInfo').textContent=o.blocked?`故障船挡住门口 · 拖缆 ${Math.min(o.towProgress,towTarget())} / ${towTarget()} 圈`:`${nextShip?`下一艘特别飞船：${nextShip}`:'16 艘特别飞船均已到访'} · ${destinations[o.destination]}`;
  $('#orbitMotor').textContent=`环形电机 · Lv.${o.motorLevel} · ${o.motorLevel>=3?'已满级':`${[0,3,8][o.motorLevel]} 星`}`;$('#orbitMotor').disabled=o.motorLevel>=3||o.credits<[0,3,8][o.motorLevel];
  $('#orbitTow').textContent=`故障船拖缆 · Lv.${o.towLevel} · ${o.towLevel>=2?'已满级':`${[4,10][o.towLevel]} 星`}`;$('#orbitTow').disabled=o.towLevel>=2||o.credits<[4,10][o.towLevel];
  $('#orbitStarCount').textContent=`已发现 ${Math.min(33,o.launches)} / 33 颗星 · ${Math.min(16,o.ships)} / 16 艘飞船 · ${o.credits} 星尘`;
  $('#orbitChart').innerHTML=chartMarkup();
  document.querySelectorAll('[data-orbit-destination]').forEach(b=>{let id=b.dataset.orbitDestination,unlocked=id==='moon'||(id==='mars'&&o.launches>=4)||(id==='deep'&&o.launches>=24);b.disabled=!unlocked;b.classList.toggle('selected',o.destination===id)});
 }
 function resize(){let d=Math.min(devicePixelRatio||1,2);canvas.width=innerWidth*d;canvas.height=innerHeight*d;canvas.style.width=innerWidth+'px';canvas.style.height=innerHeight+'px';ctx.setTransform(d,0,0,d,0,0)}
 addEventListener('resize',resize);resize();
 function geometry(){let mobile=innerWidth<700,rx=Math.min(innerWidth*(mobile?.29:.17),innerHeight*(mobile?.21:.29),mobile?148:260),scale=[1,1.09,1.2,1.32][currentStage()];return {w:innerWidth,h:innerHeight,cx:innerWidth*.52,cy:innerHeight*.52,rx:rx*scale,ry:rx*1.2*scale}}
 function drawStar(x,y,r,fill='#111'){ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fillStyle=fill;ctx.fill()}
 function drawShip(x,y,n,scale=1,heading=0){
  ctx.save();ctx.translate(x,y);ctx.rotate(heading);ctx.scale(scale,scale);let wing=10+(n%5)*2,body=12+(n%4)*2;
  ctx.beginPath();ctx.moveTo(body+9,0);ctx.lineTo(2,-3);ctx.lineTo(-body*.45,-wing);ctx.lineTo(-body*.6,-wing);ctx.lineTo(-body*.3,-2);ctx.lineTo(-body-4,-4);ctx.lineTo(-body-7,-2);ctx.lineTo(-body-7,2);ctx.lineTo(-body,4);ctx.lineTo(-body*.3,2);ctx.lineTo(-body*.6,wing);ctx.lineTo(-body*.45,wing);ctx.lineTo(2,3);ctx.closePath();ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=1.6;ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.ellipse(4,0,4,1.8,0,0,TAU);ctx.fillStyle='#111';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=.6;ctx.stroke();
  for(let j=0;j<n%3;j++)drawStar(-body+5+j*5,0,1.3,'#111');ctx.restore();
 }
 function drawEarth(w,h){
  const cx=w*.08,cy=h*.97,rx=w*.52,ry=h*.35;
  ctx.beginPath();ctx.ellipse(cx,cy,rx,ry,0,Math.PI*1.08,Math.PI*1.94);ctx.closePath();ctx.fillStyle='#efefed';ctx.fill();ctx.strokeStyle='#222';ctx.lineWidth=1.3;ctx.stroke();
  ctx.save();ctx.clip();ctx.strokeStyle='#d0d0ce';ctx.lineWidth=.7;
  for(let k=-h;k<w;k+=14){ctx.beginPath();ctx.moveTo(k,h*.61);ctx.lineTo(k-h*.4,h);ctx.stroke()}
  for(let j=0;j<6;j++){ctx.beginPath();ctx.ellipse(cx+j*17,cy-22-j*8,rx*.34,ry*.17,0,.1,Math.PI*1.3);ctx.stroke()}
  ctx.restore();
  ctx.beginPath();ctx.ellipse(w*.7,h*.96,w*.12,h*.08,0,Math.PI,TAU);ctx.fillStyle='#fafafa';ctx.fill();ctx.strokeStyle='#555';ctx.stroke();
 }
 function drawGate(g){
  const {cx,cy,rx,ry}=g,segments=[24,30,38,48][currentStage()],charge=Math.min(1,o.charge/chargeTarget());
  // The layered, trussed ring follows the monochrome etched look of the official orbital trailer.
  ctx.save();ctx.translate(cx,cy);ctx.rotate(rotation*.06);
  for(let pass=0;pass<2;pass++){
   const f=pass===0?1.07:.83;ctx.beginPath();ctx.ellipse(0,0,rx*f,ry*f,0,0,TAU);ctx.strokeStyle=pass===0?'#111':'#555';ctx.lineWidth=pass===0?3:2;ctx.stroke();
  }
  ctx.beginPath();ctx.ellipse(0,0,rx*.64,ry*.64,0,0,TAU);ctx.strokeStyle='#222';ctx.lineWidth=2;ctx.stroke();
  for(let i=0;i<segments;i++){
   const a=i*TAU/segments,b=(i+1)*TAU/segments;
   const x1=Math.cos(a),y1=Math.sin(a),x2=Math.cos(b),y2=Math.sin(b);
   ctx.beginPath();ctx.moveTo(x1*rx*.83,y1*ry*.83);ctx.lineTo(x1*rx*1.07,y1*ry*1.07);ctx.lineTo(x2*rx*.83,y2*ry*.83);ctx.closePath();ctx.fillStyle=i%2?'#fafafa':'#e4e4e2';ctx.fill();ctx.strokeStyle='#222';ctx.lineWidth=.8;ctx.stroke();
   if(i%3===0){ctx.beginPath();ctx.moveTo(x1*rx*.68,y1*ry*.68);ctx.lineTo(x1*rx*1.03,y1*ry*1.03);ctx.lineTo(x2*rx*.68,y2*ry*.68);ctx.strokeStyle='#444';ctx.lineWidth=1;ctx.stroke()}
   if(i%4===0){drawStar(x1*rx*.98,y1*ry*.98,Math.max(2,rx*.013),'#111');drawStar(x1*rx*.98,y1*ry*.98,Math.max(1,rx*.007),'#fff')}
  }
  // Internal guide rails and the opening's charged lens.
  ctx.beginPath();ctx.ellipse(0,0,rx*.58,ry*.58,0,0,TAU);ctx.strokeStyle='#999';ctx.lineWidth=1;ctx.setLineDash([4,7]);ctx.stroke();ctx.setLineDash([]);
  if(charge>.05){ctx.beginPath();ctx.ellipse(0,0,rx*.34,ry*.34,0,0,TAU);ctx.strokeStyle=`rgba(0,0,0,${.2+charge*.7})`;ctx.lineWidth=1+charge*5;ctx.stroke();for(let i=0;i<Math.floor(charge*13);i++){let a=i*2.4+time*2;drawStar(Math.cos(a)*rx*.27,Math.sin(a)*ry*.27,1.5,'#111')}}
  ctx.restore();
  // Foundation, approach towers and the horizontal orbital track.
  ctx.strokeStyle='#333';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cx-rx*1.3,cy+ry*.72);ctx.lineTo(cx+rx*1.25,cy+ry*.72);ctx.stroke();
  for(let i=-2;i<=2;i++){let x=cx+i*rx*.35;ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=1.5;ctx.fillRect(x-7,cy+ry*.72,14,35);ctx.strokeRect(x-7,cy+ry*.72,14,35);line(x,cy+ry*.72,x+i*8,cy+ry*.9,1.2,'#222')}
  if(o.blocked){let sx=cx-rx*.83,sy=cy+ry*.52;ctx.save();ctx.strokeStyle='#111';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cx-rx*.55,cy+ry*.4);ctx.lineTo(sx,sy);ctx.moveTo(cx-rx*.63,cy+ry*.52);ctx.lineTo(sx,sy);ctx.stroke();drawShip(sx,sy,10,1.6,-.18);ctx.restore()}
  if(launchAnim>0){let p=1-launchAnim/1.8,sx=cx,sy=cy,tx=g.w*(launchDestination==='moon'?.84:launchDestination==='mars'?.14:.9),ty=g.h*(launchDestination==='deep'?.19:.32),x=sx+(tx-sx)*p,y=sy+(ty-sy)*p;ctx.setLineDash([3,5]);ctx.strokeStyle='#555';ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(x,y);ctx.stroke();ctx.setLineDash([]);drawShip(x,y,Math.max(0,o.ships-1),1.2,Math.atan2(ty-sy,tx-sx))}
 }
 function line(x1,y1,x2,y2,width=1,color='#111'){ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()}
 function render(){
  const g=geometry(),{w,h,cx,cy,rx,ry}=g;ctx.clearRect(0,0,w,h);ctx.fillStyle='#f8f8f6';ctx.fillRect(0,0,w,h);
  // Fine star field and orbital arcs.
  for(let i=0;i<150;i++){let x=((i*7919)%997)/997*w,y=((i*3571)%991)/991*h,r=i%17===0?1.8:.7;drawStar(x,y,r,i%17===0?'#444':'#999')}
  ctx.setLineDash([6,8]);ctx.strokeStyle='#bbb';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(w*.5,h*.61,w*.63,h*.15,-.03,0,TAU);ctx.stroke();ctx.beginPath();ctx.ellipse(w*.52,h*.5,w*.45,h*.31,.1,0,TAU);ctx.stroke();ctx.setLineDash([]);
  drawEarth(w,h);
  drawShip(w*.17,h*.39,3,.8,.1);drawShip(w*.79,h*.42,6,.7,-.1);drawShip(w*.29,h*.52,11,.55,.06);
  drawGate(g);
  // Stage and unit labels etched into the sky.
  ctx.fillStyle='#333';ctx.textAlign='center';ctx.font=`${Math.max(11,Math.min(15,w*.012))}px system-ui`;ctx.fillText(`ORBITAL GATE  ·  ${stages[currentStage()].size}`,cx,Math.max(75,cy-ry*1.18));ctx.textAlign='start';
 }
 function finish(){
  o.completed=true;o.stars=33;o.ships=16;
  if(!o.giftGranted){window.mainGameBridge?.grantOrbitalGift();o.giftGranted=true;message('轨道门建成！总部旋转门收到了星门纪念环。')}
 }
 function onLaunch(){
  const beforeStage=currentStage();o.launches++;o.stars=Math.min(33,o.launches);o.ships=Math.min(16,o.launches);o.credits++;
  launchAnim=1.8;launchDestination=o.destination;o.bestTurns=Math.max(o.bestTurns,o.launches);
  const stage=currentStage();if(stage>beforeStage)message(`扩建完成 · ${stages[stage].name} · ${stages[stage].size}`);else message(`${shipNames[Math.min(15,o.ships-1)]} 已发射 · 前往${destinations[o.destination]}`);
  if(o.launches>=8&&!o.blockSeen&&o.launches<40){o.blocked=true;o.blockSeen=true;o.towProgress=0;setTimeout(()=>{if(active)message('一艘故障飞船挡住了门口 · 继续转动收紧拖缆')},500)}
  if(o.launches>=40)finish();save();
 }
 function fullTurn(){
  if(o.blocked){o.towProgress++;if(o.towProgress>=towTarget()){o.blocked=false;o.towProgress=0;message('拖缆收回故障飞船 · 航道恢复');save()}else if(o.towProgress===1||o.towProgress===towTarget()-1)message(`拖缆收紧 ${o.towProgress} / ${towTarget()} 圈`)}
 }
 function spin(delta){if(!Number.isFinite(delta)||Math.abs(delta)<1e-7)return;const amount=Math.abs(delta);rotation+=delta;velocity=Math.min(10,velocity+amount*3.5);if(o.blocked){turnBuffer+=amount;while(turnBuffer>=TAU){turnBuffer-=TAU;fullTurn()}scheduleSave();return}
  o.charge+=amount;turnBuffer+=amount;while(turnBuffer>=TAU){turnBuffer-=TAU;fullTurn()}
  let safety=0;while(o.charge>=chargeTarget()&&safety++<8){o.charge-=chargeTarget();onLaunch();if(o.blocked||o.completed)break}
  $('#orbitChargeText').textContent=`${Math.floor(Math.min(100,o.charge/chargeTarget()*100))}%`;$('#orbitChargeFill').style.width=`${Math.min(100,o.charge/chargeTarget()*100)}%`;scheduleSave();
 }
 function angleAt(e){const g=geometry();return Math.atan2((e.clientY-g.cy)/(g.ry*1.2),(e.clientX-g.cx)/(g.rx*1.2))}
 canvas.addEventListener('pointerdown',e=>{if(!active)return;let g=geometry(),d=Math.hypot((e.clientX-g.cx)/(g.rx||1),(e.clientY-g.cy)/(g.ry||1));if(d>1.65)return;dragAngle=angleAt(e);canvas.setPointerCapture(e.pointerId);e.preventDefault()});
 canvas.addEventListener('pointermove',e=>{if(dragAngle===null||!active)return;let a=angleAt(e),d=a-dragAngle;if(d>Math.PI)d-=TAU;if(d< -Math.PI)d+=TAU;spin(d);dragAngle=a;e.preventDefault()});
 canvas.addEventListener('pointerup',()=>dragAngle=null);canvas.addEventListener('pointercancel',()=>dragAngle=null);
 function keyDown(e){if(!active)return;if(e.code==='Space'){e.preventDefault();hold=true}}
 function keyUp(e){if(e.code==='Space')hold=false}
 document.addEventListener('keydown',keyDown,true);document.addEventListener('keyup',keyUp,true);addEventListener('blur',()=>{hold=false;dragAngle=null});
 function loop(now){if(!active)return;let dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now;time+=dt;if(hold||o.motorLevel>0){const power=hold?(1.35+currentStage()*.28):[0,.32,.62,.96][o.motorLevel];spin((hold?power:power)*dt)}velocity*=Math.pow(.15,dt);launchAnim=Math.max(0,launchAnim-dt);if(statusTime>0){statusTime-=dt;if(statusTime<=0)$('#orbitStatus').classList.remove('show')}uiTime+=dt;if(uiTime>.12){uiTime=0;updateUI()}render();requestAnimationFrame(loop)}
 function enter(){active=true;window.mainGameBridge?.pause();$('#modal').classList.remove('open');$('#orbitalModal').classList.add('open');dragAngle=null;hold=false;last=performance.now();updateUI();resize();render();requestAnimationFrame(loop)}
 function exit(){active=false;hold=false;dragAngle=null;save();$('#orbitalModal').classList.remove('open');$('#modal').classList.add('open')}
 addEventListener('beforeunload',persist);
 $('#orbitalStart').addEventListener('click',enter);$('#orbitalExit').addEventListener('click',exit);
 $('#orbitMotor').addEventListener('click',()=>{let costs=[0,3,8],cost=costs[o.motorLevel];if(o.motorLevel<3&&o.credits>=cost){o.credits-=cost;o.motorLevel++;message('环形电机升级 · 可以自动收紧拖缆');save()}});
 $('#orbitTow').addEventListener('click',()=>{let costs=[4,10],cost=costs[o.towLevel];if(o.towLevel<2&&o.credits>=cost){o.credits-=cost;o.towLevel++;message(`拖缆升级 · 故障船需要 ${towTarget()} 圈拖回`);save()}});
 document.querySelectorAll('[data-orbit-destination]').forEach(b=>b.addEventListener('click',()=>{if(!b.disabled){o.destination=b.dataset.orbitDestination;save()}}));
 window.orbitalAPI={getSnapshot(){return JSON.parse(JSON.stringify(o))},getActive(){return active}};
 updateUI();
})();
