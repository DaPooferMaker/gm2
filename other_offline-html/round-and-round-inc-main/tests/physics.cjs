const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.GAME_URL||'http://localhost:8765');
 let result=await page.evaluate(()=>{
  paused=true;queue=0;S.total=0;S.blade=0;
  const visitor=(x=.5,y=.15)=>({state:'inside',x,y,weight:1,phase:0,turn:0,collisions:0});
  people=[visitor(.5,.35)];let before={x:people[0].x,y:people[0].y};simulateCrowd(.5,0,0);
  let stopped={...people[0]},noPayment=S.total;
  people=[visitor(.5,.06)];let carryBefore={x:people[0].x,y:people[0].y};simulateCrowd(.016,0,2);simulateCrowd(.1,.032,2);let pushed={...people[0]};
  let levels=[0,1,3,6,9],profiles=levels.map(level=>bladePoints(level)),bladeNames=levels.map(level=>bladeShapeName(level));let initialShape=profiles[0],initialBladeThickness=bladeHalfWidth(1),initialSegment=bladeSegments(initialShape)[5],horizontalBladeWidth=bladeWidthFactor(0),verticalBladeWidth=bladeWidthFactor(Math.PI/2),horizontalBladeCollider=bladeCollisionRadius(initialSegment,0),verticalBladeCollider=bladeCollisionRadius(initialSegment,Math.PI/2);S.blade=6;let curvedShape=profiles[3],bladeVolume=bladeHalfWidth(1);S.blade=9;let turbineVolume=bladeHalfWidth(1);
  // Force a collision with the fast leaf and verify a flung person comes back,
  // without being counted as admitted.
  S.blade=0;people=[visitor()];queue=0;let random=Math.random;Math.random=()=>0;
  simulateCrowd(.1,0,12);let flying=people[0]?.state;Math.random=random;
  for(let i=0;i<17;i++)simulateCrowd(.1,0,0);
  let returned=queue+people.filter(p=>p.state!=='flying').reduce((n,p)=>n+p.weight,0), flingTotal=S.total;
  people=[{state:'inside',x:.511,y:-.886,weight:2,phase:0,turn:2,collisions:0}];queue=0;S.money=0;fling=0;flingTimer=0;simulateCrowd(.02,0,2);let exitState=people[0].state,payoutTotal=S.total,payoutMoney=S.money;
  // A normal entrant is blocked by a moving leaf, then attaches and rides it.
  queue=0;S.blade=0;angle=0;let entryAngle=Math.atan2(ENTRY.y,ENTRY.x);people=[{state:'approach',x:ENTRY.x*1.05,y:ENTRY.y*1.05,weight:1,lane:0,entrySide:0,phase:0,turn:0,collisions:0,special:'',species:'',bodyRadius:PERSON_RADIUS}];
  let caughtAtEntry=false,firstCarry=null,carryDistance=0,a=entryAngle;
  for(let i=0;i<600&&people.length;i++){
   let previousState=people[0]?.state;simulateCrowd(.016,a,.8);a+=.8*.016;let p=people[0];if(!p)break;
   if(previousState==='approach'&&p.state==='inside'&&Number.isInteger(p.doorBlade)&&p.collisions>0)caughtAtEntry=true;
   if(Number.isInteger(p.doorBlade)){if(!firstCarry)firstCarry={x:p.x,y:p.y};else carryDistance=Math.max(carryDistance,Math.hypot(p.x-firstCarry.x,p.y-firstCarry.y))}
  }
  let standingWalk=guestWalkPhase({state:'inside',phase:0}),leavingWalk=guestWalkPhase({state:'inside',exitReady:true,phase:0}),walkingScale=guestScale({state:'approach'},100),carriedScale=guestScale({state:'inside',doorBlade:0},100),frontScale=guestScale({state:'approach',y:1},100),rearScale=guestScale({state:'approach',y:-1},100);
  return {before,stopped,pushed,carryBefore,noPayment,profiles,bladeNames,initialShape,initialBladeThickness,horizontalBladeWidth,verticalBladeWidth,horizontalBladeCollider,verticalBladeCollider,curvedShape,bladeVolume,turbineVolume,flying,returned,flingTotal,exitState,total:payoutTotal,money:payoutMoney,caughtAtEntry,firstCarry,carryDistance,standingWalk,leavingWalk,walkingScale,carriedScale,frontScale,rearScale,cameraZoom:settings.zoom,personRadius:PERSON_RADIUS};
 });
 assert.equal(result.stopped.x,result.before.x,'stationary leaf does not pull visitors through');assert.equal(result.stopped.y,result.before.y);assert.equal(result.noPayment,0);
 assert(result.pushed.collisions>0,'rotating leaf collides with visitor');assert(result.pushed.doorBlade===0,'visitor remains attached to the leaf after contact');assert(result.pushed.y>result.carryBefore.y+.02,'sweeping leaf carries visitor along');
 assert(Math.atan2(result.pushed.y,result.pushed.x)-Math.atan2(result.carryBefore.y,result.carryBefore.x)>.15,'visitor is carried around the door with its rotation');
 const stopAndCarry=await page.evaluate(()=>{
  queue=0;S.blade=0;let a=Math.atan2(ENTRY.y,ENTRY.x);people=[{state:'approach',x:ENTRY.x*1.05,y:ENTRY.y*1.05,weight:1,lane:0,entrySide:0,phase:0,turn:0,collisions:0,special:'',species:'',bodyRadius:PERSON_RADIUS}];
  for(let i=0;i<120&&people[0]?.state==='approach';i++)simulateCrowd(.016,a,0);
  let held=people[0],stopped={state:held?.state,collisions:held?.collisions,walking:guestWalkPhase(held||{}),attached:Number.isInteger(held?.doorBlade),x:held?.x,y:held?.y},before={x:held?.x,y:held?.y},carried=false;
  for(let i=0;i<36&&people[0];i++){simulateCrowd(.016,a,.8);a+=.8*.016;if(Number.isInteger(people[0].doorBlade))carried=true}
  let rider=people[0];return {stopped,carried,distance:rider&&before?Math.hypot(rider.x-before.x,rider.y-before.y):0,attached:Number.isInteger(rider?.doorBlade)}
 });
 assert.equal(stopAndCarry.stopped.state,'inside','a visitor stops walking when a stationary panel blocks the entrance');assert(stopAndCarry.stopped.collisions>0&&!stopAndCarry.stopped.attached,'the stationary panel blocks the visitor without pretending to carry them');assert.equal(stopAndCarry.stopped.walking,0,'a visitor blocked by the panel no longer walks in place');assert(stopAndCarry.carried&&stopAndCarry.attached&&stopAndCarry.distance>.05,'when the rotor starts, it takes the blocked visitor and carries them around');
 const phaseCatch=await page.evaluate(()=>{let samples=[];S.blade=0;for(let i=0;i<8;i++){let lane=i%2?-.14:.14,angle0=i*Math.PI/4;queue=0;people=[{state:'approach',x:ENTRY.x*1.55+ENTRY.y*lane,y:ENTRY.y*1.55-ENTRY.x*lane,weight:1,lane,entrySide:0,phase:0,turn:0,collisions:0,special:'',species:'',bodyRadius:PERSON_RADIUS}];let caught=false,first=null,carryDistance=0,carryFrames=0;for(let frame=0;frame<800;frame++){simulateCrowd(.016,angle0,.8);angle0+=.8*.016;let p=people[0];if(!p)break;if(Number.isInteger(p.doorBlade)){caught=true;if(!first)first={x:p.x,y:p.y};else carryDistance=Math.max(carryDistance,Math.hypot(p.x-first.x,p.y-first.y));if(++carryFrames>=12)break}}samples.push({caught,carryDistance})}return samples});
 assert(phaseCatch.every(sample=>sample.caught&&sample.carryDistance>.05),'walking visitors collide and ride the door across eight rotor phases and both entry lanes');
 const bladeSweepAudit=await page.evaluate(()=>{let misses=[],tested=0;for(let level of [0,1,3,6,9]){S.blade=level;let profile=bladePoints(),bounds=bladeProfileBounds(profile),shape=bladeSegments(profile),count=doorBladeCount();for(let phase of [0,.31,1.57,2.83,4.71])for(let blade=0;blade<count;blade++)for(let index of [1,3,6,9,12]){let point=profile[index],a=phase+blade*Math.PI*2/count,x=point.x*Math.cos(a)-point.y*Math.sin(a),y=point.x*Math.sin(a)+point.y*Math.cos(a),body={x,y,bodyRadius:PERSON_RADIUS};tested++;if(!blockApproachOnBlade(body,x,y,phase,phase,shape,count,bounds))misses.push({level,phase,blade,index})}}S.blade=0;return {tested,misses:misses.slice(0,8),missCount:misses.length}});
 assert.equal(bladeSweepAudit.missCount,0,`blade candidate pruning preserves contact across every blade profile and rotor phase: ${JSON.stringify(bladeSweepAudit)}`);
 assert.equal(await page.evaluate(()=>doorBladeCount()),4,'the opening door has four straight physical leaves');
 const riderVisibility=await page.evaluate(()=>{
  paused=true;S.blade=0;angle=0;people=[];draw();
  const {x,y,r}=geo(),px=x+.52*r,py=y+.02*r*GROUND_Y_SCALE,box={x:Math.floor(px-11),y:Math.floor(py-24),w:23,h:34},ctx=actorCanvas.getContext('2d');
  const before=ctx.getImageData(box.x,box.y,box.w,box.h).data;
  people=[{state:'inside',x:.52,y:.02,weight:1,phase:0,turn:0,collisions:1,special:'',species:'',bodyRadius:PERSON_RADIUS,doorBlade:0,doorLocalX:.52,doorLocalY:.02}];draw();
  const after=ctx.getImageData(box.x,box.y,box.w,box.h).data;let changed=0;
  for(let i=0;i<after.length;i+=4)if(Math.abs(after[i]-before[i])+Math.abs(after[i+1]-before[i+1])+Math.abs(after[i+2]-before[i+2])>60)changed++;
  return changed;
 });
 assert(riderVisibility>50,'an attached passenger is visibly rendered in the door scene');
 assert.deepEqual(result.bladeNames,['直叶','铲斗叶','叶轮叶','螺旋叶','涡轮叶']);
 assert(result.initialShape.every(p=>Math.abs(p.y)<1e-12),'the opening door starts with straight leaves');
 assert(result.initialBladeThickness>=.055&&result.initialBladeThickness<=.065,'the opening straight leaves keep the broad profile measured from the official trailer');
 assert.equal(result.horizontalBladeWidth,2,'the opening horizontal panel presents its broad face to the reference camera');assert(Math.abs(result.verticalBladeWidth-.35)<1e-10,'the opening vertical panel is foreshortened to its narrow edge in the reference frame');assert(result.horizontalBladeCollider>result.verticalBladeCollider,'the opening panel collision width follows its orientation-dependent rendered edge');
 for(let i=0;i<result.profiles.length-1;i++)assert.notDeepEqual(result.profiles[i],result.profiles[i+1],`blade profiles ${i} and ${i+1} have different physical geometry`);
 assert(result.curvedShape.some(p=>p.y>0),'upgraded blade has a curved collision shape');
 assert(result.bladeVolume>.06&&result.bladeVolume<.08&&result.turbineVolume>.06&&result.turbineVolume<.08,'the high-stage spiral and turbine blades keep the thin profile shown in the official screenshots');
 assert(result.caughtAtEntry,'a visitor hit while approaching is immediately attached to the moving blade');assert(result.firstCarry,'a normally walking visitor attaches to a leaf when hit');assert(result.carryDistance>.2,'an attached visitor is physically carried around with the leaf');assert(result.carriedScale>result.walkingScale,'carried passengers are visually distinct while riding the door');assert(result.walkingScale>=1.05*result.cameraZoom&&result.walkingScale<=1.25*result.cameraZoom&&result.carriedScale<=1.45*result.cameraZoom,'normal guests stay near the 25–30px-to-560px person-to-rotor ratio in official gameplay screenshots');assert.equal(result.personRadius,.03,'the collision body is calibrated to the compact person silhouette at the door');assert(result.frontScale>result.rearScale,'visitors scale slightly with foreground depth');assert.equal(result.standingWalk,0,'passengers stop walking while the door carries them');assert(result.leavingWalk>0,'visitors resume walking after reaching the exit');
 assert.equal(result.flying,'flying');assert.equal(result.returned,1,'flung visitor returns to queue');assert.equal(result.flingTotal,0,'flung visitor does not earn admission income');assert.equal(result.exitState,'exit');assert.equal(result.total,2,'income waits until visitor exits');assert.equal(result.money,6,'two visitors pay the $3 reference opening fare each');
 const departed=await page.evaluate(()=>{S.meta.site='main';queue=0;spawnCredit=0;people=[{state:'exit',x:EXIT.x,y:EXIT.y,exitProgress:.99,exitLane:1,exitSpread:.5,flowLane:1,phase:0}];simulateCrowd(1,0,0);return people.length});assert.equal(departed,0,'completed pedestrians are removed after they leave the visible path');
 const offscreenFlow=await page.evaluate(()=>{
  S.meta.site='main';queue=0;spawnCredit=0;S.blade=0;
  const progress=2.4,length=CROWD_MAIN_PATH_LENGTH,point=crowdVisitorPoint(ENTRY,ENTRY,progress,1,.2,.5,length),visitor={state:'approach',x:point.x,y:point.y,weight:1,lane:1,flowLane:1,flowSpread:.5,pathDirection:ENTRY,pathLength:length,pathProgress:progress,source:'walk',phase:.2,turn:0,collisions:0,bodyRadius:PERSON_RADIUS};
  people=[visitor];let initial={x:visitor.x,y:visitor.y};simulateCrowd(.016,0,0);let slept={progress:visitor.pathProgress,x:visitor.x,y:visitor.y,elapsed:visitor.offscreenElapsed,startX:initial.x,startY:initial.y};simulateCrowd(.104,0,0);let caughtUp={progress:visitor.pathProgress,x:visitor.x,y:visitor.y,elapsed:visitor.offscreenElapsed};
  let near={state:'approach',x:ENTRY.x*1.1,y:ENTRY.y*1.1,weight:1,lane:0,flowLane:1,flowSpread:.5,pathDirection:ENTRY,pathLength:length,pathProgress:.1,source:'walk',phase:0,turn:0,collisions:0,bodyRadius:PERSON_RADIUS};people=[near];simulateCrowd(.016,0,0);
  let expected=progress-1.5*.12/length,expectedPoint=crowdVisitorPoint(ENTRY,ENTRY,expected,1,.2,.5,length);
  return {slept,caughtUp,expected,expectedPoint,nearProgress:near.pathProgress,nearSleep:near.offscreenElapsed||0};
 });
 assert.deepEqual([offscreenFlow.slept.progress,offscreenFlow.slept.x,offscreenFlow.slept.y],[2.4,offscreenFlow.slept.startX,offscreenFlow.slept.startY],'far queue walkers keep their offscreen position until the catch-up step');assert(offscreenFlow.slept.elapsed>0,'offscreen queue walkers accumulate elapsed movement while outside the viewport');assert(Math.abs(offscreenFlow.caughtUp.progress-offscreenFlow.expected)<1e-10&&Math.abs(offscreenFlow.caughtUp.x-offscreenFlow.expectedPoint.x)<1e-10&&Math.abs(offscreenFlow.caughtUp.y-offscreenFlow.expectedPoint.y)<1e-10&&offscreenFlow.caughtUp.elapsed===0,'offscreen movement catches up by the exact elapsed walking distance and route position');assert(offscreenFlow.nearProgress<.1&&offscreenFlow.nearSleep===0,'near-door visitors continue walking and colliding every frame');
 const highCrowd=await page.evaluate(()=>{
  settings.crowdLimit=50000;S.blade=0;queue=0;spawnCredit=0;specialQueue=[];
  people=Array.from({length:PHYSICAL_CROWD_CAP},(_,i)=>{
   if(i<100){let a=i*2.399963,r=.15+.75*Math.sqrt((i+1)/100);return {state:'inside',x:r*Math.cos(a),y:r*Math.sin(a),weight:1,phase:0,turn:0,collisions:0,bodyRadius:PERSON_RADIUS,jump:0,special:''}}
   let j=i-100,col=j%70,row=Math.floor(j/70);return {state:'approach',x:ENTRY.x*2.6+ENTRY.y*(col-35)*.14,y:ENTRY.y*2.6-ENTRY.x*(col-35)*.14-row*.14,weight:1,lane:0,entrySide:0,phase:0,turn:0,collisions:0,bodyRadius:PERSON_RADIUS,jump:0,special:''}
  });
  simulateCrowd(1/60,0,4);
  return {count:people.length,carried:people.filter(p=>Number.isInteger(p.doorBlade)).length,finite:people.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))}
 });
 assert.equal(highCrowd.count,50000,'the 50000-person collision cap enters the physical simulation');assert(highCrowd.carried>0,'visitors in a 50000-person crowd still collide with and ride a moving blade');assert(highCrowd.finite,'high-crowd physics keeps all visitor positions finite');
 const denseCrowd=await page.evaluate(()=>{
  let n=12000;S.meta.site='main';S.blade=0;queue=0;spawnCredit=0;people=Array.from({length:n},(_,i)=>{let progress=.12+(i%1000)/1000*.2,lane=i%2?1:-1,member=crowdPerson(i),p=crowdMainQueuePoint(progress,lane,member.phase,member.v);return {state:'approach',x:p.x,y:p.y,weight:1,lane,flowLane:lane,flowSpread:member.v,pathDirection:ENTRY,pathLength:CROWD_MAIN_PATH_LENGTH,pathProgress:progress,source:'walk',crowdHandoffId:i,phase:member.phase,turn:0,collisions:0,special:'',species:'',bodyRadius:PERSON_RADIUS}});
  simulateCrowd(1/60,0,4);let maxBucket=0,sampledBuckets=0,rotatedCursors=0;for(let key=0;key<VISITOR_CONTACT_GRID_CELLS;key++)if(visitorContactStamp[key]===visitorContactFrame){let size=visitorContactCount[key];maxBucket=Math.max(maxBucket,size);if(size>visitorContactSampleLimit(n)){sampledBuckets++;if(visitorContactCursor[key]>=0)rotatedCursors++}}
  return {count:people.length,limit:visitorContactSampleLimit(n),maxBucket,sampledBuckets,rotatedCursors,finite:people.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))}
 });assert.equal(denseCrowd.limit,4,'large crowds reduce neighbour checks only in overfull cells');assert(denseCrowd.maxBucket>denseCrowd.limit&&denseCrowd.sampledBuckets>0&&denseCrowd.rotatedCursors>0,'dense visitor cells rotate through their neighbours instead of checking every pair');assert.equal(denseCrowd.count,12000);assert(denseCrowd.finite,'dense crowd sampling preserves stable visitor positions');
 const capAudit=await page.evaluate(()=>{settings.crowdLimit=1000000;queue=1000000;people=Array.from({length:PHYSICAL_CROWD_CAP},()=>({state:'approach'}));return {count:people.length,spawned:spawnVisitor()}});assert.deepEqual(capAudit,{count:50000,spawned:false},'visitor spawning respects the new 50000-person physics cap');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: entrance blocking, 50,000-person collision simulation, passenger carry, blade profiles and fling return');
})().catch(e=>{console.error(e);process.exit(1)});
