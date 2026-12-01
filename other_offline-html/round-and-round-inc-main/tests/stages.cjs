const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}), errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});await page.goto(process.env.GAME_URL||'http://localhost:8765');
 const names=await page.evaluate(()=>[0,1,2,3,4,5,6,7,8,9,10,11,12].map(n=>buildingStage(n).name));
 assert.deepEqual(names,['街角小店','街角小店','百货商店','百货商店','地铁站','地铁站','火车站','火车站','总部大楼','总部大楼','机场航站楼','机场航站楼','城市地标']);
 const wallStyles=await page.evaluate(()=>{let ink=detail=>{ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,innerWidth,innerHeight);wallSegment(100,100,700,120,160,detail);let data=ctx.getImageData(90,90,620,180).data,count=0;for(let i=0;i<data.length;i+=4)if(data[i]<120)count++;ctx.restore();return count};return {trainStation:ink(3),headOffice:ink(4)}});
 assert(wallStyles.trainStation>wallStyles.headOffice,'the train-station stage has the framed wall panels shown in the reference, with later stages returning to narrow vertical bays');
 assert.deepEqual(await page.evaluate(()=>[0,1,5,9].map(doorBladeCount)),[4,3,6,8],'the maximum turbine has eight leaves as in the official endgame screenshot');
 await page.evaluate(()=>{S.money=10000;S.door=1;queue=0;renderUI();draw()});
 const initial=await page.evaluate(()=>({radius:geo().r,image:canvas.toDataURL()}));await page.locator('[data-id=door]').click();
 assert.equal(await page.evaluate(()=>S.door),2);assert.equal(await page.evaluate(()=>buildingStage().name),'百货商店');
 const expanded=await page.evaluate(()=>{draw();return {radius:geo().r,image:canvas.toDataURL()}});
 assert(expanded.radius>initial.radius,'door expands');assert.notEqual(expanded.image,initial.image,'upgraded scene is rendered');
 const collectedStages=await page.evaluate(()=>{S.meta.collections.buildings={};S.door=12;recordBuildingCollection();return Object.keys(S.meta.collections.buildings).sort()});
 assert.deepEqual(collectedStages,['main-0','main-10','main-12','main-2','main-4','main-6','main-8'],'reaching a late door stage records every building collection milestone');
 const results=await page.evaluate(()=>{let out=[];for(let blade of [0,1,3,6,9]){S.blade=blade;S.total=0;queue=0;people=[{state:'inside',x:-.44,y:.76,weight:1,phase:0,turn:0,collisions:0}];for(let i=0;i<1600&&S.total===0;i++)simulateCrowd(.016,i*.016*1.5,1.5);out.push({blade,total:S.total,state:people[0]?.state,collisions:people[0]?.collisions})}return out});
 for(const r of results){assert.equal(r.total,1,`blade ${r.blade} allows passage`);assert.equal(r.state,'exit');assert(r.collisions>0,`blade ${r.blade} contacts visitor`)}
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: stage progression, visual growth and passage through all blade shapes');
})().catch(e=>{console.error(e);process.exit(1)});
