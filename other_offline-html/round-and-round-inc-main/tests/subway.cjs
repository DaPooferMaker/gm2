const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});await page.goto(process.env.GAME_URL||'http://localhost:8765');await page.evaluate(()=>localStorage.clear());await page.reload();
 const before=await page.evaluate(()=>{S.meta.site='main';S.door=3;queue=0;arrivalSources=[];subwayClock=0;advanceSubway(44);return {stage:buildingStage().name,queue,sources:arrivalSources.length}});
 assert.deepEqual(before,{stage:'百货商店',queue:0,sources:0},'subway stairs and passenger flow unlock with the subway station building');
 const wave=await page.evaluate(()=>{
  S.door=4;queue=0;arrivalSources=[];subwayClock=0;subwayEntrance=0;advanceSubway(21.9);let early=arrivalSources.length;advanceSubway(.1);let source={...arrivalSources[0]},waiting=queue;
  let realRandom=Math.random;Math.random=()=>.1;spawnVisitor();Math.random=realRandom;let visitor={...people[0]},distanceBefore=Math.hypot(visitor.x-ENTRY.x,visitor.y-ENTRY.y);simulateCrowd(.1,0,0);let moved=people[0];
  return {early,stage:buildingStage(4).name,source,waiting,visitor:{source:visitor.source,entrySide:visitor.entrySide,x:visitor.x,y:visitor.y},distanceBefore,distanceAfter:Math.hypot(moved.x-ENTRY.x,moved.y-ENTRY.y)};
 });
 assert.equal(wave.early,0,'subway trains keep their 22-second interval');assert.equal(wave.stage,'地铁站');assert.equal(wave.source.type,'subway');assert.equal(wave.waiting,24);assert.equal(wave.visitor.source,'subway');assert.equal(wave.visitor.entrySide,0);assert(wave.distanceAfter<wave.distanceBefore,'passengers walk from the stairs toward the revolving door');
 const second=await page.evaluate(()=>{queue=0;arrivalSources=[];subwayClock=0;subwayEntrance=1;advanceSubway(22);return {...arrivalSources[0]}});assert.equal(second.entrySide,1,'alternating platforms feed both sides of the door');
 const branch=await page.evaluate(()=>{S.meta.site='seaside';queue=0;arrivalSources=[];subwayClock=0;advanceSubway(44);return {queue,sources:arrivalSources.length}});assert.deepEqual(branch,{queue:0,sources:0},'branch specific routes do not gain the main store subway');
 const milestones=await page.evaluate(()=>{S.meta.site='main';S.meta.collections.buildings={};S.door=12;recordBuildingCollection();S.meta.collections.blades={};S.blade=9;recordBladeCollection();return {buildings:Object.keys(S.meta.collections.buildings).length,blades:Object.keys(S.meta.collections.blades).length}});
 assert.deepEqual(milestones,{buildings:7,blades:5},'a saved advanced run records earlier building and blade milestones');assert.deepEqual(errors,[]);await browser.close();console.log('PASS: subway station milestone, stair arrivals, two platforms, visitor walking and full milestone collection');
})().catch(e=>{console.error(e);process.exit(1)});
