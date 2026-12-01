const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});await page.goto(process.env.GAME_URL||'http://localhost:8765');await page.evaluate(()=>localStorage.clear());await page.reload();
 const routes=await page.evaluate(()=>{
  S.meta.site='seaside';queue=12;people=[];arrivalSources=[];specialQueue=[];Math.random=()=>.25;spawnVisitor();let seaRight=people.pop();Math.random=()=>.75;spawnVisitor();let seaLeft=people.pop();
  S.meta.site='airport';queue=12;people=[];Math.random=()=>.2;spawnVisitor();let walker=people.pop();queue=12;Math.random=()=>.8;spawnVisitor();let heli=people.pop();Math.random=()=>.5;
  return {seaRight:seaRight.entrySide,seaLeft:seaLeft.entrySide,walker:{source:walker.source,side:walker.entrySide,deadline:walker.deadline,suitcase:walker.suitcase},heli:{source:heli.source,side:heli.entrySide,deadline:heli.deadline,suitcase:heli.suitcase}};
 });
 assert.equal(routes.seaRight,1);assert.equal(routes.seaLeft,-1,'seaside walk-ins enter from both directions');assert.equal(routes.walker.source,'walk');assert.equal(routes.walker.deadline,45);assert(routes.walker.suitcase);assert.equal(routes.heli.source,'helicopter','half of airport guests take the helicopter arrival path');assert.equal(routes.heli.deadline,45);assert(routes.heli.suitcase);
 const routeMatrix=await page.evaluate(()=>['seaside','luxury','airport'].map(site=>{S.meta.site=site;return ['bus','train','plane'].map(routeLabel)}));
 assert.deepEqual(routeMatrix,[['水上出租','登陆船','游轮'],['轿车','豪华大巴','贵宾车队'],['战斗机','客机','大型客机']],'each branch exposes its three site-specific vehicle routes');
 const wind=await page.evaluate(()=>{S.auto=20;S.meta.perks={};S.meta.contracts={};repairTime=0;S.meta.site='main';time=0;let regular=effectiveRotation(automaticTargetSpeed());S.meta.site='seaside';time=Math.PI*7.5;let tailwind=effectiveRotation(automaticTargetSpeed()),manualTailwind=effectiveRotation(10);time=Math.PI*22.5;let headwind=effectiveRotation(automaticTargetSpeed()),manualHeadwind=effectiveRotation(10);return {regular,tailwind,headwind,manualTailwind,manualHeadwind}});
 assert.equal(wind.regular,10,'the normal automatic drive keeps its regular top speed');assert.equal(wind.tailwind,12.5,'seaside tailwind pushes an automatic door past its regular top speed');assert.equal(wind.headwind,7.5,'seaside headwind slows the automatic drive a little');assert.equal(wind.manualTailwind,12.5,'wind also affects manually cranked rotation');assert.equal(wind.manualHeadwind,7.5,'wind affects held rotation and mouse-drawn input');
 const menu=await page.evaluate(()=>{S.meta.site='luxury';S.money=1e9;renderRoutes();return [...document.querySelectorAll('[data-route]')].map(b=>({id:b.dataset.route,text:b.innerText,icon:b.querySelector('.route-icon')?.textContent}))});
 assert.deepEqual(menu.map(r=>r.id),['promotion','bus','train','plane'],'route menu has walk-ins plus three transport routes, without the unsupported subway');assert.match(menu[3].text,/贵宾车队/);assert.match(menu[3].text,/等旋转门降速/);assert.equal(menu[3].icon,'♛','vehicle routes use the branch-specific icon');
 const fare=await page.evaluate(()=>{S.meta.site='airport';S.meta.perks={};S.total=0;S.money=0;S.fee=0;S.rebirth=0;manualCranking=false;festivalTime=0;flingTimer=0;awardAdmission(1,{deadline:1});let onTime=S.money;S.total=0;awardAdmission(1,{deadline:0});return {onTime,late:S.money-onTime}});
 assert.equal(fare.onTime,4.5,'airport passenger meeting the boarding deadline pays 1.5x the $3 base fare');assert.equal(fare.late,3,'expired boarding deadline removes the fare bonus');
 const luggage=await page.evaluate(()=>{flyingSuitcases=[];let p={x:-.5,y:.4,weight:1,suitcase:true,entrySide:1};startFlying(p,10);return {attached:p.suitcase,count:flyingSuitcases.length,entry:guestEntry(p)===ENTRY_RIGHT}});
 assert.equal(luggage.attached,false,'suitcase detaches when its owner is flung');assert.equal(luggage.count,1);assert(luggage.entry,'a flung passenger returns to the correct side');
 await page.evaluate(()=>localStorage.setItem(KEY,JSON.stringify({...S,routeRevision:0,subway:2,train:1,promotion:3})));
 await page.reload();const migrated=await page.evaluate(()=>({bus:S.bus,train:S.train,plane:S.plane,subway:S.subway,revision:S.routeRevision}));assert.deepEqual(migrated,{bus:3,train:3,plane:3,subway:0,revision:1},'legacy route levels are migrated without losing investment');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: seaside dual entrances, airport helicopter arrivals, boarding-fare deadline and flung luggage');
})().catch(e=>{console.error(e);process.exit(1)});
