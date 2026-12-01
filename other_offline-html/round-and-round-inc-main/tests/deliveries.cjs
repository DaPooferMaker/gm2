const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});await page.goto(process.env.GAME_URL||'http://localhost:8765');await page.evaluate(()=>localStorage.clear());await page.reload();
 const scheduled=await page.evaluate(()=>{
  S.meta.perks={deliveryContract:1};S.money=0;S.deliveryClock=299;S.deliveryFast=299;rate=12;speed=9;manualCranking=true;deliveryLoads=[];advancePermanentPerks(1);
  return {money:S.money,reward:deliveryLoads[0]?.reward,count:deliveryLoads.length,state:deliveryLoads[0]?.state};
 });
 assert.deepEqual(scheduled,{money:0,reward:240,count:1,state:'approach'},'delivery timer creates a physical load and holds its payout');
 await page.reload();const restored=await page.evaluate(()=>({money:S.money,reward:deliveryLoads[0]?.reward,state:deliveryLoads[0]?.state}));assert.deepEqual(restored,{money:0,reward:240,state:'approach'},'pending cargo survives a browser reload');
 const result=await page.evaluate(()=>{
  people=[{state:'approach',x:.1,y:0,weight:1,bodyRadius:PERSON_RADIUS,collisions:0}];deliveryLoads=[{state:'waiting',x:0,y:0,rot:0,reward:50,done:false}];let before=people[0].x;resolveDeliveryContacts();let collision={moved:people[0].x-before,count:people[0].collisions};people=[];
  deliveryLoads=[{state:'waiting',x:ENTRY.x*1.12,y:ENTRY.y*1.12,rot:Math.atan2(ENTRY.y,ENTRY.x),reward:50,done:false}];
  let chosen=0;for(let a=0;a<Math.PI*2;a+=.01){angle=a;if(deliveryCompartmentOpen()){chosen=a;break}}
  angle=chosen;speed=1;advanceDeliveryLoads(.05);let boarded=deliveryLoads[0]?.state;
  if(boarded==='inside'){angle=chosen+Math.PI;advanceDeliveryLoads(.05)}let exit=deliveryLoads[0]?.state;
  S.money=0;deliveryLoads=[{state:'exit',x:EXIT.x*1.8,y:EXIT.y*1.8,rot:0,reward:77,done:false}];advanceDeliveryLoads(.1);draw();
  return {collision,boarded,exit,paid:S.money,left:deliveryLoads.length,drawn:canvas.width>0};
 });
 assert(result.collision.count>0&&result.collision.moved>.04,'large cargo pushes visitors aside with its own shape');
 assert.equal(result.boarded,'inside','a delivery waits for a clear compartment before entering');assert.equal(result.exit,'exit','the revolving door carries cargo around to the exit');
 assert.equal(result.paid,77);assert.equal(result.left,0);assert(result.drawn);assert.deepEqual(errors,[]);
 await browser.close();console.log('PASS: delivery timer, empty-compartment boarding, cargo collisions, door transit and payout on exit');
})().catch(e=>{console.error(e);process.exit(1)});
