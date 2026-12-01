const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});
 await page.goto(process.env.GAME_URL||'http://localhost:8765');await page.evaluate(()=>localStorage.clear());await page.reload();
 const tide=await page.evaluate(()=>{let x=40,w=innerWidth,h=innerHeight;return [0,9,13.5,17.8].map(seconds=>({seconds,...seasideWaveSample(x,seconds,w,h)}))});
 assert(tide[1].front>tide[0].front+80,'high tide covers a wider strip of beach');
 assert(tide[2].front<tide[1].front&&tide[2].wet>32,'retreat exposes wet sand behind the moving shoreline');
 assert(tide[3].wet<tide[2].wet*.05,'wet sand dries before the next wave arrives');
 const pixels=await page.evaluate(()=>{S.meta.site='seaside';time=13.5;draw();let g=geo(),x=Math.ceil(g.x+g.r*1.12),sample=seasideWaveSample(x,time,innerWidth,innerHeight),scale=canvas.width/innerWidth;let pick=y=>ctx.getImageData(Math.round(x*scale),Math.round(y*scale),1,1).data[0];return {water:pick(sample.front-20),wet:pick(sample.front+sample.wet*.5),front:sample.front,depth:sample.wet,scale,x}});
 assert(pixels.water>pixels.wet&&pixels.wet<245,'canvas paints pale water and a visibly darker wet-sand strip: '+JSON.stringify(pixels));
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: seaside wave run-up, retreat, wet-sand drying and canvas rendering');
})().catch(e=>{console.error(e);process.exit(1)});
