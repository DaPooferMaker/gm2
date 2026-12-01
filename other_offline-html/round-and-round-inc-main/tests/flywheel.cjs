const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.GAME_URL||'http://localhost:8765');await page.evaluate(()=>localStorage.clear());await page.reload();
 // Real touch down/hold/up exercises pointer capture and assisted rotation.
 let g=await page.evaluate(()=>geo()),cdp=await page.context().newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:g.x+g.r*.4,y:g.y}]});await page.waitForTimeout(1200);
 const held=await page.evaluate(()=>({speed,angle,drag}));assert(held.speed>0,'holding the door accelerates it');assert(held.angle>0);assert.notEqual(held.drag,null);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.equal(await page.evaluate(()=>drag),null,'release ends the hold');
 await page.evaluate(()=>{S.money=100;renderUI()});await page.locator('[data-id=gear]').click();assert.equal(await page.evaluate(()=>S.gear),1);await page.evaluate(()=>{S.money=120;renderUI()});await page.locator('[data-id=flywheel]').click();assert.equal(await page.evaluate(()=>S.flywheel),1);await page.evaluate(()=>{S.money=100;renderUI()});await page.locator('[data-id=gear]').click();assert.equal(await page.evaluate(()=>S.gear),2);await page.evaluate(()=>{S.money=100;renderUI()});await page.keyboard.press('4');assert.equal(await page.evaluate(()=>S.auto),1,'shortcut 4 buys automatic drive after the second gear');
 await page.keyboard.down('Space');await page.waitForTimeout(800);await page.keyboard.up('Space');
 const stored=await page.evaluate(()=>S.flywheelStored);assert(stored>0,'manual effort stores energy');
 await page.evaluate(()=>{speed=0;releaseFlywheel(.5,0,false)});assert(await page.evaluate(()=>speed)>0,'stored energy drives a slowing door');assert(await page.evaluate(()=>S.flywheelStored)<stored);
 // Same manual duration charges Gulp equally at different gear levels.
 const state=await page.evaluate(()=>{S.meta.perks.gulp=1;S.gulpProgress=0;S.gulpTime=0;S.gear=0;applyManualHold(.5);let low=S.gulpProgress;S.gulpProgress=0;S.gear=10;applyManualHold(.5);let high=S.gulpProgress;S.gulpProgress=0;registerManualWork(16*Math.PI);return {low,high,time:S.gulpTime,progress:S.gulpProgress}});
 assert(Math.abs(state.low-state.high)<1e-10);assert.equal(state.time,25,'eight turns trigger the intake');assert.equal(state.progress,0);
 const holdSpeeds=await page.evaluate(()=>{S.meta.perks={};S.meta.contracts={};speed=0;S.gear=0;applyManualHold(5);let opening=speed;speed=0;S.gear=10;applyManualHold(5);S.meta.perks={gulp:1};return [opening,speed]});assert.deepEqual(holdSpeeds,[6,10],'hold rotation ramps from 60% to full top speed across the gear upgrades');
 const intake=await page.evaluate(()=>{let counts=[];for(let active of [0,25]){S.gulpTime=active;queue=100;people=[];spawnCredit=0;S.door=0;simulateCrowd(1,0,0);counts.push(people.length)}return counts});
 assert(intake[1]>intake[0],'intake increases actual visitor arrivals');
 await page.evaluate(()=>{S.flywheelStored=2;S.gulpTime=0;S.gulpProgress=3;save()});await page.reload();
 const saved=await page.evaluate(()=>({flywheel:S.flywheel,stored:S.flywheelStored,gulp:S.gulpProgress,unlocked:S.meta.perks.gulp}));
 assert.equal(saved.flywheel,1);assert(saved.stored>0);assert.equal(saved.gulp,3);assert.equal(saved.unlocked,1);
 await page.evaluate(()=>{S.auto=1});await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>S.gulpProgress),3,'automatic rotation does not charge manual Gulp');
 await page.evaluate(()=>{S.flywheelStored=0;speed=0});g=await page.evaluate(()=>geo());let r=g.r*.55;
 await page.mouse.move(g.x+r,g.y);await page.mouse.down();await page.mouse.move(g.x+Math.cos(.5)*r,g.y+Math.sin(.5)*r);await page.mouse.up();
 assert(await page.evaluate(()=>S.flywheelStored)>0,'drawn circles charge the flywheel');
 const crankRings=await page.evaluate(()=>{paused=true;manualPending=0;drag=null;space=false;pointerPos=null;angle=.6;draw();let idle=canvas.toDataURL();space=true;draw();let held=canvas.toDataURL();space=false;drag=.4;pointerPos={x:170,y:200};sinceDragMove=0;draw();let pointer=canvas.toDataURL();pointerPos={x:40,y:40};sinceDragMove=.21;angle=.6;draw();let g=geo(),d=devicePixelRatio||1,box=Math.ceil(g.r*.64*d),left=Math.max(0,Math.floor((g.x-g.r*.32)*d)),top=Math.max(0,Math.floor((g.y-g.r*.32)*d)),before=ctx.getImageData(left,top,box,box).data;angle=1.2;draw();let after=ctx.getImageData(left,top,box,box).data,mouseHoldChanged=0;for(let i=0;i<before.length;i+=4)if(before[i]!==after[i]||before[i+1]!==after[i+1]||before[i+2]!==after[i+2])mouseHoldChanged++;drag=null;pointerPos=null;return {idle,held,pointer,mouseHoldChanged}});
 assert.notEqual(crankRings.idle,crankRings.held,'space hold draws the rotating crank wheel');assert.notEqual(crankRings.idle,crankRings.pointer,'mouse drag draws the pointer crank wheel');assert(crankRings.mouseHoldChanged>0,'a stationary mouse hold turns its crank wheel with the door');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert(await page.locator('#mechanics').isVisible());assert.deepEqual(errors,[]);
 await browser.close();console.log('PASS: touch hold, flywheel storage/release, Gulp charge/intake and persistence');
})().catch(e=>{console.error(e);process.exit(1)});
