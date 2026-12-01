const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});
 await page.goto(process.env.GAME_URL||'http://localhost:8765');
 const cases=await page.evaluate(()=>{
  paused=true;time=3;S.meta.site='main';S.meta.branch=1;S.meta.perks={};S.meta.contracts={};S.total=0;S.blade=0;S.gulpTime=0;
  const original=drawApproachGuest;
  function handoff({group=0,specials=[],offset=0,visitors=100,branch=1,perks={}}){
   S.meta.branch=branch;S.meta.perks=perks;S.group=group;queue=visitors;people=[];specialQueue=specials.map(value=>({...value}));arrivalSources=[];spawnCredit=1;crowdQueueOffset=offset;crowdSpawnSerial=0;
   const calls=[];
   drawApproachGuest=function(p,x,y,scale,walk){if(p?.queuePreview||Number.isInteger(p?.crowdHandoffId))calls.push({preview:Boolean(p.queuePreview),id:p.queuePreview?p.crowdQueueId:p.crowdHandoffId,x,y,scale,walk,weight:p.weight,special:p.special||'',species:p.species||'',crowdSprite:approachGuestUsesCrowdSprite(p)});return original.call(this,p,x,y,scale,walk)};
   draw();let preview=calls.find(call=>call.preview&&call.id===offset);calls.length=0;
   spawnVisitor();draw();let physical=calls.find(call=>!call.preview&&call.id===offset);drawApproachGuest=original;
   return {preview,physical};
  }
  let id=0;while(id<500&&!crowdSpecies(id))id++;
  let giantId=0;while(giantId<500&&!(crowdNoise(giantId+47000)<.008))giantId++;
  return {single:handoff({}),group:handoff({group:3,visitors:100}),largeGroup:handoff({group:3,visitors:1000,perks:{groupAdmission:3}}),courier:handoff({group:0,specials:[{type:'courier',remaining:45}],visitors:10}),species:handoff({offset:id,visitors:20}),giant:handoff({offset:giantId,visitors:20,branch:2})};
 });
 for(const [name,{preview,physical}] of Object.entries(cases)){
  assert(preview&&physical,`${name} has both a visible queue preview and a physical visitor`);
  for(const key of ['x','y','scale','walk'])assert(Math.abs(physical[key]-preview[key])<1e-9,`${name} keeps ${key} continuous at handoff: ${preview[key]} → ${physical[key]}`);assert.equal(physical.crowdSprite,preview.crowdSprite,`${name} keeps the same level of visual detail at handoff`);
  assert.equal(physical.weight,preview.weight,`${name} keeps the same group size`);assert.equal(physical.special,preview.special,`${name} keeps the same special-visitor appearance`);assert.equal(physical.species,preview.species,`${name} keeps the same animal-visitor appearance`);
 }
 assert.equal(cases.group.preview.weight,8,'group queue preview clusters the same eight people that the physical entrant carries');
 assert.equal(cases.largeGroup.preview.weight,1000,'the visible group retains its actual represented size when the crowd clip shows only part of its queue');
 assert.equal(cases.courier.preview.special,'courier','the courier is visibly the same special visitor before and after handoff');
 assert.notEqual(cases.species.preview.species,'','animal features are stable across the visible queue handoff');
 assert.equal(cases.giant.preview.special,'giant','a generated giant is visible at the same queue identity it will enter from');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: queue-to-door handoff keeps position, scale, motion, group and guest identity');
})().catch(e=>{console.error(e);process.exit(1)});
