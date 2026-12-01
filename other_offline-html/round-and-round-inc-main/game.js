'use strict';
const $ = s => document.querySelector(s);
const canvas = $('#scene'), sceneCtx = canvas.getContext('2d'),actorCanvas=$('#actorsScene'),actorCtx=actorCanvas.getContext('2d'),crowdDetailCanvas=$('#crowdDetail'),crowdDetailCtx=crowdDetailCanvas.getContext('2d');let ctx=sceneCtx;
const crowdCanvas=$('#crowdScene');let crowdRenderer=null,crowdPointCount=0;
const KEY = 'rounddoor-v2', HUMANITY = 8200000000, BASE_ADMISSION_FARE=3;
const GROUND_Y_SCALE=.85;
const WALKWAY_SLOPE=.45, INITIAL_DOOR_ANGLE=0;
const SETTINGS_KEY='rounddoor-settings-v1';
const CROWD_LIMIT_MIN=50000,CROWD_LIMIT_MAX=1000000,CROWD_LIMIT_STEP=5000;
const PHYSICAL_CROWD_CAP=50000,CROWD_HANDOFF_QUEUE_SIZE=12;
const OFFSCREEN_VISITOR_SLEEP_SECONDS=.06,OFFSCREEN_VISITOR_MARGIN=112;
const CROWD_HANDOFF_LOCAL_PROGRESS=.12,CROWD_HANDOFF_PROGRESS=.12,CROWD_MAIN_PATH_LENGTH=3.55,CROWD_REAR_PATH_LENGTH=7.1,CROWD_PATH_WIDTH=1.55,CROWD_STREAM_RATE=.52,CROWD_EXIT_RATE=.25;
const settingDefaults={theme:'light',brightness:100,zoom:.95,projectionVersion:3,crowdLimit:50000,rotationAssist:true,followLastGuest:true,musicVolume:28,sfxVolume:65};
let settings={...settingDefaults};
function normalizeCrowdLimit(value){return Math.round(Math.max(CROWD_LIMIT_MIN,Math.min(CROWD_LIMIT_MAX,Number(value)||CROWD_LIMIT_MIN))/CROWD_LIMIT_STEP)*CROWD_LIMIT_STEP}
try{
 const saved=JSON.parse(localStorage.getItem(SETTINGS_KEY));
 if(saved&&typeof saved==='object'){
  settings.theme=saved.theme==='dark'?'dark':'light';
  if(Number.isFinite(saved.brightness))settings.brightness=Math.max(60,Math.min(100,saved.brightness));
  if(Number.isFinite(saved.zoom)){
   settings.zoom=Math.max(.6,Math.min(1.4,saved.zoom));
   // Older releases stored 1.4, then 0.7, as the default camera zoom. Move
   // those defaults to the scale measured against the official store capture;
   // preserve other zoom choices.
   const projectionVersion=Number(saved.projectionVersion)||0;
   if(projectionVersion<2&&Math.abs(settings.zoom-1.4)<1e-9)settings.zoom=.95;
   else if(projectionVersion<3&&Math.abs(settings.zoom-.7)<1e-9)settings.zoom=.95;
  }
  settings.projectionVersion=3;
  if(Number.isFinite(saved.crowdLimit))settings.crowdLimit=normalizeCrowdLimit(saved.crowdLimit);
  if(typeof saved.rotationAssist==='boolean')settings.rotationAssist=saved.rotationAssist;
  if(typeof saved.followLastGuest==='boolean')settings.followLastGuest=saved.followLastGuest;
  if(Number.isFinite(saved.musicVolume))settings.musicVolume=Math.max(0,Math.min(100,saved.musicVolume));
  if(Number.isFinite(saved.sfxVolume))settings.sfxVolume=Math.max(0,Math.min(100,saved.sfxVolume));
 }
}catch(_){}
function saveSettings(){try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings))}catch(_){}}
let audioContext=null,musicMaster=null,sfxMaster=null,musicTimer=0,musicUnlocked=false,musicStep=0;
const sfxLastAt={till:-Infinity,crank:-Infinity,fling:-Infinity};
function playMusicTone(frequency,duration,volume,type='sine'){
 if(!audioContext||audioContext.state!=='running')return;
 const now=audioContext.currentTime,osc=audioContext.createOscillator(),envelope=audioContext.createGain();
 osc.type=type;osc.frequency.setValueAtTime(frequency,now);envelope.gain.setValueAtTime(.0001,now);envelope.gain.exponentialRampToValueAtTime(volume,now+.045);envelope.gain.exponentialRampToValueAtTime(.0001,now+duration);osc.connect(envelope);envelope.connect(musicMaster);osc.start(now);osc.stop(now+duration+.02);
}
function playSfxTone(frequency,duration,volume,type='sine',delay=0,sweepTo=0){
 if(!audioContext||!sfxMaster||settings.sfxVolume<=0||audioContext.state!=='running')return;
 const start=audioContext.currentTime+delay,osc=audioContext.createOscillator(),envelope=audioContext.createGain();
 osc.type=type;osc.frequency.setValueAtTime(frequency,start);if(sweepTo>0)osc.frequency.exponentialRampToValueAtTime(sweepTo,start+duration);
 envelope.gain.setValueAtTime(.0001,start);envelope.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),start+.008);envelope.gain.exponentialRampToValueAtTime(.0001,start+duration);
 osc.connect(envelope);envelope.connect(sfxMaster);osc.start(start);osc.stop(start+duration+.02);
}
function sfxDensity(name,minInterval,fadeWindow){
 if(!audioContext||settings.sfxVolume<=0||audioContext.state!=='running')return 0;
 const now=audioContext.currentTime,elapsed=now-sfxLastAt[name];if(elapsed<minInterval)return 0;sfxLastAt[name]=now;
 return Math.max(.12,Math.min(1,elapsed/fadeWindow));
}
function playTillChime(amount){
 const density=sfxDensity('till',.045,.38);if(!density)return;
 const root=620*Math.pow(2,Math.min(1,Math.log10(Math.max(1,amount))/5));
 [1,1.25,1.5].forEach((ratio,index)=>playSfxTone(root*ratio,.16,.2*density,'triangle',index*.055));
}
function playCrankSfx(){const density=sfxDensity('crank',.075,.32);if(density)playSfxTone(310+S.gear*24,.045,.09*density,'square')}
function playFlingSfx(weight){const density=sfxDensity('fling',.08,.4);if(density)playSfxTone(330+Math.min(8,Math.log2(Math.max(1,weight)))*30,.2,.13*density,'sawtooth',0,760)}
function playMusicStep(){
 if(!audioContext||settings.musicVolume<=0||audioContext.state!=='running')return;
 const melody=[12,19,24,19,15,19,22,19,12,19,24,22,15,19,22,19],bass=[0,-5,-7,-3],root=110;
 let note=musicStep%melody.length,semitone=melody[note],frequency=root*Math.pow(2,semitone/12);
 playMusicTone(frequency,.5,.075,'triangle');playMusicTone(frequency*2,.32,.014,'sine');
 if(note%4===0){let bassFrequency=root*Math.pow(2,bass[Math.floor(note/4)]/12);playMusicTone(bassFrequency,1.25,.055,'sine')}
 musicStep++;
}
function updateMusicVolume(){
 if(!audioContext||!musicMaster)return;
 const now=audioContext.currentTime;musicMaster.gain.cancelScheduledValues(now);musicMaster.gain.setTargetAtTime(settings.musicVolume/100*.55,now,.06);
 if(settings.musicVolume<=0&&musicTimer){clearInterval(musicTimer);musicTimer=0}
 else if(settings.musicVolume>0&&musicUnlocked&&!musicTimer){playMusicStep();musicTimer=setInterval(playMusicStep,326)}
}
function updateSfxVolume(){if(!audioContext||!sfxMaster)return;const now=audioContext.currentTime;sfxMaster.gain.cancelScheduledValues(now);sfxMaster.gain.setTargetAtTime(settings.sfxVolume/100*.6,now,.04)}
function unlockMusic(){
 musicUnlocked=true;
 if(!audioContext){let AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass)return;try{audioContext=new AudioContextClass();musicMaster=audioContext.createGain();musicMaster.gain.value=0;musicMaster.connect(audioContext.destination);sfxMaster=audioContext.createGain();sfxMaster.gain.value=0;sfxMaster.connect(audioContext.destination)}catch(_){audioContext=null;musicMaster=null;sfxMaster=null;return}}
 if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});updateMusicVolume();updateSfxVolume();
}

function makeCrowdRenderer(){
 const gl=crowdCanvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:false});if(!gl)return null;
 const debug=gl.getExtension('WEBGL_debug_renderer_info'),renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'';
 if(/swiftshader|llvmpipe|softpipe/i.test(renderer))return null;
 const vertex=`#version 300 es
precision highp float;precision highp int;
uniform vec2 u_resolution;uniform vec2 u_center;uniform vec2 u_direction;
uniform float u_radius;uniform float u_time;uniform float u_directionSign;uniform float u_length;uniform float u_size;uniform float u_ordered;uniform float u_orderSpacing;uniform float u_orderBase;uniform float u_backgroundRoute;uniform float u_exitRoute;uniform float u_queueRoute;uniform float u_rearBaseY;uniform float u_queueHandoff;
uniform uint u_seed;uniform uint u_identitySalt;uniform float u_convergeAtFar;out float v_tone;
uint hash(uint n){n^=n>>16;n*=0x7feb352du;n^=n>>15;n*=0x846ca68bu;n^=n>>16;return n;}
float random01(uint n){return float(hash(n))/4294967295.0;}
vec2 queueFrontPoint(float flow,float lane,float spread,float phase){
 float progress=clamp(flow,0.0,1.0),edge=.5+.28*sin(progress*12.56+1.2)+.12*sin(progress*31.4+2.4),bend=.5+.38*sin(progress*8.8+3.2)+.12*cos(progress*22.0+1.8),along=max(0.0,flow)*u_length,split=min(1.0,progress*10.0);
 float side=(lane*progress*(1.2+edge*.35)+(spread-.5)*progress*.8+(bend-.5)*progress*.35+sin(progress*8.4+phase)*.06*progress)*clamp(u_length/3.55,.12,1.0)*split*${CROWD_PATH_WIDTH.toFixed(2)};
 return vec2(u_direction.x*.88+u_direction.x*along+u_direction.y*side,u_direction.y*.88+u_direction.y*along-u_direction.x*side);
}
vec2 queueRearPoint(float flow,float lane,float spread,float phase){
 float rearY=u_rearBaseY-.18*sin(flow*3.14159265)+(spread-.5)*.32+lane*.035+sin(flow*6.2831853+phase)*.04;
 return vec2((flow-.5)*${CROWD_REAR_PATH_LENGTH.toFixed(2)},rearY);
}
void main(){
 uint id=uint(gl_InstanceID)+u_seed;float u=random01(id*2u+1u+u_identitySalt),v=random01(id*2u+2u+u_identitySalt),phase=random01(id+17000u+u_identitySalt)*6.2831853;
 float streamRate=u_directionSign>0.0?${CROWD_EXIT_RATE.toFixed(2)}:${CROWD_STREAM_RATE.toFixed(2)};
 float flow;
 if(u_ordered>0.5)flow=u_queueHandoff+(1.0-u_queueHandoff)*max(0.0,u_orderBase+float(gl_InstanceID)*u_orderSpacing);
 else{flow=fract(u+u_directionSign*u_time*streamRate);if(u_directionSign<0.0&&u_backgroundRoute<0.5)flow=mix(${CROWD_HANDOFF_PROGRESS.toFixed(2)},1.0,flow);}
 float pathFlow=clamp(flow,0.0,1.0);
 float edge=.5+.28*sin(pathFlow*12.56+1.2)+.12*sin(pathFlow*31.4+2.4);
 float bend=.5+.38*sin(pathFlow*8.8+3.2)+.12*cos(pathFlow*22.0+1.8);
 float lane=u_backgroundRoute>0.5?(u<0.5?-1.0:1.0):((id&1u)==0u?-1.0:1.0);
 float along=max(0.0,flow)*u_length;
 float laneScale=clamp(u_length/3.55,0.12,1.0),farSplit=mix(1.0,(1.0-pathFlow)*3.0,u_convergeAtFar),split=min(1.0,min(pathFlow*10.0,farSplit));
 float side=(lane*pathFlow*(1.2+edge*.35)+(v-.5)*pathFlow*.8+(bend-.5)*pathFlow*.35+sin(pathFlow*8.4+phase)*.06*pathFlow)*laneScale*split*${CROWD_PATH_WIDTH.toFixed(2)};
 vec2 ground;
 if(u_exitRoute>0.5){
  ground=vec2(.51+pathFlow*u_length,-.8833459+lane*.035+(v-.5)*.03+sin(pathFlow*6.2831853+phase)*.015);
 }else if(u_backgroundRoute>0.5){
  float rearY=u_rearBaseY-.18*sin(pathFlow*3.14159265)+(v-.5)*.32+lane*.035+sin(pathFlow*6.2831853+phase)*.04;
  ground=vec2((pathFlow-.5)*u_length,rearY);
 }else if(u_queueRoute>0.5){
  ground=queueFrontPoint(flow,lane,v,phase);
 }else ground=vec2(u_direction.x*along+u_direction.y*side,u_direction.y*along-u_direction.x*side);
 vec2 point=u_center+vec2(ground.x*u_radius,ground.y*u_radius*${GROUND_Y_SCALE.toFixed(2)});
 vec2 clip=vec2(point.x/u_resolution.x*2.0-1.0,1.0-point.y/u_resolution.y*2.0);
 gl_Position=vec4(clip,0.0,1.0);float depthScale=mix(1.18-pathFlow*.52,.72,u_backgroundRoute);gl_PointSize=u_size*depthScale*(.9+random01(id*7u+3u+u_identitySalt)*.2);v_tone=.04+random01(id*13u+5u+u_identitySalt)*.13;
}`;
 const fragment=`#version 300 es
precision highp float;in float v_tone;out vec4 out_color;
float lineDistance(vec2 p,vec2 a,vec2 b){vec2 v=b-a;float t=clamp(dot(p-a,v)/dot(v,v),0.0,1.0);return length(p-a-t*v);}
void main(){
 vec2 p=vec2(gl_PointCoord.x,1.0-gl_PointCoord.y);
 bool head=dot((p-vec2(.5,.8))*vec2(1.0,1.25),(p-vec2(.5,.8))*vec2(1.0,1.25))<.0225;
 bool body=p.y>.32&&p.y<.69&&abs(p.x-.5)<.1;
 bool arms=lineDistance(p,vec2(.43,.59),vec2(.25,.4))<.045||lineDistance(p,vec2(.57,.59),vec2(.75,.4))<.045;
 bool legs=lineDistance(p,vec2(.43,.34),vec2(.36,.08))<.045||lineDistance(p,vec2(.57,.34),vec2(.64,.08))<.045;
 vec2 shadowPos=(p-vec2(.5,.075))/vec2(.33,.055);bool shadow=dot(shadowPos,shadowPos)<1.0;
 if(!(head||body||arms||legs||shadow))discard;
 float shade=shadow?.68:v_tone;out_color=vec4(vec3(shade),shadow?.68:.98);
}`;
 function shader(type,source){let s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){gl.deleteShader(s);return null}return s}
 const vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment);if(!vs||!fs)return null;
 const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return null}
 gl.useProgram(program);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);
 const names=['u_resolution','u_center','u_direction','u_radius','u_time','u_directionSign','u_length','u_size','u_seed','u_identitySalt','u_convergeAtFar','u_ordered','u_orderSpacing','u_orderBase','u_backgroundRoute','u_exitRoute','u_queueRoute','u_rearBaseY','u_queueHandoff'];
 const uniforms=Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(program,name)]));
 return {gl,program,uniforms,version:2};
}
function makeCrowdRendererWebGL1(){
 const gl=crowdCanvas.getContext('webgl',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:false})||crowdCanvas.getContext('experimental-webgl',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:false});if(!gl)return null;
 const debug=gl.getExtension('WEBGL_debug_renderer_info'),renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'';if(/swiftshader|llvmpipe|softpipe/i.test(renderer))return null;
 const vertex=`precision highp float;
attribute float a_index;uniform vec2 u_resolution;uniform vec2 u_center;uniform vec2 u_direction;
uniform float u_radius;uniform float u_time;uniform float u_directionSign;uniform float u_length;uniform float u_size;uniform float u_ordered;uniform float u_orderSpacing;uniform float u_orderBase;uniform float u_backgroundRoute;uniform float u_exitRoute;uniform float u_queueRoute;uniform float u_rearBaseY;uniform float u_queueHandoff;uniform float u_seed;uniform float u_identitySalt;uniform float u_convergeAtFar;varying float v_tone;
float random01(float n){return fract(sin(n*12.9898+u_seed*78.233)*43758.5453);}
vec2 queueFrontPoint(float flow,float lane,float spread,float phase){float progress=clamp(flow,0.0,1.0),edge=.5+.28*sin(progress*12.56+1.2)+.12*sin(progress*31.4+2.4),bend=.5+.38*sin(progress*8.8+3.2)+.12*cos(progress*22.0+1.8),along=max(0.0,flow)*u_length,split=min(1.0,progress*10.0),side=(lane*progress*(1.2+edge*.35)+(spread-.5)*progress*.8+(bend-.5)*progress*.35+sin(progress*8.4+phase)*.06*progress)*clamp(u_length/3.55,.12,1.0)*split*${CROWD_PATH_WIDTH.toFixed(2)};return vec2(u_direction.x*.88+u_direction.x*along+u_direction.y*side,u_direction.y*.88+u_direction.y*along-u_direction.x*side);}
vec2 queueRearPoint(float flow,float lane,float spread,float phase){float rearY=u_rearBaseY-.18*sin(flow*3.14159265)+(spread-.5)*.32+lane*.035+sin(flow*6.2831853+phase)*.04;return vec2((flow-.5)*${CROWD_REAR_PATH_LENGTH.toFixed(2)},rearY);}
void main(){
 float id=a_index+u_seed,u=random01(id*2.0+1.0+u_identitySalt),v=random01(id*2.0+2.0+u_identitySalt),phase=random01(id+17000.0+u_identitySalt)*6.2831853;
 float streamRate=u_directionSign>0.0?${CROWD_EXIT_RATE.toFixed(2)}:${CROWD_STREAM_RATE.toFixed(2)},flow;
 if(u_ordered>0.5)flow=u_queueHandoff+(1.0-u_queueHandoff)*max(0.0,u_orderBase+a_index*u_orderSpacing);
 else{flow=fract(u+u_directionSign*u_time*streamRate);if(u_directionSign<0.0&&u_backgroundRoute<0.5)flow=mix(${CROWD_HANDOFF_PROGRESS.toFixed(2)},1.0,flow);}
 float pathFlow=clamp(flow,0.0,1.0),edge=.5+.28*sin(pathFlow*12.56+1.2)+.12*sin(pathFlow*31.4+2.4),bend=.5+.38*sin(pathFlow*8.8+3.2)+.12*cos(pathFlow*22.0+1.8),lane=u_backgroundRoute>0.5?(u<.5?-1.0:1.0):(mod(id,2.0)<1.0?-1.0:1.0);
 float along=max(0.0,flow)*u_length,laneScale=clamp(u_length/3.55,.12,1.0),farSplit=mix(1.0,(1.0-pathFlow)*3.0,u_convergeAtFar),split=min(1.0,min(pathFlow*10.0,farSplit));
 float side=(lane*pathFlow*(1.2+edge*.35)+(v-.5)*pathFlow*.8+(bend-.5)*pathFlow*.35+sin(pathFlow*8.4+phase)*.06*pathFlow)*laneScale*split*${CROWD_PATH_WIDTH.toFixed(2)};
 vec2 ground;
 if(u_exitRoute>0.5)ground=vec2(.51+pathFlow*u_length,-.8833459+lane*.035+(v-.5)*.03+sin(pathFlow*6.2831853+phase)*.015);
 else if(u_backgroundRoute>0.5){float rearY=u_rearBaseY-.18*sin(pathFlow*3.14159265)+(v-.5)*.32+lane*.035+sin(pathFlow*6.2831853+phase)*.04;ground=vec2((pathFlow-.5)*u_length,rearY);}
 else if(u_queueRoute>0.5){
  ground=queueFrontPoint(flow,lane,v,phase);
 }
 else ground=vec2(u_direction.x*along+u_direction.y*side,u_direction.y*along-u_direction.x*side);
 vec2 point=u_center+vec2(ground.x*u_radius,ground.y*u_radius*${GROUND_Y_SCALE.toFixed(2)}),clip=vec2(point.x/u_resolution.x*2.0-1.0,1.0-point.y/u_resolution.y*2.0);
 gl_Position=vec4(clip,0.0,1.0);float depthScale=mix(1.18-pathFlow*.52,.72,u_backgroundRoute);gl_PointSize=u_size*depthScale*(.9+random01(id*7.0+3.0+u_identitySalt)*.2);v_tone=.04+random01(id*13.0+5.0+u_identitySalt)*.13;
}`;
 const fragment=`precision mediump float;varying float v_tone;
float lineDistance(vec2 p,vec2 a,vec2 b){vec2 v=b-a;float t=clamp(dot(p-a,v)/dot(v,v),0.0,1.0);return length(p-a-t*v);}
void main(){vec2 p=vec2(gl_PointCoord.x,1.0-gl_PointCoord.y);bool head=dot((p-vec2(.5,.8))*vec2(1.0,1.25),(p-vec2(.5,.8))*vec2(1.0,1.25))<.0225;bool body=p.y>.32&&p.y<.69&&abs(p.x-.5)<.1;bool arms=lineDistance(p,vec2(.43,.59),vec2(.25,.4))<.045||lineDistance(p,vec2(.57,.59),vec2(.75,.4))<.045;bool legs=lineDistance(p,vec2(.43,.34),vec2(.36,.08))<.045||lineDistance(p,vec2(.57,.34),vec2(.64,.08))<.045;vec2 shadowPos=(p-vec2(.5,.075))/vec2(.33,.055);bool shadow=dot(shadowPos,shadowPos)<1.0;if(!(head||body||arms||legs||shadow))discard;float shade=shadow?.68:v_tone;gl_FragColor=vec4(vec3(shade),shadow?.68:.98);}`;
 function shader(type,source){let s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){gl.deleteShader(s);return null}return s}
 const vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment);if(!vs||!fs)return null;
 const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return null}
 const indices=new Float32Array(CROWD_LIMIT_MAX);for(let i=0;i<indices.length;i++)indices[i]=i;const indexBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,indexBuffer);gl.bufferData(gl.ARRAY_BUFFER,indices,gl.STATIC_DRAW);
 const indexAttribute=gl.getAttribLocation(program,'a_index');gl.enableVertexAttribArray(indexAttribute);gl.vertexAttribPointer(indexAttribute,1,gl.FLOAT,false,0,0);gl.useProgram(program);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);
 const names=['u_resolution','u_center','u_direction','u_radius','u_time','u_directionSign','u_length','u_size','u_seed','u_identitySalt','u_convergeAtFar','u_ordered','u_orderSpacing','u_orderBase','u_backgroundRoute','u_exitRoute','u_queueRoute','u_rearBaseY','u_queueHandoff'];
 const uniforms=Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(program,name)]));return {gl,program,uniforms,version:1,indexBuffer,indexAttribute};
}
crowdRenderer=makeCrowdRenderer()||makeCrowdRendererWebGL1();
crowdCanvas.addEventListener('webglcontextlost',e=>{e.preventDefault();crowdRenderer=null});

const defaults = {money:0,total:0,promotion:0,gear:0,auto:0,door:0,blade:0,fee:0,group:0,rebirth:0,bus:0,subway:0,train:0,plane:0,routeRevision:0,flywheel:0,flywheelStored:0,gulpProgress:0,gulpTime:0,prizeTickets:0,prizeClock:0,prizePending:null,deliveryClock:0,deliveryFast:0,gearDiscount:0,research:0,ended:false,endingUnseen:false};
let S = {...defaults};
try { let old=JSON.parse(localStorage.getItem(KEY)); if(old && Number.isFinite(old.money)) S={...S,...old}; } catch (_) {}
// Older saves used `rebirth` as an automatic income bonus. Retain that bonus and
// offer the same amount as spendable energy once, without migrating it again.
if(!S.meta) S.meta={energy:S.rebirth||0,perks:{},branch:1,site:'main',points:0,contracts:{},records:[],reopens:0};
S.meta={energy:0,perks:{},branch:1,site:'main',points:0,contracts:{},records:[],reopens:0,adminSkips:[],...S.meta};
if(S.meta.controlHintSeen===undefined)S.meta.controlHintSeen=(S.meta.handTurns||0)>0;
S.meta.controlHintSeen=Boolean(S.meta.controlHintSeen);
if(!S.meta.perks||typeof S.meta.perks!=='object')S.meta.perks={};
if(!S.meta.contracts||typeof S.meta.contracts!=='object')S.meta.contracts={};
if(!Array.isArray(S.meta.records))S.meta.records=[];
S.meta.collections=S.meta.collections&&typeof S.meta.collections==='object'?S.meta.collections:{};
for(let shelf of ['guests','buildings','blades'])if(!S.meta.collections[shelf]||typeof S.meta.collections[shelf]!=='object')S.meta.collections[shelf]={};
if(!S.meta.achievements||typeof S.meta.achievements!=='object')S.meta.achievements={};
if((S.routeRevision||0)<1){S.train=(S.train||0)+(S.subway||0);S.subway=0;for(let id of ['bus','train','plane'])S[id]=Math.max(S[id]||0,S.promotion||0);S.routeRevision=1}
S.meta.totalAdmitted=Number.isFinite(S.meta.totalAdmitted)?S.meta.totalAdmitted:S.total;
S.meta.totalFlung=Number.isFinite(S.meta.totalFlung)?S.meta.totalFlung:(Number(S.flungTotal)||0);
S.meta.bestCombo=Number.isFinite(S.meta.bestCombo)?S.meta.bestCombo:(Number(S.bestCombo)||0);
S.runSeconds=Number(S.runSeconds)||0;S.upgradesBought=Number(S.upgradesBought)||0;S.flungTotal=Number(S.flungTotal)||0;S.bestCombo=Number(S.bestCombo)||0;
S.meta.totalUpgrades=Number.isFinite(S.meta.totalUpgrades)?S.meta.totalUpgrades:S.upgradesBought;
S.meta.totalPlaySeconds=Number.isFinite(S.meta.totalPlaySeconds)?S.meta.totalPlaySeconds:S.runSeconds;
S.meta.totalEarned=Number.isFinite(S.meta.totalEarned)?S.meta.totalEarned:0;

