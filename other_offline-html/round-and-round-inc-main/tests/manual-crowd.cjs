const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Drive a real pointer gesture while manually stepping the animation frame.
 await page.addInitScript(()=>{window.requestAnimationFrame=()=>1});
 await page.goto(process.env.GAME_URL||'http://localhost:8765');
 await page.evaluate(()=>{queue=0;S.blade=0;speed=0;angle=0;manualPending=0;Math.random=()=>1;people=[{state:'inside',x:.5,y:.15,weight:1,phase:0,turn:0,collisions:0}]});
 const g=await page.evaluate(()=>geo()),r=g.r*.65;
 await page.mouse.move(g.x+r,g.y);await page.mouse.down();await page.mouse.move(g.x+Math.cos(.6)*r,g.y+Math.sin(.6)*r);await page.mouse.up();
 assert(await page.evaluate(()=>manualPending)>0,'drag queues a physical door sweep');assert.equal(await page.evaluate(()=>angle),0,'drag does not skip collision simulation');
 await page.evaluate(()=>tick(last+16));const pushed=await page.evaluate(()=>people[0]);
 assert(pushed.collisions>0,'manual movement hits the visitor');assert(Number.isInteger(pushed.doorBlade),'manual movement leaves the visitor attached to the blade');assert(Math.hypot(pushed.x-.5,pushed.y-.15)>.02,'visitor is displaced by the dragged blade');
 const continued=await page.evaluate(()=>{let before={x:people[0].x,y:people[0].y};simulateCrowd(.08,angle,2);return {before,after:{x:people[0].x,y:people[0].y},attached:Number.isInteger(people[0].doorBlade)}});
 assert(continued.attached,'visitor remains attached during the next door movement');assert(Math.hypot(continued.after.x-continued.before.x,continued.after.y-continued.before.y)>.05,'door continues carrying the visitor after first contact');
 const entrant=await page.evaluate(()=>{queue=0;spawnCredit=0;S.door=0;S.blade=0;S.total=0;people=[{state:'approach',x:ENTRY.x*1.9,y:ENTRY.y*1.9,weight:1,lane:0,entrySide:0,phase:0,turn:0,collisions:0,bodyRadius:PERSON_RADIUS}];angle=INITIAL_DOOR_ANGLE;for(let i=0;i<420;i++){let before=angle;angle+=.5/60;simulateCrowd(1/60,before,.5);if(Number.isInteger(people[0]?.doorBlade)&&people[0].turn>1.5)break}draw();let p=people[0],g=geo(),cx=g.x+p.x*g.r,cy=g.y+p.y*g.r*GROUND_Y_SCALE,data=actorCtx.getImageData(Math.floor(cx-6),Math.floor(cy-23),14,30).data,dark=0;for(let i=0;i<data.length;i+=4)if(data[i]<80&&data[i+1]<80&&data[i+2]<80)dark++;return {state:p.state,collisions:p.collisions,turn:p.turn,attached:Number.isInteger(p.doorBlade),darkPixels:dark}});
 assert(entrant.collisions>0&&entrant.attached&&entrant.turn>1.5,'a real entrant contacts the rotating door and rides a blade');assert(entrant.darkPixels>100,'the carried visitor remains visible over the door counter tag');
 const visibleApproach=await page.evaluate(()=>{queue=0;angle=0;people=[{state:'approach',x:.4,y:.3,weight:1,phase:0,turn:0,collisions:0}];draw();let g=geo(),cx=Math.round(g.x+.4*g.r),cy=Math.round(g.y+.3*g.r),pixels=actorCtx.getImageData(cx-12,cy-23,24,30).data,dark=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]<120&&pixels[i+3]>200)dark++;return dark});
 assert(visibleApproach>20,'an approaching visitor remains visible over the white floor and beneath the door leaves');
 const separated=await page.evaluate(()=>{queue=0;people=[{state:'inside',x:.35,y:.35,weight:1,phase:0,turn:0,collisions:0},{state:'inside',x:.35,y:.35,weight:1,phase:1,turn:0,collisions:0}];simulateCrowd(.016,0,0);return Math.hypot(people[0].x-people[1].x,people[0].y-people[1].y)});
 assert(separated>.05,'overlapping visitors separate rather than occupying the same point');
 const crowdRange=await page.evaluate(()=>{
  let outside=ENTRY.x*6,farPair=[{state:'approach',x:outside,y:ENTRY.y*6,weight:1,bodyRadius:PERSON_RADIUS,collisions:0},{state:'approach',x:outside,y:ENTRY.y*6,weight:1,bodyRadius:PERSON_RADIUS,collisions:0}];
  people=farPair;resolveVisitorContacts(angle);let farGap=Math.hypot(people[0].x-people[1].x,people[0].y-people[1].y);
  let nearX=ENTRY.x*1.2,nearY=ENTRY.y*1.2;people=[{state:'approach',x:nearX,y:nearY,weight:1,bodyRadius:PERSON_RADIUS,collisions:0},{state:'approach',x:nearX,y:nearY,weight:1,bodyRadius:PERSON_RADIUS,collisions:0}];resolveVisitorContacts(angle);
  return {farGap,nearGap:Math.hypot(people[0].x-people[1].x,people[0].y-people[1].y)};
 });
 assert.equal(crowdRange.farGap,0,'offscreen distant queue walkers keep their independent crowd-flow positions');assert(crowdRange.nearGap>.05,'visible approach visitors still separate physically near the door');
 const tip=await page.evaluate(()=>{S.blade=0;let segment=bladeSegments(bladePoints()).at(-1),x=segment.ax+segment.ux*(segment.len+.04),y=segment.ay+segment.uy*(segment.len+.04),farX=segment.ax+segment.ux*(segment.len+.16),farY=segment.ay+segment.uy*(segment.len+.16);return {radius:segment.collisionRadius,near:resolveBladeSegmentContact(x,y,x,y,segment,segment.collisionRadius),far:resolveBladeSegmentContact(farX,farY,farX,farY,segment,segment.collisionRadius)}});
 assert(tip.near,'a visitor body collides with the rounded tip of a door leaf');assert(Math.abs(Math.hypot(tip.near.x-.9,tip.near.y)-tip.radius)<1e-8,'tip contact resolves to the capsule surface');assert.equal(tip.far,null,'the capsule collider keeps a finite end cap');
 // Crowd separation must not shove a visitor through a stationary panel.
 const stayed=await page.evaluate(()=>{queue=0;people=[{state:'inside',x:.5,y:.06,weight:1,phase:0,turn:0,collisions:0},{state:'inside',x:.5,y:.065,weight:1,phase:1,turn:0,collisions:0}];let shape=bladePoints(),side=p=>{let best=Infinity,result=0;for(let i=0;i<shape.length-1;i++){let a=shape[i],b=shape[i+1],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy))),qx=a.x+t*dx,qy=a.y+t*dy,d=Math.hypot(p.x-qx,p.y-qy);if(d<best){best=d;result=dx*(p.y-qy)-dy*(p.x-qx)}}return result};let before=people.map(side);simulateCrowd(.016,0,0);return people.every((p,i)=>side(p)*before[i]>0)});
 assert(stayed,'neighbour contacts preserve the side of the curved door blade');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: entrant collision, visible blade carry, real pointer sweep, crowd separation and blade barrier');
})().catch(e=>{console.error(e);process.exit(1)});
