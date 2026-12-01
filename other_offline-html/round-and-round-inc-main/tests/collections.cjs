const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.GAME_URL||'http://localhost:8765');await page.evaluate(()=>localStorage.clear());await page.reload();
 const initial=await page.evaluate(()=>({catalog:Object.keys(collectionCatalog),buildings:S.meta.collections.buildings,blades:S.meta.collections.blades}));
 assert.deepEqual(initial.catalog,['guests','buildings','blades']);assert(initial.buildings['main-0'],'the opening shop is recorded');assert(initial.blades.straight,'the opening straight blade is recorded');
 await page.locator('#pause').click();await page.locator('#collectionButton').click();assert(await page.locator('#collectionModal').isVisible(),'collection opens from pause');assert.match(await page.locator('#collectionStats').innerText(),/访客/);await page.locator('#closeCollection').click();assert(await page.locator('#modal').isVisible(),'collection returns to pause menu');await page.locator('#resume').click();
 const generated=await page.evaluate(()=>{
  let catId=0;while(catId<100000&&crowdSpecies(catId)!=='cat')catId++;S.meta.branch=1;S.meta.site='main';queue=10;specialQueue=[];arrivalSources=[];people=[];crowdQueueOffset=catId;spawnVisitor();let visitor={...people[0]};
  S.total=0;S.ended=false;awardAdmission(1,visitor);save();
  let pixels=species=>{ctx.clearRect(0,0,innerWidth,innerHeight);person(100,120,1,0,0,'',false,species);let d=ctx.getImageData(70,65,60,70).data,n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n};
  let art={plain:pixels(''),cat:pixels('cat')};
  for(let id of ['cat','fox','wolf'])recordCollection('guests',id);
  return {species:visitor.species,catStored:S.meta.collections.guests.cat,earned:S.meta.achievements.kemonomimiFriends,art};
 });
 assert.equal(generated.species,'cat','a deterministic rare visitor has a cat-ear variant');assert(generated.catStored,'admission records the visitor');assert(generated.earned,'three animal visitors unlock the local badge');assert(generated.art.cat>generated.art.plain,'animal features add visible pixels to the character sprite');
 const all=await page.evaluate(()=>{for(let [shelf,items] of Object.entries(collectionCatalog))for(let [id] of items)recordCollection(shelf,id);checkCollectionAchievements();save();return {complete:S.meta.achievements.completeCollection,counts:Object.fromEntries(Object.entries(collectionCatalog).map(([shelf,items])=>[shelf,items.filter(([id])=>S.meta.collections[shelf][id]).length]))}});
 assert.equal(all.complete,true,'the complete local catalog unlocks');assert.deepEqual(all.counts,{guests:9,buildings:10,blades:5});await page.reload();assert.equal(await page.evaluate(()=>S.meta.achievements.completeCollection),true,'collection progress persists');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: guest variants, admission collection, local badges, full catalog, persistence and collection UI');
})().catch(e=>{console.error(e);process.exit(1)});