let speed=0, angle=INITIAL_DOOR_ANGLE, manualPending=0, queue=12, last=performance.now(), ui=0, drag=null, pointerPos=null, sinceDragMove=0, space=false, controllerHold=false,gamepadButtons=Object.create(null),gamepadRepeat=0,paused=false, manualCranking=false, bulkRepeat=false, bulkDelay=0, bulkInterval=0, toolbarLayoutKey='';
let crowdOverloadSeconds=0,crowdWarningCooldown=0;
let fling=0, flingTimer=0, lastTotal=S.total, rate=0, particles=[], vehicles=[], arrivalSources=[], people=[], flyingSuitcases=[],deliveryLoads=[],spawnCredit=0,crowdSpawnSerial=0,crowdQueueOffset=0,foregroundQueueCount=0,foregroundQueueOffset=0, time=0, transportClock=0,subwayClock=0,subwayEntrance=0,groundShake=0,finaleCamera=null;
let prizeAnimation=S.prizePending&&typeof S.prizePending==='object'?{...S.prizePending,resultAngle:angle}:null;
let specialQueue=[], eventClock=0, eventIndex=0, rushTime=0, festivalTime=0, expansionTime=0, repairTime=0, balloons=[], balloonClock=0;
const upgrades=[
 {id:'promotion',key:'1',name:'宣传',icon:'◖',base:25,scale:1.55,desc:'增加来客'},
 {id:'gear',key:'2',name:'齿轮',icon:'⚙',base:20,scale:1.65,desc:'提高转动力'},
 {id:'flywheel',key:'3',name:'飞轮',icon:'◉',base:120,scale:1.8,desc:'储存手动力并延长转动'},
 {id:'auto',key:'4',name:'自动驱动',icon:'◉',base:90,scale:1.7,desc:'自动转门'},
 {id:'rebirth',name:'重新开业',icon:'◉',desc:'获得旋转能量'},
 {id:'door',key:'5',name:'扩大门',icon:'⛶',base:180,scale:1.8,desc:'扩大容量'},
 {id:'blade',key:'6',name:'更换叶片',icon:'✣',base:25000,scale:2,desc:'更换叶片形状'},
 {id:'fee',key:'7',name:'入场费',icon:'▣',base:25,scale:1.65,desc:'提高收入'},
 {id:'group',key:'9',name:'团体入场',icon:'★',base:150,scale:2,desc:'增加接待人数'},
 {id:'research',name:'流体研究',icon:'▽',base:2500,scale:1.8,desc:'研究旋转门的一般解'}
];
const numberUnits=[[1e44,'载'],[1e40,'正'],[1e36,'涧'],[1e32,'沟'],[1e28,'穰'],[1e24,'秭'],[1e20,'垓'],[1e16,'京'],[1e12,'万亿'],[1e8,'亿'],[1e4,'万']];
function fmt(n){
 n=Number(n);if(!Number.isFinite(n))return n===Infinity||n===-Infinity?'∞':'0';if(n<0)return '-'+fmt(-n);
 if(n<1e4)return Math.floor(n).toLocaleString('zh-CN');
 let [factor,unit]=numberUnits.find(([value])=>n>=value)||[];if(!factor)return n.toExponential(2);
 let value=n/factor;if(value>=1e6)return value.toExponential(2)+unit;
 return value.toFixed(2).replace(/\.?0+$/,'')+unit;
}
const price=u=>Math.floor(u.base*Math.pow(u.scale,S[u.id])*(['promotion','bus','train','plane'].includes(u.id)?1-Math.min(.5,S.gearDiscount||0):1));
function upgradeUnlocked(id){
 if(id==='promotion'||id==='gear')return true;
 if(id==='flywheel')return S.gear>=1||S.flywheel>0;
 if(id==='auto')return true;
 if(id==='door')return S.promotion>=2||S.door>0;
 if(id==='blade')return S.door>=1||S.blade>0;
 if(id==='fee')return S.door>=2||S.fee>0;
 if(id==='group')return S.door>=4||S.group>0;
 if(id==='rebirth')return S.ended||S.meta.reopens>0||S.rebirth>0;
 if(id==='research')return perk('flowLab');
 return false;
}
function upgradeMaxLevel(id){if(id==='blade')return 9;if(id==='group')return groupAdmissionCap();return Infinity}
function upgradeMaxed(id){let max=upgradeMaxLevel(id);return Number.isFinite(max)&&S[id]>=max}
function upgradeVisible(id){return ['promotion','gear','flywheel','auto','door','blade'].includes(id)||upgradeUnlocked(id)}
const toolbarIcons={
 promotion:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h4l9 5V5l-9 5H3zM7 14l2 6h3l-2-6M19 9c1.4 1 1.4 5 0 6"/></svg>',
 gear:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.6 2.8h4.8l.6 2.1 1.5.7 1.9-1 3.1 3.1-1 1.9.7 1.5 2.1.6v4.8l-2.1.6-.7 1.5 1 1.9-3.1 3.1-1.9-1-1.5.7-.6 2.1H9.6L9 20.9l-1.5-.7-1.9 1-3.1-3.1 1-1.9-.7-1.5-2.1-.6v-4.8l2.1-.6.7-1.5-1-1.9 3.1-3.1 1.9 1 1.5-.7z" transform="translate(1 -1) scale(.92)"/><circle cx="12" cy="12" r="3"/></svg>',
 flywheel:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7"/><path d="M12 6V3m0 0h4M12 13l3-3M6 18l-2 2m14-2 2 2"/></svg>',
 auto:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2 5 13h5l-1 9 10-13h-6z"/></svg>',
 rebirth:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.7-4L3 10m0-6v6h6M4 13a8 8 0 0 0 14.7 4L21 14m0 6v-6h-6"/></svg><span class="rebirth-label">重开</span>',
 door:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M3 3l6 6m7-6h5v5m0-5-6 6M8 21H3v-5m0 5 6-6m7 6h5v-5m0 5-6-6"/></svg>',
 blade:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12C8 10 8 5 12 3c3 4 3 7 0 9Zm0 0c2-4 7-4 9 0-4 3-7 3-9 0Zm0 0c4 2 4 7 0 9-3-4-3-7 0-9Zm0 0c-2 4-7 4-9 0 4-3 7-3 9 0Z"/><circle cx="12" cy="12" r="1.5"/></svg>',
 fee:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M6 9c1.7 0 2-1 2-1m8 8c1.7 0 2 1 2 1"/><circle cx="12" cy="12" r="2.5"/></svg>',
 group:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.5 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.5 6.3-.9z"/></svg>',
 research:'<svg class="upgrade-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15c2.8-8 5-8 8-2s5 6 8-4M4 19c3-2 5-2 8 0s5 2 8-1"/><circle cx="4" cy="15" r="1.3"/><circle cx="20" cy="9" r="1.3"/></svg>'
};
const buildingStages=[
 {level:0,name:'街角小店'}, {level:2,name:'百货商店'},
 {level:4,name:'地铁站'}, {level:6,name:'火车站'},
 {level:8,name:'总部大楼'}, {level:10,name:'机场航站楼'},
 {level:12,name:'城市地标'}
];
function buildingStage(level=S.door){return buildingStages.reduce((last,stage)=>level>=stage.level?stage:last,buildingStages[0])}
function doorCapacity(){return Math.max(4,Math.round(4*Math.pow(200,Math.max(0,S.door)/12)))}
function doorCounterLabel(count){return fmt(count)+' / '+fmt(doorCapacity())}
function upgradeEffect(id,level=S[id]){
 if(id==='promotion'){let flow=.8*Math.pow(1.5,Math.min(level,45));return '基础来客 '+(flow<10?flow.toFixed(1):fmt(flow))+' 人/秒'}
 if(id==='gear')return '按住转门 '+(manualSpeedCap()*(.6+.4*Math.min(level/10,1))).toFixed(1)+' rad/s';
 if(id==='flywheel')return '飞轮容量 '+(Math.max(0,level)*8).toFixed(0)+' rad';
 if(id==='auto')return '自动转速 '+Math.min(10,Math.max(0,level)*.65*autoMultiplier()).toFixed(1)+' rad/s';
 if(id==='door')return '门容量 '+Math.max(4,Math.round(4*Math.pow(200,Math.max(0,level)/12)))+' 人';
 if(id==='blade')return '叶片 '+bladeShapeName(level)+' · '+doorBladeCount(level)+' 片';
 if(id==='fee')return '基础入场费 '+fmt(BASE_ADMISSION_FARE+level)+' / 人';
 if(id==='group')return '每组代表 '+fmt(Math.pow(2,Math.min(level,20))*Math.max(1,Math.floor(Math.pow(10000,perk('groupAdmission')/3))))+' 人';
 if(id==='research')return '研究收入 '+(1+Math.min(2,level*.12)).toFixed(2)+'×';
 return '等级 '+level;
}
function upgradeEffectPreview(id,level=S[id]){let max=upgradeMaxLevel(id);return Number.isFinite(max)&&level>=max?upgradeEffect(id,level)+' · Max':upgradeEffect(id,level)+' → '+upgradeEffect(id,Math.min(level+1,max))}

function save(){S.deliveryLoads=deliveryLoads.filter(load=>!load.done);try{localStorage.setItem(KEY,JSON.stringify(S))}catch(_){}}
function earnMoney(amount){if(!(amount>0))return;playTillChime(amount);S.money+=amount;S.meta.totalEarned=(S.meta.totalEarned||0)+amount;checkGameAchievements(true)}
function countUpgrade(){S.meta.totalUpgrades=(S.meta.totalUpgrades||0)+1;checkGameAchievements(true)}
function say(t){let n=$('#notice');n.textContent=t;n.style.display='block';$('#tip').style.display='none';clearTimeout(say.timer);say.timer=setTimeout(()=>{n.style.display='none';renderUI()},1800)}
function renderUI(){
 checkGameAchievements();
 // The official opening frame shows the rotor guide and low-traffic badge,
 // but no floating text prompt over the playfield.
 $('#hint').hidden=true;
 $('#branchLabel').hidden=true;$('#branchLabel').style.display='none';
 $('#money').textContent=fmt(S.money); $('#total').textContent=fmt(S.total); $('#rate').textContent=fmt(rate);
 $('#percent').textContent=(S.total/HUMANITY*100).toFixed(6);
 const visibleUpgrades=upgrades.filter(u=>upgradeVisible(u.id)),toolbar=$('#toolbar'),layoutKey=visibleUpgrades.map(u=>u.id).join('|');
 if(layoutKey!==toolbarLayoutKey){
  toolbar.innerHTML=visibleUpgrades.map(u=>`<div class="item ${u.id==='rebirth'?'rebirth':''}"><button data-id="${u.id}" aria-label="${u.name}">${toolbarIcons[u.id]||u.icon}</button>${u.key?`<span class="num">${u.key}</span>`:''}<span class="new-badge" aria-hidden="true">NEW</span><span class="name">${u.name}</span><span class="cost"></span></div>`).join('');
  toolbarLayoutKey=layoutKey;
  toolbar.querySelectorAll('[data-id]').forEach(b=>{
   const id=b.dataset.id;
   b.onclick=()=>{if(!bulkRepeat)buy(id);bulkRepeat=false};
   b.oncontextmenu=e=>{if(!perk('adminTeam'))return;e.preventDefault();let skips=new Set(S.meta.adminSkips||[]);if(skips.has(id))skips.delete(id);else skips.add(id);S.meta.adminSkips=[...skips];save();renderUI();say(skips.has(id)?'行政团队：已跳过 '+upgrades.find(u=>u.id===id)?.name:'行政团队：恢复购买 '+upgrades.find(u=>u.id===id)?.name)};
   b.onpointerdown=()=>{if(!perk('bulkApproval'))return;clearBulkBuy();bulkRepeat=false;bulkDelay=setTimeout(()=>{bulkRepeat=true;bulkInterval=setInterval(()=>buy(id),130)},380)};
  });
 }
 let visitorStatus=toolbar.querySelector('.visitor-status');
 if(!visitorStatus){visitorStatus=document.createElement('span');visitorStatus.className='visitor-status';visitorStatus.textContent='需要访客';visitorStatus.setAttribute('aria-live','polite');toolbar.append(visitorStatus)}
 for(let u of visibleUpgrades){
  const b=toolbar.querySelector(`[data-id="${u.id}"]`),reb=u.id==='rebirth',routeMenu=u.id==='promotion'&&S.promotion>=routePromotionLevel(),maxed=upgradeMaxed(u.id),c=reb?Math.floor(Math.sqrt(S.total/1000)):price(u),can=upgradeUnlocked(u.id)&&!maxed;
  const badge=b.parentElement.querySelector('.new-badge');badge.hidden=S[u.id]>0||['promotion','gear','auto','rebirth'].includes(u.id);
  const skipped=perk('adminTeam')&&(S.meta.adminSkips||[]).includes(u.id),description=u.id==='blade'?'叶片：'+bladeShapeName():u.desc;
  b.disabled=!can;b.className=skipped?'admin-skipped':'';b.title=`${description} · ${upgradeEffectPreview(u.id)}${skipped?' · 行政团队已跳过':''}`;b.setAttribute('aria-label',u.name);
  b.parentElement.querySelector('.cost').textContent=maxed?'Max':reb?'◉ +'+c:(routeMenu?'路线':'◉ '+fmt(c));
 }
 let active=[];if(rushTime>0)active.push('客流高峰 '+Math.ceil(rushTime)+'秒');if(expansionTime>0)active.push('扩建庆典 +60% 来客 '+Math.ceil(expansionTime)+'秒');if(festivalTime>0)active.push('节庆票价 +50% '+Math.ceil(festivalTime)+'秒');if(repairTime>0)active.push('维修机器人 +50% 自动驱动 '+Math.ceil(repairTime)+'秒');
 if(S.gulpTime>0)active.push('吸客 '+Math.ceil(S.gulpTime)+'秒');
 let flywheelCharged=S.flywheel>0&&S.flywheelStored>.01,gulpCharged=perk('gulp')&&(S.gulpProgress>0||S.gulpTime>0),prizeReady=perk('prizeDraw')&&(S.prizeTickets>0||Boolean(prizeAnimation)),mechanics=$('#mechanics');mechanics.hidden=!(flywheelCharged||gulpCharged||prizeReady);
 $('#flywheelRow').hidden=!flywheelCharged;$('#flywheelFill').style.width=(flywheelCapacity()?Math.min(100,S.flywheelStored/flywheelCapacity()*100):0)+'%';
 $('#gulpRow').hidden=!gulpCharged;$('#gulpFill').style.width=Math.min(100,S.gulpProgress/8*100)+'%';$('#gulpText').textContent=S.gulpTime>0?'吸客中 '+Math.ceil(S.gulpTime)+'秒':Math.floor(S.gulpProgress*100/8)+'%';
 $('#prizeRow').hidden=!prizeReady;$('#prizeDraw').textContent=prizeAnimation?'🎟 转盘中':`🎟 ${S.prizeTickets}/3 · 抽奖`;$('#prizeDraw').disabled=S.prizeTickets<=0||Boolean(prizeAnimation);
 $('#prizeDraw').onclick=drawPrize;
 if($('#researchRow'))$('#researchRow').hidden=!perk('flowLab');
 const incomingCount=Math.max(0,queue)+arrivalSources.reduce((sum,source)=>sum+Math.max(0,source.remaining||0),0)+specialQueue.length+vehicles.reduce((sum,vehicle)=>sum+(vehicle.unloaded?0:Math.max(0,vehicle.passengers||0)),0)+people.reduce((sum,person)=>sum+(person.state==='approach'?person.weight||1:0),0);
 visitorStatus.textContent=incomingCount>0?'客流较少':'需要访客';visitorStatus.hidden=incomingCount>=20;
 let status=$('#eventStatus');status.textContent=active.join(' · ');status.style.display=active.length?'block':'none';$('#tip').style.display='none';
 $('#combo').style.display=flingTimer>0?'block':'none'; $('#combo').innerHTML='甩飞 × '+fmt(fling)+' <small>+'+Math.round(comboBonus()*100)+'%</small>';
}
function buy(id){
 let u=upgrades.find(a=>a.id===id); if(!u||!upgradeUnlocked(id)||upgradeMaxed(id))return;
 if(id==='promotion' && S.promotion>=routePromotionLevel()){openRoutes();return}
 if(id==='rebirth'){if(S.ended||S.meta.reopens>0||S.rebirth>0)openWorkshop();return}else{
  let c=price(u); if(S.money<c)return;let previousStage=buildingStage(),previousEffect=upgradeEffect(id);S.money-=c; S[id]++;S.upgradesBought++;countUpgrade();
  if(id==='door')recordBuildingCollection();if(id==='blade')recordBladeCollection();if(id==='research')unlockAchievement('generalSolution',true);checkGameAchievements(true);
  if(id==='gear'&&contract('gearGuild'))S.gearDiscount=Math.min(.5,(S.gearDiscount||0)+.1);
  if(id==='door'&&contract('expansionCelebration'))expansionTime=60;
  let nextStage=buildingStage(),upgradeLabel=id==='door'&&nextStage!==previousStage?'门店扩建：'+nextStage.name:u.name+' 升至 '+S[id]+' 级';say(upgradeLabel+' · '+previousEffect+' → '+upgradeEffect(id));
 }
 save(); renderUI();
}
function clearBulkBuy(){clearTimeout(bulkDelay);clearInterval(bulkInterval);bulkDelay=0;bulkInterval=0;if(bulkRepeat)setTimeout(()=>bulkRepeat=false,0)}
addEventListener('pointerup',clearBulkBuy);addEventListener('pointercancel',clearBulkBuy);addEventListener('blur',clearBulkBuy);
function buyCheapest(){
 let candidates=upgrades.filter(u=>upgradeUnlocked(u.id)&&!upgradeMaxed(u.id)&&u.id!=='rebirth'&&u.id!=='research'&&!(u.id==='promotion'&&S.promotion>=routePromotionLevel())&&!(S.meta.adminSkips||[]).includes(u.id)).map(u=>({u,c:price(u)})).filter(v=>S.money>=v.c).sort((a,b)=>a.c-b.c);
 if(candidates.length){buy(candidates[0].u.id);say('行政团队：已购买 '+candidates[0].u.name)}else say('行政团队：目前没有可购买的升级');
}
function resize(){let d=Math.min(devicePixelRatio||1,2);canvas.width=innerWidth*d;canvas.height=innerHeight*d;actorCanvas.width=innerWidth*d;actorCanvas.height=innerHeight*d;crowdDetailCanvas.width=innerWidth*d;crowdDetailCanvas.height=innerHeight*d;crowdCanvas.width=innerWidth*d;crowdCanvas.height=innerHeight*d;sceneCtx.setTransform(d,0,0,d,0,0);actorCtx.setTransform(d,0,0,d,0,0);crowdDetailCtx.setTransform(d,0,0,d,0,0);ctx=sceneCtx;if(crowdRenderer){crowdRenderer.gl.viewport(0,0,crowdCanvas.width,crowdCanvas.height);crowdRenderer.gl.useProgram(crowdRenderer.program)}}
addEventListener('resize',resize); resize();
function baseGeo(){
 let w=innerWidth,h=innerHeight,cap=12+(perk('expansionPermit')?4:0),r=Math.min(w*.144,h*.256,280)*(1+Math.min(S.door,cap)*.04);
 if(w<700)r=Math.min(w*.34,h*.24,260)*(1+Math.min(S.door,cap)*.025);
 r*=settings.zoom;return {w,h,x:w*.5,y:h*.445,r};
}
function geo(){
 let frame=baseGeo(),camera=finaleCamera;if(!camera)return frame;
 if(camera.phase==='return'){
  let progress=Math.max(0,Math.min(1,camera.t/camera.duration)),ease=progress*progress*(3-2*progress),zoom=camera.frame.zoom+(1-camera.frame.zoom)*ease;
  return {...frame,x:camera.frame.x+(frame.x-camera.frame.x)*ease,y:camera.frame.y+(frame.y-camera.frame.y)*ease,r:frame.r*zoom};
 }
 let r=frame.r*camera.zoom,target=camera.target;
 return {...frame,x:frame.w*.5-(target?.x||0)*r,y:frame.h*.55-(target?.y||0)*r*GROUND_Y_SCALE,r};
}
function finishEndingPresentation(){finaleCamera=null;document.body.classList.remove('finale-active');paused=true;showRecord();save();renderUI();$('#endingModal').classList.add('open')}
function startFinaleCamera(visitor){
 S.endingUnseen=true;clearManualInput();
 if(!settings.followLastGuest||!visitor){finishEndingPresentation();return}
 finaleCamera={phase:'follow',t:0,duration:1.9,zoom:.48,target:visitor};
 document.body.classList.add('finale-active');paused=false;save();
}
function advanceFinaleCamera(dt){
 let camera=finaleCamera;if(!camera)return;
 camera.t+=dt;
 if(camera.phase==='follow'&&((camera.t>=.5&&camera.target?.state==='done')||camera.t>=3.2)){
  let frame=geo(),normal=baseGeo();camera.frame={x:frame.x,y:frame.y,zoom:frame.r/normal.r};camera.phase='return';camera.t=0;
 }else if(camera.phase==='return'&&camera.t>=camera.duration)finishEndingPresentation();
}
function returnFinaleCameraToDoor(){
 if(!finaleCamera)return false;
 let camera=finaleCamera,frame=geo(),normal=baseGeo();camera.frame={x:frame.x,y:frame.y,zoom:frame.r/normal.r};camera.phase='return';camera.t=0;camera.duration=.45;return true;
}
function controllerButtonDown(pad,index){let button=pad?.buttons?.[index];return Boolean(button&&(button.pressed||Number(button.value)>.35))}
function controllerControls(){
 let modal=document.querySelector('.modal.open'),scope=modal||$('#toolbar');
 return [...scope.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled)')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
}
function controllerNavigate(direction){
 let controls=controllerControls();if(!controls.length)return;
 let active=document.activeElement,index=controls.indexOf(active);
 if(index>=0&&active instanceof HTMLInputElement&&active.type==='range'&&Math.abs(direction)===1){let step=Number(active.step)||1,min=Number(active.min),max=Number(active.max),next=Math.max(min,Math.min(max,Number(active.value)+direction*step));if(next!==Number(active.value)){active.value=String(next);active.dispatchEvent(new Event('input',{bubbles:true}))}return}
 controls[(index+direction+controls.length)%controls.length].focus();
}
function controllerActivate(){let controls=controllerControls(),active=document.activeElement;if(controls.includes(active)){active.click();return}controls[0]?.focus()}
function controllerBack(){
 if(finaleCamera){returnFinaleCameraToDoor();return}
 for(let [selector,id] of [['#routesModal.open','#closeRoutes'],['#settingsModal.open','#closeSettings'],['#collectionModal.open','#closeCollection'],['#branchModal.open','#closeBranch'],['#workshopModal.open','#closeWorkshop']])if($(selector)){$(id).click();return}
 if($('#modal').classList.contains('open'))$('#resume').click();
}
function adjustControllerZoom(direction){
 if(finaleCamera){returnFinaleCameraToDoor();return}
 if(paused)return;
 settings.zoom=Math.max(.6,Math.min(1.4,Math.round((settings.zoom+direction*.05)*20)/20));if(settings.zoom<=.6)unlockAchievement('birdsEyeView',true);saveSettings();draw();
}
function pollController(dt){
 let pad=null;try{pad=[...(navigator.getGamepads?.()||[])].find(candidate=>candidate&&candidate.connected!==false)}catch{}
 if(!pad){controllerHold=false;gamepadButtons=Object.create(null);gamepadRepeat=0;return}
 const buttonCount=Math.max(pad.buttons?.length||0,16),down=Array.from({length:buttonCount},(_,i)=>controllerButtonDown(pad,i)),rising=i=>Boolean(down[i]&&!gamepadButtons[i]);
 controllerHold=down[7]&&!paused&&!finaleCamera;
 if(rising(6)&&!paused&&!finaleCamera){for(let i=balloons.length-1;i>=0;i--){let b=balloons[i],x=innerWidth*b.x,y=innerHeight*b.y-b.t*12;if(x>=0&&x<=innerWidth&&y>=0&&y<=innerHeight){popBalloon(i);break}}}
 if(rising(4))adjustControllerZoom(-1);if(rising(5))adjustControllerZoom(1);
 if(rising(9)){if(finaleCamera)returnFinaleCameraToDoor();else if(paused){if($('#modal').classList.contains('open'))$('#resume').click();else controllerBack()}else $('#pause').click()}
 if(rising(0)&&paused&&!finaleCamera)controllerActivate();if(rising(1))controllerBack();
 let nav=0,axes=pad.axes||[],horizontal=Math.abs(axes[0]||0)>.65,vertical=Math.abs(axes[1]||0)>.65;
 if(rising(12)||rising(14))nav=-1;else if(rising(13)||rising(15))nav=1;
 else if((horizontal||vertical)&&gamepadRepeat<=0){nav=((axes[0]||0)<-.65||(axes[1]||0)<-.65)?-1:1;gamepadRepeat=.2}else gamepadRepeat=Math.max(0,gamepadRepeat-dt);
 if(nav)controllerNavigate(nav);
 gamepadButtons=Object.fromEntries(down.map((pressed,index)=>[index,pressed]));
}
function pos(e){let g=geo();return {a:Math.atan2((e.clientY-g.y)/GROUND_Y_SCALE,e.clientX-g.x),d:Math.hypot(e.clientX-g.x,(e.clientY-g.y)/GROUND_Y_SCALE)}}
canvas.onpointerdown=e=>{if(paused||finaleCamera)return;if(popBalloonAt(e.clientX,e.clientY))return;let p=pos(e);if(p.d<geo().r*1.3){drag=p.a;pointerPos={x:e.clientX,y:e.clientY};sinceDragMove=0;canvas.setPointerCapture(e.pointerId)}};
canvas.onpointermove=e=>{
 if(drag===null||paused||finaleCamera)return;
 pointerPos={x:e.clientX,y:e.clientY};let p=pos(e),d=p.a-drag;if(d>Math.PI)d-=Math.PI*2;if(d< -Math.PI)d+=Math.PI*2;
 // Forward strokes drive the flywheel, backward strokes brake it.
 if(d>0)speed=Math.min(manualSpeedCap(),speed+d*(1.8+S.gear*.2)*manualMultiplier()); else speed=Math.max(0,speed+d*(1.8+S.gear*.2));
 if(Math.abs(d)>.005)sinceDragMove=0;if(d>0){manualPending=Math.min(1.2,manualPending+d*.35);registerManualWork(d)}else if(d<-.005)unlockAchievement('wrongWay',true);drag=p.a;
};
canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;pointerPos=null;sinceDragMove=0};
canvas.addEventListener('wheel',e=>{if(finaleCamera){e.preventDefault();returnFinaleCameraToDoor();draw();return}if(paused||drag!==null)return;e.preventDefault();settings.zoom=Math.max(.6,Math.min(1.4,Math.round((settings.zoom+(e.deltaY<0?.05:-.05))*20)/20));if(settings.zoom<=.6)unlockAchievement('birdsEyeView',true);saveSettings();draw()}, {passive:false});
addEventListener('keydown',e=>{
 if($('#routesModal').classList.contains('open')){
  if(e.key==='Escape'||e.key==='1'){$('#closeRoutes').click();return}
  if(/^[2-5]$/.test(e.key)){let route=routes[Number(e.key)-2],button=route&&$(`[data-route="${route.id}"]`);if(button&&!button.disabled)button.click()}
  return;
 }
 if(paused||finaleCamera)return;if(e.code==='Space'){e.preventDefault();space=true}if(e.key.toLowerCase()==='c'&&perk('adminTeam'))buyCheapest();if(/^[1-9]$/.test(e.key)){let u=upgrades.find(v=>v.key===e.key);if(u)buy(u.id)}
});
addEventListener('keyup',e=>{if(e.code==='Space')space=false});
addEventListener('blur',()=>{space=false;controllerHold=false;gamepadButtons=Object.create(null);drag=null;pointerPos=null;sinceDragMove=0});
const routes=[{id:'promotion',name:'步行访客',base:10,scale:1.55},{id:'bus',name:'公交车',base:150,scale:1.8},{id:'train',name:'列车',base:1500,scale:2},{id:'plane',name:'飞机',base:15000,scale:2.2}];
function clearManualInput(){space=false;controllerHold=false;drag=null;pointerPos=null;sinceDragMove=0;manualPending=0}
const siteRouteInfo={
 seaside:{promotion:['海滩步行客','访客从海滩两端沿岸走来','♟'],bus:['水上出租','近岸接驳，带来小批访客','⌁'],train:['登陆船','沿海滩卸下成群访客','⚓'],plane:['游轮','从海上带来大量访客','◉']},
 luxury:{promotion:['到店顾客','顾客步行进入精品店','♟'],bus:['轿车','精品店门前接送访客','▰'],train:['豪华大巴','一次送来一大群顾客','▰'],plane:['贵宾车队','贵宾会等旋转门降速后下车','♛']},
 airport:{promotion:['航站楼旅客','旅客从航站楼两端步行到达','♟'],bus:['战斗机','战机靠泊后释放旅客','✦'],train:['客机','航班沿停机坪送来乘客','✈'],plane:['大型客机','宽体客机带来最多旅客','✈']}
};
function routeLabel(id){
 return siteRouteInfo[S.meta.site]?.[id]?.[0]||routes.find(r=>r.id===id)?.name||id;
}
function routePassengerCount(route){
 let routeBonus=(1+.357*Math.min(perk('busRoutes'),3))*(contract('busRoutes')?1.357:1)*(1+contract('promotion')*.25),n=route.amount*Math.pow(1.5,Math.min(S[route.id]-1,45))*routeBonus;
 return S.meta.site==='luxury'&&route.id==='plane'?Math.min(10,Math.max(3,Math.round(n))):n;
}
function openRoutes(){paused=true;clearManualInput();$('#routesModal').classList.add('open');renderRoutes()}
function renderRoutes(){
 $('#routes').innerHTML=routes.map(r=>{let c=price(r),info=siteRouteInfo[S.meta.site]?.[r.id],label=routeLabel(r.id),description=info?.[1]||'增加这条路线带来的访客',icon=info?.[2]||'◖';return `<button data-route="${r.id}" ${S.money<c?'disabled':''}><b><span class="route-icon">${icon}</span>${label} · Lv.${S[r.id]}　◉ ${fmt(c)}</b><small>${description}</small></button>`}).join('');
 document.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>{let r=routes.find(v=>v.id===b.dataset.route),c=price(r);if(S.money>=c){S.money-=c;S[r.id]++;S.upgradesBought++;countUpgrade();save();renderRoutes();renderUI();say(routeLabel(r.id)+' 升级成功')}});
}
$('#endless').onclick=()=>{S.endingUnseen=false;save();paused=false;last=performance.now();$('#endingModal').classList.remove('open')};
$('#closeRoutes').onclick=()=>{paused=false;last=performance.now();$('#routesModal').classList.remove('open')};
$('#routesModal').oncontextmenu=e=>{e.preventDefault();$('#closeRoutes').click()};
$('#pause').onclick=()=>{if(finaleCamera)return;paused=true;clearManualInput();$('#pauseBranch').hidden=!S.meta.records.some(r=>r.branch===S.meta.branch);$('#modal').classList.add('open')};
$('#resume').onclick=()=>{paused=false;last=performance.now();$('#modal').classList.remove('open')};
function applySettings(){
 const pageTone=settings.theme==='dark'?0:Math.round(255*settings.brightness/100);
 document.documentElement.style.backgroundColor=`rgb(${pageTone},${pageTone},${pageTone})`;
 document.body.style.backgroundColor='transparent';
 document.body.style.filter=(settings.theme==='dark'?'invert(1) ':'')+'brightness('+(settings.brightness/100)+')';
 $('#themeSelect').value=settings.theme;$('#brightness').value=settings.brightness;$('#brightnessValue').textContent=settings.brightness+'%';
 $('#musicVolume').value=settings.musicVolume;$('#musicVolumeValue').textContent=settings.musicVolume+'%';updateMusicVolume();
 $('#sfxVolume').value=settings.sfxVolume;$('#sfxVolumeValue').textContent=settings.sfxVolume+'%';updateSfxVolume();
 $('#rotationAssist').checked=settings.rotationAssist;$('#followLastGuest').checked=settings.followLastGuest;
 $('#zoom').value=Math.round(settings.zoom*100);$('#zoomValue').textContent=Math.round(settings.zoom*100)+'%';$('#crowdLimit').value=String(settings.crowdLimit);$('#crowdLimitValue').textContent=fmt(settings.crowdLimit);
 draw();
}
$('#settingsButton').onclick=()=>{$('#modal').classList.remove('open');$('#settingsModal').classList.add('open');applySettings()};
$('#collectionButton').onclick=()=>{$('#modal').classList.remove('open');$('#collectionModal').classList.add('open');renderCollection()};
$('#closeCollection').onclick=()=>{$('#collectionModal').classList.remove('open');$('#modal').classList.add('open')};
$('#closeSettings').onclick=()=>{$('#settingsModal').classList.remove('open');$('#modal').classList.add('open')};
$('#themeSelect').onchange=e=>{settings.theme=e.target.value==='dark'?'dark':'light';if(settings.theme==='dark')unlockAchievement('lightsOut',true);saveSettings();applySettings()};
$('#brightness').oninput=e=>{settings.brightness=Math.max(60,Math.min(100,Number(e.target.value)));saveSettings();applySettings()};
$('#musicVolume').oninput=e=>{settings.musicVolume=Math.max(0,Math.min(100,Number(e.target.value)));$('#musicVolumeValue').textContent=settings.musicVolume+'%';saveSettings();updateMusicVolume()};
$('#sfxVolume').oninput=e=>{settings.sfxVolume=Math.max(0,Math.min(100,Number(e.target.value)));$('#sfxVolumeValue').textContent=settings.sfxVolume+'%';saveSettings();updateSfxVolume()};
$('#rotationAssist').onchange=e=>{settings.rotationAssist=e.target.checked;saveSettings()};
$('#followLastGuest').onchange=e=>{settings.followLastGuest=e.target.checked;saveSettings()};
$('#zoom').oninput=e=>{settings.zoom=Math.max(.6,Math.min(1.4,Number(e.target.value)/100));if(settings.zoom<=.6)unlockAchievement('birdsEyeView',true);saveSettings();applySettings()};
$('#crowdLimit').oninput=e=>{$('#crowdLimitValue').textContent=fmt(Number(e.target.value))};$('#crowdLimit').onchange=e=>{settings.crowdLimit=normalizeCrowdLimit(e.target.value);saveSettings();applySettings()};
document.addEventListener('pointerdown',unlockMusic,{once:true,capture:true});document.addEventListener('keydown',unlockMusic,{once:true,capture:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&musicUnlocked&&audioContext?.state==='suspended')audioContext.resume().catch(()=>{})});
$('#reset').onclick=()=>{if(confirm('确定清除所有进度并重新开始？')){localStorage.removeItem(KEY);location.reload()}};

