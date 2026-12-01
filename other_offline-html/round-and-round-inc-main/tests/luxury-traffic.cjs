const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});await page.goto(process.env.GAME_URL||'http://localhost:8765');await page.evaluate(()=>localStorage.clear());await page.reload();
 const stop=await page.evaluate(()=>{
  paused=true;S.meta.site='luxury';queue=0;arrivalSources=[];
  vehicles=[{type:'bus',t:2.9,passengers:10,unloaded:false},{type:'train',t:2.9,passengers:10,unloaded:false}];
  advanceVehicles(.2);let first=vehicles[0],second=vehicles[1],a=vehiclePosition(first),b=vehiclePosition(second);
  let activeStops=vehicles.filter(v=>v.t>=3&&v.t<5&&!v.waiting).length;
  let stagedGap=Math.hypot(a.x-b.x,a.y-b.y);
  advanceVehicles(1.95);
  return {activeStops,stagedGap,firstUnloaded:first.unloaded,secondUnloaded:second.unloaded,queue};
 });
 assert.equal(stop.activeStops,1,'only one vehicle can occupy the luxury kerb');assert(stop.stagedGap>=40,'following vehicle queues behind the stopped vehicle');assert(stop.firstUnloaded&&stop.secondUnloaded,'queued vehicle unloads after the kerb clears');assert.equal(stop.queue,20);
 const contact=await page.evaluate(()=>{
  let g=geo(),normal=Math.hypot(1,.43),nx=-.43/normal,ny=1/normal;
  S.meta.site='luxury';vehicles=[{type:'bus',t:4,passengers:0,unloaded:true}];let v=vehiclePosition(vehicles[0]);
  people=[{state:'approach',x:(v.x+nx*5-g.x)/g.r,y:(v.y+ny*5-g.y)/(g.r*GROUND_Y_SCALE),weight:1,bodyRadius:PERSON_RADIUS,collisions:0}];
  let before={x:people[0].x,y:people[0].y};advanceVehicles(.01);return {before,after:{x:people[0].x,y:people[0].y},collisions:people[0].collisions};
 });
 assert(contact.collisions>0,'luxury-store vehicles have a body that contacts pedestrians');assert(Math.hypot(contact.before.x-contact.after.x,contact.before.y-contact.after.y)>.01,'car pushes the pedestrian clear of its path');
 const otherSite=await page.evaluate(()=>{S.meta.site='seaside';vehicles=[{type:'bus',t:4,passengers:0,unloaded:true}];let g=geo(),v=vehiclePosition(vehicles[0]),normal=Math.hypot(1,.43),nx=-.43/normal,ny=1/normal;people=[{state:'approach',x:(v.x+nx*5-g.x)/g.r,y:(v.y+ny*5-g.y)/(g.r*GROUND_Y_SCALE),weight:1,bodyRadius:PERSON_RADIUS,collisions:0}];advanceVehicles(.01);return people[0].collisions});
 assert.equal(otherSite,0,'traffic bodies are specific to the luxury branch');
 const vip=await page.evaluate(()=>{
  S.meta.site='luxury';S.meta.perks={};S.total=0;S.money=0;S.fee=0;S.rebirth=0;S.ended=false;queue=0;specialQueue=[];arrivalSources=[];people=[];speed=8;
  vehicles=[{type:'plane',t:2.9,passengers:3,unloaded:false}];advanceVehicles(.2);let waiting={held:vehicles[0].vipWaiting,queue};advanceVehicles(2);let stillWaiting=vehicles[0].vipWaiting;
  speed=0;advanceVehicles(.1);let unloaded={queue,marked:vehicles[0].unloaded,specials:specialQueue.length};spawnVisitor();let visitor={special:people[0]?.special,source:people[0]?.source};awardAdmission(1,people[0]);
  queue=0;specialQueue=[];arrivalSources=[];speed=8;vehicles=[{type:'plane',t:2.9,passengers:3,unloaded:false}];advanceVehicles(.2);advanceVehicles(8);return {waiting,stillWaiting,unloaded,visitor,vipFare:S.money,left:vehicles.length,queue};
 });
 assert(vip.waiting.held&&vip.stillWaiting,'VIP motorcade waits while the door spins too fast');assert.equal(vip.waiting.queue,0);assert.deepEqual(vip.unloaded,{queue:3,marked:true,specials:3},'VIPs leave the car when the door slows');assert.deepEqual(vip.visitor,{special:'vip',source:'vip'});assert(Math.abs(vip.vipFare-8.1)<1e-10,'VIP admission includes the store premium and an extra tip on the $3 opening fare');assert.equal(vip.queue,0,'motorcade leaves without unloading if the door stays fast');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: luxury kerb queue, vehicle collisions, VIP motorcade timing and tips');
})().catch(e=>{console.error(e);process.exit(1)});
