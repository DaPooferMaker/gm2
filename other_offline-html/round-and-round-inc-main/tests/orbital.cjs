const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const ORBIT_KEY='rounddoor-orbital-v1';
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const errors=[];
 async function openPage(seed){
  const p=await browser.newPage({viewport:{width:1365,height:900}});p.on('pageerror',e=>errors.push(e.message));
  if(seed)await p.addInitScript(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:ORBIT_KEY,value:seed});
  await p.goto(process.env.GAME_URL||'http://localhost:8765');return p;
 }
 async function drawTurns(page,turns){
  const g=await page.evaluate(()=>{let r=Math.min(innerWidth*.17,innerHeight*.29,260);return {cx:innerWidth*.52,cy:innerHeight*.52,rx:r,ry:r*1.2}});
  for(let lap=0;lap<turns;lap++)for(let i=0;i<=24;i++){let a=i/24*Math.PI*2,x=g.cx+Math.cos(a)*g.rx*1.2,y=g.cy+Math.sin(a)*g.ry*1.2;if(lap===0&&i===0){await page.mouse.move(x,y);await page.mouse.down()}else await page.mouse.move(x,y)}
  await page.mouse.up();
 }
 const page=await openPage();await page.evaluate(()=>localStorage.clear());await page.reload();await page.locator('#pause').click();await page.evaluate(()=>save());
 const mainSave=await page.evaluate(()=>localStorage.getItem('rounddoor-v2'));
 await page.locator('#orbitalStart').click();assert(await page.locator('#orbitalModal').isVisible());
 assert.equal(await page.locator('#orbitChart circle').count(),33,'star chart includes 33 stars');assert.equal(await page.locator('#orbitChart text.orbit-constellation').count(),7,'star chart includes seven constellations');
 await drawTurns(page,3);await page.waitForTimeout(100);let state=await page.evaluate(()=>orbitalAPI.getSnapshot());
 assert.equal(state.launches,1,'drawing circles charges and launches a ship');assert.equal(state.stars,1);assert.equal(state.ships,1);assert.equal(await page.evaluate(()=>localStorage.getItem('rounddoor-v2')),mainSave,'side story does not mutate the main save');
 await page.locator('#orbitalExit').click();assert(await page.locator('#modal').isVisible());await page.locator('#orbitalStart').click();assert.equal((await page.evaluate(()=>orbitalAPI.getSnapshot())).launches,1,'side story progress has its own persistent save');await page.close();
 const towPage=await openPage({launches:7,charge:3.1*Math.PI*2-.5,stars:7,ships:7,credits:5,motorLevel:1,towLevel:0,blocked:false,towProgress:0,blockSeen:false,completed:false,destination:'moon'});
 await towPage.locator('#pause').click();await towPage.locator('#orbitalStart').click();
 const g=await towPage.evaluate(()=>{let r=Math.min(innerWidth*.17,innerHeight*.29,260);return {cx:innerWidth*.52,cy:innerHeight*.52,rx:r,ry:r*1.2}});
 await towPage.mouse.move(g.cx+g.rx*1.2,g.cy);await towPage.mouse.down();await towPage.mouse.move(g.cx+Math.cos(.6)*g.rx*1.2,g.cy+Math.sin(.6)*g.ry*1.2);await towPage.mouse.up();
 state=await towPage.evaluate(()=>orbitalAPI.getSnapshot());assert.equal(state.launches,8);assert.equal(state.blocked,true,'the damaged ship blocks the gate after the first tow encounter');assert.equal(await towPage.locator('[data-orbit-destination=mars]').isDisabled(),false,'Mars opens in stage two');
 await towPage.locator('#orbitTow').click();assert.equal((await towPage.evaluate(()=>orbitalAPI.getSnapshot())).towLevel,1);await drawTurns(towPage,10);state=await towPage.evaluate(()=>orbitalAPI.getSnapshot());assert.equal(state.blocked,false,'upgraded tow cable clears the blockage in ten turns');await towPage.close();
 const endPage=await openPage({launches:39,charge:5.2*Math.PI*2-.5,stars:32,ships:15,credits:16,motorLevel:0,towLevel:0,blocked:false,towProgress:0,blockSeen:true,completed:false,destination:'deep'});
 await endPage.locator('#pause').click();await endPage.locator('#orbitalStart').click();
 const finalG=await endPage.evaluate(()=>{let r=Math.min(innerWidth*.17,innerHeight*.29,260);return {cx:innerWidth*.52,cy:innerHeight*.52,rx:r,ry:r*1.2}});
 await endPage.mouse.move(finalG.cx+finalG.rx*1.2,finalG.cy);await endPage.mouse.down();await endPage.mouse.move(finalG.cx+Math.cos(.6)*finalG.rx*1.2,finalG.cy+Math.sin(.6)*finalG.ry*1.2);await endPage.mouse.up();
 state=await endPage.evaluate(()=>orbitalAPI.getSnapshot());assert.equal(state.launches,40);assert.equal(state.stars,33);assert.equal(state.ships,16);assert.equal(state.completed,true);assert.equal(await endPage.evaluate(()=>mainGameBridge.hasOrbitalGift()),true,'finishing the side story places its gift on the main door');
 await endPage.locator('#orbitalExit').click();await endPage.setViewportSize({width:390,height:844});assert.equal(await endPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'main game remains responsive');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: Orbital Gate side story, independent save, four stages, star chart, special ships, tow cables and main-door gift');
})().catch(e=>{console.error(e);process.exit(1)});
