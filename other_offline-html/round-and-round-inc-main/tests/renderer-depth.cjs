const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});
 await page.goto(process.env.GAME_URL||'http://localhost:8765');
 const order=await page.evaluate(()=>{
  paused=true;queue=12;spawnCredit=0;crowdQueueOffset=0;people=[];
  const events=[],originalGuest=drawGuest,originalApproach=drawApproachGuest,originalArcWall=arcWall,originalBladeOutline=bladeOutline;
  drawGuest=function(p,...args){if(p?.probe)events.push(`guest:${p.probe}`);return originalGuest.call(this,p,...args)};
  drawApproachGuest=function(p,...args){if(p?.probe)events.push(`approach:${p.probe}`);else if(p?.queuePreview)events.push(`queue:${p.crowdQueueId}`);return originalApproach.call(this,p,...args)};
  arcWall=function(...args){events.push('wall');return originalArcWall.apply(this,args)};
  bladeOutline=function(...args){if(!events.includes('blades'))events.push('blades');return originalBladeOutline.apply(this,args)};
  people=[
   {state:'inside',probe:'near',x:.42,y:.2,weight:1,phase:0,turn:0,collisions:1,special:'',species:''},
   {state:'inside',probe:'far',x:.58,y:-.2,weight:1,phase:0,turn:0,collisions:1,special:'',species:''},
   {state:'approach',probe:'approach-near',x:.3,y:.15,pathProgress:.35,weight:1,phase:0,turn:0,collisions:1,special:'',species:''},
   {state:'approach',probe:'approach-far',x:.3,y:-.15,pathProgress:.35,weight:1,phase:0,turn:0,collisions:1,special:'',species:''}
  ];
  draw();
  return {events:events.filter(event=>event==='wall'||event==='blades'||event.startsWith('guest:')||event.startsWith('approach:')||event.startsWith('queue:')),layers:{scene:Number(getComputedStyle(canvas).zIndex),gpu:Number(getComputedStyle(crowdCanvas).zIndex),detail:Number(getComputedStyle(crowdDetailCanvas).zIndex),actors:Number(getComputedStyle(actorCanvas).zIndex),ui:Number(getComputedStyle($('#toolbar')).zIndex)}};
 });
 const finalWall=order.events.lastIndexOf('wall'),people=order.events.map((event,index)=>({event,index})).filter(item=>/^(guest|approach|queue):/.test(item.event));
 assert(finalWall>=0&&order.events.indexOf('blades')<finalWall,'the complete rotor and both walls render before the unified people layer');
 assert(people.some(item=>item.event==='guest:far')&&people.some(item=>item.event==='guest:near'),'both far-side and near-side riders render');
 assert(people.some(item=>item.event==='approach:approach-far')&&people.some(item=>item.event==='approach:approach-near'),'both far-side and near-side physical walkers render');
 assert(people.some(item=>item.event.startsWith('queue:')),'front and rear queue previews join the unified people layer');
 assert(people.every(item=>item.index>finalWall),'riders, walkers and queue previews all render in front of the same rotor layer');
 assert(order.layers.scene<order.layers.gpu&&order.layers.gpu===order.layers.detail&&order.layers.detail<order.layers.actors&&order.layers.actors<order.layers.ui,'GPU crowds, detailed crowds and physical visitors composite above the rotor in one shared visual plane');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: front and back visitors share one render layer above the rotor');
})().catch(e=>{console.error(e);process.exit(1)});
