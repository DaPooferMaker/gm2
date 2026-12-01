const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});await page.goto(process.env.GAME_URL||'http://localhost:8765');
 const result=await page.evaluate(()=>{
  paused=true;queue=0;people=[];specialQueue=[];arrivalSources=[];vehicles=[{type:'bus',t:0,passengers:25,unloaded:false}];
  advanceVehicles(2.9);let before=queue,location=vehiclePosition({...vehicles[0],t:3});advanceVehicles(.2);
  let arrived=queue,source={...arrivalSources[0]},unloaded=vehicles[0].unloaded;
  let random=Math.random;Math.random=()=>.5;spawnVisitor();Math.random=random;let person={...people[0]},remaining=arrivalSources[0].remaining;
  let afterSpawn=queue;advanceVehicles(1);let second=queue;
  queue=1e10-5;arrivalSources=[];vehicles=[{type:'train',t:2.9,passengers:200,unloaded:false}];advanceVehicles(.2);let capped=queue,capSource=arrivalSources[0].remaining;
  S.meta.site='main';S.meta.perks.combo=0;S.fee=0;S.rebirth=0;S.meta.perks.fees=0;S.money=0;S.total=0;S.ended=false;festivalTime=0;
  fling=0;flingTimer=0;S.bestCombo=0;S.flungTotal=0;startFlying({x:.5,y:0,weight:500},10);awardAdmission(1);let bonus=comboBonus(),income=S.money,best=S.bestCombo;renderUI();let comboText=$('#combo').textContent;
  flingTimer=0;S.money=0;awardAdmission(1);let expired=comboBonus(),normal=S.money;
  S.meta.site='airport';flingTimer=2;let airport=comboBonus();S.meta.site='main';S.meta.perks.combo=2;let improved=comboBonus();
  return {before,arrived,source,location,unloaded,person,remaining,afterSpawn,second,capped,capSource,bonus,income,best,comboText,expired,normal,airport,improved};
 });
 assert.equal(result.before,0,'passengers do not appear before vehicle arrives');assert.equal(result.arrived,25);assert(result.unloaded);
 assert.equal(result.person.source,'bus');assert(Math.abs(result.person.x-result.source.x)<1e-9);assert(Math.abs(result.person.y-result.source.y)<1e-9);
 assert.equal(result.remaining,24);assert.equal(result.afterSpawn,24);assert.equal(result.second,24,'vehicle unloads only once');
 assert.equal(result.capped,1e10);assert.equal(result.capSource,5,'only capacity actually added becomes a source');
 assert.equal(result.best,500);assert.equal(result.bonus,.5);assert.equal(result.income,4.5,'combo applies to the $3 admission fare');assert.match(result.comboText,/\+50%/);
 assert.equal(result.expired,0);assert.equal(result.normal,3);assert.equal(result.airport,.75);assert.equal(result.improved,.7);
 const sites=await page.evaluate(()=>['main','seaside','airport'].map(site=>{S.meta.site=site;vehicles=[{type:'bus',t:4,passengers:25,unloaded:true}];draw();return {label:routeLabel('bus'),image:canvas.toDataURL()}}));
 assert.deepEqual(sites.map(x=>x.label),['公交车','水上出租','战斗机']);assert.notEqual(sites[0].image,sites[1].image);assert.notEqual(sites[1].image,sites[2].image);
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: vehicle stop and one-time unloading, passenger origin, queue cap and combo rewards');
})().catch(e=>{console.error(e);process.exit(1)});
