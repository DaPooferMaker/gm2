const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1366,height:900}}), errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto(process.env.GAME_URL||'http://localhost:8765');
 // A pre-workshop save is migrated once, preserving its existing bonus and progress.
 await page.evaluate(()=>localStorage.setItem('rounddoor-v2',JSON.stringify({money:500,total:500000,rebirth:7})));await page.reload();
 assert.equal(await page.evaluate(()=>S.meta.energy),7);assert.equal(await page.evaluate(()=>S.rebirth),7);assert.equal(await page.evaluate(()=>S.total),500000);
 await page.locator('[data-id=rebirth]').click();assert(await page.locator('#workshopModal').isVisible());
 await page.locator('#reopen').click();assert.equal(await page.evaluate(()=>S.meta.energy),12);assert.equal(await page.evaluate(()=>S.total),0);
 await page.locator('[data-perk=opening]').click();assert.equal(await page.evaluate(()=>S.meta.energy),2);assert.equal(await page.evaluate(()=>S.meta.perks.opening),1);
 await page.locator('#closeWorkshop').click();await page.reload();assert.equal(await page.evaluate(()=>S.meta.energy),2);assert.equal(await page.evaluate(()=>S.meta.perks.opening),1);
 // Opening funds are paid only when a new run starts, not again on reload.
 await page.evaluate(()=>{S.total=1000;save();renderUI()});await page.locator('[data-id=rebirth]').click();await page.locator('#reopen').click();assert.equal(await page.evaluate(()=>S.money),50);await page.locator('#closeWorkshop').click();await page.reload();assert.equal(await page.evaluate(()=>S.money),50);
 // Finishing a branch grants one point, records the run and offers a selectable contract and site.
 await page.evaluate(()=>{S.total=HUMANITY-1;S.runSeconds=121;S.upgradesBought=12;S.flungTotal=42;queue=10;admit(5)});
 assert.equal(await page.evaluate(()=>S.meta.points),3);assert.match(await page.locator('#endingRecord').innerText(),/2 分 1 秒/);assert.match(await page.locator('#endingRecord').innerText(),/获得 3 加盟点/);
 assert.deepEqual(await page.evaluate(()=>[trustPoints(48*60),trustPoints(48*60+1),trustPoints(80*60),trustPoints(80*60+1)]),[3,2,2,1],'franchise trust points follow the 48- and 80-minute thresholds');
 await page.locator('#chooseBranch').click();assert.deepEqual(await page.locator('[data-site]').evaluateAll(buttons=>buttons.map(button=>button.dataset.site)),['seaside','luxury','airport'],'unplayed sites keep their default first-offer order');assert.equal(await page.evaluate(()=>selectedSite),'seaside');await page.locator('#legacyContractsDetails summary').click();await page.locator('[data-contract=opening]').click();assert.equal(await page.evaluate(()=>S.meta.points),2);
 await page.locator('[data-site=luxury]').click();await page.locator('#startBranch').click();
 assert.equal(await page.evaluate(()=>S.meta.site),'luxury');assert.equal(await page.evaluate(()=>S.meta.branch),2);assert.equal(await page.evaluate(()=>S.money),150);assert.equal(await page.evaluate(()=>S.total),0);
 await page.reload();assert.equal(await page.evaluate(()=>S.meta.site),'luxury');assert.equal(await page.evaluate(()=>S.meta.contracts.opening.enabled),true);
 const siteRotation=await page.evaluate(()=>{S.meta.records=[{branch:1,site:'seaside'},{branch:2,site:'luxury'},{branch:3,site:'airport'},{branch:4,site:'luxury'}];openBranch();let rotation={sites:[...document.querySelectorAll('[data-site]')].map(button=>button.dataset.site),selected:selectedSite};$('#branchModal').classList.remove('open');paused=false;return rotation});
 assert.deepEqual(siteRotation,{sites:['seaside','airport','luxury'],selected:'seaside'},'sites are offered from least recently played to most recently played');
 // The different site and permanent fee perk affect actual receipts, not just labels.
 const receipt=await page.evaluate(()=>{S.meta.perks.fees=1;S.money=0;queue=10;admit(1);return {money:S.money,site:S.meta.site,fee:S.fee,rebirth:S.rebirth,festivalTime,total:S.total,ended:S.ended}});assert(Math.abs(receipt.money-3*1.8*1.2*1.7)<1e-8,JSON.stringify(receipt));
 const finale=await page.evaluate(()=>{paused=false;S.meta.site='main';S.meta.records=[];S.meta.points=0;S.runSeconds=90;S.total=HUMANITY-1;S.ended=false;S.endingUnseen=false;S.meta.perks={};S.meta.contracts={};let visitor={state:'exit',x:EXIT.x*1.08,y:EXIT.y*1.08,weight:1,special:'',source:'walk',remaining:0,deadline:0,phase:0,turn:1.4,rot:0};people=[visitor];awardAdmission(1,visitor);let g=geo();return {phase:finaleCamera?.phase,paused,focusX:g.x+visitor.x*g.r,focusY:g.y+visitor.y*g.r*GROUND_Y_SCALE,modal:$('#endingModal').classList.contains('open'),active:document.body.classList.contains('finale-active')}});
 assert.equal(finale.phase,'follow');assert.equal(finale.paused,false);assert(Math.abs(finale.focusX-683)<1e-8&&Math.abs(finale.focusY-495)<1e-8,'camera centers the final admitted guest');assert.equal(finale.modal,false);assert.equal(finale.active,true);
 const finalExit=await page.evaluate(()=>{let target=finaleCamera.target;target.exitProgress=0;target.exitLane=-1;target.exitSpread=.31;target.phase=.7;last=performance.now();tick(last+50);let expected=crowdExitPoint(CROWD_EXIT_RATE*.05,-1,.7,.31);return {progress:target.exitProgress,error:Math.hypot(target.x-expected.x,target.y-expected.y)}});assert(Math.abs(finalExit.progress-.25*.05)<1e-12&&finalExit.error<1e-10,'the final guest keeps the independent direct exit path and pace while the camera follows');
 await page.evaluate(()=>{finaleCamera.target.state='done';advanceFinaleCamera(.5)});assert.equal(await page.evaluate(()=>finaleCamera.phase),'return','camera eases back after the last guest leaves');await page.evaluate(()=>advanceFinaleCamera(2));assert.equal(await page.locator('#endingModal').isVisible(),true);assert.equal(await page.evaluate(()=>({paused,unseen:S.endingUnseen,camera:finaleCamera,active:document.body.classList.contains('finale-active')})).then(v=>v.paused&&v.unseen&&!v.camera&&!v.active),true);
 await page.reload();assert.equal(await page.locator('#endingModal').isVisible(),true,'an unseen ending newspaper reopens after reload');await page.locator('#endless').click();assert.equal(await page.evaluate(()=>S.endingUnseen),false,'continuing dismisses the unseen ending');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS: migration, reopening, energy spending, persistence, records, contracts and branch selection');
})().catch(e=>{console.error(e);process.exit(1)});
