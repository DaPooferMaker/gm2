const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.__padButtons=Array(16).fill(0);
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{connected:true,mapping:'standard',buttons:window.__padButtons.map(v=>({pressed:v>.35,value:v})),axes:[0,0]}]});
  window.requestAnimationFrame=()=>1;
 });
 await page.goto(process.env.GAME_URL||'http://localhost:8765');await page.evaluate(()=>localStorage.clear());await page.reload();
 const turning=await page.evaluate(()=>{queue=0;S.auto=0;S.gear=0;speed=0;angle=0;paused=false;window.__padButtons[7]=1;tick(last+50);return {speed,angle,manualCranking:manualCranking,held:controllerHold}});
 assert(turning.held&&turning.manualCranking,'right trigger applies rotation assist');assert(turning.speed>0&&turning.angle>0,'trigger turns the physical door');
 const released=await page.evaluate(()=>{window.__padButtons[7]=0;tick(last+50);return controllerHold});assert.equal(released,false,'letting go stops trigger hold input');
 const balloon=await page.evaluate(()=>{S.money=0;queue=0;balloons=[{x:.5,y:.5,t:0}];window.__padButtons[6]=1;tick(last+50);return {remaining:balloons.length,money:S.money,queue}});
 assert.equal(balloon.remaining,0,'left trigger pops a visible balloon');assert(balloon.money>0&&balloon.queue>0,'popping it grants the usual rewards');
 const noRepeat=await page.evaluate(()=>{balloons=[{x:.5,y:.5,t:0}];let before=S.money;tick(last+50);return {remaining:balloons.length,reward:S.money-before}});
 assert.equal(noRepeat.remaining,1,'holding left trigger does not pop every balloon repeatedly');assert.equal(noRepeat.reward,0);
 await page.evaluate(()=>{window.__padButtons[6]=0;tick(last+50)});
 const zoom=await page.evaluate(()=>{settings.zoom=1;window.__padButtons[4]=1;tick(last+50);return settings.zoom});assert.equal(zoom,.95,'left bumper zooms out');
 await page.evaluate(()=>{window.__padButtons.fill(0);tick(last+50);window.__padButtons[5]=1;tick(last+50)});assert.equal(await page.evaluate(()=>settings.zoom),1,'right bumper zooms in');
 const wheel=await page.evaluate(()=>{finaleCamera={phase:'follow',t:.1,duration:1.9,zoom:.48,target:{x:0,y:0,state:'exit'}};let event=new WheelEvent('wheel',{deltaY:100,bubbles:true,cancelable:true});canvas.dispatchEvent(event);return {phase:finaleCamera.phase,duration:finaleCamera.duration,prevented:event.defaultPrevented}});
 assert.equal(wheel.phase,'return','mouse wheel returns the finale camera to the door');assert.equal(wheel.duration,.45);assert(wheel.prevented);
 const shoulder=await page.evaluate(()=>{window.__padButtons.fill(0);tick(last+50);finaleCamera={phase:'follow',t:.1,duration:1.9,zoom:.48,target:{x:0,y:0,state:'exit'}};window.__padButtons[5]=1;tick(last+50);return finaleCamera.phase});assert.equal(shoulder,'return','controller shoulders return the finale camera to the door');
 const menu=await page.evaluate(()=>{window.__padButtons.fill(0);finaleCamera=null;paused=false;tick(last+50);window.__padButtons[9]=1;tick(last+50);let opened=paused&&$('#modal').classList.contains('open');window.__padButtons.fill(0);tick(last+50);window.__padButtons[13]=1;tick(last+50);let focused=document.activeElement.id;window.__padButtons.fill(0);tick(last+50);window.__padButtons[0]=1;tick(last+50);return {opened,focused,closed:!paused}});
 assert(menu.opened,'controller Start opens pause');assert.equal(menu.focused,'resume','D-pad focuses the first menu action');assert(menu.closed,'A activates the focused menu action');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: gamepad triggers, balloon, zoom, menu navigation and finale camera controls');
})().catch(e=>{console.error(e);process.exit(1)});