const perkCategories=[['opening','开业'],['crank','曲柄'],['scale','规模'],['office','总部']];
const perkIcons={opening:'◉',regulars:'◖',gearbox:'⚙',spareMotor:'ϟ',flywheel:'◉',feeNegotiation:'▣',crank:'↻',comboBoost:'★',breathing:'Ⅱ',flywheelMastery:'◉',speedingLicense:'✣',prizeDraw:'◉',gulp:'♙',groupAdmission:'♟',busRoutes:'›',vipInvitations:'♛',giantInvitation:'♟',expansionPermit:'⛶',flowLab:'▽',bulkApproval:'‹',adminTeam:'✓',patentRoyalties:'◉',deliveryContract:'⚒',adDrone:'✣'};
const perkDefs=[
 {id:'opening',category:'opening',name:'开张基金',desc:'重新开业时获得启动资金',base:10,max:5},
 {id:'regulars',category:'opening',name:'常客',desc:'开业时宣传升至 Lv.2',base:3,max:1},
 {id:'gearbox',category:'opening',name:'旧齿轮箱',desc:'开业时齿轮升至 Lv.3',base:4,max:1},
 {id:'spareMotor',category:'opening',name:'备用马达',desc:'开业时自动驱动升至 Lv.1',base:4,max:1},
 {id:'flywheel',category:'opening',name:'飞轮仓库',desc:'开业时自带 Lv.1 飞轮',base:6,max:1},
 {id:'feeNegotiation',category:'opening',name:'票价谈判',desc:'入场费乘数提升',base:11.25,max:10},
 {id:'crank',category:'crank',name:'手摇大师',desc:'手动转门时入场费提高；Lv.3 +80%',base:3.75,max:10},
 {id:'comboBoost',category:'crank',name:'甩飞连击',desc:'连击收入加成上限提高；Lv.3 +40%',base:6.25,max:5},
 {id:'breathing',category:'crank',name:'喘息空间',desc:'连击持续时间延长；每级 +0.3 秒',base:6,max:3},
 {id:'flywheelMastery',category:'crank',name:'飞轮精通',desc:'松手后的滑行时间延长；Lv.3 ×2.44',base:7.5,max:4},
 {id:'speedingLicense',category:'crank',name:'超速许可',desc:'手动转门最高速度提高至自动上限的 130%',base:8,max:1},
 {id:'prizeDraw',category:'crank',name:'开业抽奖',desc:'每 4 分钟得一张票，最多 3 张；可抽 25 分钟收入',base:12,max:1},
 {id:'gulp',category:'crank',name:'吸客装置',desc:'手动转动八圈后吸引访客 25 秒',base:20,max:1},
 {id:'groupAdmission',category:'scale',name:'团体入场',desc:'每个小人代表更多访客；Lv.3 = 10,000 人',base:500,max:5},
 {id:'busRoutes',category:'scale',name:'公交线路',desc:'公交间隔缩短；乘客增加',base:7.5,max:5},
 {id:'vipInvitations',category:'scale',name:'贵宾邀请',desc:'偶像等特殊访客收入 ×3.38，并按 3 人入场',base:120,max:1},
 {id:'giantInvitation',category:'scale',name:'巨人邀请',desc:'第二家分店起，巨人来访概率 ×3',base:180,max:1},
 {id:'expansionPermit',category:'scale',name:'扩建许可',desc:'门店扩建上限 +4 级',base:180,max:1},
 {id:'flowLab',category:'scale',name:'流体实验室',desc:'解锁本轮的一般解流体研究',base:240,max:1},
 {id:'bulkApproval',category:'office',name:'批量审批',desc:'按住升级按钮即可连续购买',base:100,max:1},
 {id:'adminTeam',category:'office',name:'行政团队',desc:'按 C 自动购买可买到的最低价升级',base:150,max:1},
 {id:'patentRoyalties',category:'office',name:'专利版税',desc:'重新开业获得的旋转能量增加 40%',base:33.75,max:5},
 {id:'deliveryContract',category:'office',name:'大型配送合同',desc:'每 5 分钟送来一批大货物；配送完成后发放 5 分钟收入，快速转门可获最高 ×4 小费',base:300,max:1},
 {id:'adDrone',category:'office',name:'广告无人机',desc:'自动追踪并戳破街上的广告气球',base:180,max:1}
];
const contractDefs=[
 {id:'expansionCelebration',name:'扩建庆典',desc:'每次扩建后 1 分钟内来客增加 60%',terms:'扩建 → 来客',icon:'⛶'},
 {id:'gearGuild',name:'齿轮联盟',desc:'每次购买齿轮，本轮宣传升级便宜 10%；最多减半',terms:'齿轮 → 宣传',icon:'⚙'},
 {id:'busCompany',name:'公交公司合作',desc:'宣传 Lv.1 即可开通路线；公交乘客入场费 +30%',terms:'宣传 → 公交',icon:'◖'},
 {id:'regulars',name:'常客',desc:'开业时步行、公交、火车和飞机路线均升至 Lv.2',terms:'常客 → 四条路线',icon:'♟'},
 {id:'busRoutes',name:'公交线路',desc:'所有访客路线带来的人数增加 35.7%',terms:'路线 → 来客',icon:'›'},
 {id:'handsOn',name:'亲力亲为',desc:'手动旋转更有力'},
 {id:'handsOff',name:'自动经营',desc:'自动驱动转速提高'},
 {id:'opening',name:'盛大开业',desc:'开业时获得启动资金'},
 {id:'promotion',name:'宣传协议',desc:'步行访客增加'},
 {id:'group',name:'团体优先',desc:'开业时获得团体入场升级'},
 {id:'giantRegulars',name:'巨人常客',desc:'巨人来访频率 ×2'}
];
const siteDefs=[
 {id:'seaside',name:'海滨',desc:'海风会影响旋转速度'},
 {id:'luxury',name:'精品店',desc:'访客较少，入场费提高'},
 {id:'airport',name:'机场',desc:'机场旅客支付额外费用'}
];
let selectedSite='seaside';
function perk(id){return S.meta.perks[id]||0}
function contract(id){return S.meta.contracts[id]?.enabled?1:0}
function routePromotionLevel(){return contract('busCompany')?1:3}
function groupAdmissionCap(){return Math.min(20,4+Math.max(0,S.meta.reopens||0)*2)}
function manualMultiplier(){return (1+perk('crank')*.2)*(1+contract('handsOn')*.25)}
function autoMultiplier(){return (1+perk('motor')*.2)*(1+contract('handsOff')*.25)}
function automaticTargetSpeed(){return Math.max(0,Math.min(10,S.auto*.65*autoMultiplier()*(repairTime>0?1.5:1)))}
function siteWindFactor(){return S.meta.site==='seaside'?1+Math.sin(time/15)*.25:1}
function effectiveRotation(radians){return radians*siteWindFactor()}
// Calibrated to the official workshop capture: 403M admitted with Patent Royalties Lv.3 shows +860.
// Keep the 0.65 exponent documented in the 1.0.1 balance notes (doubling people gives about 1.57× energy).
function rewardEnergy(){return S.total>0?Math.max(1,Math.floor(.08884387459548755*Math.pow(S.total/1000,.65)*(1+.4*perk('patentRoyalties')))):0}
function openWorkshop(){paused=true;clearManualInput();$('#workshopModal').classList.add('open');renderWorkshop()}
function renderWorkshop(){
 let reward=rewardEnergy();$('#workshopSummary').textContent=`◉ ${fmt(S.meta.energy)}　旋转能量 · 本轮可获得 +${fmt(reward)}`;$('#workshopStats').textContent=`重开 ${S.meta.reopens} 次 · 累计接待 ${fmt(S.meta.totalAdmitted)}`;
 $('#perks').innerHTML=perkCategories.map(([category,label])=>`<section class="perk-category"><h3>${label}</h3>${perkDefs.filter(p=>p.category===category).map(p=>{let level=perk(p.id),cost=p.base*Math.pow(2,level),maxed=level>=(p.max??Infinity);return `<button data-perk="${p.id}" ${S.meta.energy<cost||maxed?'disabled':''}><span class="perk-icon">${perkIcons[p.id]||'◉'}</span><span class="perk-copy"><b>${p.name} · Lv.${level}</b><small>${p.desc} · ${maxed?'已满级':fmt(cost)+' 能量'}</small></span></button>`}).join('')}</section>`).join('');
 document.querySelectorAll('[data-perk]').forEach(b=>b.onclick=()=>{let p=perkDefs.find(x=>x.id===b.dataset.perk),cost=p.base*Math.pow(2,perk(p.id));if(S.meta.energy>=cost&&perk(p.id)<(p.max??Infinity)){S.meta.energy-=cost;S.meta.perks[p.id]=perk(p.id)+1;save();renderWorkshop()}});
 $('#reopen').disabled=reward<1;$('#reopen').textContent='重新开业';
}
function resetRun(meta){
 let legacy=S.rebirth;S={...defaults,rebirth:legacy,meta,runSeconds:0,upgradesBought:0,flungTotal:0,bestCombo:0};
 S.money=(perk('opening')?Math.floor(50*Math.pow(50,(perk('opening')-1)/2)):0)+contract('opening')*100;S.group=contract('group');S.flywheel=perk('flywheel');S.gear=perk('gearbox')?3:0;S.auto=perk('spareMotor')?1:0;let regularStart=perk('regulars')||contract('regulars');S.promotion=regularStart?2:0;if(regularStart)S.bus=S.train=S.plane=2;
 queue=12;speed=0;angle=INITIAL_DOOR_ANGLE;manualPending=0;drag=null;pointerPos=null;sinceDragMove=0;vehicles=[];arrivalSources=[];people=[];flyingSuitcases=[];deliveryLoads=[];spawnCredit=0;crowdSpawnSerial=0;crowdQueueOffset=0;particles=[];transportClock=0;subwayClock=0;subwayEntrance=0;S.prizeTickets=0;S.prizeClock=0;S.prizePending=null;prizeAnimation=null;$('#prizeOverlay')?.classList.remove('open','spinning','result');S.deliveryClock=0;S.deliveryFast=0;S.gearDiscount=0;S.research=0;S.meta.autoOnlySeconds=0;lastTotal=0;rate=0;fling=0;flingTimer=0;specialQueue=[];eventClock=0;eventIndex=0;rushTime=0;festivalTime=0;expansionTime=0;repairTime=0;balloons=[];balloonClock=0;groundShake=0;
}
$('#reopen').onclick=()=>{let reward=rewardEnergy();if(reward<1)return;if(!confirm('重新开业会重置本轮收入、人数和普通升级。继续吗？'))return;let meta=S.meta;meta.energy+=reward;meta.reopens++;unlockAchievement('reopen',true);if(meta.fastRunPending>=1)unlockAchievement('threeMinuteShop',true);if(meta.fastRunPending>=2)unlockAchievement('oneMinuteShop',true);meta.fastRunPending=0;checkGameAchievements(true);resetRun(meta);save();renderUI();renderWorkshop()};
$('#closeWorkshop').onclick=()=>{paused=false;last=performance.now();$('#workshopModal').classList.remove('open')};
function trustPoints(seconds){return 1+(seconds<=80*60?1:0)+(seconds<=48*60?1:0)}
function showRecord(){let record=S.meta.records.at(-1);$('#endingRecord').textContent=record?`分店 ${record.branch} · 营业 ${Math.floor(record.seconds/60)} 分 ${Math.floor(record.seconds%60)} 秒 · 升级 ${record.upgrades} 次 · 甩飞 ${fmt(record.flung)} 人 · 最高连击 ${fmt(record.combo||0)} · 获得 ${record.points||1} 加盟点`:'已经接待 82 亿人。';try{draw();$('#endingPhoto').src=$('#scene').toDataURL('image/png')}catch{$('#endingPhoto').removeAttribute('src')}}
function orderedSiteDefs(){let lastPlayed=new Map(siteDefs.map(site=>[site.id,-1]));S.meta.records.forEach((record,index)=>{if(lastPlayed.has(record.site))lastPlayed.set(record.site,index)});return [...siteDefs].sort((a,b)=>lastPlayed.get(a.id)-lastPlayed.get(b.id))}
function openBranch(){paused=true;clearManualInput();$('#endingModal').classList.remove('open');$('#modal').classList.remove('open');$('#branchModal').classList.add('open');selectedSite=orderedSiteDefs()[0].id;renderBranch()}
function renderBranch(){
 $('#branchPoints').textContent=`可用加盟点：${S.meta.points} · 已完成分店：${S.meta.records.length}`;
 const contractButtons=list=>list.map(c=>{let owned=S.meta.contracts[c.id],label=owned?(owned.enabled?'已启用':'已签署'):'新合同 · 1 点',status=owned?(owned.enabled?'已启用':'已签署'):'新合同';return `<button data-contract="${c.id}" data-status="${status}" ${!owned&&S.meta.points<1?'disabled':''}><i class="contract-icon" aria-hidden="true">${c.icon||'◉'}</i><em class="contract-status">${status}</em><b>${c.name}</b><small>${c.desc}</small><span>${label} · ${c.terms||'永久协议'}</span></button>`}).join('');
 const primaryContracts=['expansionCelebration','gearGuild','busCompany'];$('#contracts').innerHTML=contractButtons(contractDefs.filter(c=>primaryContracts.includes(c.id)));$('#legacyContracts').innerHTML=contractButtons(contractDefs.filter(c=>!primaryContracts.includes(c.id)));
 document.querySelectorAll('[data-contract]').forEach(b=>b.onclick=()=>{let id=b.dataset.contract,owned=S.meta.contracts[id],signing=!owned&&S.meta.points>0;if(owned)owned.enabled=!owned.enabled;else if(signing){S.meta.points--;S.meta.contracts[id]={enabled:true}}if(signing)unlockAchievement('franchiseContract',true);checkGameAchievements(true);save();renderBranch()});
 $('#sites').innerHTML=orderedSiteDefs().map(v=>`<button data-site="${v.id}" class="${selectedSite===v.id?'selected':''}">${v.name}<small>${v.desc}</small></button>`).join('');
 document.querySelectorAll('[data-site]').forEach(b=>b.onclick=()=>{selectedSite=b.dataset.site;renderBranch()});
}
$('#chooseBranch').onclick=openBranch;$('#pauseBranch').onclick=openBranch;
$('#closeBranch').onclick=()=>{$('#branchModal').classList.remove('open');$('#endingModal').classList.add('open');showRecord()};
$('#startBranch').onclick=()=>{if(!confirm('开设分店将重置本轮升级和收入；永久强化、合同和记录会保留。继续吗？'))return;let meta=S.meta;meta.branch++;meta.site=selectedSite;resetRun(meta);recordBuildingCollection();checkGameAchievements(true);save();renderUI();$('#branchModal').classList.remove('open');paused=false;last=performance.now();say('第 '+S.meta.branch+' 家分店开业')};

