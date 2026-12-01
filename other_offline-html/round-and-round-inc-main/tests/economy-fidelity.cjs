const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1;localStorage.clear()});await page.goto(process.env.GAME_URL||'http://localhost:8765');
 const opening=await page.evaluate(()=>{
  paused=true;S.meta.site='main';S.meta.perks={};S.meta.contracts={};S.money=0;S.total=0;S.fee=0;S.rebirth=0;S.research=0;S.promotion=0;S.gear=0;S.flywheel=0;S.auto=0;S.door=0;S.blade=0;S.group=0;manualCranking=false;festivalTime=0;flingTimer=0;
  awardAdmission(800);
  return {money:S.money,admitted:S.total,prices:['promotion','gear','flywheel','auto','door','blade'].map(id=>price(upgrades.find(u=>u.id===id))),fare:upgradeEffect('fee',0)};
 });
 assert.deepEqual(opening,{money:2400,admitted:800,prices:[25,20,120,90,180,25000],fare:'基础入场费 3 / 人'},'the first run matches the official opening screenshot economy');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: official opening fare and upgrade-price calibration');
})().catch(error=>{console.error(error);process.exit(1)});
