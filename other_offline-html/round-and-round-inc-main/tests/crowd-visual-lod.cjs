const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1;localStorage.clear()});await page.goto(process.env.GAME_URL||'http://localhost:8765');
 const result=await page.evaluate(()=>{
  paused=true;S.meta.site='main';queue=0;rate=0;arrivalSources=[];vehicles=[];deliveryLoads=[];people=[];
  const guest=(id,x,y,extra={})=>({id,state:'approach',x,y,weight:1,phase:.4,special:'',species:'',bodyRadius:PERSON_RADIUS,turn:0,...extra});
  people=[guest('near',.15,.35),guest('far',0,1.7),guest('group',-1,1.4,{weight:8}),guest('courier',1,1.4,{special:'courier'}),guest('species',-1.2,1.3,{species:'cat'}),guest('offscreen',12,0)];
  const originalSprite=drawCrowdSprite,originalGuest=drawGuest,originalApproach=drawApproachGuest,sprites=[],details=[],approaches=[];
  drawCrowdSprite=(x,y,scale,phase)=>sprites.push({x,y,scale,phase});drawGuest=p=>details.push(p.id);drawApproachGuest=function(p,...args){approaches.push({id:p.id,sprite:approachGuestUsesCrowdSprite(p)});return originalApproach.call(this,p,...args)};
  draw();drawCrowdSprite=originalSprite;drawGuest=originalGuest;drawApproachGuest=originalApproach;
  return {approaches,sprites:sprites.length,details};
 });
 const modes=Object.fromEntries(result.approaches.map(item=>[item.id,item.sprite]));
 assert.deepEqual(Object.keys(modes).sort(),['courier','far','group','near','species'].sort(),'offscreen approach bodies are culled before drawing');
 assert.equal(modes.near,false,'visitors approaching the door keep their full character details');assert.equal(modes.far,true,'ordinary queue pedestrians use animated crowd sprites at distance');assert.equal(modes.group,true,'distant group members retain their group silhouettes');
 assert.equal(modes.courier,false,'special visitors keep their identifying costume details');assert.equal(modes.species,false,'animal ears remain visible on distant collected visitors');assert.equal(result.sprites,5,'a distant eight-person group remains a clustered multi-person sprite');assert.deepEqual(result.details.sort(),['courier','near','species']);
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: offscreen visitor culling and crowd-sprite level of detail preserve near-door and special characters');
})().catch(e=>{console.error(e);process.exit(1)});