function ellipse(x,y,rx,ry,fill,stroke,w=1){ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=w;ctx.stroke()}}
function line(x1,y1,x2,y2,width=1,color='#111'){ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()}
function drawSuitcase(x,y,scale=1,rotation=0){
 ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=1.25;ctx.beginPath();ctx.roundRect(-4,-3,8,7,1.2);ctx.fill();ctx.stroke();ctx.beginPath();ctx.roundRect(-1.5,-5,3,2,1);ctx.stroke();line(-1,-1,-1,3,.8,'#555');ctx.restore();
}
function drawPassengerDeadline(x,y,p){
 if(S.meta.site!=='airport'||!p?.deadline)return;
 let cy=y-24;ellipse(x,cy,4,4,'#fff','#111',.8);line(x,cy,x,cy-2,1);line(x,cy,x+2,cy+1,.8);
}
function person(x,y,z=1,tilt=0,walk=0,special='',suitcase=false,species=''){
 ctx.save();ctx.translate(x,y);ctx.scale(z,z);ellipse(3,4,5,2.5,'#ddd');ctx.rotate(tilt);
 if(species){ctx.strokeStyle='#111';ctx.fillStyle='#fff';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-3,-17);ctx.lineTo(species==='cat'?-5:-7,species==='cat'?-23:-26);ctx.lineTo(1,-18);ctx.closePath();ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(3,-18);ctx.lineTo(species==='cat'?5:7,species==='cat'?-23:-26);ctx.lineTo(3,-17);ctx.closePath();ctx.fill();ctx.stroke();if(species==='fox'){line(-4,-21,-3,-19,.8,'#aaa');line(4,-21,3,-19,.8,'#aaa')}ctx.beginPath();ctx.moveTo(3,-5);ctx.quadraticCurveTo(9,-4,8,-10);ctx.stroke();if(species==='wolf'){line(6,-9,8,-10,2,'#fff')}}
 let step=Math.sin(walk)*2,limbs=[[-1,-3,-3-step,2],[1,-3,3+step,2],[-4,-9,-5+step,-4],[4,-9,5-step,-4]];
 for(let [x1,y1,x2,y2] of limbs){line(x1,y1,x2,y2,3.1,'#fff');line(x1,y1,x2,y2,1.45,'#111')}
 let vip=special==='vip';ctx.fillStyle=vip?'#fff':'#111';ctx.beginPath();ctx.roundRect(-4,-12,8,10,3);ctx.fill();ctx.strokeStyle=vip?'#111':'#fff';ctx.lineWidth=.7;ctx.stroke();ellipse(0,-15,4,4,vip?'#fff':'#111',vip?'#111':'#fff',.7);ellipse(-1.1,-16.3,1.05,1.1,vip?'#ddd':'#555');
 if(vip){ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=.8;ctx.beginPath();ctx.roundRect(4,-24,20,9,3);ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(6,-15);ctx.lineTo(4,-12);ctx.lineTo(9,-15);ctx.fill();ctx.fillStyle='#111';ctx.font='bold 6px sans-serif';ctx.fillText('VIP',7,-18)}
 if(special==='courier'){ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=1;ctx.fillRect(3,-10,6,6);ctx.strokeRect(3,-10,6,6)}
 if(special==='guide'){line(5,-18,5,-5,1.2);ctx.fillStyle='#111';ctx.fillRect(5,-18,6,4)}
 if(special==='idol'){ctx.fillStyle='#111';ctx.font='bold 10px sans-serif';ctx.fillText('★',-5,-22)}
 if(special==='festival'){line(5,-19,5,-4,1.1);ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(5,-19);ctx.lineTo(13,-16);ctx.lineTo(5,-12);ctx.closePath();ctx.fill();ctx.stroke()}
 if(special==='repairBot'){ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=1.5;ctx.fillRect(-5,-20,10,8);ctx.strokeRect(-5,-20,10,8);line(0,-20,0,-24,1.3);ellipse(0,-25,1.5,1.5,'#111')}
 if(suitcase)drawSuitcase(8,-3,.7,Math.sin(walk)*.08);
 ctx.restore();
}
// At the official 1920×1080 gameplay scale, regular guests are roughly 25–30px
// tall against a 560px rotor. Keep physical guests close to that world ratio.
function guestScale(p,r,multiplier=1){let riding=Number.isInteger(p.doorBlade)&&p.special!=='giant',size=p.special==='giant'?1.7:riding?1.12:1,depth=1+Math.max(-.12,Math.min(.12,(p.y||0)*.12));return 1.15*settings.zoom*size*depth*multiplier}
function approachGuestScale(p,r){let progress=Math.max(0,Math.min(1,Number(p.pathProgress)||0)),streamScale=Number.isFinite(p.approachSpeed)? .42+.58*(1-progress):1;return guestScale(p,r)*streamScale}
function guestGroupMemberCount(weight){return Math.min(5,Math.max(1,Math.ceil(Math.log2(Math.max(1,Number(weight)||1)+1))))}
// These companion silhouettes move with one representative body; its larger
// collider covers the group so the rotor catches the whole visible cluster.
function drawGuest(p,x,y,scale,tilt=0,walk=0){
 let members=guestGroupMemberCount(p.weight);if(members>1&&p.special!=='giant')for(let i=1;i<members;i++){
  let angle=(p.phase||0)+i*2.399963229728653,radius=scale*(8+Math.floor((i-1)/5)*5);
  person(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius*.62,scale*.72,tilt,walk+i*.43);
 }
 person(x,y,scale,tilt,walk,p.special,p.suitcase,p.species);
}
function approachGuestUsesCrowdSprite(p){return !p.special&&!p.species&&Math.hypot(p.x||0,p.y||0)>1.45}
function drawApproachGuest(p,x,y,scale,walk=0){
 if(!approachGuestUsesCrowdSprite(p)){drawGuest(p,x,y,scale,0,walk);return}
 const members=guestGroupMemberCount(p.weight);
 if(members>1)for(let i=1;i<members;i++){
  let phase=(p.phase||0)+i*.43,angle=(p.phase||0)+i*2.399963229728653,radius=scale*(8+Math.floor((i-1)/5)*5);
  drawCrowdSprite(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius*.62,scale*.72*2.2,phase);
 }
 drawCrowdSprite(x,y,scale*2.2,p.phase||0);
}
function guestLift(p,r){return Math.max(0,p.jump||0)*r*GROUND_Y_SCALE}
function guestWalkPhase(p){return p.state==='inside'&&!p.exitReady?0:time*7+p.phase}
function wallSegment(x1,y1,x2,y2,height,detail=0){
 ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.lineTo(x2,y2+height);ctx.lineTo(x1,y1+height);ctx.closePath();ctx.fillStyle='#e9e9e9';ctx.shadowColor='#0003';ctx.shadowBlur=8;ctx.shadowOffsetY=5;ctx.fill();ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;ctx.lineWidth=1.5;ctx.strokeStyle='#111';ctx.stroke();
 line(x1,y1-3,x2,y2-3,1.2);line(x1,y1+height,x2,y2+height,1,'#999');line(x1,y1-3,x1,y1,1);line(x2,y2-3,x2,y2,1);
 if(detail){
  const width=Math.hypot(x2-x1,y2-y1),bayWidth=detail===3?70:detail>=4?20:30,count=Math.max(1,Math.floor(width/bayWidth));
  for(let i=1;i<count;i++){
   let t=i/count,px=x1+(x2-x1)*t,py=y1+(y2-y1)*t;line(px,py+3,px,py+height-2,detail>=3?1.2:.8,'#777');
   if(detail===2&&i%2===0){let nt=Math.min(1,t+.65/count),nx=x1+(x2-x1)*nt,ny=y1+(y2-y1)*nt;line(px+2,py+height*.42,nx-2,ny+height*.42,.8,'#777')}
  }
  if(detail===3){
   let face=(t,v)=>({x:x1+(x2-x1)*t,y:y1+(y2-y1)*t+height*v});
   let panel=(t0,t1,v0,v1,fill,stroke,width)=>{let points=[face(t0,v0),face(t1,v0),face(t1,v1),face(t0,v1)];ctx.beginPath();points.forEach((p,index)=>index?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()};
   for(let bay=0;bay<count;bay++){
    let step=1/count,t0=bay*step,t1=(bay+1)*step,left=t0+step*.1,right=t1-step*.1;
    panel(left,right,.17,.82,'#e4e4e4','#333',1.2);
    let paneWidth=(right-left)*.43;
    for(let row=0;row<2;row++)for(let column=0;column<2;column++){
     let paneLeft=left+(right-left)*.055+column*(right-left)*.51,paneRight=paneLeft+paneWidth,v0=.22+row*.32,v1=v0+.23;
     panel(paneLeft,paneRight,v0,v1,'#f8f8f8','#555',.9);
     panel(paneLeft+.012,paneRight-.012,v0+.025,v1-.025,null,'#aaa',.65);
    }
   }
  }
 }
}
function arcWall(x,y,r,start,end,height){
 ctx.beginPath();for(let i=0;i<=30;i++){let a=start+(end-start)*i/30,px=x+Math.cos(a)*r,py=y+Math.sin(a)*r*GROUND_Y_SCALE;if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py)}
 for(let i=30;i>=0;i--){let a=start+(end-start)*i/30;ctx.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r*GROUND_Y_SCALE+height)}
 ctx.closePath();ctx.fillStyle='#e7e7e7';ctx.shadowColor='#0004';ctx.shadowBlur=8;ctx.shadowOffsetY=5;ctx.fill();ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;ctx.strokeStyle='#222';ctx.lineWidth=1.3;ctx.stroke();
 ctx.beginPath();ctx.ellipse(x,y,r,r*GROUND_Y_SCALE,0,start,end);ctx.strokeStyle='#111';ctx.lineWidth=2;ctx.stroke();
}
function bladeShapeName(level=S.blade){return level===0?'直叶':level<3?'铲斗叶':level<6?'叶轮叶':level<9?'螺旋叶':'涡轮叶'}
function doorBladeCount(level=S.blade){return level===0?4:level<5?3:level<9?6:8}
const collectionCatalog={
 guests:[['walker','普通访客'],['vip','贵宾'],['courier','快递员'],['guide','导游'],['idol','偶像'],['giant','巨人'],['cat','猫耳朋友'],['fox','狐狸朋友'],['wolf','狼耳朋友']],
 buildings:[['main-0','街角小店'],['main-2','百货商店'],['main-4','地铁站'],['main-6','火车站'],['main-8','总部大楼'],['main-10','机场航站楼'],['main-12','城市地标'],['seaside','海滨分店'],['luxury','精品店'],['airport','机场分店']],
 blades:[['straight','直叶'],['scoop','铲斗叶'],['impeller','叶轮叶'],['spiral','螺旋叶'],['turbine','涡轮叶']]
};
const gameAchievementCatalog=[
 ['openForBusiness','营业开始','Open for Business','让第一位访客通过旋转门'],
 ['localFavorite','街坊最爱','Local Favorite','累计接待 1,000 人'],
 ['millionVisitors','百万访客','A Million Visitors','累计接待 1,000,000 人'],
 ['billionVisitors','十亿访客','A Billion Visitors','累计接待 1,000,000,000 人'],
 ['halfHumanity','半数人类','Half of Humanity','累计接待半数人类'],
 ['closingTime','打烊时刻','Closing Time','让全人类通过旋转门'],
 ['calluses','老茧','Calluses','手动转动曲柄 1,000 圈'],
 ['safetyViolation','安全事故','Safety Violation','转得足够快，让访客飞出去'],
 ['fling10','甩飞 ×10','Fling ×10','甩飞连击达到 10'],
 ['fling100','甩飞 ×100','Fling ×100','甩飞连击达到 100'],
 ['rushHour','高峰时段','Rush Hour','迎来第一次客流高峰'],
 ['busStop','公交到站','Bus Stop','首次有访客乘公交到站'],
 ['trainStation','火车站','Train Station','首次有访客乘火车到站'],
 ['airport','机场','Airport','首次有访客乘飞机到站'],
 ['fanClub','偶像粉丝团','Fan Club','偶像带着粉丝团到来'],
 ['kemonomimiFriends','兽耳朋友','Kemonomimi Friends','接待猫耳、狐狸和狼耳访客'],
 ['landmark','城市地标','Landmark','将旋转门扩建为城市地标'],
 ['reopen','重新开业','Reopen','关闭公司并重新开业'],
 ['tenthOpening','第十次开业','Tenth Opening','重新开业 10 次'],
 ['franchiseContract','加盟合同','Franchise Contract','签署第一份加盟合同'],
 ['completeCollection','完整图鉴','Complete Collection','收集全部访客、门店和旋转叶片'],
 ['repairRobot','维修机器人','Repair Robot','维修机器人到店检修旋转门'],
 ['tourGroup','旅行团','Tour Group','导游带领旅行团入场'],
 ['festivalParade','节庆游行','Festival Parade','让节庆游行队伍通过旋转门'],
 ['expressDelivery','快递送达','Express Delivery','让快递员准时进门并获得小费'],
 ['friendsGathering','朋友聚会',"Friends' Gathering",'兽耳访客以团体入场并付费 10 次'],
 ['busLine','公交专线','Bus Line','累计有 100 辆公交车带来访客'],
 ['fling500','甩飞 ×500','Fling ×500','甩飞连击达到 500'],
 ['fling1000','甩飞 ×1,000','Fling ×1,000','甩飞连击达到 1,000'],
 ['bonusHunter','连击猎手','Bonus Hunter','获得甩飞连击收入加成 100 次'],
 ['capitalInvestment','资本投资','Capital Investment','累计购买 300 次升级'],
 ['growingFranchise','连锁扩张','Growing Franchise','签署 5 份加盟合同'],
 ['threeMinuteShop','三分钟公司','Three-Minute Shop','在 3 分钟内完成一轮并重新开业'],
 ['tenBillionRings','百亿营业额','Ten Billion Rings','累计收入达到 10,000,000,000'],
 ['humanCannon','人类炮弹','Human Cannon','累计甩飞 100,000 位访客'],
 ['headquartersTower','总部大楼','Headquarters Tower','将旋转门扩建为总部大楼'],
 ['longService','长期服务','Long Service','累计营业 5 小时'],
 ['bareHanded','徒手扩建','Bare-Handed','未启用自动驱动便扩建为百货商店'],
 ['wrongWay','反转','Wrong Way','尝试向反方向转动旋转门',true],
 ['complaintFiled','投诉','Complaint Filed','甩飞一位兽耳访客',true],
 ['lightsOut','熄灯','Lights Out','切换到深色主题',true],
 ['birdsEyeView','鸟瞰视角',"Bird's-Eye View",'将镜头缩放调到最远',true],
 ['nightShift','夜班','Night Shift','凌晨 2 点至 5 点之间转动旋转门',true],
 ['departmentStore','百货商店','Department Store','将旋转门扩建为百货商店'],
 ['airportTerminal','机场航站楼','Airport Terminal','将旋转门扩建为机场航站楼'],
 ['subwayStation','地铁站','Subway Station','迎接从地铁楼梯上来的访客'],
 ['liveWorldwide','世界各地','Live Worldwide','在各地分店迎接访客'],
 ['turbine','涡轮机','Turbine','为旋转门装上涡轮叶片'],
 ['mastersHand','大师之手',"Master's Hand",'手动转动曲柄 10,000 圈'],
 ['fullFranchise','完整加盟','Full Franchise','签署所有加盟合同'],
 ['oneMinuteShop','一分钟公司','One-Minute Shop','在 1 分钟内完成一轮并重新开业'],
 ['coffeeBreak','咖啡时间','Coffee Break','自动转门 10 分钟，期间不手动转动',true],
 ['moreThanHumanity','超越人类','More Than Humanity','累计接待 10,000,000,000 人',true],
 ['secondBranch','第二家分店','Second Branch','开设第二家分店',true],
 ['tenthBranch','第十家分店','Tenth Branch','开设第十家分店',true],
 ['knowHow','熟能生巧','Know-How','本轮比上一家分店更快接待全人类',true],
 ['chainStore','第五家分店','Chain Store','开设第五家分店',true],
 ['worldwideChain','第二十家分店','Worldwide Chain','开设第二十家分店',true],
 ['trustedBranch','总部信赖','Trusted Branch','累计获得 10 点总部信赖',true],
 ['prideOfOffice','总部骄傲','Pride of Head Office','累计获得 25 点总部信赖',true],
 ['recordBreaker','纪录保持者','Record Breaker','有 3 家分店比总店更快接待全人类',true],
 ['hundredBillionVisitors','千亿访客','A Hundred Billion Visitors','累计接待 100,000,000,000 人',true],
 ['jackpot','大奖','Jackpot','在开业抽奖中抽中头奖'],
 ['bigDelivery','大型配送','Big Delivery','让大型货物通过旋转门'],
 ['gulp','吸客装置','Gulp','通过手摇充满吸客装置'],
 ['generalSolution','一般解','General Solution','解锁并购买流体研究']
].map(([id,title,original,description,hidden=false])=>({id,title,original,description,hidden}));
function unlockAchievement(id,announce=true){
 let achievement=gameAchievementCatalog.find(item=>item.id===id);if(!achievement||S.meta.achievements[id])return false;
 S.meta.achievements[id]=true;save();if(announce)say('成就解锁：'+achievement.title);return true;
}
function checkGameAchievements(announce=false){
 let a=S.meta.achievements,combo=S.meta.bestCombo||0,flung=S.meta.totalFlung||0,total=S.meta.totalAdmitted||0,contracts=Object.keys(S.meta.contracts||{}).length,unlocked=[];
 const conditions={
  localFavorite:total>=1000,millionVisitors:total>=1e6,billionVisitors:total>=1e9,halfHumanity:S.total>=HUMANITY/2,
  closingTime:Boolean(S.ended),tenBillionRings:(S.meta.totalEarned||0)>=1e10,moreThanHumanity:total>=1e10,hundredBillionVisitors:total>=1e11,
  safetyViolation:flung>0,fling10:combo>=10,fling100:combo>=100,fling500:combo>=500,fling1000:combo>=1000,humanCannon:flung>=100000,
  calluses:(S.meta.handTurns||0)>=1000,mastersHand:(S.meta.handTurns||0)>=10000,
  coffeeBreak:(S.meta.autoOnlySeconds||0)>=600,
  busLine:(S.meta.busArrivals||0)>=100,bonusHunter:(S.meta.comboBonusAwards||0)>=100,
  friendsGathering:(S.meta.friendGroupPayments||0)>=10,capitalInvestment:(S.meta.totalUpgrades||0)>=300,
  reopen:(S.meta.reopens||0)>0,tenthOpening:(S.meta.reopens||0)>=10,
  franchiseContract:contracts>=1,growingFranchise:contracts>=5,fullFranchise:contracts>=contractDefs.length,
  secondBranch:(S.meta.branch||1)>=2,chainStore:(S.meta.branch||1)>=5,tenthBranch:(S.meta.branch||1)>=10,worldwideChain:(S.meta.branch||1)>=20,
  departmentStore:S.door>=2,airportTerminal:S.door>=10,headquartersTower:S.door>=8,landmark:S.door>=12,turbine:S.blade>=9,
  bareHanded:S.door>=2&&S.auto===0,longService:(S.meta.totalPlaySeconds||0)>=18000,
  liveWorldwide:['seaside','luxury','airport'].every(id=>S.meta.collections.buildings[id]),
  trustedBranch:(S.meta.points||0)>=10,prideOfOffice:(S.meta.points||0)>=25,
  recordBreaker:(()=>{let main=S.meta.records.find(r=>r.branch===1);return Boolean(main&&S.meta.records.filter(r=>r.branch!==1&&r.seconds<main.seconds).length>=3)})(),
  jackpot:Boolean(S.meta.jackpot),generalSolution:(S.research||0)>0
 };
 for(let [id,met] of Object.entries(conditions))if(met&&!a[id]){a[id]=true;unlocked.push(gameAchievementCatalog.find(item=>item.id===id)?.title||id)}
 if(unlocked.length){save();if(announce)say('成就解锁：'+unlocked.join('、'))}
 return unlocked.length;
}
function checkCollectionAchievements(announce=false){
 let c=S.meta.collections,a=S.meta.achievements,unlocked=[];
 if(['cat','fox','wolf'].every(id=>c.guests[id])&&!a.kemonomimiFriends){a.kemonomimiFriends=true;unlocked.push('兽耳朋友')}
 if(Object.entries(collectionCatalog).every(([shelf,items])=>items.every(([id])=>c[shelf][id]))&&!a.completeCollection){a.completeCollection=true;unlocked.push('完整图鉴')}
 if(announce&&unlocked.length){save();say('本地成就解锁：'+unlocked.join('、'))}
}
function recordCollection(shelf,id,announce=false){if(!collectionCatalog[shelf]?.some(item=>item[0]===id))return false;let fresh=!S.meta.collections[shelf][id];S.meta.collections[shelf][id]=true;if(fresh)checkCollectionAchievements(announce);return fresh}
function recordBuildingCollection(){
 if(S.meta.site!=='main')return recordCollection('buildings',S.meta.site);
 for(let stage of buildingStages)if(S.door>=stage.level)recordCollection('buildings','main-'+stage.level);
}
function recordBladeCollection(){
 for(let [level,id] of [[0,'straight'],[1,'scoop'],[3,'impeller'],[6,'spiral'],[9,'turbine']])if(S.blade>=level)recordCollection('blades',id);
}
function recordGuestCollection(visitor){
 let id=visitor?.species||(['vip','courier','guide','idol','giant'].includes(visitor?.special)?visitor.special:visitor?.source==='vip'?'vip':'walker');
 return recordCollection('guests',id,true);
}
function renderCollection(){
 checkCollectionAchievements();checkGameAchievements();
 let c=S.meta.collections,a=S.meta.achievements;
 $('#collectionStats').innerHTML=Object.entries(collectionCatalog).map(([shelf,items])=>{let found=items.filter(([id])=>c[shelf][id]).length;return `<section class="collection-shelf"><h3>${({guests:'访客',buildings:'门店',blades:'旋转叶片'})[shelf]} <small>${found} / ${items.length}</small></h3><div>${items.map(([id,label])=>`<span class="collection-item ${c[shelf][id]?'found':''}"><b>${c[shelf][id]?'✓':'·'}</b>${label}</span>`).join('')}</div></section>`}).join('');
 let unlocked=gameAchievementCatalog.filter(item=>a[item.id]).length;
 $('#collectionAchievementCount').textContent=`${unlocked} / ${gameAchievementCatalog.length}`;
 $('#collectionAchievements').innerHTML=gameAchievementCatalog.map(item=>{let earned=Boolean(a[item.id]),hidden=item.hidden&&!earned;return `<div class="collection-badge ${earned?'earned':''}" title="${hidden?'隐藏成就':item.original}"><b>${earned?'✓':'◇'} ${hidden?'隐藏成就':item.title}</b><small>${hidden?'达成特殊条件后揭晓':item.description}</small></div>`}).join('');
}
recordBuildingCollection();recordBladeCollection();
function drawHub(x,y,r,count){
 let opening=S.blade===0;
 if(opening){
  // The opening rotor already has the radial bearing and spokes seen in the
  // first gameplay frames; its narrow spindle drops toward the near side.
  let half=r*.045,depth=r*.22;
  ctx.beginPath();ctx.moveTo(x-half,y-1);ctx.lineTo(x-half,y+depth);ctx.quadraticCurveTo(x,y+depth+half*.2,x+half,y+depth);ctx.lineTo(x+half,y-1);ctx.closePath();ctx.fillStyle='#e9e9e9';ctx.fill();ctx.strokeStyle='#111';ctx.lineWidth=1.4;ctx.stroke();
  line(x+half*.45,y+1,x+half*.45,y+depth-1,1,'#aaa');
  ellipse(x,y+depth,half,half*.3,'#ddd','#111',1.1);
 }
 // The crank wheel stays the same size and keeps its eight spokes when the
 // door blades change; only the four opening blade grips are replaced.
 let outer=r*.25,inner=r*.195,hub=r*.07;
 ctx.save();ctx.translate(x,y);ctx.scale(1,GROUND_Y_SCALE);
 ctx.beginPath();ctx.arc(0,0,outer,0,Math.PI*2);ctx.arc(0,0,inner,0,Math.PI*2,true);ctx.fillStyle='#fff';ctx.fill('evenodd');
 ctx.strokeStyle='#111';ctx.lineWidth=Math.max(1.5,r*.012);ctx.beginPath();ctx.arc(0,0,outer,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(0,0,inner,0,Math.PI*2);ctx.stroke();
 for(let i=0;i<8;i++){let a=i*Math.PI/4,ux=Math.cos(a),uy=Math.sin(a);ctx.beginPath();ctx.moveTo(ux*hub*.88,uy*hub*.88);ctx.lineTo(ux*inner*.9,uy*inner*.9);ctx.strokeStyle='#111';ctx.lineWidth=Math.max(1.5,r*.012);ctx.stroke();ctx.beginPath();ctx.moveTo(ux*hub*.95,uy*hub*.95);ctx.lineTo(ux*inner*.9,uy*inner*.9);ctx.strokeStyle='#fff';ctx.lineWidth=Math.max(1,r*.006);ctx.stroke()}
 if(opening)for(let i=0;i<count;i++){let a=angle+i*Math.PI*2/count;ctx.save();ctx.rotate(a);ctx.fillStyle='#111';ctx.beginPath();ctx.roundRect(outer*.92,-r*.018,r*.045,r*.036,r*.007);ctx.fill();ctx.restore()}
 ctx.beginPath();ctx.arc(0,0,hub,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#111';ctx.lineWidth=Math.max(1.5,r*.012);ctx.stroke();
 ctx.beginPath();ctx.arc(0,0,r*.034,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#111';ctx.lineWidth=Math.max(1,r*.008);ctx.stroke();
 ctx.restore();
}
function drawCrankWheel(x,y,r,a){
 // The crank wheel sits over the axle while the player is turning it. Its
 // spokes and rim follow the hand direction, matching the wheel in the game.
 let outer=r*.29,inner=r*.255,hub=r*.071;
 ctx.save();ctx.translate(x,y);ctx.scale(1,GROUND_Y_SCALE);ctx.rotate(a);
 ctx.beginPath();ctx.arc(0,0,outer,0,Math.PI*2);ctx.arc(0,0,inner,0,Math.PI*2,true);
 ctx.fillStyle='#fff';ctx.fill('evenodd');
 ctx.strokeStyle='#111';ctx.lineWidth=Math.max(1.5,r*.012);
 ctx.beginPath();ctx.arc(0,0,outer,0,Math.PI*2);ctx.stroke();
 ctx.beginPath();ctx.arc(0,0,inner,0,Math.PI*2);ctx.stroke();
 ctx.lineCap='round';
 for(let i=0;i<8;i++){
  let spoke=i*Math.PI/4,ux=Math.cos(spoke),uy=Math.sin(spoke),start=hub*.83,end=inner*.91;
  ctx.beginPath();ctx.moveTo(ux*start,uy*start);ctx.lineTo(ux*end,uy*end);ctx.strokeStyle='#111';ctx.lineWidth=Math.max(2,r*.022);ctx.stroke();
  ctx.beginPath();ctx.moveTo(ux*start,uy*start);ctx.lineTo(ux*end,uy*end);ctx.strokeStyle='#fff';ctx.lineWidth=Math.max(1,r*.009);ctx.stroke();
 }
 ctx.beginPath();ctx.arc(0,0,hub,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#111';ctx.lineWidth=Math.max(1.5,r*.012);ctx.stroke();
 // Rectangular grip on the rim: its position is the visible pointer/rotation cue.
 let gripW=r*.075,gripH=r*.105;
 ctx.beginPath();ctx.roundRect(outer-gripW*.72,-gripH/2,gripW,gripH,gripW*.2);ctx.fillStyle='#111';ctx.fill();
 ctx.strokeStyle='#fff';ctx.lineWidth=Math.max(1,r*.006);ctx.stroke();
 ctx.beginPath();ctx.ellipse(outer-gripW*.22,0,gripW*.12,gripH*.28,0,0,Math.PI*2);ctx.fillStyle='#777';ctx.fill();
 ctx.restore();
}
function drawStageBadge(x,y,r){
 ctx.save();ctx.translate(x+r*.52,y+r*1.29);ctx.rotate(-.11);
 ctx.beginPath();ctx.roundRect(-24,-12,48,24,4);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#111';ctx.lineWidth=1.5;ctx.stroke();
 ctx.fillStyle='#111';ctx.font='bold 13px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('LV.'+(S.door+1),0,1);ctx.textAlign='start';ctx.textBaseline='alphabetic';ctx.restore();
}
function drawStation(sx,sy,scale=1){
 ctx.save();ctx.translate(sx,sy);ctx.transform(1,.36,-.45,.5,0,0);ctx.scale(scale,scale);
 ctx.fillStyle='#fff';ctx.strokeStyle='#222';ctx.lineWidth=2;ctx.fillRect(-42,-34,84,68);ctx.strokeRect(-42,-34,84,68);
 for(let i=-29;i<34;i+=8)line(-37,i,37,i,1,'#999');line(-42,-34,-42,34,4);line(42,-34,42,34,4);
 ctx.fillStyle='#eee';ctx.fillRect(-42,-40,84,7);ctx.strokeRect(-42,-40,84,7);ctx.restore();
}
function drawSubwayEntrance(sx,sy,scale=1){
 ctx.save();ctx.translate(sx,sy);ctx.transform(1,.36,-.45,.5,0,0);ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=2;
 ctx.beginPath();ctx.moveTo(-35,-18);ctx.lineTo(35,-18);ctx.lineTo(25,24);ctx.lineTo(-25,24);ctx.closePath();ctx.fill();ctx.stroke();
 ctx.fillStyle='#111';ctx.beginPath();ctx.moveTo(-19,-12);ctx.lineTo(19,-12);ctx.lineTo(12,19);ctx.lineTo(-12,19);ctx.closePath();ctx.fill();
 for(let i=0;i<5;i++){let y=-7+i*5,w=15-i*.6;line(-w,y,w,y,1.2,'#fff')}
 line(-26,-14,-18,16,1.5);line(26,-14,18,16,1.5);ctx.fillStyle='#fff';ctx.font='bold 9px system-ui';ctx.textAlign='center';ctx.fillText('↓',0,-22);ctx.textAlign='start';ctx.restore();
}
function drawHelicopter(x,y,scale=1){
 ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.strokeStyle='#111';ctx.fillStyle='#fff';ctx.lineWidth=1.4;
 ctx.beginPath();ctx.ellipse(0,0,10,5,0,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(8,-1);ctx.lineTo(16,-5);ctx.lineTo(18,-4);ctx.lineTo(18,0);ctx.lineTo(8,1);ctx.stroke();
 line(0,-5,0,-9,1.2);line(-9,-9,9,-9,1.1);line(-6,5,-8,8,1);line(6,5,8,8,1);line(-10,-6,10,-6,1.1);line(0,-9,0,-11,1.2);ctx.restore();
}
function drawDeliveryLoad(x,y,scale=1,rotation=0){
 ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.scale(scale*1.3,scale);ctx.strokeStyle='#111';ctx.lineWidth=1.7;
 line(-12,9,-12,16,1.5);line(12,9,12,16,1.5);ellipse(-10,17,3,2,'#111');ellipse(10,17,3,2,'#111');
 ctx.beginPath();ctx.moveTo(-15,-8);ctx.lineTo(-3,-15);ctx.lineTo(15,-8);ctx.lineTo(3,-1);ctx.closePath();ctx.fillStyle='#fff';ctx.fill();ctx.stroke();
 ctx.beginPath();ctx.moveTo(-15,-8);ctx.lineTo(3,-1);ctx.lineTo(3,12);ctx.lineTo(-15,4);ctx.closePath();ctx.fillStyle='#ddd';ctx.fill();ctx.stroke();
 ctx.beginPath();ctx.moveTo(3,-1);ctx.lineTo(15,-8);ctx.lineTo(15,5);ctx.lineTo(3,12);ctx.closePath();ctx.fillStyle='#f7f7f7';ctx.fill();ctx.stroke();
 line(-7,-4,-7,1,1,'#777');line(-3,-5,4,-2,1,'#777');ctx.restore();
}
// Distant crowds are aggregate sprites. The main queue's leading identities
// transfer into live visitors, preserving their animated position and pace.
function crowdNoise(n){n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967296}
const distantCrowd=Array.from({length:20000},(_,i)=>({u:crowdNoise(i*2+1),v:crowdNoise(i*2+2),phase:crowdNoise(i+17000)*6.28}));
function crowdPerson(id,identitySalt=0){return {u:crowdNoise(id*2+1+identitySalt),v:crowdNoise(id*2+2+identitySalt),phase:crowdNoise(id+17000+identitySalt)*6.28}}
function crowdSpecies(id){let roll=crowdNoise(id+37000);return roll<.045?['cat','fox','wolf'][Math.min(2,Math.floor(roll/.015))]:''}
function crowdGiant(id){return S.meta.branch>=2&&crowdNoise(id+47000)<.008*(perk('giantInvitation')?3:1)*(contract('giantRegulars')?2:1)}
function crowdMainSpawnRate(){return (3+S.door*.5)*(1+perk('capacity')*.2)*(S.gulpTime>0?3:1)}
function crowdMainGroupSize(){return Math.pow(2,Math.min(S.group,20))*Math.max(1,Math.floor(Math.pow(10000,perk('groupAdmission')/3)))}
let crowdMainQueueMetricsCache=null;
function crowdMainQueueMetrics(){
 let rearY=crowdRearBaseY();if(crowdMainQueueMetricsCache&&Math.abs(crowdMainQueueMetricsCache.rearY-rearY)<1e-9)return crowdMainQueueMetricsCache;
 crowdMainQueueMetricsCache={rearY,totalLength:CROWD_MAIN_PATH_LENGTH,handoffProgress:CROWD_HANDOFF_LOCAL_PROGRESS};return crowdMainQueueMetricsCache;
}
function crowdMainHandoffProgress(){return crowdMainQueueMetrics().handoffProgress}
function crowdMainQueueCompression(){
 let pressure=Math.max(0,queue/1000),backlogRamp=Math.max(0,Math.min(1,(pressure-1)/49));
 return Math.pow(1+pressure,1+.5*backlogRamp);
}
function crowdMainQueueApproachSpeed(length=crowdMainQueueMetrics().totalLength,compression=crowdMainQueueCompression()){return CROWD_STREAM_RATE/compression}
function crowdMainSpacing(){
 let compression=crowdMainQueueCompression(),groupSize=crowdMainGroupSize(),metrics=crowdMainQueueMetrics();
 // Let a large visible backlog pack into the approach like the store footage.
 // Beyond the crowd's natural floor, the ordered queue keeps stretching offscreen.
 return Math.max(.00025/groupSize,CROWD_STREAM_RATE/(crowdMainSpawnRate()*groupSize*compression*metrics.totalLength*(1-metrics.handoffProgress)));
}
function crowdFlowRaw(id,outward=false,at=time,ordered=false,spacing=crowdMainSpacing(),offset=crowdQueueOffset,identitySalt=0){if(ordered&&!outward)return Math.max(0,spacing*crowdMainGroupSize()*(1-spawnCredit)+(id-offset)*spacing);let value=crowdNoise(id*2+1+identitySalt)+(outward?1:-1)*at*(outward?CROWD_EXIT_RATE:CROWD_STREAM_RATE);return value-Math.floor(value)}
function crowdFlowProgress(id,outward=false,at=time,ordered=false,spacing=crowdMainSpacing(),offset=crowdQueueOffset,identitySalt=0){let flow=crowdFlowRaw(id,outward,at,ordered,spacing,offset,identitySalt);return outward?flow:(ordered?crowdMainHandoffProgress():CROWD_HANDOFF_PROGRESS)+(1-(ordered?crowdMainHandoffProgress():CROWD_HANDOFF_PROGRESS))*flow}
const crowdSprites=Array.from({length:4},(_,frame)=>{
 let sprite=document.createElement('canvas');sprite.width=24;sprite.height=32;let c=sprite.getContext('2d'),step=[-2,-.7,.7,2][frame];
 c.fillStyle='#d8d8d8';c.beginPath();c.ellipse(13,28,7.5,2,0,0,Math.PI*2);c.fill();c.lineCap='round';c.strokeStyle='#111';c.lineWidth=2.2;
 for(let [x1,y1,x2,y2] of [[10,20,8-step,27],[14,20,16+step,27],[8,13,5+step*.35,19],[16,13,19-step*.35,19]]){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke()}
 c.fillStyle='#111';c.beginPath();c.roundRect(8,10,8,11,3);c.fill();c.beginPath();c.arc(12,6.3,4,0,Math.PI*2);c.fill();c.fillStyle='#aaa';c.beginPath();c.arc(10.8,5.2,.8,0,Math.PI*2);c.fill();
 return sprite;
});
function drawCrowdSprite(x,y,scale,phase){
 let sprite=crowdSprites[Math.floor((time*7+phase)/(Math.PI/2))&3],w=6.5*scale,h=14.5*scale;ctx.drawImage(sprite,x-w/2,y-h+2*scale,w,h);
}
function crowdWalkerScale(flow,population){let density=Math.max(.58,1.3-Math.max(0,population-120)*.0076666667);return Math.max(.48,density*(1-Math.max(0,Math.min(1,flow))*.25))}
// Keep the CPU visitor path identical to the WebGL crowd shader so a visible
// stream and the physical people walking through it follow the same curve.
function crowdFieldWave(flow,profile){return profile===0?.5+.28*Math.sin(flow*12.56+1.2)+.12*Math.sin(flow*31.4+2.4):.5+.38*Math.sin(flow*8.8+3.2)+.12*Math.cos(flow*22+1.8)}
function crowdPathPoint(direction,progress,lane,phase,spread=.5,length=3.55,convergeAtFar=false){
 let flow=Math.max(0,Math.min(1,progress)),edge=crowdFieldWave(flow,0),bend=crowdFieldWave(flow,1),along=Math.max(0,progress)*length,laneScale=Math.min(1,Math.max(.12,length/3.55)),split=Math.min(1,flow*10,convergeAtFar?(1-flow)*3:1);
 let side=(lane*flow*(1.2+edge*.35)+(spread-.5)*flow*.8+(bend-.5)*flow*.35+Math.sin(flow*8.4+phase)*.06*flow)*laneScale*split*CROWD_PATH_WIDTH;
 return {x:direction.x*along+direction.y*side,y:direction.y*along-direction.x*side};
}
function crowdRearBaseY(){
 let {y,r}=geo(),screenMargin=35,maxPathVariation=.18+.16+.035+.04,depth=r*GROUND_Y_SCALE;
 return -Math.min(2.1,Math.max(0,(y-screenMargin)/Math.max(.001,depth)-maxPathVariation));
}
function crowdRearPathPoint(progress,lane,phase,spread=.5,length=CROWD_REAR_PATH_LENGTH,rearBase=crowdRearBaseY()){
 let flow=Math.max(0,Math.min(1,progress)),rearY=rearBase-.18*Math.sin(flow*Math.PI)+(spread-.5)*.32+lane*.035+Math.sin(flow*Math.PI*2+phase)*.04;
 return {x:(flow-.5)*length,y:rearY};
}
function crowdMainQueuePoint(progress,lane,phase,spread=.5,length=CROWD_MAIN_PATH_LENGTH){
 return crowdVisitorPoint(ENTRY,ENTRY,progress,lane,phase,spread,length);
}
function crowdVisitorPoint(entry,direction,progress,lane,phase,spread,length,convergeAtFar=false){
 let offset=crowdPathPoint(direction,progress,lane,phase,spread,length,convergeAtFar);
 return {x:entry.x*.88+offset.x,y:entry.y*.88+offset.y};
}
function crowdExitPoint(progress,lane,phase,spread,length=CROWD_MAIN_PATH_LENGTH){
 if(S.meta.site==='main'){
  let flow=Math.max(0,Math.min(1,progress));
  return {x:EXIT.x*1.02+flow*length,y:EXIT.y*1.02+lane*.035+(spread-.5)*.03+Math.sin(flow*Math.PI*2+phase)*.015};
 }
 let offset=crowdPathPoint(EXIT,progress,lane,phase,spread,length);
 return {x:EXIT.x*1.02+offset.x,y:EXIT.y*1.02+offset.y};
}
function foregroundQueueLayout(population){
 let entries=[],index=0,specialIndex=0,limit=Math.min(Math.floor(Math.max(0,population)),CROWD_HANDOFF_QUEUE_SIZE),groupSize=crowdMainGroupSize(),total=Math.floor(Math.max(0,population));
 while(index<limit){
  let id=foregroundQueueOffset+index,member=crowdPerson(id),queuedSpecial=specialQueue[specialIndex]||null,generatedGiant=!queuedSpecial&&crowdGiant(id),special=queuedSpecial?.type||(generatedGiant?'giant':''),weight=queuedSpecial?(queuedSpecial.type==='idol'&&perk('vipInvitations')?3:1):generatedGiant?1:Math.min(groupSize,Math.max(1,total-index));
  weight=Math.max(1,Math.min(weight,total-index));entries.push({id,member,weight,special,species:special?'':crowdSpecies(id)});index+=weight;if(queuedSpecial)specialIndex++;
 }
 return {entries,covered:index};
}
function advanceExitingVisitor(p,dt){
 p.exitProgress=Math.min(1,(p.exitProgress||0)+CROWD_EXIT_RATE*dt);
 let point=crowdExitPoint(p.exitProgress,p.exitLane||Math.sign(p.flowLane||p.lane)||1,p.phase||0,p.exitSpread??p.flowSpread??.5);
 p.x=point.x;p.y=point.y;if(Math.hypot(p.x,p.y)>3)p.state='done';
}
function aggregateExitPopulation(){
 let physical=people.reduce((sum,p)=>sum+(p.state==='exit'&&Number.isFinite(p.admittedCount)?Math.max(0,p.admittedCount):0),0);
 // Branches with a visible front exit can fill that exit from current traffic;
 // the main shop uses only the physical visitor's dedicated exit route.
 let active=Math.ceil(Math.max(0,rate)/(60*CROWD_EXIT_RATE));
 return Math.max(0,active-physical);
}
function drawSmallCrowdFlow(x,y,r,direction,count,outward=false,offset=0,length=3.55,convergeAtFar=false,ordered=false,backgroundRoute=false,orderedOffset=offset,exitRoute=false){
 const identitySalt=0;
 ctx.fillStyle='#222';for(let i=0;i<count;i++){
  let id=i+offset,p=crowdPerson(id,identitySalt),flow=backgroundRoute?crowdFlowRaw(id,outward,time,false,crowdMainSpacing(),offset,identitySalt):crowdFlowProgress(id,outward,time,ordered,crowdMainSpacing(),ordered?orderedOffset:offset,identitySalt),lane=backgroundRoute?(p.u<.5?-1:1):(id&1)?1:-1,point=exitRoute?crowdExitPoint(flow,lane,p.phase,p.v,length):backgroundRoute?crowdRearPathPoint(flow,lane,p.phase,p.v,length):ordered&&S.meta.site==='main'?crowdMainQueuePoint(flow,lane,p.phase,p.v,length):crowdPathPoint(direction,flow,lane,p.phase,p.v,length,convergeAtFar),px=x+r*point.x,py=y+r*GROUND_Y_SCALE*point.y;
  if(px>-30&&px<innerWidth+30&&py>-30&&py<innerHeight+30)person(px,py,crowdWalkerScale(flow,count)*(backgroundRoute ? 0.72 : 1),0,time*7+p.phase);
 }
}
function drawCrowdFlow(x,y,r,direction,population,outward=false,offset=0,length=3.55,convergeAtFar=false,ordered=false,backgroundRoute=false,orderedOffset=offset,exitRoute=false){
 let visiblePopulation=Math.min(population,settings.crowdLimit),count=Math.min(distantCrowd.length,Math.floor(Math.max(0,visiblePopulation)));if(!count)return;
 if(count<=240){crowdPointCount+=count;drawSmallCrowdFlow(x,y,r,direction,count,outward,offset,length,convergeAtFar,ordered,backgroundRoute,orderedOffset,exitRoute);return}
 crowdPointCount+=count;
 const identitySalt=0;
 for(let i=0;i<count;i++){
  let id=i+offset,p=crowdPerson(id,identitySalt),flow=backgroundRoute?crowdFlowRaw(id,outward,time,false,crowdMainSpacing(),offset,identitySalt):crowdFlowProgress(id,outward,time,ordered,crowdMainSpacing(),ordered?orderedOffset:offset,identitySalt),lane=backgroundRoute?(p.u<.5?-1:1):(id&1)?1:-1,point=exitRoute?crowdExitPoint(flow,lane,p.phase,p.v,length):backgroundRoute?crowdRearPathPoint(flow,lane,p.phase,p.v,length):ordered&&S.meta.site==='main'?crowdMainQueuePoint(flow,lane,p.phase,p.v,length):crowdPathPoint(direction,flow,lane,p.phase,p.v,length,convergeAtFar),px=x+r*point.x,py=y+r*GROUND_Y_SCALE*point.y;
  if(px>-30&&px<innerWidth+30&&py>-32&&py<innerHeight+32){let size=(.88+p.phase/6.28*.24)*(backgroundRoute?0.72:1-Math.max(0,Math.min(1,flow))*.38);drawCrowdSprite(px,py,size,p.phase)}
 }
}
function drawGpuCrowdFlow(x,y,r,direction,population,outward=false,seed=0,length=3.55,convergeAtFar=false,ordered=false,backgroundRoute=false,orderedOffset=seed,exitRoute=false){
 let count=Math.min(settings.crowdLimit,Math.floor(Math.max(0,population)));if(!count)return;
 crowdPointCount+=count;
 if(count<=240){drawSmallCrowdFlow(x,y,r,direction,count,outward,seed,length,convergeAtFar,ordered,backgroundRoute,orderedOffset,exitRoute);return}
 let renderer=crowdRenderer,{gl,program,uniforms:u}=renderer,identitySalt=0,queueRoute=ordered&&S.meta.site==='main'&&!backgroundRoute&&!exitRoute,queueMetrics=crowdMainQueueMetrics();gl.useProgram(program);
 gl.uniform2f(u.u_resolution,innerWidth,innerHeight);gl.uniform2f(u.u_center,x,y);gl.uniform2f(u.u_direction,direction.x,direction.y);
 gl.uniform1f(u.u_radius,r);gl.uniform1f(u.u_time,time);gl.uniform1f(u.u_directionSign,outward?1:-1);gl.uniform1f(u.u_length,length);gl.uniform1f(u.u_size,Math.min(devicePixelRatio||1,2)*17.5);if(renderer.version===1){gl.uniform1f(u.u_seed,seed);gl.uniform1f(u.u_identitySalt,identitySalt);gl.bindBuffer(gl.ARRAY_BUFFER,renderer.indexBuffer);gl.enableVertexAttribArray(renderer.indexAttribute);gl.vertexAttribPointer(renderer.indexAttribute,1,gl.FLOAT,false,0,0)}else{gl.uniform1ui(u.u_seed,seed);gl.uniform1ui(u.u_identitySalt,identitySalt)}
 gl.uniform1f(u.u_convergeAtFar,convergeAtFar?1:0);
 let orderSpacing=crowdMainSpacing();gl.uniform1f(u.u_ordered,ordered?1:0);gl.uniform1f(u.u_orderSpacing,orderSpacing);gl.uniform1f(u.u_orderBase,orderSpacing*crowdMainGroupSize()*(1-spawnCredit)+(seed-orderedOffset)*orderSpacing);
 gl.uniform1f(u.u_backgroundRoute,backgroundRoute?1:0);gl.uniform1f(u.u_exitRoute,exitRoute?1:0);gl.uniform1f(u.u_queueRoute,queueRoute?1:0);gl.uniform1f(u.u_rearBaseY,queueMetrics.rearY);gl.uniform1f(u.u_queueHandoff,queueMetrics.handoffProgress);
 if(renderer.version===1)gl.drawArrays(gl.POINTS,0,count);else gl.drawArraysInstanced(gl.POINTS,0,1,count);
}
function drawWaitingCrowd(x,y,r){let previous=ctx;ctx=crowdDetailCtx;try{drawWaitingCrowdLayer(x,y,r)}finally{ctx=previous}}
function drawWaitingCrowdLayer(x,y,r){
 crowdPointCount=0;foregroundQueueCount=0;foregroundQueueOffset=crowdQueueOffset;
 let seaside=S.meta.site==='seaside',airport=S.meta.site==='airport',sources=arrivalSources.filter(source=>source&&source.remaining>0&&Number.isFinite(source.x)&&Number.isFinite(source.y)),sourceWaiting=sources.reduce((total,source)=>total+source.remaining,0),walkInQueue=Math.max(0,queue-sourceWaiting),left=airport?walkInQueue*.25:seaside?walkInQueue*.5:walkInQueue,right=airport?walkInQueue*.25:seaside?walkInQueue*.5:0,helicopter=airport?walkInQueue*.5:0;
 let drawFlow=crowdRenderer?drawGpuCrowdFlow:drawCrowdFlow;
 if(crowdRenderer){let gl=crowdRenderer.gl;gl.viewport(0,0,crowdCanvas.width,crowdCanvas.height);gl.clear(gl.COLOR_BUFFER_BIT)}
 const flows=[],addFlow=(target,direction,population,outward=false,offset=0,length=3.55,convergeAtFar=false,ordered=false,backgroundRoute=false,orderedOffset=offset,exitRoute=false)=>{let count=Math.floor(Math.max(0,population));if(count>0)flows.push({cx:x+target.x*r,cy:y+target.y*r*GROUND_Y_SCALE,cr:r,direction,count,outward,offset,length,convergeAtFar,ordered,backgroundRoute,orderedOffset,exitRoute})};
 if(S.meta.site==='main'){
  // The entrance line is an ordered front-side queue whose leading identities
  // hand off to physics. Passersby on the far walkway keep to that back route.
  let preview=foregroundQueueLayout(walkInQueue);foregroundQueueCount=preview.covered;
  crowdPointCount=foregroundQueueCount;
  let remainingQueue=Math.max(0,Math.floor(walkInQueue)-foregroundQueueCount);
  if(remainingQueue)addFlow({x:0,y:0},ENTRY,remainingQueue,false,foregroundQueueOffset+foregroundQueueCount,CROWD_MAIN_PATH_LENGTH,false,true,false,foregroundQueueOffset);
  let rearWalkers=Math.min(Math.floor(walkInQueue*.3),Math.floor(settings.crowdLimit*.3));
  if(rearWalkers)addFlow({x:0,y:0},ENTRY,rearWalkers,false,7319,CROWD_REAR_PATH_LENGTH,false,false,true);
 }else addFlow({x:ENTRY.x*.88,y:ENTRY.y*.88},ENTRY,left,false,0,3.55);
 if(right)addFlow({x:ENTRY_RIGHT.x*.88,y:ENTRY_RIGHT.y*.88},ENTRY_RIGHT,right,false,12011);
 if(helicopter){let sideA=Math.ceil(helicopter*.5),sideB=helicopter-sideA;addFlow({x:ENTRY.x*.88,y:ENTRY.y*.88},ENTRY,sideA,false,24013);addFlow({x:ENTRY_RIGHT.x*.88,y:ENTRY_RIGHT.y*.88},ENTRY_RIGHT,sideB,false,30017)}
 sources.forEach((source,i)=>{let target=source.entrySide===1?ENTRY_RIGHT:ENTRY,tx=target.x*.88,ty=target.y*.88,dx=source.x-tx,dy=source.y-ty,d=Math.hypot(dx,dy);if(d>.04)addFlow({x:tx,y:ty},{x:dx/d,y:dy/d},source.remaining,false,36011+i*12007,d,true)});
 if(S.meta.site!=='main')addFlow({x:EXIT.x*1.02,y:EXIT.y*1.02},EXIT,aggregateExitPopulation(),true,7319,CROWD_MAIN_PATH_LENGTH);
 // The crowd setting is one shared budget for every visible stream, rather
 // than a separate million-person allowance for every side of the door.
 const frameLimit=Math.max(0,Math.min(settings.crowdLimit,crowdRenderer?settings.crowdLimit:distantCrowd.length)-foregroundQueueCount),requested=flows.reduce((sum,flow)=>sum+flow.count,0);
 if(requested<=frameLimit)flows.forEach(flow=>drawFlow(flow.cx,flow.cy,flow.cr,flow.direction,flow.count,flow.outward,flow.offset,flow.length,flow.convergeAtFar,flow.ordered,flow.backgroundRoute,flow.orderedOffset,flow.exitRoute));
 else if(frameLimit>0&&flows.length){
  const minimum=Math.max(1,Math.floor(frameLimit/flows.length*.1)),assigned=flows.map(flow=>Math.min(flow.count,minimum)),base=assigned.reduce((sum,count)=>sum+count,0),remaining=Math.max(0,frameLimit-base),weights=flows.map((flow,i)=>Math.sqrt(Math.max(0,flow.count-assigned[i]))),weightTotal=weights.reduce((sum,weight)=>sum+weight,0),shares=[];
  let allocated=base;
  if(weightTotal>0)for(let i=0;i<flows.length;i++){let exact=remaining*weights[i]/weightTotal,whole=Math.floor(exact);assigned[i]+=whole;allocated+=whole;shares.push({i,fraction:exact-whole})}
  shares.sort((a,b)=>b.fraction-a.fraction||a.i-b.i);
  for(let i=0;allocated<frameLimit&&i<shares.length;i++,allocated++)assigned[shares[i].i]++;
  flows.forEach((flow,i)=>drawFlow(flow.cx,flow.cy,flow.cr,flow.direction,Math.min(flow.count,assigned[i]),flow.outward,flow.offset,flow.length,flow.convergeAtFar,flow.ordered,flow.backgroundRoute,flow.orderedOffset,flow.exitRoute));
 }
}

function drawQueuePreviewLayer(x,y,r){
 let walkers=[];
 for(let {id,member,weight,special,species} of foregroundQueueLayout(foregroundQueueCount).entries){
  let flow=crowdFlowProgress(id,false,time,true,crowdMainSpacing(),foregroundQueueOffset),lane=(id&1)?1:-1,point=crowdMainQueuePoint(flow,lane,member.phase,member.v,CROWD_MAIN_PATH_LENGTH),px=x+r*point.x,py=y+r*GROUND_Y_SCALE*point.y;
  if(px>-45&&px<innerWidth+45&&py>-45&&py<innerHeight+45){let visitor={state:'approach',queuePreview:true,crowdQueueId:id,weight,phase:member.phase,special,species,x:point.x,y:point.y,pathProgress:flow,pathLength:crowdMainQueueMetrics().totalLength,approachSpeed:crowdMainQueueApproachSpeed(),deadline:0,suitcase:false},scale=approachGuestScale(visitor,r);walkers.push({px,py,scale,walk:time*7+member.phase,visitor,id})}
 }
 walkers.sort((a,b)=>a.py-b.py||a.id-b.id);for(let p of walkers)drawApproachGuest(p.visitor,p.px,p.py,p.scale,p.walk);
}
function drawMainQueuePreview(x,y,r){if(S.meta.site==='main')drawQueuePreviewLayer(x,y,r)}

function smoothstep01(value){let t=Math.max(0,Math.min(1,value));return t*t*(3-2*t)}
function seasideWaveSample(x,seconds,width,height){
 let phase=((seconds/18)%1+1)%1;
 let cycle=phase*Math.PI*2;
 let runup=(1-Math.cos(cycle))*.5;
 let base=height*.095,range=height*.155;
 let edgeWiggle=Math.sin(x*.014+cycle*.65)*height*.009;
 let front=base+range*runup+edgeWiggle;
 let retreat=phase>.5?(phase-.5)*2:0;
 let wetFade=1-smoothstep01((retreat-.55)/.45);
 let wetDepth=range*(1-runup)*smoothstep01(retreat/.12)*wetFade;
 return {front,wet:wetDepth};
}
function drawSeasideTide(width,height){
 let samples=[],step=Math.max(8,Math.min(18,width/70));
 for(let x=0;x<width;x+=step)samples.push({x,...seasideWaveSample(x,time,width,height)});
 samples.push({x:width,...seasideWaveSample(width,time,width,height)});
 const strokeProfile=(offset,phase)=>{
  ctx.beginPath();
  samples.forEach((sample,index)=>{
   let y=Math.max(2,sample.front-offset+Math.sin(sample.x*.018+time*.6+phase)*3.4);
   if(index===0)ctx.moveTo(sample.x,y);else ctx.lineTo(sample.x,y);
  });
  ctx.stroke();
 };
 // Pale water has a moving shoreline, so the upper beach is visibly covered
 // on a run-up instead of showing only detached decorative ripples.
 ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(width,0);ctx.lineTo(width,samples[samples.length-1].front);
 for(let index=samples.length-1;index>=0;index--)ctx.lineTo(samples[index].x,samples[index].front);
 ctx.closePath();ctx.fillStyle='#f8f8f8';ctx.fill();
 ctx.strokeStyle='#dedede';ctx.lineWidth=1.35;
 for(let ripple=0;ripple<4;ripple++)strokeProfile(14+ripple*16,ripple*.9);
 // The recently washed strip stays darker than dry sand while the wave pulls back.
 ctx.beginPath();samples.forEach((sample,index)=>{let p={x:sample.x,y:sample.front};if(index===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y)});
 for(let index=samples.length-1;index>=0;index--){let sample=samples[index];ctx.lineTo(sample.x,sample.front+sample.wet)}
 ctx.closePath();ctx.fillStyle='#ececec';ctx.fill();
 ctx.strokeStyle='#cfcfcf';ctx.lineWidth=1.2;strokeProfile(0,0);
}

function draw(){
 ctx=sceneCtx;let {w,h,x,y,r}=geo(), stage=buildingStage(),detail=buildingStages.indexOf(stage),slope=WALKWAY_SLOPE;
 ctx.clearRect(0,0,w,h);actorCtx.clearRect(0,0,w,h);crowdDetailCtx.clearRect(0,0,w,h);
 let jolt=groundShake*3;ctx.save();ctx.translate(Math.sin(time*93)*jolt,Math.cos(time*81)*jolt*.35);
 // Each branch has its own quiet monochrome environment.
 if(S.meta.site==='seaside'){
  drawSeasideTide(w,h);
 }else if(S.meta.site==='airport'){
  ctx.strokeStyle='#ddd';ctx.lineWidth=2;ctx.setLineDash([16,18]);line(0,h*.12,w,h*.12,2,'#ddd');ctx.setLineDash([]);line(0,h*.07,w,h*.07,1,'#ddd');
 }else if(S.meta.site==='luxury'){
  for(let j=0;j<w;j+=75)line(j,0,j-h*.25,h*.25,1,'#eee');for(let j=0;j<h*.25;j+=35)line(0,j,w,j,1,'#eee');
 }
 // A single diagonal building wall meets the two sides of the door.
 let wallHeight=r*(.19+Math.min(detail,3)*.022);
 let laneEdge=r*.055;
 wallSegment(0,y-x*slope-laneEdge,x-r*.71,y-r*.71*slope-laneEdge,wallHeight,detail);
 wallSegment(0,y-x*slope+laneEdge,x-r*.71,y-r*.71*slope+laneEdge,wallHeight,detail);
 wallSegment(x+r*.71,y+r*.71*slope-laneEdge,w,y+(w-x)*slope-laneEdge,wallHeight,detail);
 wallSegment(x+r*.71,y+r*.71*slope+laneEdge,w,y+(w-x)*slope+laneEdge,wallHeight,detail);
 if(detail>=2){
  // A secondary rail line and two station entrances echo the expanding transit network.
  let offset=r*1.6;line(0,y-x*slope+offset,w,y+(w-x)*slope+offset,2,'#777');
  line(0,y-x*slope+offset+9,w,y+(w-x)*slope+offset+9,2,'#777');
  for(let px=0;px<w;px+=30){let py=y+(px-x)*slope+offset;line(px,py-2,px,py+11,1,'#999')}
 }
 drawWaitingCrowd(x,y,r);
 if(S.meta.site==='main'&&stage.level>=4){drawSubwayEntrance(x-r*1.65,y+r*.37,Math.min(1.05,r/170));drawSubwayEntrance(x+r*1.5,y+r*.8,Math.min(1.05,r/170))}
 else if(S.meta.site==='airport'&&detail>=2){drawStation(x-r*1.65,y+r*.37,Math.min(1.05,r/170));drawStation(x+r*1.5,y+r*.8,Math.min(1.05,r/170))}
 ellipse(x+5,y+13,r*1.02,r*.64,'#eee');ellipse(x,y,r,r*GROUND_Y_SCALE,'#fff');
 // Keep visitors on the floor above the white disc and sort them by depth.
 const approachVisitors=[];
 for(let p of people)if(p.state==='approach'){
  let px=x+p.x*r,py=y+p.y*r*GROUND_Y_SCALE-guestLift(p,r);
  if(px<-64||px>w+64||py<-72||py>h+72)continue;
  approachVisitors.push({p,px,py});
 }
 approachVisitors.sort((a,b)=>a.p.y-b.p.y);
 arcWall(x,y,r,Math.PI*.83,Math.PI*1.5,Math.max(12,r*.16));
 const insideVisitors=people.filter(p=>p.state==='inside').sort((a,b)=>a.y-b.y);
 // Keep the passenger count legible behind the shared passenger layer.
 let insideCount=insideVisitors.length;
 if(insideCount){let lx=x-r*.76,ly=y-r*.67,label=doorCounterLabel(insideCount);ctx.font='12px system-ui';let labelWidth=ctx.measureText(label).width;ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=1.3;ctx.beginPath();ctx.roundRect(lx-5,ly-14,labelWidth+25,24,5);ctx.fill();ctx.stroke();ctx.fillStyle='#111';ellipse(lx+4,ly-3,2.2,2.2,'#111');line(lx+4,ly-.5,lx+4,ly+5,1.4);line(lx+4,ly+1,lx+1,ly+4,1);line(lx+4,ly+1,lx+7,ly+4,1);line(lx+4,ly+5,lx+2,ly+8,1);line(lx+4,ly+5,lx+6,ly+8,1);ctx.fillText(label,lx+13,ly+4)}
 // Door leaves rise above the ground plane and rotate with the axle.
 let bladeCount=doorBladeCount(),height=Math.max(15,r*.13);
 for(let i=0;i<bladeCount;i++){
  let a=angle+i*Math.PI*2/bladeCount,points=bladeOutline(bladePoints(),a),c=Math.cos(a),s=Math.sin(a);
  let projected=points.map(q=>({x:x+(q.x*c-q.y*s)*r,y:y+(q.x*s+q.y*c)*r*GROUND_Y_SCALE}));
  ctx.save();ctx.beginPath();projected.forEach((q,j)=>{if(j===0)ctx.moveTo(q.x,q.y);else ctx.lineTo(q.x,q.y)});
  for(let j=projected.length-1;j>=0;j--)ctx.lineTo(projected[j].x,projected[j].y+height);
  ctx.closePath();ctx.fillStyle='#333';ctx.shadowColor='#0004';ctx.shadowBlur=4;ctx.shadowOffsetY=3;ctx.fill();ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;
  ctx.beginPath();projected.forEach((q,j)=>{if(j===0)ctx.moveTo(q.x,q.y);else ctx.lineTo(q.x,q.y)});ctx.closePath();ctx.fillStyle='#111';ctx.strokeStyle='#080808';ctx.lineWidth=1.4;ctx.fill();ctx.stroke();ctx.restore();
 }
 // Put the near wall below the shared passenger layer: front and back guests
 // stay together above the rotor instead of being split by side of the door.
 arcWall(x,y,r,Math.PI*1.83,Math.PI*2.5,Math.max(12,r*.16));
 // Front and back visitors, queue previews and riders share one render pass
 // above the rotating leaves, with each group depth-sorted within that plane.
 let sceneContext=ctx;ctx=actorCtx;
 try{
  for(let visitor of approachVisitors){let p=visitor.p,px=visitor.px,py=visitor.py;drawApproachGuest(p,px,py,approachGuestScale(p,r),guestWalkPhase(p));drawPassengerDeadline(px,py,p);if(p.heliTime>0)drawHelicopter(px,py-24,.7)}
  for(let p of insideVisitors){let px=x+p.x*r,py=y+p.y*r*GROUND_Y_SCALE-guestLift(p,r);drawGuest(p,px,py,guestScale(p,r),0,guestWalkPhase(p));drawPassengerDeadline(px,py,p)}
  drawMainQueuePreview(x,y,r);
 }finally{ctx=sceneContext}
 for(let load of deliveryLoads)drawDeliveryLoad(x+load.x*r,y+load.y*r*GROUND_Y_SCALE,Math.max(1,r/100),load.rot);
 let crankActive=drag!==null||space||controllerHold||manualPending>0;
 let mouseDrawing=drag!==null&&sinceDragMove<=.2,crankAngle=mouseDrawing?drag:angle;
 if(crankActive)drawCrankWheel(x,y,r,crankAngle);else drawHub(x,y,r,bladeCount);
 if(S.meta.orbitalGift){ctx.save();ctx.translate(x+r*.24,y-r*.16);ctx.rotate(-Math.PI/4);ctx.strokeStyle='#111';ctx.lineWidth=Math.max(1.5,r*.012);ctx.beginPath();ctx.arc(0,0,r*.105,-.55,Math.PI+.55);ctx.stroke();ctx.beginPath();ctx.arc(0,0,r*.105,Math.PI-.55,Math.PI*2+.55);ctx.stroke();ctx.restore();ellipse(x+r*.24,y-r*.16,r*.025,r*.025,'#111')}
 for(let v of vehicles){
  if(v.t<0)continue;let position=vehiclePosition(v),vx=position.x,vy=position.y;
  ctx.save();ctx.translate(vx,vy);ctx.rotate(Math.atan(.43));ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=2;
  if(v.type==='subway'){
   ctx.beginPath();ctx.roundRect(-45,-13,90,27,8);ctx.fill();ctx.stroke();ctx.fillStyle='#111';ctx.fillRect(-15,-18,30,5);ctx.fillStyle='#fff';for(let j=-35;j<=25;j+=15)ctx.fillRect(j,-8,10,8);ellipse(-28,16,5,4,'#111');ellipse(28,16,5,4,'#111');
   }else if(S.meta.site==='seaside'){
   let length=v.type==='plane'?108:v.type==='train'?85:52;
   ctx.beginPath();ctx.moveTo(-length/2,-3);ctx.lineTo(length/2,-3);ctx.lineTo(length/2-11,11);ctx.lineTo(-length/2+10,11);ctx.closePath();ctx.fill();ctx.stroke();
   ctx.fillRect(-length*.22,-15,length*.43,12);ctx.strokeRect(-length*.22,-15,length*.43,12);
   for(let j=-length*.17;j<length*.2;j+=12)ctx.strokeRect(j,-12,8,6);
  }else if(S.meta.site==='luxury'&&v.type==='plane'){
   for(let offset of [-27,0,27]){ctx.save();ctx.translate(offset,offset===0?0:offset>0?6:-6);ctx.beginPath();ctx.roundRect(-18,-9,36,17,5);ctx.fill();ctx.stroke();ctx.fillStyle='#111';ctx.fillRect(-8,-6,11,4);ellipse(-11,9,3,2,'#111');ellipse(11,9,3,2,'#111');ctx.fillStyle='#fff';ctx.restore()}
   ctx.fillStyle='#111';ctx.font='bold 7px sans-serif';ctx.textAlign='center';ctx.fillText('VIP',0,-14);ctx.textAlign='start';
  }else if(S.meta.site==='airport'&&v.type==='bus'){
   // Fighter jet silhouette.
   ctx.beginPath();ctx.moveTo(-32,0);ctx.lineTo(-5,-4);ctx.lineTo(3,-18);ctx.lineTo(9,-18);ctx.lineTo(8,-5);ctx.lineTo(31,-1);ctx.lineTo(31,2);ctx.lineTo(8,5);ctx.lineTo(9,17);ctx.lineTo(3,17);ctx.lineTo(-5,5);ctx.closePath();ctx.fill();ctx.stroke();line(-22,0,25,0,1,'#555');
  }else if(S.meta.site==='airport'&&(v.type==='train'||v.type==='plane')){
   let jumbo=v.type==='plane';ctx.save();ctx.scale(jumbo?1.16:.86,jumbo?1.15:.88);
   ctx.beginPath();ctx.moveTo(-45,0);ctx.lineTo(-12,-5);ctx.lineTo(0,-21);ctx.lineTo(8,-21);ctx.lineTo(5,-5);ctx.lineTo(32,-4);ctx.quadraticCurveTo(48,0,32,4);ctx.lineTo(5,5);ctx.lineTo(8,21);ctx.lineTo(0,21);ctx.lineTo(-12,5);ctx.closePath();ctx.fill();ctx.stroke();
   for(let j=-24;j<25;j+=9){ctx.fillStyle='#111';ctx.fillRect(j,-2,4,1.2)}
   if(jumbo){ctx.beginPath();ctx.ellipse(-17,0,3,3,0,0,Math.PI*2);ctx.ellipse(-6,0,3,3,0,0,Math.PI*2);ctx.fillStyle='#111';ctx.fill()}
   ctx.restore();
  }else if(v.type==='plane'){
   ctx.beginPath();ctx.moveTo(-48,-5);ctx.quadraticCurveTo(-54,-11,-42,-13);ctx.lineTo(32,-13);ctx.lineTo(51,-5);ctx.lineTo(51,7);ctx.lineTo(30,13);ctx.lineTo(-40,13);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#111';for(let j=-34;j<32;j+=12)ctx.fillRect(j,-6,7,4);ctx.fillStyle='#fff';
  }else{
   let length=S.meta.site==='luxury'&&v.type==='bus'?50:v.type==='train'?110:70;
   ctx.beginPath();ctx.roundRect(-length/2,-14,length,25,5);ctx.fill();ctx.stroke();
   for(let j=-length/2+8;j<length/2-8;j+=15)ctx.strokeRect(j,-10,11,8);
   ellipse(-length/2+12,12,4,4,'#111');ellipse(length/2-12,12,4,4,'#111');
  }ctx.restore();
 }
 const departingVisitors=people.filter(p=>p.state==='exit'||p.state==='flying').sort((a,b)=>a.y-b.y);
 for(let p of departingVisitors){let px=x+p.x*r,py=y+p.y*r*GROUND_Y_SCALE-guestLift(p,r);drawGuest(p,px,py,guestScale(p,r,.42),p.rot||0,guestWalkPhase(p));drawPassengerDeadline(px,py,p)}
 for(let bag of flyingSuitcases)drawSuitcase(x+bag.x*r,y+bag.y*r*GROUND_Y_SCALE,Math.max(.7,r/220),bag.rot);
 for(let b of balloons){let bx=w*b.x,by=h*b.y-b.t*12;line(bx,by+12,bx,by+26,1,'#555');ellipse(bx,by,10,13,'#fff','#111',2);ctx.fillStyle='#111';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillText('★',bx,by+3);ctx.textAlign='start'}if(perk('adDrone'))drawAdDrone(w*dronePos.x,h*dronePos.y);
 if(crankActive||!S.meta.controlHintSeen){
  ctx.save();ctx.strokeStyle='#222';ctx.lineWidth=Math.max(1.4,r*.004);
  for(let i=0;i<18;i++){let center=-Math.PI/2+(i+.5)*(Math.PI/2/18);ctx.beginPath();ctx.ellipse(x,y,r*1.05,r*.72,0,center-.026,center+.026);ctx.stroke()}
  ctx.restore();
 }
 if(S.door===0)drawStageBadge(x,y,r);
 for(let p of particles){ctx.globalAlpha=Math.max(0,p.life);ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(p.x-13,p.y-13,36,20,5);ctx.fill();ctx.stroke();ctx.fillStyle='#111';ctx.font='bold 11px system-ui';ctx.fillText(p.text,p.x-8,p.y+1)}ctx.globalAlpha=1;ctx.restore();
}
function admit(n){n=Math.min(Math.floor(queue),n);if(n<=0)return;queue-=n;awardAdmission(n)}
function awardAdmission(n,visitor=null){
 if(visitor?.special==='repairBot')return;
 if(!S.ended)n=Math.min(n,Math.max(0,HUMANITY-S.total));if(n<=0)return;S.total+=n;S.meta.totalAdmitted+=n;
 if(visitor)visitor.admittedCount=n;
 unlockAchievement('openForBusiness',true);checkGameAchievements(true);
 if(visitor)recordGuestCollection(visitor);
 if(visitor?.species&&n>1){S.meta.friendGroupPayments=(S.meta.friendGroupPayments||0)+1;checkGameAchievements(true)}
 if(visitor?.special==='courier'&&visitor.remaining>0)unlockAchievement('expressDelivery',true);
 if(visitor?.special==='festival')unlockAchievement('festivalParade',true);
 let siteBonus=S.meta.site==='luxury'?1.8:S.meta.site==='airport'?(visitor?.deadline>0?1.5:1):1;
 let researchBonus=1+Math.min(2,S.research*.12),feeNegotiation=Math.pow(2.07,perk('feeNegotiation')/3),crankBonus=manualCranking?Math.pow(1.8,perk('crank')/3):1,vipBonus=visitor?.special==='idol'&&perk('vipInvitations')?3.38:1,busBonus=visitor?.source==='bus'&&contract('busCompany')?1.3:1;
 let comboReward=comboBonus();if(comboReward>0){S.meta.comboBonusAwards=(S.meta.comboBonusAwards||0)+1;checkGameAchievements(true)}
 let perGuest=(BASE_ADMISSION_FARE+S.fee)*(1+S.rebirth*.1)*(1+perk('fees')*.2)*feeNegotiation*researchBonus*siteBonus*(festivalTime>0?1.5:1)*(1+comboReward);
 let giantBonus=visitor?.special==='giant'?Math.max(perGuest*12,rate*3*perGuest*crankBonus):0;
 let vipTip=visitor?.special==='vip'?n*perGuest*.5:0,income=n*perGuest*crankBonus*vipBonus*busBonus+giantBonus+vipTip;
 if(visitor?.special==='courier'&&visitor.remaining>0){let tip=Math.max(20,(BASE_ADMISSION_FARE+S.fee)*10);income+=tip;say('快递准时送达！小费 +'+fmt(tip))}
 earnMoney(income);
 if(giantBonus)say('巨人入场：额外收入 +'+fmt(giantBonus));
 if(vipTip)say('贵宾入场：额外小费 +'+fmt(vipTip));
 let g=geo();if(Math.random()<.45)particles.push({x:g.x+(Math.random()-.5)*g.r,y:g.y-g.r*.45,text:'+'+fmt(income),life:1});
 if(S.total>=HUMANITY&&!S.ended){S.ended=true;unlockAchievement('closingTime',true);if(S.runSeconds<=180)S.meta.fastRunPending=1;if(S.runSeconds<=60)S.meta.fastRunPending=2;if(!S.meta.records.some(r=>r.branch===S.meta.branch)){let previous=S.meta.records.at(-1),points=trustPoints(S.runSeconds);S.meta.points+=points;S.meta.records.push({branch:S.meta.branch,site:S.meta.site,seconds:S.runSeconds,upgrades:S.upgradesBought,flung:S.flungTotal,combo:S.bestCombo,points});if(previous&&S.runSeconds<previous.seconds)unlockAchievement('knowHow',true);checkGameAchievements(true)}startFinaleCamera(visitor)}
}

// Visitors and blades share the same top-down floor coordinates used by drawing.
function bladePoints(level=S.blade){
 const segments=12;return Array.from({length:segments+1},(_,i)=>{
  let t=i/segments;
  if(level===0)return {x:.9*t,y:0};
  if(level<3)return {x:.9*t,y:.42*Math.sin(Math.PI*t)};
  if(level<6)return {x:.9*t,y:.38*Math.pow(Math.sin(Math.PI*2*t),2)};
  let turn=level<9?.25:.45,r=.9*t,a=turn*t;return {x:r*Math.cos(a),y:r*Math.sin(a)};
 });
}
function bladeHalfWidth(t){
 if(S.blade===0)return .06;
 if(S.blade<3)return .025+.085*t;
 if(S.blade<6)return .035+.06*Math.sin(Math.PI*t);
 if(S.blade<9)return .025+.045*t;
 return .02+.043*Math.sin(Math.PI*.5*t);
}
// The opening footage shows the horizontal panels face-on and the vertical
// pair edge-on; project their visible and colliding width by the same factor.
function bladeWidthFactor(orientation){return S.blade===0?.35+1.65*Math.cos(orientation)**2:1}
function bladeCollisionRadius(segment,orientation,bodyRadius=PERSON_RADIUS){return segment.collisionRadius+segment.halfWidth*(bladeWidthFactor(orientation)-1)+Math.max(0,bodyRadius-PERSON_RADIUS)}
function bladeSegments(shape){return shape.slice(0,-1).map((A,j)=>{let B=shape[j+1],vx=B.x-A.x,vy=B.y-A.y,len=Math.hypot(vx,vy),halfWidth=bladeHalfWidth((j+.5)/(shape.length-1));return {ax:A.x,ay:A.y,ux:vx/len,uy:vy/len,len,halfWidth,collisionRadius:PERSON_RADIUS+halfWidth}})}
function bladeProfileBounds(profile){let min=Infinity,max=-Infinity,maxWidth=0;for(let i=0;i<profile.length;i++){let p=profile[i],profileAngle=Math.atan2(p.y,p.x);min=Math.min(min,profileAngle);max=Math.max(max,profileAngle);maxWidth=Math.max(maxWidth,bladeHalfWidth(i/(profile.length-1))* (S.blade===0?2:1))}return {min,max,mid:(min+max)*.5,maxWidth}}
function bladeCandidateWindow(x,y,a0,a1,count,bounds,bodyRadius=PERSON_RADIUS){
 let radius=Math.hypot(x,y),padding=Math.asin(Math.min(1,(bodyRadius+bounds.maxWidth)/Math.max(.001,radius)))+Math.abs(a1-a0)*.5,step=Math.PI*2/count,half=(bounds.max-bounds.min)*.5+padding;
 if(radius<=bodyRadius+bounds.maxWidth)return {all:true,center:0,reach:0,size:count};
 let reach=Math.floor((half+step*.5)/step);if(reach>=Math.floor(count/2))return {all:true,center:0,reach:0,size:count};
 let center=Math.round((Math.atan2(y,x)-(a0+a1)*.5-bounds.mid)/step);return {all:false,center,reach,size:reach*2+1};
}
function resolveBladeSegmentContact(x,y,oldX,oldY,segment,radius){
 const {ax,ay,ux,uy,len}=segment,along=ux*(x-ax)+uy*(y-ay),oldAlong=ux*(oldX-ax)+uy*(oldY-ay),side=ux*(y-ay)-uy*(x-ax),oldSide=ux*(oldY-ay)-uy*(oldX-ax),crossed=oldSide*side<0&&Math.max(along,oldAlong)>-radius&&Math.min(along,oldAlong)<len+radius;
 const nearest=Math.max(0,Math.min(len,along)),qx=ax+ux*nearest,qy=ay+uy*nearest,dx=x-qx,dy=y-qy,distance=Math.hypot(dx,dy);
 if(!crossed&&distance>=radius)return null;
 let nx,ny;
 if(crossed&&Math.abs(side)>radius){let sign=oldSide>=0?1:-1;nx=-uy*sign;ny=ux*sign}
 else if(distance>1e-9){nx=dx/distance;ny=dy/distance}
 else{let sign=oldSide!==0?(oldSide>0?1:-1):1;nx=-uy*sign;ny=ux*sign}
 return {x:qx+nx*radius,y:qy+ny*radius};
}
function bladeOutline(points,orientation=0){let left=[],right=[],widthFactor=bladeWidthFactor(orientation);for(let i=0;i<points.length;i++){let prev=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)],dx=next.x-prev.x,dy=next.y-prev.y,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len,w=bladeHalfWidth(i/(points.length-1))*widthFactor,p=points[i];left.push({x:p.x+nx*w,y:p.y+ny*w});right.push({x:p.x-nx*w,y:p.y-ny*w})}return left.concat(right.reverse())}
const ENTRY={x:-.5,y:.8660254}, ENTRY_RIGHT={x:.5,y:.8660254}, EXIT={x:.5,y:-.8660254}, PERSON_RADIUS=.03;
if(Array.isArray(S.deliveryLoads))deliveryLoads=S.deliveryLoads.filter(load=>load&&Number.isFinite(load.reward)&&!load.done).map(load=>({...load,state:'approach',x:ENTRY.x*2.2,y:ENTRY.y*2.2,rot:Math.atan2(ENTRY.y,ENTRY.x),done:false}));
function guestEntry(p){return p?.entrySide===1?ENTRY_RIGHT:ENTRY}
function normalizeAngle(a){return Math.atan2(Math.sin(a),Math.cos(a))}
function openingAngle(p,dir){return Math.abs(normalizeAngle(Math.atan2(p.y,p.x)-Math.atan2(dir.y,dir.x)))<.38}
function spawnVisitor(){
 if(queue<1||people.length>=Math.min(settings.crowdLimit,PHYSICAL_CROWD_CAP))return false;
 let group=Math.pow(2,Math.min(S.group,20))*Math.max(1,Math.floor(Math.pow(10000,perk('groupAdmission')/3)));
 let special=specialQueue.shift()||null;
 let source=special?null:arrivalSources[0]||null,entrySide=0,helicopter=false;
 if(source?.type==='subway')entrySide=source.entrySide||0;
 if(!special&&!source&&S.meta.site==='seaside')entrySide=Math.random()<.5?1:-1;
 if(!special&&!source&&S.meta.site==='airport'){
  let arrival=Math.random();if(arrival<.25)entrySide=-1;else if(arrival<.5)entrySide=1;else{helicopter=true;entrySide=Math.random()<.5?1:-1}
 }
 let entry=entrySide===1?ENTRY_RIGHT:ENTRY;
 if(helicopter)source={type:'helicopter',remaining:group,x:entry.x*2.2,y:entry.y*2.2,ephemeral:true};
 let handoffId=!source&&S.meta.site==='main'&&entrySide===0?crowdQueueOffset:null;
 let mainHandoff=Number.isInteger(handoffId);
 let handoffSpacing=mainHandoff?crowdMainSpacing():0,handoffCompression=mainHandoff?crowdMainQueueCompression():1,handoffMetrics=mainHandoff?crowdMainQueueMetrics():null;
 let giantChance=.008*(perk('giantInvitation')?3:1)*(contract('giantRegulars')?2:1);
 if(!special&&!source&&(mainHandoff?crowdGiant(handoffId):S.meta.branch>=2&&Math.random()<giantChance))special={type:'giant',remaining:0};
 let species=!special&&!source?(mainHandoff?crowdSpecies(handoffId):Math.random()<.045?['cat','fox','wolf'][Math.floor(Math.random()*3)]:''):'';
 let weight=special?(special.type==='idol'&&perk('vipInvitations')?3:1):Math.min(Math.floor(queue),Math.max(group,Math.ceil(queue/80)),group,source?source.remaining:Infinity);
 queue-=weight;if(source&&!source.ephemeral){source.remaining-=weight;if(source.remaining<=0)arrivalSources.shift()}
 let flowId=crowdSpawnSerial++,crowdId=mainHandoff?handoffId:flowId,crowdMember=crowdPerson(crowdId),flowLane=(crowdId&1)?1:-1,flowSpread=mainHandoff?crowdMember.v:crowdNoise(flowId*2+991),phase=mainHandoff?crowdMember.phase:Math.random()*6.28;
 let entryTarget={x:entry.x*.88,y:entry.y*.88},pathDirection=entry,pathLength=mainHandoff?handoffMetrics.totalLength:3.55,pathProgress=mainHandoff?crowdFlowProgress(handoffId,false,time,true,handoffSpacing,handoffId):.14+crowdNoise(flowId*2+1771)*.34,pathConvergeAtFar=false;
 if(source&&Number.isFinite(source.x)&&Number.isFinite(source.y)){
  let dx=source.x-entryTarget.x,dy=source.y-entryTarget.y,d=Math.hypot(dx,dy);
  if(d>.04){pathDirection={x:dx/d,y:dy/d};pathLength=d;pathProgress=1;pathConvergeAtFar=true}
 }
 let pathPoint=mainHandoff?crowdMainQueuePoint(pathProgress,flowLane,phase,flowSpread,CROWD_MAIN_PATH_LENGTH):crowdVisitorPoint(entry,pathDirection,pathProgress,flowLane,phase,flowSpread,pathLength,pathConvergeAtFar),x=pathPoint.x,y=pathPoint.y;
 let airport=S.meta.site==='airport';
 people.push({state:'approach',x,y,weight,lane:flowLane,flowLane,flowSpread,pathDirection,pathLength,pathProgress,pathConvergeAtFar,entrySide,source:special?.type==='vip'?'vip':source?.type||'walk',phase,turn:0,collisions:0,special:special?.type||'',species,remaining:special?.remaining||0,bodyRadius:special?.type==='giant' ? .052 : PERSON_RADIUS+(guestGroupMemberCount(weight)-1)*.006,stepClock:0,jump:0,deadline:airport?45:0,suitcase:airport,heliTime:helicopter?1.1:0,...(mainHandoff?{crowdHandoffId:handoffId,approachSpeed:crowdMainQueueApproachSpeed(pathLength,handoffCompression)}:{})});
 if(Number.isInteger(handoffId))crowdQueueOffset+=weight;
 if(source?.type==='subway')unlockAchievement('subwayStation',true);
 return true;
}
function startFlying(p,omega){
 playFlingSfx(p.weight);
 p.state='flying';p.flight=0;p.rot=0;delete p.doorBlade;delete p.doorLocalX;delete p.doorLocalY;delete p.exitReady;
 let rad=Math.hypot(p.x,p.y)||1;
 let entry=guestEntry(p);p.vx=-p.y/rad*(1.1+omega*.12)+entry.x*.4;p.vy=p.x/rad*(1.1+omega*.12)+entry.y*.4;
 if(p.suitcase){flyingSuitcases.push({x:p.x,y:p.y,vx:-p.vy*.7,vy:p.vx*.7-.35,rot:0,life:1.4});p.suitcase=false}
 fling+=p.weight;S.flungTotal+=p.weight;S.bestCombo=Math.max(S.bestCombo,fling);S.meta.totalFlung=(S.meta.totalFlung||0)+p.weight;S.meta.bestCombo=Math.max(S.meta.bestCombo||0,fling);flingTimer=2+perk('breathing')*.3;
 if(p.species)unlockAchievement('complaintFiled',true);
 if(!S.meta.achievements.safetyViolation)unlockAchievement('safetyViolation',true);checkGameAchievements(true);
}
function blockApproachOnBlade(p,oldX,oldY,a0,a1,shape,count,profileBounds,candidateX=p.x,candidateY=p.y){
 const bodyRadius=p.bodyRadius||PERSON_RADIUS;
 const window=bladeCandidateWindow(candidateX,candidateY,a0,a1,count,profileBounds,bodyRadius);
 for(let j=0;j<window.size;j++){
  let i=window.all?j:((window.center+j-window.reach)%count+count)%count;
  let oldA=a0+i*Math.PI*2/count,newA=a1+i*Math.PI*2/count,co=Math.cos(oldA),so=Math.sin(oldA),cn=Math.cos(newA),sn=Math.sin(newA);
  let oldXLocal=co*oldX+so*oldY,oldYLocal=-so*oldX+co*oldY,localX=cn*p.x+sn*p.y,localY=-sn*p.x+cn*p.y;
  for(let segment of shape){
   let collisionRadius=bladeCollisionRadius(segment,(oldA+newA)*.5,bodyRadius),contact=resolveBladeSegmentContact(localX,localY,oldXLocal,oldYLocal,segment,collisionRadius);
   if(!contact)continue;
   localX=contact.x;localY=contact.y;p.x=cn*localX-sn*localY;p.y=sn*localX+cn*localY;p.collisions=(p.collisions||0)+1;return {blade:i,localX,localY};
  }
 }
 return null;
}
function attachVisitorToBlade(p,blade,localX,localY,angleDelta){
 p.doorBlade=blade;p.doorLocalX=localX;p.doorLocalY=localY;
 let carryPace=p.special==='giant'?(manualCranking ? .72 : .28):1;
 p.turn=(p.turn||0)+Math.abs(angleDelta)*carryPace;
}
const giantStompGrid=new Map(),giantStompBuckets=[],giantStompHits=new Set();let giantStompBucketsUsed=0;
function applyGiantStomps(stomps){
 const cell=.42,radiusSquared=cell*cell,key=(x,y)=>(x+32768)*65536+(y+32768);
 giantStompGrid.clear();for(let i=0;i<giantStompBucketsUsed;i++)giantStompBuckets[i].length=0;giantStompHits.clear();let bucketsUsed=0;
 for(let p of people)if(p.state==='inside'||p.state==='approach'){
  let gx=Math.floor(p.x/cell),gy=Math.floor(p.y/cell),k=key(gx,gy),bucket=giantStompGrid.get(k);
  if(!bucket){bucket=giantStompBuckets[bucketsUsed++];if(!bucket){bucket=[];giantStompBuckets.push(bucket)}giantStompGrid.set(k,bucket)}
  bucket.push(p);
 }
 for(let stomp of stomps){
  let gx=Math.floor(stomp.x/cell),gy=Math.floor(stomp.y/cell);
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
   let bucket=giantStompGrid.get(key(gx+dx,gy+dy));if(!bucket)continue;
   for(let q of bucket){if(q===stomp.giant||giantStompHits.has(q))continue;let x=q.x-stomp.x,y=q.y-stomp.y;if(x*x+y*y<radiusSquared){giantStompHits.add(q);q.jump=Math.max(q.jump||0,.085)}}
  }
 }
 giantStompBucketsUsed=bucketsUsed;
}
function simulateCrowd(dt,startAngle,omega){
 spawnCredit=Math.min(10,spawnCredit+dt*(3+S.door*.5)*(1+perk('capacity')*.2)*(S.gulpTime>0?3:1));
 while(spawnCredit>=1 && spawnVisitor())spawnCredit--;
 const profile=bladePoints(),profileBounds=bladeProfileBounds(profile),shape=bladeSegments(profile),count=doorBladeCount();
 const bladeReach=shape.reduce((reach,segment)=>Math.max(reach,Math.hypot(segment.ax,segment.ay)+segment.len+PERSON_RADIUS+segment.halfWidth*(S.blade===0?2:1)),0);
 const physicsCamera=geo();
 let steps=Math.max(1,Math.ceil(Math.abs(omega)*dt/.045)), sub=dt/steps;
 let removedVisitor=false;
 for(let step=0;step<steps;step++){
  let a0=startAngle+omega*sub*step, a1=a0+omega*sub;
  let blades=Array.from({length:count},(_,i)=>{let oldA=a0+i*Math.PI*2/count,newA=a1+i*Math.PI*2/count;return {co:Math.cos(oldA),so:Math.sin(oldA),cn:Math.cos(newA),sn:Math.sin(newA),collisionAngle:(oldA+newA)*.5}});
  const giantStomps=[];
  for(let p of people){
   if(step===0){if(p.state==='done')removedVisitor=true;if(p.special==='courier'&&p.state!=='exit')p.remaining-=dt;if(S.meta.site==='airport'&&p.deadline>0)p.deadline=Math.max(0,p.deadline-dt);if(p.heliTime>0)p.heliTime=Math.max(0,p.heliTime-dt)}
   if(p.jump>0)p.jump=Math.max(0,p.jump-sub*.22);
   if(p.special==='giant'&&(p.state==='approach'||p.state==='inside')){p.stepClock=(p.stepClock||0)+sub;if(p.stepClock>=.48){p.stepClock-=.48;p.jump=.04;groundShake=Math.max(groundShake,1.4);giantStomps.push({x:p.x,y:p.y,giant:p})}}
  }
  if(giantStomps.length)applyGiantStomps(giantStomps);
  for(let p of people){
   if(step>0&&p.offscreenSkipFrame)continue;
   let catchup=0;
   if(step===0){
    p.offscreenSkipFrame=false;
    if(S.meta.site==='main'&&p.state==='approach'&&p.source==='walk'&&!p.special&&!Number.isInteger(p.crowdHandoffId)&&Number.isFinite(p.pathProgress)){
     let elapsed=Number.isFinite(p.offscreenElapsed)?p.offscreenElapsed:0,offscreen=false;
     if(elapsed<=0){let screenX=physicsCamera.x+p.x*physicsCamera.r,screenY=physicsCamera.y+p.y*physicsCamera.r*GROUND_Y_SCALE;offscreen=screenX<-OFFSCREEN_VISITOR_MARGIN||screenX>innerWidth+OFFSCREEN_VISITOR_MARGIN||screenY<-OFFSCREEN_VISITOR_MARGIN||screenY>innerHeight+OFFSCREEN_VISITOR_MARGIN}
     if(elapsed>0||offscreen&&(p.x*p.x+p.y*p.y>(bladeReach+(p.bodyRadius||PERSON_RADIUS)+.45)**2)){
      elapsed+=dt;
      if(elapsed<OFFSCREEN_VISITOR_SLEEP_SECONDS){p.offscreenElapsed=elapsed;p.offscreenSkipFrame=true;continue}
      p.offscreenElapsed=0;catchup=elapsed-dt;
     }else p.offscreenElapsed=0;
    }
   }
   if(p.state==='approach'){
    let entry=guestEntry(p),lane=(p.lane||0)*.5,tx=entry.x*.88+entry.y*lane,ty=entry.y*.88-entry.x*lane,dx=tx-p.x,dy=ty-p.y,d=Math.hypot(dx,dy),motionDt=sub+(step===0?catchup:0),queueLinked=Number.isInteger(p.crowdHandoffId),pace=queueLinked?crowdMainQueueApproachSpeed(p.pathLength||CROWD_MAIN_PATH_LENGTH):(p.special==='giant' ? .72 : Number.isFinite(p.approachSpeed)?p.approachSpeed:1.5)*(S.gulpTime>0?2:1),move=pace*motionDt;
    let ox=p.x,oy=p.y,entering;
    if(Number.isFinite(p.pathProgress)){
     let pathLength=Math.max(.001,p.pathLength||3.55);p.pathProgress=Math.max(0,p.pathProgress-move/pathLength);
     if(Number.isInteger(p.crowdHandoffId)&&p.pathProgress<=1e-9)delete p.crowdHandoffId;
     let lane=p.flowLane||Math.sign(p.lane)||1,spread=Number.isFinite(p.flowSpread)?p.flowSpread:.5,point=Number.isInteger(p.crowdHandoffId)?crowdMainQueuePoint(p.pathProgress,lane,p.phase||0,spread,CROWD_MAIN_PATH_LENGTH):crowdVisitorPoint(entry,p.pathDirection||entry,p.pathProgress,lane,p.phase||0,spread,pathLength,p.pathConvergeAtFar);
     p.x=point.x;p.y=point.y;entering=p.pathProgress<=1e-9;
    }else if(entering=d<=move){p.x=tx;p.y=ty}else{p.x+=dx/(d||1)*move;p.y+=dy/(d||1)*move}
    let pathX=p.x-ox,pathY=p.y-oy,pathLengthSquared=pathX*pathX+pathY*pathY,pathT=pathLengthSquared>1e-12?Math.max(0,Math.min(1,-(ox*pathX+oy*pathY)/pathLengthSquared)):0;
    let closestX=ox+pathX*pathT,closestY=oy+pathY*pathT,bodyReach=bladeReach+Math.max(0,(p.bodyRadius||PERSON_RADIUS)-PERSON_RADIUS);
    let contact=closestX*closestX+closestY*closestY<=bodyReach*bodyReach?blockApproachOnBlade(p,ox,oy,a0,a1,shape,count,profileBounds,closestX,closestY):null;
    if(contact){
     // Contact stops the visitor at the panel even while the rotor is still.
     // Once it moves, the same contact transfers the visitor into the blade's
     // local frame so the panel carries them instead of letting them walk on.
     delete p.crowdHandoffId;
     p.state='inside';
     if(omega!==0){attachVisitorToBlade(p,contact.blade,contact.localX,contact.localY,a1-a0);
      if(Math.abs(omega)>9&&Math.random()<sub*(Math.abs(omega)-8)*.7*(p.special==='giant'?.35:1))startFlying(p,omega);
     }else p.turn=0;
    }else if(entering){p.state='inside';p.turn=0}
   }else if(p.state==='inside'){
    const bodyRadius=p.bodyRadius||PERSON_RADIUS,attached=Number.isInteger(p.doorBlade)&&p.doorBlade<count;
    let carried=false;
    if(attached){
     // Once a leaf catches someone, keep their feet at the same point in the
     // leaf's frame. This turns a one-frame shove into real revolving-door carry.
     let theta=a1+p.doorBlade*Math.PI*2/count,co=Math.cos(theta),si=Math.sin(theta);
     p.x=co*p.doorLocalX-si*p.doorLocalY;p.y=si*p.doorLocalX+co*p.doorLocalY;
     let carryPace=p.special==='giant'?(manualCranking ? .72 : .28):1;p.turn+=Math.abs(a1-a0)*carryPace;carried=true;
     if(Math.abs(omega)>9&&Math.random()<sub*(Math.abs(omega)-8)*.7*(p.special==='giant'?.35:1))startFlying(p,omega);
    }else{
     // Visitors wait in the compartment until a moving leaf physically catches
     // their body; they cannot walk through the revolving panels on their own.
     const ox=p.x,oy=p.y;
     const window=bladeCandidateWindow(ox,oy,a0,a1,count,profileBounds,bodyRadius);
     for(let j=0;j<window.size;j++){
      let i=window.all?j:((window.center+j-window.reach)%count+count)%count;
      let {co,so,cn,sn,collisionAngle}=blades[i],oldX=co*ox+so*oy,oldY=-so*ox+co*oy,localX=cn*ox+sn*oy,localY=-sn*ox+cn*oy,bladeContact=false;
      for(let segment of shape){
       let collisionRadius=bladeCollisionRadius(segment,collisionAngle,bodyRadius),contact=resolveBladeSegmentContact(localX,localY,oldX,oldY,segment,collisionRadius);
       if(contact){localX=contact.x;localY=contact.y;p.collisions++;bladeContact=true}
      }
      if(bladeContact){
       p.x=cn*localX-sn*localY;p.y=sn*localX+cn*localY;
       // A stationary leaf blocks an overlapping body, but only a moving leaf
       // can take ownership of it and carry it around the axle.
       if(omega!==0){attachVisitorToBlade(p,i,localX,localY,a1-a0);carried=true}
       if(Math.abs(omega)>9&&Math.random()<sub*(Math.abs(omega)-8)*.7*(p.special==='giant'?.35:1))startFlying(p,omega);
       break;
      }
     }
    }
    if(p.state!=='inside')continue;
    let radius=Math.hypot(p.x,p.y);
    let atExit=openingAngle(p,EXIT)&&p.turn>1.3;
    if(carried&&atExit){delete p.doorBlade;delete p.doorLocalX;delete p.doorLocalY;p.exitReady=true;carried=false}
    if(p.exitReady&&!carried){
     let tx=EXIT.x*1.18,ty=EXIT.y*1.18,dx=tx-p.x,dy=ty-p.y,d=Math.hypot(dx,dy)||1;
     let pace=p.special==='giant'?(manualCranking ? .72 : .28):1,walk=Math.min(.45,Math.abs(omega)*.22)*sub*pace,r0=Math.hypot(p.x,p.y)||1,outward=Math.min(.24,Math.abs(omega)*.32)*sub*pace;
     p.x+=dx/d*walk+p.x/r0*outward;p.y+=dy/d*walk+p.y/r0*outward;radius=Math.hypot(p.x,p.y);
    }
   if(radius>1.02&&atExit){
    p.state='exit';p.exitProgress=0;p.exitLane=Math.sign(p.flowLane||p.lane)||1;p.exitSpread=Number.isFinite(p.flowSpread)?p.flowSpread:.5;
    awardAdmission(p.weight,p);if(S.ended&&paused)return
   }
    else if(!carried&&radius>(atExit?1.02:.88)){let limit=atExit?1.02:.88;p.x*=limit/radius;p.y*=limit/radius}
   }else if(p.state==='exit'){
    advanceExitingVisitor(p,sub);
    if(p.state==='done')removedVisitor=true;
   }else if(p.state==='flying'){
    p.flight+=sub;p.x+=p.vx*sub;p.y+=p.vy*sub;p.vy+=1.2*sub;p.rot+=sub*8;
    if(p.flight>1.5){if(p.special){let entry=guestEntry(p);p.state='approach';p.flowLane=Math.sign(p.flowLane||p.lane)||1;p.flowSpread=Number.isFinite(p.flowSpread)?p.flowSpread:.5;p.pathDirection=entry;p.pathLength=3.55;p.pathProgress=.26;p.pathConvergeAtFar=false;let point=crowdVisitorPoint(entry,entry,p.pathProgress,p.flowLane,p.phase||0,p.flowSpread,p.pathLength);p.x=point.x;p.y=point.y;p.rot=0}else{queue+=p.weight;p.state='done';removedVisitor=true}}
   }
  }
 }
 if(removedVisitor){let remaining=0;for(let p of people)if(p.state!=='done')people[remaining++]=p;people.length=remaining}
 resolveVisitorContacts(startAngle+omega*dt);
}

// A spatial grid keeps crowd-body separation local instead of comparing every
// visitor to every other visitor. Door collisions remain the authority for
// whether an inside visitor can cross a blade or the outer wall.
const VISITOR_CONTACT_GRID_SIZE=512,VISITOR_CONTACT_GRID_OFFSET=256,VISITOR_CONTACT_GRID_CELLS=VISITOR_CONTACT_GRID_SIZE*VISITOR_CONTACT_GRID_SIZE;
// Sparse cells resolve every nearby body exactly. Dense cells rotate through
// a bounded set of neighbours per frame so crowd pressure stays linear-time.
const VISITOR_CONTACT_BASE_SAMPLE_LIMIT=12;
const visitorContactHead=new Int32Array(VISITOR_CONTACT_GRID_CELLS),visitorContactTail=new Int32Array(VISITOR_CONTACT_GRID_CELLS),visitorContactCount=new Uint32Array(VISITOR_CONTACT_GRID_CELLS),visitorContactCursor=new Int32Array(VISITOR_CONTACT_GRID_CELLS),visitorContactStamp=new Uint32Array(VISITOR_CONTACT_GRID_CELLS);
let visitorContactNext=new Int32Array(0),visitorContactFrame=0;
function visitorContactSampleLimit(count){return count>30000?2:count>8000?4:VISITOR_CONTACT_BASE_SAMPLE_LIMIT}
function resolveVisitorContacts(finalAngle){
 const {x:cameraX,y:cameraY,r:cameraRadius}=geo(),maxRadius=people.reduce((max,p)=>Math.max(max,p.bodyRadius||PERSON_RADIUS),PERSON_RADIUS),cell=Math.max(PERSON_RADIUS*2,maxRadius+PERSON_RADIUS);
 const sampleLimit=visitorContactSampleLimit(people.length);
 if(visitorContactNext.length<people.length)visitorContactNext=new Int32Array(Math.max(people.length,PHYSICAL_CROWD_CAP,visitorContactNext.length*2));
 let stamp=visitorContactFrame+1;if(stamp>0xffffffff){visitorContactStamp.fill(0);stamp=1}visitorContactFrame=stamp;
 const cellCoord=value=>Math.max(0,Math.min(VISITOR_CONTACT_GRID_SIZE-1,Math.floor(value/cell)+VISITOR_CONTACT_GRID_OFFSET)),cellKey=(gx,gy)=>gx*VISITOR_CONTACT_GRID_SIZE+gy;
 for(let p of people)if(p.state==='inside'){p.contactPrevX=p.x;p.contactPrevY=p.y}
 for(let i=0;i<people.length;i++){
  let p=people[i];if(p.state!=='inside'&&p.state!=='approach')continue;
   // Offscreen queue walkers keep their own path motion. Every visible visitor
   // retains mutual body separation while distant crowds stay flow-based.
  if(p.state==='approach'){
   let screenX=cameraX+p.x*cameraRadius,screenY=cameraY+p.y*cameraRadius*GROUND_Y_SCALE;
   if(screenX < -48 || screenX > innerWidth+48 || screenY < -48 || screenY > innerHeight+48)continue;
  }
  let rp=p.bodyRadius||PERSON_RADIUS,pFixed=Number.isInteger(p.doorBlade),gx=cellCoord(p.x),gy=cellCoord(p.y),reach=Math.max(1,Math.ceil((rp+maxRadius)/cell));
  for(let dx=-reach;dx<=reach;dx++)for(let dy=-reach;dy<=reach;dy++){
   let qx=gx+dx,qy=gy+dy;if(qx<0||qx>=VISITOR_CONTACT_GRID_SIZE||qy<0||qy>=VISITOR_CONTACT_GRID_SIZE)continue;
   let key=cellKey(qx,qy);if(visitorContactStamp[key]!==stamp)continue;
   let bucketCount=visitorContactCount[key],checks=Math.min(bucketCount,sampleLimit),qIndex=visitorContactHead[key];
   if(bucketCount>sampleLimit){qIndex=visitorContactCursor[key];if(qIndex<0)qIndex=visitorContactHead[key]}
   for(let qSeen=0;qSeen<checks;qSeen++){let q=people[qIndex];qIndex=visitorContactNext[qIndex];
    if(pFixed&&Number.isInteger(q.doorBlade))continue;
    let rq=q.bodyRadius||PERSON_RADIUS,x=p.x-q.x,y=p.y-q.y,d2=x*x+y*y,min=rp+rq;
    if(d2<min*min){
     let d=Math.sqrt(d2);
     if(d<1e-6){let a=(i*2.399963)%6.283185;x=Math.cos(a);y=Math.sin(a);d=0}else{x/=d;y/=d}
     let penetration=min-d,qFixed=Number.isInteger(q.doorBlade);
     if(pFixed){q.x-=x*penetration;q.y-=y*penetration}
     else if(qFixed){p.x+=x*penetration;p.y+=y*penetration}
     else{let massP=rp*rp,massQ=rq*rq,moveP=penetration*massQ/(massP+massQ),moveQ=penetration*massP/(massP+massQ);p.x+=x*moveP;p.y+=y*moveP;q.x-=x*moveQ;q.y-=y*moveQ}
    }
   }
   if(bucketCount>sampleLimit)visitorContactCursor[key]=qIndex;
  }
  let key=cellKey(gx,gy);if(visitorContactStamp[key]!==stamp){visitorContactStamp[key]=stamp;visitorContactHead[key]=-1;visitorContactTail[key]=-1;visitorContactCount[key]=0;visitorContactCursor[key]=-1}
  if(visitorContactHead[key]===-1){visitorContactHead[key]=visitorContactTail[key]=i;visitorContactNext[i]=i}else{visitorContactNext[visitorContactTail[key]]=i;visitorContactNext[i]=visitorContactHead[key];visitorContactTail[key]=i}visitorContactCount[key]++;
 }
 const profile=bladePoints(),profileBounds=bladeProfileBounds(profile),shape=bladeSegments(profile),count=doorBladeCount();
 const blades=Array.from({length:count},(_,i)=>{let a=finalAngle+i*Math.PI*2/count;return {c:Math.cos(a),s:Math.sin(a),angle:a}});
 for(let p of people){
  if(p.state!=='inside')continue;
  if(Number.isInteger(p.doorBlade)){
   let theta=finalAngle+p.doorBlade*Math.PI*2/count,co=Math.cos(theta),si=Math.sin(theta);
   p.x=co*p.doorLocalX-si*p.doorLocalY;p.y=si*p.doorLocalX+co*p.doorLocalY;continue;
  }
  // A neighbour cannot push a person through a door panel during separation.
  let prevX=p.contactPrevX,prevY=p.contactPrevY;
  if(Math.abs(p.x-prevX)<1e-9&&Math.abs(p.y-prevY)<1e-9)continue;
  const window=bladeCandidateWindow(p.x,p.y,finalAngle,finalAngle,count,profileBounds,p.bodyRadius||PERSON_RADIUS);
  for(let j=0;j<window.size;j++){
   let i=window.all?j:((window.center+j-window.reach)%count+count)%count,{c,s}=blades[i],ox=c*prevX+s*prevY,oy=-s*prevX+c*prevY;
   let lx=c*p.x+s*p.y,ly=-s*p.x+c*p.y;
   let touched=false;
   for(let segment of shape){
    let collisionRadius=bladeCollisionRadius(segment,blades[i].angle,p.bodyRadius||PERSON_RADIUS),contact=resolveBladeSegmentContact(lx,ly,ox,oy,segment,collisionRadius);
    if(contact){lx=contact.x;ly=contact.y;touched=true}
   }
   if(touched){p.x=c*lx-s*ly;p.y=s*lx+c*ly}
  }
  let r=Math.hypot(p.x,p.y),atExit=openingAngle(p,EXIT)&&p.turn>1.3,limit=atExit?1.02:.88;
  if(r>limit){p.x*=limit/r;p.y*=limit/r}
 }
}

const eventNames=['rush','courier','guide','idol','festival','repair','giant'];
function startEvent(type){
 let scale=Math.max(1,Math.pow(1.3,Math.min(S.promotion,15)));
 if(type==='rush'){rushTime=Math.max(rushTime,20);unlockAchievement('rushHour',true);say('客流高峰！访客正在赶来')}
 else if(type==='festival'){festivalTime=Math.max(festivalTime,30);let parade=Math.min(10,Math.ceil(15*scale));queue+=parade;for(let i=0;i<parade;i++)specialQueue.push({type:'festival',remaining:0});say('节庆开始！游行队伍与访客正在入场')}
 else if(type==='courier'){queue++;specialQueue.push({type:'courier',remaining:45});say('限时快递来了：及时入场可获小费')}
 else if(type==='repair'){queue++;specialQueue.push({type:'repairBot',remaining:0});repairTime=Math.max(repairTime,30);unlockAchievement('repairRobot',true);say('维修机器人抵达：自动驱动加速 30 秒')}
 else if(type==='giant'&&S.meta.branch>=2){queue++;specialQueue.push({type:'giant',remaining:0});say('巨人来访：踏步会震动地面，送入旋转门可获得数分钟收入')}
 else if(type==='guide'||type==='idol'){let group=Math.ceil((type==='idol'?24:16)*scale);queue+=group+1;specialQueue.push({type,remaining:0});unlockAchievement(type==='idol'?'fanClub':'tourGroup',true);say(type==='idol'?'偶像与粉丝团来了！':'导游带来了访客团！')}
}
function popBalloon(index){
 if(index<0||index>=balloons.length)return false;
 balloons.splice(index,1);let bonus=Math.max(5,(BASE_ADMISSION_FARE+S.fee)*5);earnMoney(bonus);queue+=Math.ceil(10*Math.pow(1.3,Math.min(S.promotion,15)));rushTime=Math.max(rushTime,10);say('广告气球！访客增加 · 收入 +'+fmt(bonus));return true;
}
function popBalloonAt(x,y){
 let g=geo(),i=balloons.findIndex(b=>Math.hypot(x-g.w*b.x,y-(g.h*b.y-b.t*12))<23);return popBalloon(i);
}
let dronePos={x:.14,y:.22};
function advanceAdDrone(dt){
 if(!perk('adDrone'))return;
 if(!balloons.length){dronePos.x=.5+Math.sin(time*.18)*.34;dronePos.y=.18+Math.sin(time*.33)*.025;return}
 let g=geo(),index=0,nearest=Infinity;
 for(let i=0;i<balloons.length;i++){let b=balloons[i],d=Math.hypot(b.x-dronePos.x,b.y-b.t*12/g.h-dronePos.y);if(d<nearest){nearest=d;index=i}}
 let target=balloons[index],tx=target.x,ty=target.y-target.t*12/g.h,dx=tx-dronePos.x,dy=ty-dronePos.y,d=Math.hypot(dx,dy),step=Math.max(0,dt)*.72;
 if(d<=step+.014){dronePos={x:tx,y:ty};popBalloon(index)}else if(d>0){dronePos.x+=dx/d*step;dronePos.y+=dy/d*step}
}
function drawAdDrone(x,y){
 ctx.save();ctx.translate(x,y+Math.sin(time*7)*2);ctx.rotate(Math.sin(time*3)*.08);
 line(-14,-7,-7,-3,1.5);line(14,-7,7,-3,1.5);line(-13,-7,-16,-9,1);line(13,-7,16,-9,1);
 for(let side of [-1,1]){ctx.beginPath();ctx.ellipse(side*16,-9,6,1.4,0,0,Math.PI*2);ctx.strokeStyle='#111';ctx.lineWidth=1.2;ctx.stroke()}
 ctx.beginPath();ctx.roundRect(-8,-5,16,9,3);ctx.fillStyle='#fff';ctx.strokeStyle='#111';ctx.lineWidth=1.5;ctx.fill();ctx.stroke();
 ellipse(0,-.5,2,2,'#111');line(-4,4,-7,8,1);line(4,4,7,8,1);line(-7,8,7,8,1);
 ctx.restore();
}
function updateEvents(dt){
 rushTime=Math.max(0,rushTime-dt);festivalTime=Math.max(0,festivalTime-dt);expansionTime=Math.max(0,expansionTime-dt);repairTime=Math.max(0,repairTime-dt);
 if(S.total>=20){eventClock+=dt;if(eventClock>=45){eventClock-=45;startEvent(eventNames[eventIndex%eventNames.length]);eventIndex++}}
 if(S.promotion>=3){balloonClock+=dt;if(balloonClock>=40){balloonClock-=40;if(balloons.length<2)balloons.push({x:.2+Math.random()*.6,y:.35+Math.random()*.18,t:0})}}
 for(let b of balloons)b.t+=dt;balloons=balloons.filter(b=>b.t<22);advanceAdDrone(dt);
 let g=geo();for(let p of people)if(p.state==='flying'){
  let px=g.x+p.x*g.r,py=g.y+p.y*g.r*GROUND_Y_SCALE;
  let i=balloons.findIndex(b=>Math.hypot(px-g.w*b.x,py-(g.h*b.y-b.t*12))<20);if(i>=0)popBalloon(i);
 }
}
// Vehicles approach, stop to unload once, and then depart. Passengers enter the
// same queue as walk-ins but spawn at the stop before walking to the door.
function vehiclePosition(v){
 let g=geo(),stopX=g.x-g.r*1.6,stopY=g.y+g.r*1.05,x;
 if(S.meta.site==='luxury'&&v.waiting){let slot=Math.max(1,vehicles.filter(q=>q.waiting).indexOf(v)+1);x=stopX-48*slot}
 else if(v.t<3)x=-80+(stopX+80)*Math.max(0,v.t/3);
 else if(v.t<5)x=stopX;
 else x=stopX+(g.w+80-stopX)*Math.min(1,(v.t-5)/3);
 return {x,y:stopY+(x-stopX)*.43};
}
function resolveTrafficContacts(){
 if(S.meta.site!=='luxury')return;
 let g=geo(),norm=Math.hypot(1,.43),ax=1/norm,ay=.43/norm,nx=-.43/norm,ny=1/norm;
 for(let v of vehicles){
  if(v.t<0||v.t>=8)continue;
  let center=vehiclePosition(v),halfLength=v.type==='train'||v.type==='subway'?52:v.type==='plane'&&S.meta.site==='luxury'?58:v.type==='plane'?48:36,halfWidth=v.type==='train'?14:12;
  for(let p of people){
   if(p.state!=='approach'&&p.state!=='inside')continue;
   let px=g.x+p.x*g.r,py=g.y+p.y*g.r*GROUND_Y_SCALE,dx=px-center.x,dy=py-center.y,along=dx*ax+dy*ay,side=dx*nx+dy*ny;
   let nearest=Math.max(-halfLength,Math.min(halfLength,along)),end=along-nearest,dist=Math.hypot(end,side),body=Math.max(4,(p.bodyRadius||PERSON_RADIUS)*g.r*.55),penetration=body+halfWidth-dist;
   if(penetration<=0)continue;
   let pushX=ax*end+nx*side,pushY=ay*end+ny*side,pushLen=Math.hypot(pushX,pushY)||1,amount=Math.min(26,penetration+.2);
   p.x+=pushX/pushLen*amount/g.r;p.y+=pushY/pushLen*amount/(g.r*GROUND_Y_SCALE);p.collisions=(p.collisions||0)+1;
  }
 }
}
function unloadVehicle(v){
 let n=Math.min(Math.floor(v.passengers),Math.max(0,Math.floor(1e10-queue)));v.unloaded=true;
 if(n<=0)return;
 if(v.type==='bus'){S.meta.busArrivals=(S.meta.busArrivals||0)+1;unlockAchievement('busStop',true);checkGameAchievements(true)}if(v.type==='train')unlockAchievement('trainStation',true);if(v.type==='plane')unlockAchievement('airport',true);
 let g=geo(),p=vehiclePosition({...v,t:3});queue+=n;
 if(S.meta.site==='luxury'&&v.type==='plane')for(let i=0;i<n;i++)specialQueue.push({type:'vip',remaining:0});
 else arrivalSources.push({remaining:n,type:v.type,x:(p.x-g.x)/g.r,y:(p.y-g.y)/(g.r*GROUND_Y_SCALE)});
 say(routeLabel(v.type)+'到站：'+fmt(n)+' 位访客下车');
}
function advanceVehicles(dt){
 for(let v of vehicles){
  if(v.vipWaiting){
   if(speed<=4.5){v.vipWaiting=false;unloadVehicle(v)}
   else{v.vipWait+=dt;if(v.vipWait>=8){v.vipWaiting=false;v.unloaded=true;v.t=5}else continue}
  }
  let before=v.t;
  if(S.meta.site==='luxury'){
   let occupied=vehicles.some(other=>other!==v&&!other.waiting&&other.t>=3&&other.t<5);
   if(v.waiting){if(occupied)continue;v.waiting=false;v.t=2.999;before=v.t}
   else if(occupied&&v.t<3&&v.t+dt>=3){v.t=3;v.waiting=true;continue}
   else if(occupied&&v.t>=3&&v.t<5){v.waiting=true;continue}
  }
  v.t+=dt;
  if(!v.unloaded&&before<3&&v.t>=3){
   if(S.meta.site==='luxury'&&v.type==='plane'&&speed>5){v.t=3;v.vipWaiting=true;v.vipWait=0;continue}
   unloadVehicle(v);
  }
 }
 vehicles=vehicles.filter(v=>v.t<8);
 resolveTrafficContacts();
}
function comboBonus(){
 if(flingTimer<=0)return 0;
 let cap=.5+Math.min(5,perk('combo'))*.1+perk('comboBoost')*(.4/3),site=S.meta.site==='airport'?1.5:1;
 return Math.min(1,fling/500)*cap*site;
}

// Manual effort charges the flywheel and, if unlocked, the eight-turn intake.
function flywheelCapacity(){return Math.max(0,S.flywheel)*8}
function manualSpeedCap(){return 10*(perk('speedingLicense')?1.3:1)}
function drawPrize(){
 if(S.prizeTickets<=0||prizeAnimation)return;
 S.prizeTickets--;let jackpot=Math.random()<2/6,bonus=rate*(jackpot?25:1),slots=jackpot?[2,5,8,11]:[0,1,3,4,6,7,9,10],slot=slots[Math.floor(Math.random()*slots.length)],turns=5+Math.floor(Math.random()*4),stop=turns*360+(360-slot*30);
 prizeAnimation={state:'spinning',timer:3.2,jackpot,bonus,stop,resultAngle:angle};S.prizePending={...prizeAnimation};
 save();renderUI();renderPrizeWheel();
}
function renderPrizeWheel(){
 let overlay=$('#prizeOverlay');overlay.classList.toggle('open',Boolean(prizeAnimation));overlay.classList.toggle('spinning',prizeAnimation?.state==='spinning');overlay.classList.toggle('result',prizeAnimation?.state==='result');
 if(!prizeAnimation)return;
 $('#prizeWheel').style.setProperty('--prize-stop',prizeAnimation.stop+'deg');$('#prizeWheel').style.setProperty('--prize-duration',Math.max(.05,Math.min(3.2,prizeAnimation.timer||0))+'s');
 $('#prizeLabels').innerHTML=Array.from({length:12},(_,i)=>{let a=i*Math.PI/6,left=50+35*Math.sin(a),top=50-35*Math.cos(a);return `<span class="${i%2?'on-light':'on-dark'}" style="left:${left}%;top:${top}%">${[2,5,8,11].includes(i)?'25×':'1×'}</span>`}).join('');
 $('#prizeOutcome').textContent=prizeAnimation.state==='result'?(prizeAnimation.jackpot?'头奖！':'中奖！')+'　收入 +'+fmt(prizeAnimation.bonus):'抽奖转动中…';
 $('#prizeHint').textContent=prizeAnimation.state==='result'?'转动旋转门，继续甩飞连击':'幸运轮盘正在减速';
}
function advancePrizeWheel(dt){
 if(!prizeAnimation)return;
 if(prizeAnimation.state==='spinning'){
  prizeAnimation.timer-=dt;S.prizePending={...prizeAnimation};
  if(prizeAnimation.timer<=0){prizeAnimation.state='result';prizeAnimation.resultAngle=angle;S.prizePending={...prizeAnimation};earnMoney(prizeAnimation.bonus);if(prizeAnimation.jackpot){S.meta.jackpot=true;unlockAchievement('jackpot',true)}save();renderUI();renderPrizeWheel()}
 }else if(Math.abs(normalizeAngle(angle-prizeAnimation.resultAngle))>.025){prizeAnimation=null;S.prizePending=null;save();renderUI();renderPrizeWheel()}
}
function deliveryCompartmentOpen(){
 let count=doorBladeCount(),entryAngle=Math.atan2(ENTRY.y,ENTRY.x)-angle,closest=Math.PI;
 for(let i=0;i<count;i++)closest=Math.min(closest,Math.abs(normalizeAngle(entryAngle-i*Math.PI*2/count)));
 return closest>.42;
}
function resolveDeliveryContacts(){
 let g=geo();
 for(let load of deliveryLoads){
  if(load.done)continue;let c=Math.cos(load.rot),s=Math.sin(load.rot),halfX=.22,halfY=.15;
  for(let p of people){
   if(p.state!=='approach'&&p.state!=='inside')continue;
   let dx=p.x-load.x,dy=p.y-load.y,lx=dx*c+dy*s,ly=-dx*s+dy*c,nx=Math.max(-halfX,Math.min(halfX,lx)),ny=Math.max(-halfY,Math.min(halfY,ly)),ex=lx-nx,ey=ly-ny,d=Math.hypot(ex,ey),body=Math.max(PERSON_RADIUS,p.bodyRadius||0);let penetration=body-d;
   if(penetration<=0)continue;
   if(d<1e-7){if(halfX-Math.abs(lx)<halfY-Math.abs(ly)){ex=lx>=0?1:-1;ey=0;penetration+=halfX-Math.abs(lx)}else{ex=0;ey=ly>=0?1:-1;penetration+=halfY-Math.abs(ly)}d=1}
   let amount=Math.min(.18,penetration+.002),worldX=(ex/d*c-ey/d*s)*amount,worldY=(ex/d*s+ey/d*c)*amount;
   p.x+=worldX;p.y+=worldY;p.collisions=(p.collisions||0)+1;
  }
 }
}
function completeDelivery(load){
 if(load.done)return;load.done=true;earnMoney(load.reward);unlockAchievement('bigDelivery',true);let g=geo();particles.push({x:g.x+(Math.random()-.5)*g.r,y:g.y-g.r*.4,text:'+'+fmt(load.reward),life:1});say('大型配送完成：收入 +'+fmt(load.reward));
}
function advanceDeliveryLoads(dt){
 let entryAngle=Math.atan2(ENTRY.y,ENTRY.x),exitX=EXIT.x*1.8,exitY=EXIT.y*1.8,completed=false;
 for(let load of deliveryLoads){
  if(load.done)continue;
  if(load.state==='approach'){
   let tx=ENTRY.x*1.12,ty=ENTRY.y*1.12,dx=tx-load.x,dy=ty-load.y,d=Math.hypot(dx,dy),step=.72*dt;
   if(d<=step){load.x=tx;load.y=ty;load.state='waiting';load.rot=entryAngle;load.lastAngle=angle}else if(d>0){load.x+=dx/d*step;load.y+=dy/d*step}
  }else if(load.state==='waiting'){
   if(speed>.25&&deliveryCompartmentOpen()){
    load.state='inside';load.enterAngle=angle;load.lastAngle=angle;load.progress=0;load.startTheta=entryAngle;load.x=Math.cos(entryAngle)*.64;load.y=Math.sin(entryAngle)*.64;load.rot=entryAngle+Math.PI/2;
   }
  }else if(load.state==='inside'){
   let delta=Math.max(0,angle-load.lastAngle);load.lastAngle=angle;load.progress+=delta;
   let theta=load.startTheta+(angle-load.enterAngle);load.x=Math.cos(theta)*.64;load.y=Math.sin(theta)*.64;load.rot=theta+Math.PI/2;
   if(load.progress>=Math.PI-.16){load.state='exit';load.x=EXIT.x*.66;load.y=EXIT.y*.66;load.rot=Math.atan2(EXIT.y,EXIT.x)+Math.PI/2}
  }else if(load.state==='exit'){
   let dx=exitX-load.x,dy=exitY-load.y,d=Math.hypot(dx,dy),step=.9*dt;
   if(d<=step){completeDelivery(load);completed=true}else if(d>0){load.x+=dx/d*step;load.y+=dy/d*step}
  }
 }
 deliveryLoads=deliveryLoads.filter(load=>!load.done);resolveDeliveryContacts();if(completed)save();
}
function advancePermanentPerks(dt){
 if(perk('prizeDraw')){S.prizeClock+=dt;while(S.prizeClock>=240){S.prizeClock-=240;S.prizeTickets=Math.min(3,S.prizeTickets+1);say('开业抽奖：获得一张抽奖券')}}
 if(perk('deliveryContract')){S.deliveryClock+=dt;if(manualCranking&&speed>8)S.deliveryFast+=dt;while(S.deliveryClock>=300){S.deliveryClock-=300;let tip=1+3*Math.min(1,S.deliveryFast/300),bonus=rate*5*tip;deliveryLoads.push({state:'approach',x:ENTRY.x*2.2,y:ENTRY.y*2.2,rot:Math.atan2(ENTRY.y,ENTRY.x),reward:bonus,done:false});S.deliveryFast=0;save();say('大型配送到达：等待旋转门空舱')}}
}
function registerManualWork(radians){
 if(radians<=0)return;
 if(!S.meta.controlHintSeen){S.meta.controlHintSeen=true;$('#hint').hidden=true;save()}
 playCrankSfx();
 S.meta.handTurns=(S.meta.handTurns||0)+radians/(Math.PI*2);checkGameAchievements(true);
 if(S.flywheel>0)S.flywheelStored=Math.min(flywheelCapacity(),S.flywheelStored+radians*.75);
 if(perk('gulp')&&S.gulpTime<=0){S.gulpProgress+=radians/(Math.PI*2);if(S.gulpProgress>=8){S.gulpProgress=0;S.gulpTime=25;unlockAchievement('gulp',true);say('吸客装置启动！入口加速吸引访客')}}
}
function applyManualHold(dt){
 let holdTop=manualSpeedCap()*(.6+.4*Math.min(S.gear/10,1));
 if(speed<holdTop)speed=Math.min(holdTop,speed+dt*(3+S.gear*.3)*manualMultiplier());
 // Assist charging is deliberately independent of gear level.
 registerManualWork(dt*Math.PI*2/6);
}
function releaseFlywheel(dt,target,manual){
 if(manual||S.flywheel<=0||S.flywheelStored<=0)return;
 let desired=Math.max(target,2.5+S.flywheel*.15);
 if(speed<desired){let amount=Math.min(S.flywheelStored,dt*(.8+S.flywheel*.1));S.flywheelStored-=amount;speed=Math.min(desired,speed+amount*1.4)}
}

function advanceSubway(dt){
 if(S.meta.site!=='main'||S.door<4)return;
 subwayClock+=dt;
 while(subwayClock>=22){
  subwayClock-=22;let remaining=Math.min(24,Math.max(0,1e10-queue));if(!remaining)continue;
  let entrySide=subwayEntrance++%2,entry=entrySide?ENTRY_RIGHT:ENTRY;
  queue+=remaining;arrivalSources.push({type:'subway',remaining,x:entrySide?1.5:-1.65,y:entrySide?1.38:.64,entrySide});
 }
}

function recordCrowdPerformance(frameMs,dt){
 if(!(dt>0)||!Number.isFinite(frameMs))return;
 crowdWarningCooldown=Math.max(0,crowdWarningCooldown-dt);
 const heavyCrowd=settings.crowdLimit>=5000&&crowdPointCount>=5000;
 if(!heavyCrowd){crowdOverloadSeconds=0;return}
 if(frameMs>12)crowdOverloadSeconds=Math.min(8,crowdOverloadSeconds+dt);
 else crowdOverloadSeconds=Math.max(0,crowdOverloadSeconds-dt*1.5);
 if(crowdOverloadSeconds>=2.5&&crowdWarningCooldown<=0){say('人群模拟开始落后。可在设置中降低可见人群规模。');crowdWarningCooldown=45;crowdOverloadSeconds=0}
}

function tick(now){
 let dt=Math.max(0,Math.min(.05,(now-last)/1000));last=Math.max(last,now);
 pollController(dt);
 if(finaleCamera&&!paused){
  time+=dt;let target=finaleCamera.target;
  if(target?.state==='exit')advanceExitingVisitor(target,dt);
  advanceFinaleCamera(dt);draw();requestAnimationFrame(tick);return;
 }
 if(!paused){
  let frameWorkStart=performance.now();
  time+=dt;S.runSeconds+=dt;S.meta.totalPlaySeconds=(S.meta.totalPlaySeconds||0)+dt;groundShake=Math.max(0,groundShake-dt*7);updateEvents(dt);S.gulpTime=Math.max(0,S.gulpTime-dt);
  if(drag!==null)sinceDragMove+=dt;let assistedHold=settings.rotationAssist&&(space||controllerHold||(drag!==null&&sinceDragMove>.2));if(assistedHold)applyManualHold(dt);
  let manualFrame=assistedHold||manualPending>0;
  let target=automaticTargetSpeed();let coast=Math.pow(2.44,perk('flywheelMastery')/3);speed+=(target-speed)*Math.min(1,dt*.25/(1+S.flywheel*.15)/coast);releaseFlywheel(dt,target,space||controllerHold||drag!==null);
  let rotation=effectiveRotation(speed*dt+manualPending);manualPending=0;let previousAngle=angle;angle+=rotation;
  let siteWalk=S.meta.site==='luxury'?.65:1;queue=Math.min(1e10,queue+dt*(.8*Math.pow(1.5,Math.min(S.promotion,45)))*(1+contract('promotion')*.25)*siteWalk*(rushTime>0?2:1)*(expansionTime>0?1.6:1));
  advanceSubway(dt);
  let busInterval=12*(1-.34*Math.min(1,perk('busRoutes')/3));transportClock+=dt;if(transportClock>=busInterval){transportClock-=busInterval;
   let delay=0;for(let route of [{id:'bus',amount:25},{id:'train',amount:200},{id:'plane',amount:S.meta.site==='luxury'?3:1500}])if(S[route.id]>0){let n=routePassengerCount(route);vehicles.push({type:route.id,t:-delay,passengers:n,unloaded:false});delay+=1.5}
  }
  advanceVehicles(dt);
  manualCranking=manualFrame;
  if(speed>0){let hour=new Date().getHours();if(hour>=2&&hour<5)unlockAchievement('nightShift',true)}
  if(!manualFrame&&speed>0&&S.auto>0){S.meta.autoOnlySeconds=(S.meta.autoOnlySeconds||0)+dt;if(S.meta.autoOnlySeconds>=600)unlockAchievement('coffeeBreak',true)}else S.meta.autoOnlySeconds=0;
  if(dt>0)simulateCrowd(dt,previousAngle,rotation/dt);
  if(dt>0)advanceDeliveryLoads(dt);
  if(dt>0){for(let bag of flyingSuitcases){bag.x+=bag.vx*dt;bag.y+=bag.vy*dt;bag.vy+=.9*dt;bag.rot+=dt*7;bag.life-=dt}flyingSuitcases=flyingSuitcases.filter(bag=>bag.life>0)}
  if(dt>0)advancePermanentPerks(dt);
  let comboHeldForPrize=Boolean(prizeAnimation);if(dt>0)advancePrizeWheel(dt);
  particles=particles.filter(p=>p.life>0);for(let p of particles){p.y-=dt*25;p.life-=dt}
  if(flingTimer>0&&!comboHeldForPrize){flingTimer-=dt;if(flingTimer<=0)fling=0}
  ui+=dt;if(ui>.3){rate=(S.total-lastTotal)/ui*60;lastTotal=S.total;ui=0;renderUI()}draw();recordCrowdPerformance(performance.now()-frameWorkStart,dt);
 }
 requestAnimationFrame(tick);
}
window.mainGameBridge={pause(){if(finaleCamera)return;paused=true;clearManualInput()},resume(){paused=false;last=performance.now();renderUI();draw()},grantOrbitalGift(){S.meta.orbitalGift=true;save();draw()},hasOrbitalGift(){return Boolean(S.meta.orbitalGift)}};
setInterval(save,5000);renderUI();applySettings();if(prizeAnimation)renderPrizeWheel();if(S.endingUnseen){paused=true;showRecord();$('#endingModal').classList.add('open')}requestAnimationFrame(tick);
