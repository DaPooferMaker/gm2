const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});await page.goto(process.env.GAME_URL||'http://localhost:8765');
 await page.evaluate(()=>{S.door=12;S.promotion=8;S.gear=10;S.flywheel=5;S.auto=5;S.fee=6;S.group=4;S.blade=12;S.ended=true;S.rebirth=1;S.money=Number.MAX_SAFE_INTEGER;renderUI()});
 for(const width of [280,320,360,390]){
  await page.setViewportSize({width,height:844});
  const layout=await page.evaluate(()=>({
   viewport:innerWidth,toolbar:document.querySelector('.toolbar').getBoundingClientRect().toJSON(),
   buttons:[...document.querySelectorAll('.toolbar button')].map(button=>button.getBoundingClientRect().toJSON())
  }));
  assert.equal(layout.buttons.length,9,'late-game toolbar shows all nine upgrade buttons');
  assert(layout.toolbar.left>=0&&layout.toolbar.right<=width,`toolbar stays inside ${width}px viewport`);
  assert(layout.buttons.every((r,index)=>r.left>=0&&r.right<=width&&(!index||r.left>=layout.buttons[index-1].right)),`upgrade buttons fit without overlap at ${width}px`);
 }
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: all late-game upgrade controls fit narrow mobile viewports');
})().catch(e=>{console.error(e);process.exit(1)});
