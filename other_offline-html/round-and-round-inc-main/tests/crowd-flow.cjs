const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});
 await page.goto(process.env.GAME_URL||'http://localhost:8765');

 const routes=await page.evaluate(()=>{
  S.meta.site='main';S.meta.branch=1;S.meta.perks={};S.meta.contracts={};S.group=0;S.door=0;S.gulpTime=0;
  settings.crowdLimit=50000;queue=12;people=[];arrivalSources=[];specialQueue=[];crowdQueueOffset=0;spawnCredit=1;time=0;
  const metrics=crowdMainQueueMetrics(),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const entrance=crowdMainQueuePoint(0,-1,.37,.68),frontStart=crowdMainQueuePoint(metrics.handoffProgress,-1,.37,.68),frontEnd=crowdMainQueuePoint(1,1,.37,.68),expectedFront=crowdVisitorPoint(ENTRY,ENTRY,CROWD_HANDOFF_LOCAL_PROGRESS,-1,.37,.68,CROWD_MAIN_PATH_LENGTH);
  const rearStart=crowdRearPathPoint(0,-1,.2,.3),rearMiddle=crowdRearPathPoint(.5,-1,.2,.3),rearEnd=crowdRearPathPoint(1,1,.7,.7);
  draw();const previewCount=foregroundQueueCount,frontGeo=geo();
  let routeCalls=[],originalCpu=drawCrowdFlow,originalGpu=drawGpuCrowdFlow;
  drawCrowdFlow=(...args)=>routeCalls.push(args);drawGpuCrowdFlow=(...args)=>routeCalls.push(args);
  queue=1000;drawWaitingCrowd(frontGeo.x,frontGeo.y,frontGeo.r);
  const queueFlows=routeCalls.map(args=>({count:args[4],offset:args[6],length:args[7],ordered:args[9],background:args[10],orderedOffset:args[11]}));
  const spacing=crowdMainSpacing(),firstProgress=crowdFlowProgress(crowdQueueOffset,false,time,true,spacing,crowdQueueOffset),previewLastProgress=crowdFlowProgress(foregroundQueueOffset+foregroundQueueCount-1,false,time,true,spacing,foregroundQueueOffset),tailFirstProgress=crowdFlowProgress(queueFlows.find(flow=>flow.ordered)?.offset,false,time,true,spacing,foregroundQueueOffset);
  queue=0;routeCalls=[];drawWaitingCrowd(frontGeo.x,frontGeo.y,frontGeo.r);const zeroQueueFlows=routeCalls.length;
  drawCrowdFlow=originalCpu;drawGpuCrowdFlow=originalGpu;
  const paths=[.035,.12,.25,.5,.75,.91].map(flow=>{const epsilon=1e-5,a=crowdMainQueuePoint(flow-epsilon,0,0,.5),b=crowdMainQueuePoint(flow+epsilon,0,0,.5);return dist(a,b)/(2*epsilon)*CROWD_STREAM_RATE/metrics.totalLength});
  const frameLimitCrowd=(()=>{queue=50000;spawnCredit=0;return crowdMainSpacing()})();
  return {metrics,entrance,frontStart,frontEnd,expectedFront,rearStart,rearMiddle,rearEnd,previewCount,queueFlows,firstProgress,previewLastProgress,tailFirstProgress,zeroQueueFlows,paths,frameLimitCrowd,dist};
 });
 const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 assert.equal(routes.previewCount,12,'the first twelve queue identities remain full-detail foreground visitors');
 assert(d(routes.frontStart,routes.expectedFront)<1e-10,'the queue starts on the same foreground path as the physical visitor');
 assert(routes.frontStart.y>0&&routes.frontEnd.y>routes.frontStart.y,'the entrance line stays in front of the door and extends outward');
 assert(routes.rearStart.x<-3.4&&routes.rearEnd.x>3.4&&routes.rearMiddle.y<0,'the background walkers stay on the far-side walkway');
 assert(routes.frontStart.y-routes.rearMiddle.y>1.5,'front and rear routes keep clear depth separation');
 assert.equal(routes.queueFlows.length,2,'the main scene renders a foreground entrance queue plus a separate rear walkway stream');
 const foreground=routes.queueFlows.find(flow=>flow.ordered),background=routes.queueFlows.find(flow=>flow.background);
 assert(foreground&&background,'both depth layers receive their own movement route');
 assert.deepEqual(foreground,{count:988,offset:12,length:3.55,ordered:true,background:false,orderedOffset:0},'the aggregate entrance line continues after the twelve visible queue identities');
 assert.equal(background.length,7.1,'background walkers use the dedicated rear walkway');
 assert.equal(background.ordered,false,'rear walkers do not inherit the entrance queue order');
 assert(background.count>0&&background.count<=300,'rear walkway population remains bounded by the queue and visible crowd budget');
 assert(routes.tailFirstProgress>routes.previewLastProgress,'the foreground aggregate tail continues after the handoff preview');
 assert(routes.firstProgress>=routes.metrics.handoffProgress&&routes.firstProgress<.13,'the first guest preview begins close to the entrance');
 assert.equal(routes.zeroQueueFlows,0,'an empty queue does not leave stray crowds on either route');
 assert(routes.paths.every(speed=>Math.abs(speed-.52)<.08),'foreground walkers keep a steady pace from the outer line to the rotor');
 assert(routes.frameLimitCrowd<.001,'large queues pack tightly into the entrance line');

 const physics=await page.evaluate(()=>{
  S.meta.site='main';S.meta.perks={};S.door=0;S.group=0;S.gulpTime=0;queue=1000;spawnCredit=1;people=[];crowdQueueOffset=0;time=0;
  spawnVisitor();const first=people[0],expected=crowdMainQueuePoint(first.pathProgress,first.flowLane,first.phase,first.flowSpread,CROWD_MAIN_PATH_LENGTH),startError=Math.hypot(first.x-expected.x,first.y-expected.y),identity=crowdPerson(first.crowdHandoffId),sameIdentity=identity.phase===first.phase&&identity.v===first.flowSpread;
  queue=0;spawnCredit=0;let angle=INITIAL_DOOR_ANGLE;
  for(let i=0;i<600&&first.state==='approach';i++){simulateCrowd(.016,angle,.8);angle+=.8*.016}
  for(let i=0;i<480&&first.state==='inside'&&!Number.isInteger(first.doorBlade);i++){simulateCrowd(.016,angle,.8);angle+=.8*.016}
  return {startError,sameIdentity,linked:Number.isInteger(first.crowdHandoffId),state:first.state,collisions:first.collisions,attached:Number.isInteger(first.doorBlade)};
 });
 assert(physics.startError<1e-10&&physics.sameIdentity,'the front queue handoff keeps its guest identity and position');
 assert.equal(physics.state,'inside','a front-line guest reaches the revolving door');
 assert(physics.collisions>0&&physics.attached,'the rotor catches and carries a visitor from the front line');
 assert.equal(physics.linked,false,'the visitor leaves the front queue route when the door takes over');
 assert.deepEqual(errors,[]);
 await browser.close();
 console.log('PASS: foreground queue enters the rotor while rear pedestrians stay on the back walkway');
})().catch(error=>{console.error(error);process.exit(1)});
