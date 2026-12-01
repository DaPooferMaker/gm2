const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1365,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});await page.goto(process.env.GAME_URL||'http://localhost:8765');
 await page.evaluate(()=>{
  settings.crowdLimit=20000;crowdPointCount=10000;crowdOverloadSeconds=0;crowdWarningCooldown=0;
  for(let i=0;i<110;i++)recordCrowdPerformance(15,1/60);
 });
 assert.notEqual(await page.locator('#notice').evaluate(e=>getComputedStyle(e).display),'block','a brief slowdown does not trigger a warning');
 await page.evaluate(()=>{for(let i=0;i<80;i++)recordCrowdPerformance(15,1/60)});
 assert.match(await page.locator('#notice').innerText(),/人群模拟开始落后.*降低可见人群规模/,'sustained work over budget recommends lowering the crowd limit');
 await page.evaluate(()=>{clearTimeout(say.timer);$('#notice').style.display='none';settings.crowdLimit=1000000;crowdPointCount=4999;crowdOverloadSeconds=0;crowdWarningCooldown=0;for(let i=0;i<240;i++)recordCrowdPerformance(30,1/60)});
 assert.equal(await page.locator('#notice').evaluate(e=>getComputedStyle(e).display),'none','small visible populations do not raise the heavy-crowd warning');
 await page.evaluate(()=>{settings.crowdLimit=300;crowdPointCount=20000;crowdOverloadSeconds=0;for(let i=0;i<240;i++)recordCrowdPerformance(30,1/60)});
 assert.equal(await page.locator('#notice').evaluate(e=>getComputedStyle(e).display),'none','a low selected crowd limit suppresses the warning');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: sustained high-crowd processing warning and suppression conditions');
})().catch(e=>{console.error(e);process.exit(1)});
