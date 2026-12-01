const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});await page.goto(process.env.GAME_URL||'http://localhost:8765');await page.evaluate(()=>localStorage.clear());await page.reload();
 const first=await page.evaluate(()=>{S.meta.branch=1;queue=0;specialQueue=[];startEvent('giant');return {queue,specials:specialQueue.length}});assert.deepEqual(first,{queue:0,specials:0},'giants start with the second branch');
 const queued=await page.evaluate(()=>{S.meta.branch=2;startEvent('giant');let q=queue;spawnVisitor();return {q,special:specialQueue.length,visitor:people[0]}});
 assert.equal(queued.q,1);assert.equal(queued.visitor.special,'giant');assert.equal(queued.visitor.bodyRadius,.052);assert.equal(queued.visitor.weight,1);
 const broadphase=await page.evaluate(()=>{let giant={state:'approach',x:.15,y:0,bodyRadius:.15},group={state:'approach',x:.41,y:0,bodyRadius:.12};people=[giant,group];resolveVisitorContacts(0);return Math.hypot(giant.x-group.x,giant.y-group.y)});
 assert(broadphase>=.27,'the fixed-size collision grid searches enough neighbouring cells for a giant and a group body');
 const probability=await page.evaluate(()=>{
  let id=0;while(id<100000){let roll=crowdNoise(id+47000);if(roll>=.008&&roll<.024)break;id++}let out={id,roll:crowdNoise(id+47000)};S.meta.branch=2;queue=10;specialQueue=[];people=[];S.meta.perks={};S.meta.contracts={};crowdQueueOffset=id;spawnVisitor();out.base=people[0].special==='giant';
  queue=10;people=[];specialQueue=[];crowdQueueOffset=id;S.meta.perks={giantInvitation:1};S.meta.contracts={};spawnVisitor();out.invitation=people[0].special==='giant';
  queue=10;people=[];specialQueue=[];crowdQueueOffset=id;S.meta.perks={};S.meta.contracts={giantRegulars:{enabled:true}};spawnVisitor();out.contract=people[0].special==='giant';return out;
 });assert.deepEqual([probability.base,probability.invitation,probability.contract],[false,true,true],'invitation perk and Giant Regulars contract raise the deterministic visitor odds');
 const stompRange=await page.evaluate(()=>{let giant={state:'inside',x:-.2,y:.1,special:'giant',jump:0},near={state:'inside',x:-.2,y:.4,jump:0},far={state:'inside',x:-.2,y:.521,jump:0};people=[giant,near,far];applyGiantStomps([{x:giant.x,y:giant.y,giant}]);return {near:near.jump,far:far.jump}});assert.equal(stompRange.near,.085,'the spatial stomp query reaches people within the giant footstep radius');assert.equal(stompRange.far,0,'the spatial stomp query does not jump people beyond the radius');
 const physics=await page.evaluate(()=>{
  paused=true;queue=0;specialQueue=[];S.blade=0;S.total=0;S.money=0;S.fee=0;S.rebirth=0;S.meta.perks={};S.meta.contracts={};S.meta.site='main';rate=0;manualCranking=false;flingTimer=0;groundShake=0;
  let giant={state:'inside',x:-.2,y:.1,weight:1,phase:0,turn:0,collisions:0,special:'giant',bodyRadius:.15,stepClock:.47,jump:0};let neighbour={state:'inside',x:-.2,y:.4,weight:1,phase:0,turn:0,collisions:0,special:'',bodyRadius:PERSON_RADIUS};people=[giant,neighbour];simulateCrowd(.03,0,.5);let stomp={shake:groundShake,jump:people[1]?.jump||0,giantScale:guestScale(giant,80),personScale:guestScale(neighbour,80),largeDoorScale:guestScale(neighbour,300)};
  let freshGiant=(x,y)=>({...giant,x,y,stepClock:0,collisions:0,turn:0,doorBlade:null,doorLocalX:null,doorLocalY:null,exitReady:false});
  people=[freshGiant(.5,.06)];simulateCrowd(.016,0,2);let contact={collisions:people[0].collisions,x:people[0].x,y:people[0].y,attached:Number.isInteger(people[0].doorBlade)};
  people=[freshGiant(.5,.06)];manualCranking=false;simulateCrowd(.1,0,1);let automaticPace=people[0].turn;
  people=[freshGiant(.5,.06)];manualCranking=true;simulateCrowd(.1,0,1);let handPace=people[0].turn;manualCranking=false;
  S.total=0;S.money=0;rate=120;people=[];festivalTime=0;flingTimer=0;awardAdmission(1,{special:'giant'});let bonus=S.money;
  return {stomp,contact,automaticPace,handPace,bonus};
 });
 assert(physics.stomp.shake>0,'giant footsteps shake the scene');assert(physics.stomp.jump>.05,'nearby guests jump at each footstep');assert(physics.stomp.giantScale>physics.stomp.personScale,'giant keeps its full silhouette scale');assert.equal(physics.stomp.largeDoorScale,physics.stomp.personScale,'regular guest size remains stable as the door grows');assert(physics.stomp.personScale>=.7,'near-door guests remain clearly visible at the default zoom');
 assert(physics.contact.collisions>0&&physics.contact.attached,'giant has a larger collision body and rides the door leaf');assert(physics.automaticPace<.1,'a giant moves through the door at its slower pace');assert(physics.handPace>physics.automaticPace,'hand-turning pushes the giant through faster');assert.equal(physics.bonus,1083,'a giant pays three minutes of the current admission income');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: second-branch giants, stomp reaction, heavy collisions, hand-turn pace, invitations and multi-minute earnings');
})().catch(e=>{console.error(e);process.exit(1)});
