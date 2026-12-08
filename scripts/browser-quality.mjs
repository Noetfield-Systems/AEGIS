/**
 * Zero-dependency real Chromium UX smoke: desktop and mobile, EN/FR first paint,
 * actual private login, native evaluation and evidence lineage. Screenshots contain
 * synthetic test data ONLY. No live production credentials are used.
 */
import {spawn,spawnSync} from 'node:child_process';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {setTimeout as sleep} from 'node:timers/promises';
import {randomBytes} from 'node:crypto';
import net from 'node:net';

const assert=(condition,message)=>{if(!condition)throw new Error(message)};
async function port(){
 const server=net.createServer();
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 const n=server.address().port;await new Promise(r=>server.close(r));return n;
}
async function wait(predicate,message,limit=14000){
 const started=Date.now();let last;
 while(Date.now()-started<limit){
  try{const result=await predicate();if(result)return result}catch(e){last=e}
  await sleep(125);
 }
 throw Error(message+(last?' / '+last.message:''));
}
const chromeBins=[process.env.CHROME_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean);
const chrome=chromeBins.map(x=>x.includes('/')?x:spawnSync('which',[x],{encoding:'utf8'}).stdout.trim()).find(x=>x&&existsSync(x));
assert(chrome,'No Chrome/Chromium executable available; do not claim browser validation.');
const root=await mkdtemp(path.join(os.tmpdir(),'aegis-browser-quality-'));
const screenshots=path.resolve('artifacts/browser-quality');
await mkdir(screenshots,{recursive:true});
const appPort=await port(),base='http://127.0.0.1:'+appPort;
const password='browser-test-'+randomBytes(16).toString('hex');
const server=spawn(process.execPath,['server.mjs'],{
 cwd:process.cwd(),env:{...process.env,PORT:String(appPort),ADMIN_PASSWORD:password,
 SESSION_SECRET:randomBytes(32).toString('hex'),DATA_DIR:path.join(root,'data')},
 stdio:['ignore','pipe','pipe']
});
let serverErr='';
server.stderr.on('data',x=>serverErr+=x.toString());
let browser=null,ws=null;
try{
 await wait(async()=>{const r=await fetch(base+'/api/health');return r.ok},'Server did not become ready: '+serverErr);
 const browserDir=path.join(root,'chrome');
 await mkdir(browserDir,{recursive:true});
 const active=await port();
 browser=spawn(chrome,[
  '--headless=new','--no-sandbox','--disable-dev-shm-usage',
  '--disable-gpu','--disable-background-networking','--no-first-run',
  '--hide-scrollbars','--remote-debugging-address=127.0.0.1','--remote-debugging-port='+active,
  '--user-data-dir='+browserDir,'about:blank'
 ],{stdio:['ignore','pipe','pipe']});
 let browserError='',launchError=null;
 browser.stdout.resume();
 browser.stderr.on('data',x=>browserError=(browserError+x.toString()).slice(-4000));
 browser.on('error',e=>{launchError=e.message});
 let target;
 try{
  target=await wait(async()=>{
   if(launchError||browser.exitCode!==null||browser.signalCode!==null)throw Error('Browser process exited');
   const response=await fetch('http://127.0.0.1:'+active+'/json/list',{signal:AbortSignal.timeout(1000)});
   if(!response.ok)return null;
   const items=await response.json();return items.find(x=>x.type==='page')?.webSocketDebuggerUrl||null;
  },'Chrome remote debugging did not start',30000);
 }catch(e){
  throw Error(e.message+'; executable='+chrome+'; exit='+browser.exitCode+'; signal='+browser.signalCode+'; spawn error='+(launchError||'none')+'; stderr='+browserError);
 }
 console.log('AEGIS_CHROMIUM_CDP_READY',chrome);
 ws=new WebSocket(target);
 await new Promise((resolve,reject)=>{
  ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});
 });
 let id=0;const inFlight=new Map();
 ws.addEventListener('message',event=>{
  const message=JSON.parse(event.data);
  if(!message.id)return;
  const pending=inFlight.get(message.id);if(!pending)return;
  inFlight.delete(message.id);
  message.error?pending.reject(Error(message.error.message)):pending.resolve(message.result||{});
 });
 function command(method,params={}){
  return new Promise((resolve,reject)=>{
   const sequence=++id;inFlight.set(sequence,{resolve,reject});
   ws.send(JSON.stringify({id:sequence,method,params}));
  });
 }
 async function evaluate(source){
  const data=await command('Runtime.evaluate',{expression:source,returnByValue:true,awaitPromise:true});
  if(data.exceptionDetails)throw Error('Runtime exception: '+JSON.stringify(data.exceptionDetails).slice(0,400));
  return data.result?.value;
 }
 async function clickPointer(selector){
  let pos;
  await wait(async()=>{
   pos=await evaluate('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e)return null;e.scrollIntoView({block:"center",behavior:"instant"});const r=e.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;const h=document.elementFromPoint(x,y);return {x,y,w:r.width,h:r.height,hit:e.contains(h),obstruction:h?.outerHTML?.slice(0,220),scroll:scrollY,screen:document.querySelector(".stage:not([hidden])")?.dataset.screen,view:[innerWidth,innerHeight]}})()');return pos?.hit;
  },'Pointer target obstructed: '+selector,4500).catch(e=>{throw Error(e.message+' '+JSON.stringify(pos))});
  await command('Input.dispatchMouseEvent',{type:'mousePressed',x:pos.x,y:pos.y,button:'left',clickCount:1});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:pos.x,y:pos.y,button:'left',clickCount:1});
 }
 async function navigate(url){
  await command('Page.navigate',{url:base+url});
  await wait(async()=>await evaluate('document.readyState==="complete"')===true,'Page did not load '+url);
 }
 async function screenshot(file){
  const {data}=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,fromSurface:true});
  assert(data,'Screenshot unavailable '+file);await writeFile(path.join(screenshots,file),Buffer.from(data,'base64'));
 }
 const persian=/[\u0600-\u06FF]/;
 await command('Page.enable');await command('Runtime.enable');
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await navigate('/tour');
 await wait(async()=>await evaluate('!!document.querySelector("#demo-content") && !document.querySelector("#demo-content").hidden'),'Public command center did not render');
 assert(await evaluate('document.querySelectorAll("[data-screen]").length')===7,'Public enterprise navigation missing');
 assert(await evaluate('document.querySelector("#stat-findings").textContent')==='2','Public native KPI failed');
 await screenshot('00-enterprise-command-center-desktop.png');
 await evaluate('document.querySelector(\'[data-view="systems"]\').click()');
 assert(await evaluate('document.querySelector(\'[data-screen="systems"]\').classList.contains("active")'),'Systems view not interactive');
 await evaluate('document.querySelector(\'[data-filter="affected"]\').click()');
 assert(await evaluate('document.querySelector("#system-count-label").textContent.startsWith("1 ")'),'Affected-system filter incorrect');
 await screenshot('00b-enterprise-inventory-desktop.png');
 await evaluate('document.querySelector(\'[data-view="evaluation"]\').click()');
 assert(await evaluate('document.querySelectorAll("#findings-rows tr").length')===2,'Native findings view missing');
 await screenshot('00c-enterprise-evaluation-desktop.png');
 await evaluate('document.querySelector("#locale").click()');
 await wait(async()=>await evaluate('document.documentElement.lang==="fr-CA" && document.body.innerText.includes("Laboratoire d’évaluation")'),'Public French localization did not translate the active view');
 assert(!(await evaluate('document.body.innerText')).match(/[\u0600-\u06FF]/),'Public French contained Persian copy');
 await screenshot('00d-enterprise-evaluation-fr-desktop.png');
 await evaluate('document.querySelector("#locale").click()');
 await wait(async()=>await evaluate('document.documentElement.lang==="en-CA"'),'Public English locale not restored');
 // Reproduce the actual un-authenticated customer screenshot: Workbench must
 // display working evidence, never falsely label a public visitor AUTHENTICATED.
 await command('Emulation.setDeviceMetricsOverride',{width:1300,height:900,deviceScaleFactor:1,mobile:false});
 await navigate('/workbench');
 await wait(async()=>await evaluate('!!document.querySelector("#app") && !document.querySelector("#app").hidden'),'Public preview must load without credentials');
 assert(await evaluate('document.querySelector("#session-label").textContent.includes("PUBLIC SAMPLE")'),'Public visitor falsely marked authenticated');
 assert(await evaluate('!document.querySelector("#preview-notice").hidden'),'Preview mode explanation missing');
 assert(await evaluate('document.querySelector("#workspace-access").textContent.includes("PUBLIC SAMPLE")'),'Sidebar incorrectly labels public access');
 assert(await evaluate('document.querySelectorAll("[data-screen]").length')===6,'Public six-stage preview navigation missing');
 await screenshot('00e-public-workbench-preview-1300px.png');
 await clickPointer('[data-step="evaluate"]');
 await wait(async()=>await evaluate('!document.querySelector(\'[data-screen="evaluate"]\').hidden'),'Actual pointer navigation did not select native evaluation');
 await clickPointer('#run');
 await wait(async()=>await evaluate('!document.querySelector("#eval-results").hidden && document.querySelector("#m-changed").textContent==="2"'),'Public precomputed native evaluation must work');
 assert(await evaluate('document.querySelector("#record").disabled'),'Public case mutation must be disabled');
 await screenshot('00f-public-workbench-measured-native-1300px.png');
 const beforePreviewLocale=await evaluate('({lang:document.documentElement.lang,key:localStorage.getItem("aegis_workbench_language"),label:document.querySelector("#locale").textContent})');
 await evaluate('document.querySelector("#locale").click()');
 const afterPreviewLocale=await evaluate('({lang:document.documentElement.lang,key:localStorage.getItem("aegis_workbench_language"),label:document.querySelector("#locale").textContent})');
 console.log('AEGIS_PUBLIC_LOCALE_DIAGNOSTIC',JSON.stringify({beforePreviewLocale,afterPreviewLocale}));
 assert(beforePreviewLocale.lang!==afterPreviewLocale.lang,'Public workbench language toggle did not change the document language');
 assert(['en-CA','fr-CA'].includes(afterPreviewLocale.lang),'Unsupported public workbench locale');
 assert(await evaluate('document.querySelector("#run [data-t=run]").textContent===(document.documentElement.lang==="fr-CA"?"Exécuter l’évaluation native":"Run native evaluation")'),'Evaluation action did not retain its translation after execution');
 await evaluate('window.AegisTheme.set("light")');
 await wait(async()=>await evaluate('document.documentElement.dataset.aegisTheme==="light"'),'Public Workbench light theme unavailable');
 const ratio=await evaluate(`(()=>{const style=getComputedStyle(document.querySelector("#run")),lum=s=>{const rgb=s.match(/\\d+(?:\\.\\d+)?/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722};const a=lum(style.color),b=lum(style.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)})()`);
 assert(ratio>=4.5,'Light action text contrast below threshold: '+ratio);
 await screenshot('00g-public-workbench-localized-action-light.png');
 await evaluate('window.AegisTheme.set("dark")');
 console.log('AEGIS_WORKBENCH_ACTION_REPAIR_PASS ratio='+ratio);

 assert(!(await evaluate('document.body.innerText')).match(/[\u0600-\u06FF]/),'Public preview rendered Persian');
 await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await navigate('/workbench');
 await wait(async()=>await evaluate('!!document.querySelector("#app") && !document.querySelector("#app").hidden'),'Mobile public preview must load');
 const publicWidth=await evaluate('({view:innerWidth,document:document.documentElement.scrollWidth,menu:!!document.querySelector("#mobile-menu")})');
 assert(publicWidth.document<=publicWidth.view+3&&publicWidth.menu,'Public mobile Workbench overflows '+JSON.stringify(publicWidth));
 await screenshot('00g-public-workbench-preview-390px.png');
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await navigate('/login');
 await wait(async()=>await evaluate('!!document.querySelector("#login-form")'),'Private login did not render');
 let body=await evaluate('document.body.innerText');
 assert(!persian.test(body),'Legacy English login rendered Persian.');
 assert(body.includes('Welcome to AEGIS.'),'Premium Tabler login copy missing.');
 await screenshot('01-premium-login-en-dark.png');
 await evaluate('document.querySelector("[data-theme-toggle]").click()');
 await wait(async()=>await evaluate('document.documentElement.dataset.bsTheme==="light"'),'Login light mode did not activate');
 await screenshot('01b-premium-login-en-light.png');
 await evaluate('document.querySelector("[data-theme-toggle]").click()');
 await wait(async()=>await evaluate('document.documentElement.dataset.bsTheme==="dark"'),'Login dark mode did not restore');
 const restricted=await evaluate('(async()=> (await fetch("/api/assurance/cases")).status)()');
 assert(restricted===401,'Unauthenticated case registry became accessible');
 // Language-toggle really reloads and changes the visible page, not just document.lang.
 await evaluate('document.querySelector("#lang-toggle").click()');
 await wait(async()=>await evaluate('document.documentElement.lang==="fr-CA" && document.body.innerText.includes("Bienvenue dans AEGIS.")'),'Legacy fr-CA login not translated');
 body=await evaluate('document.body.innerText');
 assert(!persian.test(body),'Legacy French login rendered Persian.');
 await screenshot('02-premium-login-fr-dark.png');
 await evaluate('document.querySelector("#lang-toggle").click()');
 await wait(async()=>await evaluate('document.documentElement.lang==="en-CA" && !!document.querySelector("#login-form")'),'English locale not restored');
 // The original customer screenshot was the login: test actual sign-in geometry at
 // the most constrained mobile breakpoints, in both premium appearances.
 for(const width of [390,320]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
  await navigate('/login');
  await wait(async()=>await evaluate('!!document.querySelector("#login-form")'),'Mobile auth page unavailable');
  const geometry=await evaluate('(()=>{const e=document.querySelector(".login-card").getBoundingClientRect();return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,left:e.left,right:e.right,cardWidth:e.width}})()');
  assert(geometry.left>=-1&&geometry.right<=geometry.viewport+2&&geometry.scrollWidth<=geometry.viewport+3,'Login overflows at '+width+': '+JSON.stringify(geometry));
  if(width===390){
   await screenshot('02b-premium-login-390px-dark.png');
   await evaluate('window.AegisTheme.set("light")');
   assert(await evaluate('document.documentElement.dataset.bsTheme')==='light','Mobile login light appearance failed');
   await screenshot('02c-premium-login-390px-light.png');
   await evaluate('window.AegisTheme.set("dark")');
  }
 }
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await navigate('/login');
 await wait(async()=>await evaluate('!!document.querySelector("#login-form")'),'Desktop login unavailable after mobile layout checks');

 const loginStatus=await evaluate('(async()=> (await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:'+JSON.stringify(password)+'})})).status)()');
 assert(loginStatus===200,'Local authorized login failed');
 // Public preview language persists across visits. Normalize the authorized test
 // persona explicitly, instead of assuming a new private browser profile.
 await evaluate('localStorage.setItem("aegis_workbench_language","en")');
 await navigate('/workbench');
 await wait(async()=>await evaluate('!!document.querySelector("#app") && !document.querySelector("#app").hidden'),'Private workbench did not load');
 body=await evaluate('document.body.innerText');
 assert(!persian.test(body),'English private workbench rendered Persian.');
 await screenshot('03-workbench-context-desktop.png');
 assert(await evaluate('document.querySelector("#wb-version").textContent.includes("v2")'),'Versioned policy metadata not visible');
 await evaluate('document.querySelector(".appearance-select summary").click();document.querySelector("[data-theme-choice=light]").click()');
 await wait(async()=>await evaluate('document.documentElement.dataset.bsTheme==="light"'),'Workbench light appearance failed');
 await screenshot('03b-workbench-context-light.png');
 await evaluate('document.querySelector(".appearance-select summary").click();document.querySelector("[data-theme-choice=dark]").click()');
 await wait(async()=>await evaluate('document.documentElement.dataset.bsTheme==="dark"'),'Workbench dark appearance failed');
 await evaluate('document.querySelector(\'[data-step="evaluate"]\').click();document.querySelector("#run").click();');
 await wait(async()=>await evaluate('!document.querySelector("#eval-results").hidden && document.querySelectorAll("#lineage-nodes .lineage-node").length===6'),'Native evaluation and real provenance did not render');
 const finding=await evaluate('document.querySelector("#m-changed").textContent');
 assert(finding==='2','Native change findings not displayed');
 await screenshot('04-workbench-lineage-desktop.png');
 // A second, real native scenario must change results; it must not reuse cached fake KPIs.
 await evaluate('document.querySelector(\'[data-step="context"]\').click();');
 await evaluate('document.querySelector("#scenario-select").value="model";document.querySelector("#scenario-load").click();');
 await wait(async()=>await evaluate('document.querySelector("#case-scenario").textContent==="synthetic-model-threshold"'),'Scenario selector did not update the model and source');
 await evaluate('document.querySelector(\'[data-step="evaluate"]\').click();document.querySelector("#run").click();');
 await wait(async()=>await evaluate('!document.querySelector("#eval-results").hidden && document.querySelector("#m-changed").textContent==="0"'),'Second model-only native result did not differ from first case');
 await screenshot('04b-workbench-model-no-false-failure.png');
 await evaluate('document.querySelector("#lineage-nodes [data-go=review]").click()');
 assert(await evaluate('!document.querySelector(\'[data-screen="review"]\').hidden'),'Trace navigation to review is broken');
 // Verify French dynamic stage navigation and no Persian visible.
 await evaluate('document.querySelector("#locale").click()');
 await wait(async()=>await evaluate('document.documentElement.lang==="fr-CA"'),'Workbench French switch failed');
 body=await evaluate('document.body.innerText');
 assert(!persian.test(body),'French private workbench rendered Persian.');
 await screenshot('05-workbench-review-fr-desktop.png');
 await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await navigate('/workbench');
 await wait(async()=>await evaluate('!!document.querySelector("#app") && !document.querySelector("#app").hidden'),'Mobile workbench did not load');
 assert(await evaluate('document.querySelector("#workbench-sidebar").inert'),'Closed mobile drawer remains keyboard-accessible');
 await evaluate('document.querySelector("#mobile-menu").focus();document.querySelector("#mobile-menu").click()');
 assert(await evaluate('document.querySelector("#workbench-sidebar").classList.contains("is-open")'),'Workbench mobile offcanvas failed to open');
 assert(await evaluate('document.querySelector("#mobile-menu").getAttribute("aria-expanded")')==='true','Workbench drawer accessibility state missing');
 assert(await evaluate('document.querySelector("#workbench-sidebar").getAttribute("aria-modal")==="true" && document.querySelector("#workspace").inert && document.querySelector(".topbar").inert && document.querySelector("#workbench-sidebar").contains(document.activeElement)'),'Modal focus and background isolation failed');
 await evaluate('document.querySelector("#mobile-menu-close").focus()');
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:8});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:8});
 assert(await evaluate('document.activeElement===document.querySelector("#workbench-sidebar .side-bottom a:last-child")'),'Shift+Tab did not wrap to last drawer link');
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 assert(await evaluate('document.activeElement.id==="mobile-menu-close"'),'Tab did not wrap to drawer close control');
 await screenshot('06a-workbench-mobile-menu.png');
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 assert(await evaluate('document.activeElement.id==="mobile-menu" && !document.querySelector("#workspace").inert && document.querySelector("#workbench-sidebar").inert'),'Escape did not restore focus and background interaction');
 await evaluate('document.querySelector("#mobile-menu").click();document.querySelector("#mobile-menu-close").click()');
 assert(await evaluate('document.activeElement.id==="mobile-menu"'),'Close control did not return focus');
 await evaluate('document.querySelector("#mobile-menu").click();document.querySelector("#workbench-backdrop").click()');
 assert(!(await evaluate('document.querySelector("#workbench-sidebar").classList.contains("is-open")')),'Mobile offcanvas did not dismiss');
 await sleep(300); // Let the upstream offcanvas transition settle before full-page capture.
 assert(await evaluate('document.querySelector("#mobile-menu").getAttribute("aria-expanded")')==='false','Drawer aria-expanded remained open');

 await evaluate('document.querySelector(\'[data-step="evaluate"]\').click();document.querySelector("#run").click();');
 await wait(async()=>await evaluate('!document.querySelector("#eval-results").hidden'),'Mobile evaluation did not execute');

 await evaluate('window.scrollTo({left:0,top:0,behavior:"instant"})');
 await sleep(320);
 const geometry=await evaluate('(()=>{const $=s=>document.querySelector(s)?.getBoundingClientRect(),a=$("#workspace"),b=$(".heading h1"),c=$(".main.page-wrapper");return {viewport:innerWidth,scrollX:scrollX,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,workspaceLeft:a?.left,workspaceRight:a?.right,headingLeft:b?.left,headingRight:b?.right,mainLeft:c?.left,mainRight:c?.right}})()');
 console.log('AEGIS_MOBILE_GEOMETRY',JSON.stringify(geometry));
 assert(Math.abs(geometry.scrollX)<=1,'Mobile viewport scrolled horizontally: '+JSON.stringify(geometry));
 assert(geometry.workspaceLeft>=-1&&geometry.workspaceRight<=geometry.viewport+2,'Workbench mobile content clipped: '+JSON.stringify(geometry));
 assert(geometry.headingLeft>=-1&&geometry.headingRight<=geometry.viewport+2,'Workbench translated heading clipped: '+JSON.stringify(geometry));
 const width=await evaluate('({viewport:innerWidth,document:document.documentElement.scrollWidth})');
 assert(width.document<=width.viewport+3,'Mobile workbench horizontal overflow: '+JSON.stringify(width));
 await screenshot('06-workbench-lineage-mobile.png');
 await evaluate('document.querySelector("[data-theme-toggle]")?.click()');
 await evaluate('window.AegisTheme.set("light")');
 assert(await evaluate('document.documentElement.dataset.bsTheme')==='light','Mobile system theme not applied');
 const widthLight=await evaluate('({viewport:innerWidth,document:document.documentElement.scrollWidth})');
 assert(widthLight.document<=widthLight.viewport+3,'Mobile light mode overflow '+JSON.stringify(widthLight));
 await screenshot('06b-workbench-lineage-mobile-light.png');
 for(const width of [320,390,768,1024,1440]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:860,deviceScaleFactor:1,mobile:width<900});
  await sleep(175);
  const g=await evaluate('({viewport:innerWidth,scroll:scrollX,document:document.documentElement.scrollWidth,content:document.querySelector("#workspace").getBoundingClientRect().right})');
  assert(g.document<=g.viewport+3&&g.scroll<2,'Workbench breakpoint overflow at '+width+': '+JSON.stringify(g));
  if(width===320)await screenshot('06c-workbench-320px-light.png');
 }
 await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});

 await evaluate('window.AegisTheme.set("dark")');
 await navigate('/tour');
 await evaluate('document.querySelector("#menu-button").click()');
 assert(await evaluate('document.querySelector("#sidebar").classList.contains("open")'),'Mobile sidebar did not open');
 await evaluate('document.querySelector("#backdrop").click()');
 assert(!(await evaluate('document.querySelector("#sidebar").classList.contains("open")')),'Mobile backdrop did not close sidebar');
 await wait(async()=>await evaluate('!!document.querySelector("#demo-content") && !document.querySelector("#demo-content").hidden'),'Public command center did not render native result');
 assert(await evaluate('document.querySelector("#stat-findings").textContent')==='2','Mobile command center did not populate');
 await clickPointer('#menu-button');
 assert(await evaluate('document.querySelector("#menu-button").getAttribute("aria-expanded")==="true"'),'Tour mobile menu did not open');
 await clickPointer('[data-view="evaluation"]');
 assert(await evaluate('document.querySelector(\'[data-screen="evaluation"]\').classList.contains("active")'),'Tour mobile pointer navigation failed');
 assert(await evaluate('document.querySelector("#menu-button").getAttribute("aria-expanded")==="false"'),'Tour mobile menu did not close');
 await clickPointer('#menu-button');
 await clickPointer('[data-view="overview"]');
 await screenshot('07a-command-center-mobile-overview.png');
 await evaluate('document.querySelector(\'[data-view="evidence"]\').click()');
 assert(await evaluate('document.querySelector(\'[data-screen="evidence"]\').classList.contains("active")'),'Mobile evidence view did not activate');
 const compact=await evaluate('({viewport:innerHeight,header:document.querySelector(".topbar").getBoundingClientRect().height,metrics:document.querySelector(".metrics-row").getBoundingClientRect().top})');
 assert(compact.metrics<compact.viewport,'Mobile operational metrics must be visible in first viewport: '+JSON.stringify(compact));
 const nodes=await evaluate('document.querySelectorAll("#tour-lineage-nodes .trace-card").length');
 assert(nodes===6,'Public evaluator trace sequence did not render');
 const widthTour=await evaluate('({viewport:innerWidth,document:document.documentElement.scrollWidth})');
 assert(widthTour.document<=widthTour.viewport+3,'Mobile public tour horizontal overflow: '+JSON.stringify(widthTour));
 await screenshot('07b-command-center-mobile-evidence.png');

 // Public product front door: real engine data, interactive steps, EN/FR, shared theme and viewport geometry.
 for(const width of [1440,1024,768,390,320]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<900});
  await navigate('/commercial');
  await wait(async()=>await evaluate('document.querySelector("#metric-3")?.textContent==="2"'),'Commercial live native findings did not render');
  assert(await evaluate('!!document.querySelector(\'#design-partner a[href="/product-evidence.json"]\')'),'Evidence pack link missing');
  assert(await evaluate('!!document.querySelector(\'#design-partner a[href^="/api/public/workbench-report"]\')'),'Sample report link missing');
  await wait(async()=>await evaluate('!document.querySelector("#ev-content").hidden && document.querySelectorAll("#ev-list button").length>0'),'Scientific register failed to load');
  const evidence=await evaluate('fetch("/technical-evidence-v1.json").then(r=>r.json()).then(m=>({count:m.claims.length,expected:m.claims.find(c=>c.id==="multi-event-continuous-assurance").arms.incremental.evaluationCalls}))');
  assert(await evaluate('document.querySelectorAll("#ev-list button").length')===evidence.count,'Evidence record count mismatch');
  await evaluate('document.querySelector("#ev-search").value="multi-event-continuous-assurance";document.querySelector("#ev-search").dispatchEvent(new Event("input"))');
  assert(await evaluate('document.querySelectorAll("#ev-list button").length')===1,'Evidence search mismatch');
  assert(await evaluate('document.querySelector("#ev-comparison tbody").rows.length')===3,'Comparator rows mismatch');
  assert(await evaluate('document.querySelector("#ev-claim-title").textContent!=="multi-event-continuous-assurance"&&document.querySelector("#ev-claim-id").textContent==="multi-event-continuous-assurance"'),'Human-readable title or machine identity missing');
  assert(await evaluate('document.querySelectorAll(".ae-evidence-comparison-mobile section").length')===3,'Mobile comparison rows missing');
  assert(await evaluate('innerWidth<=600?getComputedStyle(document.querySelector(".ae-evidence-comparison-mobile")).display!=="none"&&getComputedStyle(document.querySelector(".ae-evidence-tablewrap")).display==="none":getComputedStyle(document.querySelector(".ae-evidence-comparison-mobile")).display==="none"'),'Incorrect responsive comparator view');
  assert(await evaluate('innerWidth>600||document.querySelector(".ae-evidence-comparison-mobile").scrollWidth<=document.querySelector(".ae-evidence-comparison-mobile").clientWidth+1'),'Mobile comparator overflow');

  assert(await evaluate('JSON.parse(document.querySelector("#ev-raw").textContent).arms.incremental.evaluationCalls')===evidence.expected,'Comparator raw value mismatch');
  await evaluate('document.querySelector("#ev-search").value="no-such-claim-123";document.querySelector("#ev-search").dispatchEvent(new Event("input"))');
  assert(await evaluate('document.querySelector(".ae-evidence-detail").hidden'),'No-result state missing');
  await evaluate('document.querySelector("#ev-search").value="";document.querySelector("#ev-search").dispatchEvent(new Event("input"));document.querySelector("#evidence-explorer").scrollIntoView({behavior:"instant"})');
  if([1440,768,390].includes(width))await screenshot('08-evidence-register-'+width+'.png');
  await evaluate('scrollTo({top:0,left:0,behavior:"instant"})');
  const geom=await evaluate('({viewport:innerWidth,document:document.documentElement.scrollWidth,body:document.body.scrollWidth})');
  assert(geom.viewport<=width+3&&geom.document<=geom.viewport+3&&geom.body<=geom.viewport+3,'Commercial overflow at '+width+': '+JSON.stringify(geom));
  const headline=await evaluate('(()=>{const h=document.querySelector(".ae-hero h1"),p=document.querySelector(".ae-hero-copy").getBoundingClientRect(),r=document.createRange();r.selectNodeContents(h);return [...r.getClientRects()].every(x=>x.right<=p.right+2&&x.left>=p.left-2)})()');
  assert(headline,'Flagship headline overlaps adjacent panel at '+width);
  await evaluate('document.querySelector("[data-step=\\\"2\\\"]").click()');
  assert(await evaluate('document.querySelector("#preview-link").getAttribute("href")==="/tour#evaluation"'),'Commercial replay navigation failed');
  await evaluate('document.querySelector("[data-step=\\\"3\\\"]").click()');
  assert(await evaluate('document.querySelector("#preview-value").textContent.length>12'),'Commercial evidence receipt unavailable');
  await evaluate('document.querySelector("[data-step=\\\"0\\\"]").click()');
  if(width===1440||width===390){
   await screenshot('08-commercial-'+width+'-dark.png');
   await evaluate('window.AegisTheme.set("light")');
   assert(await evaluate('document.documentElement.dataset.bsTheme')==='light','Commercial light appearance failed');
   await screenshot('08-commercial-'+width+'-light.png');
   await evaluate('window.AegisTheme.set("dark")');
  }
 }
 await navigate('/commercial/fr');
 await wait(async()=>await evaluate('document.documentElement.lang==="fr-CA"&&document.querySelector("#metric-3")?.textContent==="2"'),'French commercial native preview unavailable');
 assert(!(await evaluate('document.body.innerText')).match(/[\u0600-\u06FF]/),'French commercial rendered Persian');
 await wait(async()=>await evaluate('!document.querySelector("#ev-content").hidden'),'French evidence register unavailable');
 assert(await evaluate('document.querySelector("#ev-count").textContent.includes("preuves affichées")'),'French evidence register label missing');
 await evaluate('document.querySelector("#evidence-explorer").scrollIntoView({behavior:"instant"})');await screenshot('08-evidence-register-320-fr.png');await evaluate('scrollTo({top:0,left:0,behavior:"instant"})');
 await screenshot('08-commercial-320-fr.png');
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await navigate('/tour#evaluation');
 await wait(async()=>await evaluate('document.querySelector(\'[data-screen="evaluation"]\')?.classList.contains("active")'),'Deep-linked evaluation did not activate');
 console.log('COMMERCIAL_FRONT_DOOR_BROWSER_PASS 1440/1024/768/390/320 EN/FR dark/light native data interactive steps and deep links');

 // Verify authenticated ISC overview (not just the private Workbench), all navigation and responsive theme.
 await navigate('/login');
 await wait(async()=>await evaluate('!!document.querySelector(".app-layout .isc-priority")'),'Authenticated ISC task queue did not load');
 assert(await evaluate('document.querySelectorAll(".app-layout [data-nav]").length>=13'),'ISC navigation missing');
 await screenshot('09-isc-overview-desktop.png');
 await evaluate('window.AegisTheme.set("light")');
 await screenshot('09-isc-overview-light.png');
 for(const name of ['criteria','gaps','evidence','pilot','tasks','activities','people','commercial','risks','lab','company','audit','overview']){
  await evaluate('document.querySelector(".app-layout nav [data-nav='+name+']").click()');
  assert(await evaluate('document.querySelector(".app-layout nav [data-nav='+name+']").getAttribute("aria-current")==="page"'),'ISC navigation failed: '+name);
 }
 await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await evaluate('document.querySelector(".isc-menu").click()');
 assert(await evaluate('document.querySelector("#isc-side").classList.contains("isc-open")'),'ISC mobile navigation failed');
 await evaluate('document.querySelector("#isc-backdrop").click()');
 assert(await evaluate('document.querySelector(".isc-menu").getAttribute("aria-expanded")==="false"'),'ISC mobile navigation failed to dismiss');
 const iscWidth=await evaluate('(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,device:document.documentElement.clientWidth,overflow:[...document.querySelectorAll(".app-layout .main *")].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&b.right>document.documentElement.clientWidth+3&&!e.closest(".tablewrap")}).slice(0,15).map(e=>({tag:e.tagName,class:e.className?.baseVal??e.className,right:Math.round(e.getBoundingClientRect().right)}))}))()');
 console.log('ISC_MOBILE_GEOMETRY',JSON.stringify(iscWidth));
 assert(iscWidth.viewport<=393&&iscWidth.document<=iscWidth.viewport+3&&iscWidth.overflow.length===0,'ISC mobile horizontal overflow '+JSON.stringify(iscWidth));
 await sleep(350);
 assert(await evaluate('getComputedStyle(document.querySelector("#isc-side")).display==="none"'),'ISC drawer still visible after close');
 await screenshot('09-isc-overview-mobile-light.png');
 await evaluate('window.AegisTheme.set("dark")');
 await navigate('/');
 await wait(async()=>await evaluate('document.querySelector("#metric-3")?.textContent==="2"'),'Flagship root failed');
 await evaluate('document.querySelector("[data-graph-step=\\\"2\\\"]").click()');
 assert(await evaluate('document.querySelector("#preview-link").getAttribute("href")==="/tour#evaluation"'),'Flagship graph interaction failed');
 assert(await evaluate('document.querySelector("#mcp-endpoint").textContent.endsWith("/mcp")'),'Agent connect route missing');
 await screenshot('10-flagship-mobile.png');
 console.log('AEGIS_FLAGSHIP_ISC_BROWSER_PASS root, real graph, 13 ISC views, mobile drawer and theme');
 // Named customer workspace: provision scoped test identities on this isolated server.
 const tenantAdmin=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});
 const tenantCookie=tenantAdmin.headers.get('set-cookie').split(';')[0];
 const issue=async(userId,role)=>{const res=await fetch(base+'/api/admin/principals',{method:'POST',headers:{Cookie:tenantCookie,'Content-Type':'application/json'},body:JSON.stringify({userId,tenantId:'browser-tenant',role})});assert(res.status===201,'Named provisioning failed');return (await res.json()).token};
 const analystKey=await issue('browser-named-analyst','analyst'),reviewerKey=await issue('browser-named-reviewer','reviewer');
 const {integratedFixture}=await import('../fixtures/integrated.mjs');
 await evaluate('localStorage.setItem("aegis_workbench_language","en")');
 await navigate('/workbench/tenant');
 assert(await evaluate('document.querySelector("#tenant-workspace").hidden'),'Anonymous tenant workspace exposed');
 const signIn=async key=>{await evaluate('document.querySelector("#tenant-key").value='+JSON.stringify(key)+';document.querySelector("#tenant-login").requestSubmit()');await wait(async()=>await evaluate('!document.querySelector("#tenant-workspace").hidden && !document.querySelector("#tenant-refresh").disabled'),'Tenant login failed')};
 await signIn(analystKey);
 assert(await evaluate('document.querySelector("#tenant-inbox").hidden'),'Reviewer inbox available to analyst');
 assert(await evaluate('document.querySelector("#tenant-cases").options.length===1'),'New tenant unexpectedly has cases');
 await evaluate('document.querySelector("#tenant-input").value='+JSON.stringify(JSON.stringify(integratedFixture()))+';document.querySelector("#tenant-record").click()');
 await wait(async()=>await evaluate('document.querySelector("#tenant-cases").options.length===2 && !document.querySelector("#tenant-record").disabled'),'Named case not persisted');
 const receipt=await evaluate('document.querySelector("#tenant-cases").value');
 // Named role temporal UI, actual native observations and same-date historical reconstruction.
 const {contentHash:temporalContentHash}=await import('../assurance/replay.mjs');
 const dataTemporal={schema:{x:'string'},records:[{x:'ok'}]};
 const temporalInput={streamId:'browser-temporal',revision:1,snapshot:{id:'source-v1',asOf:'2026-12-01',policyVersion:'v1',controls:[{id:'C',kind:'data',metric:'missingRate',field:'x',operator:'<=',threshold:0}],systems:[{id:'S',versions:{data:'v1'},inputs:{data:dataTemporal},reviewerAuthorized:true,evidence:{C:{status:'VALID',fixtureHash:temporalContentHash(dataTemporal),validUntil:'2026-12-30'}}}]}};
 assert(await evaluate('!document.querySelector("#tenant-temporal-record").hidden'),'Analyst temporal controls missing');
 const recordTemporal=async input=>{await evaluate('document.querySelector("#tenant-temporal-input").value='+JSON.stringify(JSON.stringify(input))+';document.querySelector("#tenant-temporal-record").requestSubmit()');await wait(async()=>await evaluate('!document.querySelector("#tenant-temporal-save").disabled && document.querySelector("#tenant-temporal-known").value.length>0 && document.querySelector("#tenant-error").hidden'),'Temporal record failed');return await evaluate('document.querySelector("#tenant-temporal-known").value')};
 const firstTemporal=await recordTemporal(temporalInput);
 await sleep(35);const revisedTemporal=structuredClone(temporalInput);revisedTemporal.revision=2;revisedTemporal.snapshot.systems[0].evidence.C.status='REVOKED';
 const secondTemporal=await recordTemporal(revisedTemporal);assert(firstTemporal!==secondTemporal,'Temporal revision time did not advance');

 await evaluate('document.querySelector("#tenant-signout").click()');
 await signIn(reviewerKey);
 assert(await evaluate('document.querySelector("#tenant-temporal-record").hidden'),'Reviewer observation write form exposed');
 const reconstructTemporal=async cutoff=>{await evaluate('document.querySelector("#tenant-temporal-stream").value="browser-temporal";document.querySelector("#tenant-temporal-valid").value="2026-12-02";document.querySelector("#tenant-temporal-known").value='+JSON.stringify(cutoff)+';document.querySelector("#tenant-temporal-query").requestSubmit()');await wait(async()=>await evaluate('!document.querySelector("#tenant-temporal-result").hidden && !document.querySelector("#tenant-temporal-run").disabled'),'Temporal reconstruction failed');return await evaluate('JSON.parse(document.querySelector("#tenant-temporal-raw").textContent).result.history.at(-1).rows[0].finding')};
 assert(await reconstructTemporal(firstTemporal)==='MET','Historical finding mismatch');
 assert(await reconstructTemporal(secondTemporal)==='UNABLE_TO_DETERMINE','Revoked finding mismatch');
 assert(await evaluate('document.querySelector("#tenant-temporal-findings").textContent.includes("UNABLE_TO_DETERMINE")'),'Finding not visible');
 await evaluate('document.querySelector("#tenant-temporal").scrollIntoView({behavior:"instant"})');await screenshot('11-temporal-reconstruction.png');await evaluate('scrollTo({top:0,behavior:"instant"})');
 console.log('AEGIS_TEMPORAL_WORKBENCH_PASS two actual native observation revisions, named reviewer readback, prior/current findings');
 assert(await evaluate('!document.querySelector("#tenant-inbox").hidden && document.querySelector("#tenant-inbox-count").textContent.startsWith("1")'),'Pending case missing from reviewer inbox');
 await evaluate('document.querySelector("#tenant-cases").value='+JSON.stringify(receipt)+';document.querySelector("#tenant-cases").dispatchEvent(new Event("change"));document.querySelector("#tenant-open").click()');
 await wait(async()=>await evaluate('document.querySelector("#tenant-detail").textContent.includes("receiptHash") && !document.querySelector("#tenant-open").disabled'),'Historical reconstruction unavailable');
 await evaluate('document.querySelector("#tenant-reason").value="Browser qualification of named case";document.querySelector("#tenant-review").click()');
 await wait(async()=>await evaluate('document.querySelector("#tenant-detail").textContent.includes("Browser qualification of named case") && !document.querySelector("#tenant-review").disabled'),'Named reviewer event not persisted');
 await evaluate('document.querySelector("#tenant-inbox-only").focus()');
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
 assert(await evaluate('document.querySelector("#tenant-inbox-only").checked && document.querySelector("#tenant-cases").options.length===1 && document.querySelector("#tenant-open").disabled'),'Keyboard filter retained completed reviewer work');
 await evaluate('document.querySelector("#tenant-inbox-only").click()');
 assert(await evaluate('document.querySelector("#tenant-cases").options.length===2'),'Completed case missing from history');
 await evaluate('document.querySelector("#tenant-cases").value='+JSON.stringify(receipt)+';document.querySelector("#tenant-cases").dispatchEvent(new Event("change"))');
 assert(await evaluate('!document.querySelector("#tenant-open").disabled'),'Historical case selection did not enable open');
 await evaluate('document.querySelector("#tenant-open").click()');
 await wait(async()=>await evaluate('document.querySelector("#tenant-detail").textContent.includes("Browser qualification of named case") && !document.querySelector("#tenant-open").disabled'),'Completed case could not be reopened');
 for(const width of [320,390,768,1024,1440]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<900});
  await sleep(100);
  assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+3'),'Tenant workspace overflow '+width);
  await screenshot('11-tenant-workbench-'+width+'.png');
 }
 await evaluate('document.querySelector("#tenant-locale").click()');
 assert(await evaluate('document.documentElement.lang==="fr-CA"'),'Tenant French locale failed');
 await evaluate('window.AegisTheme.set("light")');
 await screenshot('11-tenant-workbench-fr-light.png');
 await evaluate('window.AegisTheme.set("system");document.querySelector("#tenant-signout").click()');
 assert(await evaluate('document.querySelector("#tenant-workspace").hidden && !document.querySelector("#tenant-detail").textContent && !document.querySelector("#tenant-temporal-raw").textContent'),'Signout retained private display');

 // Actual browser workflow: source-linked case through correction and reviewer closure.
 // Controlled source passage and public inventory lab fixture; no external human claim.
 const {registerRoleFixture}=await import('../fixtures/register-role-qualification.mjs');
 const passage={sourceId:'DIRECTIVE_ADM',sourceDigest:'sha256:225f990673205a49cee216fb8fc124909e8eb917559e3e258a8dd7fb7c35a0e3',section:'5.1',locale:'en',kind:'DIRECTIVE_REQUIREMENT',text:'This directive applies to any automated decision system in production used to make an administrative decision or a related assessment about a client.'};
 await evaluate('localStorage.setItem("aegis_workbench_language","en")');await navigate('/workbench/tenant');await signIn(analystKey);
 await evaluate('document.querySelector("#tenant-proposal").value='+JSON.stringify(JSON.stringify(passage))+';document.querySelector("#tenant-propose").click()');
 await wait(async()=>await evaluate('document.querySelector("#tenant-detail").textContent.includes("candidateControlIds")&&!document.querySelector("#tenant-propose").disabled'),'Source proposal not recorded');
 const proposal=await evaluate('JSON.parse(document.querySelector("#tenant-detail").textContent).case.proposal');
 await evaluate('document.querySelector("#tenant-signout").click()');await signIn(reviewerKey);
 const openCase=async id=>{await evaluate('document.querySelector("#tenant-cases").value='+JSON.stringify(id)+';document.querySelector("#tenant-cases").dispatchEvent(new Event("change"));document.querySelector("#tenant-open").click()');await wait(async()=>await evaluate('document.querySelector("#tenant-detail").textContent.includes('+JSON.stringify(id)+')&&!document.querySelector("#tenant-open").disabled'),'Case open failed')};
 await openCase(proposal.receiptHash);
 await evaluate('document.querySelector("#tenant-decision").value="APPROVE";document.querySelector("#tenant-reason").value="Browser technical source review for controlled test";document.querySelector("#tenant-review").click()');
 await wait(async()=>await evaluate('document.querySelector("#tenant-detail").textContent.includes("Browser technical source review")&&!document.querySelector("#tenant-review").disabled'),'Source approval failed');
 const linked=registerRoleFixture(),oldId=linked.replay.before.controls[0].id,candidate=proposal.candidateControlIds[0];
 linked.scenarioId='browser-remediation-v1';linked.replay.scenarioId=linked.scenarioId;linked.policy.after.clauses[0]={...linked.policy.after.clauses[0],section:passage.section,text:passage.text};linked.policy.after.sourceDigest=passage.sourceDigest;linked.policy.mappings[0].id=candidate;
 for(const phase of ['before','after'])linked.replay[phase].controls[0].id=candidate;
 for(const sys of linked.replay.systems){sys.controlIds=[candidate];sys.evidence[candidate]=sys.evidence[oldId];delete sys.evidence[oldId]}
 for(const sys of linked.policy.systems)sys.controlIds=[candidate];for(const a of linked.replay.assessments)a.findings={[candidate]:a.findings[oldId]};linked.interpretationReceipt=proposal.receiptHash;
 await evaluate('document.querySelector("#tenant-signout").click()');await signIn(analystKey);
 await evaluate('document.querySelector("#tenant-input").value='+JSON.stringify(JSON.stringify(linked))+';document.querySelector("#tenant-record").click()');
 await wait(async()=>await evaluate('document.querySelector("#tenant-detail").textContent.includes("browser-remediation-v1")&&!document.querySelector("#tenant-record").disabled'),'Source-linked case not stored');
 const linkedReceipt=await evaluate('document.querySelector("#tenant-cases").value');
 await evaluate('document.querySelector("#tenant-signout").click()');await signIn(reviewerKey);await openCase(linkedReceipt);
 await evaluate('document.querySelector("#tenant-decision").value="REQUEST_CHANGES";document.querySelector("#tenant-reason").value="Browser reviewer requests technical remediation";document.querySelector("#tenant-review").click()');
 await wait(async()=>await evaluate('document.querySelector("#tenant-detail").textContent.includes("Browser reviewer requests technical remediation")&&!document.querySelector("#tenant-review").disabled'),'Review decision not stored');
 const targetId=await evaluate('Array.from(document.querySelector("#tenant-target").options).find(o=>o.value.startsWith('+JSON.stringify(linkedReceipt+'/')+'))?.value');
 assert(targetId,'Guided remediation target missing');
 const submit=async(next,extra={})=>{await evaluate('document.querySelector("#tenant-target").value='+JSON.stringify(targetId)+';document.querySelector("#tenant-target").dispatchEvent(new Event("change"));document.querySelector("#tenant-action").value='+JSON.stringify(next)+';document.querySelector("#tenant-action").dispatchEvent(new Event("change"));document.querySelector("#tenant-remediation-reason").value="Browser guided remediation workflow";'+Object.entries(extra).map(([id,v])=>'document.querySelector("#tenant-'+id+'").value='+JSON.stringify(v)+';').join('')+'document.querySelector("#tenant-remediation-action").requestSubmit()');await wait(async()=>await evaluate('!document.querySelector("#tenant-refresh").disabled&&!document.querySelector("#tenant-error").textContent.trim() || !document.querySelector("#tenant-refresh").disabled&&document.querySelector("#tenant-error").hidden'),'Guided remediation did not finish');assert(await evaluate('document.querySelector("#tenant-error").hidden'),'Guided remediation failed')};
 await submit('ASSIGN',{assignee:'browser-named-analyst'});await wait(async()=>await evaluate('!!document.querySelector("[data-state=ASSIGNED]")'),'Assignment state missing');
 await evaluate('document.querySelector("#tenant-signout").click()');await signIn(analystKey);
 await submit('RESOLVE',{fixture:JSON.stringify({schema:{notification:'string'},records:[{notification:null}]})});
 await wait(async()=>await evaluate('!!document.querySelector("[data-state=FAILED]")'),'Failed correction not visible');
 await evaluate('document.querySelector("#tenant-signout").click()');await signIn(reviewerKey);await submit('ESCALATE');await wait(async()=>await evaluate('!!document.querySelector("[data-state=ESCALATED]")'),'Escalation missing');
 await submit('ASSIGN',{assignee:'browser-named-analyst'});
 await evaluate('document.querySelector("#tenant-signout").click()');await signIn(analystKey);await submit('RESOLVE',{fixture:JSON.stringify({schema:{notification:'string'},records:[{notification:'Disclosed in controlled browser test'}]})});
 await wait(async()=>await evaluate('!!document.querySelector("[data-state=RESOLVED]")'),'Resolved state missing');
 await evaluate('document.querySelector("#tenant-signout").click()');await signIn(reviewerKey);await openCase(linkedReceipt);
 await screenshot('12-guided-remediation-awaiting-closure.png');await submit('CLOSE');await wait(async()=>await evaluate('!!document.querySelector("[data-state=CLOSED]")'),'Closure state missing');
 await openCase(linkedReceipt);
 assert(await evaluate('document.querySelector("#tenant-detail").textContent.includes("CLOSED")'),'Closure historical readback missing');
 await evaluate('document.querySelector("#tenant-locale").click()');assert(await evaluate('document.querySelector("[data-state=CLOSED]").textContent==="Clos"'),'French remediation state missing');
 for(const width of [320,390,768,1440]){await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<900});await sleep(100);assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+3'),'Guided remediation overflow '+width);await screenshot('12-guided-remediation-closed-'+width+'.png')}
 await evaluate('document.querySelector("#tenant-signout").click()');assert(await evaluate('document.querySelector("#tenant-remediation-cards").children.length===0'),'Signout leaked remediation cards');
 console.log('AEGIS_GUIDED_REMEDIATION_BROWSER_PASS source proposal, named approval, case, assignment, failure, escalation, corrected native evaluation, closure, history, EN/FR, mobile');
 console.log('AEGIS_NAMED_TENANT_BROWSER_PASS isolated analyst, stored case, reviewer, reconstruction, five viewport sizes, locale and theme');

 // Public information architecture: actual routes, bilingual navigation, keyboard-friendly menu and real content.
 for(const width of [390,768,1440]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<900});
  for(const locale of ['en','fr']){
   const suffix=locale==='fr'?'/fr':'';
   for(const slug of ['platform','institutions','research','engagement']){
    const route='/'+slug+suffix;
    await navigate(locale==='fr'?'/commercial/fr':'/commercial');
    if(width<1221)await evaluate('document.querySelector(".ae-mobile-menu summary").click()');
    const selector=(width<1221?'.ae-mobile-links ':'.ae-global-links ')+'a[href="'+route+'"]';
    assert(await evaluate('!!document.querySelector('+JSON.stringify(selector)+')'),'Navigation target missing '+route);
    await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
    await wait(async()=>await evaluate('location.pathname==='+JSON.stringify(route)+'&&!!document.querySelector(".ae-page-intro h1")'));
    assert(await evaluate('document.documentElement.lang==='+JSON.stringify(locale+'-CA')),'Wrong locale '+route);
    assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+3'),'Enterprise page overflow '+route+' '+width);
    if(slug==='research')await wait(async()=>await evaluate('!document.querySelector("#ev-content").hidden&&document.querySelector("#ev-claim-title").textContent.length>0'));
    if(slug==='platform')await wait(async()=>await evaluate('document.querySelector("#receipt-hash").textContent.length>8'));
    if(slug==='engagement')assert(await evaluate('document.querySelector("#dossier-checkout").href.startsWith("https://buy.stripe.com/")'),'Missing checkout');
    await screenshot('13-'+slug+'-'+locale+'-'+width+'.png');
   }
  }
 }
 console.log('AEGIS_ENTERPRISE_NAVIGATION_BROWSER_PASS 24 route/locale/viewport combinations');
 for(const width of [390,768,1440]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<900});
  for(const lang of ['en','fr']){
   const root=lang==='fr'?'/fr':'/',suffix=lang==='fr'?'/fr':'';
   await navigate(root);
   await wait(async()=>await evaluate('document.querySelector("#receipt-hash")?.textContent.length>8'));
   assert(await evaluate('document.querySelector("body").classList.contains("ae-compact-home")&&document.querySelector("html").lang==='+JSON.stringify(lang+'-CA')),'Compact front door missing '+root);
   assert(await evaluate('!document.querySelector("#evidence-explorer")&&!document.querySelector("#pilot")'),'Homepage duplicated specialized pages');
   assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+3'),'Homepage overflow '+width);
   assert(await evaluate('Array.from(document.querySelectorAll(".ae-hero .ae-actions a")).some(a=>a.getAttribute("href")==='+JSON.stringify('/engagement'+suffix)+')'),'Homepage engagement route missing');

   const cinematic=await evaluate(`(async()=>{const art=document.querySelector(".ae-cinema-art"),r=art.getBoundingClientRect(),bg=getComputedStyle(art).backgroundImage,img=new Image();img.src=bg.slice(4,-1).replace(/^"|"$/g,"");await img.decode();return {width:img.naturalWidth,height:img.naturalHeight,visible:r.width>100&&r.height>100,rail:document.querySelectorAll(".ae-console-rail nav a").length,metrics:[...document.querySelectorAll(".ae-cinema-console .ae-mini-metrics strong")].map(e=>e.textContent),heading:getComputedStyle(document.querySelector(".ae-cinema-scene h1")).fontFamily,cta:document.querySelector(".ae-cinema-scene .ae-primary").getAttribute("href")}})()`);
   assert(cinematic.width===972&&cinematic.height===304&&cinematic.visible&&cinematic.rail===6&&cinematic.metrics.length===4&&cinematic.metrics.every(v=>/^\d+$/.test(v))&&cinematic.heading.includes('Georgia')&&cinematic.cta==='/workbench','Approved cinematic composition not realized '+JSON.stringify(cinematic));
   await evaluate('document.querySelectorAll(".ae-cinema-console [data-graph-step]")[2].click()');
   assert(await evaluate('document.querySelector("#preview-link").getAttribute("href")==="/tour#evaluation"'),'Cinematic console actual scenario interaction failed');
   await evaluate('document.querySelectorAll(".ae-cinema-console [data-graph-step]")[0].click()');

   await wait(async()=>await evaluate('document.querySelector("#home-comparison").dataset.loaded==="true"'),'Measured homepage comparison did not load');
   const evidence=await evaluate('({lines:document.querySelectorAll("#home-comparison .ae-chart-series").length,points:document.querySelectorAll("#home-comparison .ae-chart-dot").length,medians:[...document.querySelectorAll(".ae-home-chart-legend strong")].map(e=>e.textContent),stages:document.querySelectorAll(".ae-console-stages [data-step]").length,hero:document.querySelector(".ae-cinematic-hero").getBoundingClientRect().width,viewport:document.querySelector("main").getBoundingClientRect().width})');
   assert(evidence.lines===3&&evidence.points===9&&evidence.medians.length===3&&evidence.stages===4&&Math.abs(evidence.hero-evidence.viewport)<=3,'Reference composition or measured plot missing '+JSON.stringify(evidence));
   await evaluate('document.querySelectorAll(".ae-console-stages [data-step]")[3].click()');
   assert(await evaluate('document.querySelector("#preview-link").getAttribute("href")==="/tour#evidence"'),'Timeline interaction failed');
   await evaluate('document.querySelectorAll(".ae-console-stages [data-step]")[0].click()');
   console.log('AEGIS_REFERENCE_NATIVE_COMPOSITION_PASS '+lang+' '+width);
   console.log('AEGIS_APPROVED_ART_CONSOLE_PASS '+lang+' '+width);
   await screenshot('14-home-'+lang+'-'+width+'.png');
  }
 }
 console.log('AEGIS_COMPACT_HOME_BROWSER_PASS 6 viewport/locale combinations');

 // System is a preference, not a third palette. Verify the real media query and
 // preference persistence rather than hardcoding light as the result.
 await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 for(const lang of ['en','fr']){
  await navigate(lang==='fr'?'/fr':'/');
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
  await evaluate('document.querySelector(".appearance-select summary").click();document.querySelector("[data-theme-choice=system]").click()');
  const readMode=()=>evaluate('({mode:document.documentElement.dataset.aegisMode,theme:document.documentElement.dataset.aegisTheme,selected:document.querySelector("[data-theme-choice=system]").getAttribute("aria-pressed"),label:document.querySelector(".appearance-select summary").getAttribute("aria-label"),status:document.querySelector(".ae-theme-status").textContent})');
  let mode=await readMode();
  assert(mode.mode==='system'&&mode.theme==='light'&&mode.selected==='true'&&mode.label.includes(lang==='fr'?'Système':'System'),'System selection light failed '+JSON.stringify(mode));
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
  await wait(async()=>(await readMode()).theme==='dark','System did not follow device dark');
  mode=await readMode();
  assert(mode.status.includes(lang==='fr'?'Sombre':'Dark'),'Device-resolved state not visible');
  await navigate(lang==='fr'?'/fr':'/');
  mode=await readMode();
  assert(mode.mode==='system'&&mode.theme==='dark','System preference lost on reload');
  await evaluate('document.querySelector(".appearance-select summary").click()');
  await screenshot('16-system-'+lang+'-dark.png');
  await evaluate('document.querySelector("[data-theme-choice=light]").click()');
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
  mode=await readMode();
  assert(mode.mode==='light'&&mode.theme==='light'&&mode.selected==='false','Manual theme override failed');
  await evaluate('document.querySelector(".appearance-select summary").click();document.querySelector("[data-theme-choice=system]").click()');
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
  await wait(async()=>(await readMode()).theme==='light','System did not follow device light');
  await evaluate('document.querySelector(".appearance-select summary").click()');
  await screenshot('16-system-'+lang+'-light.png');
  await evaluate('window.AegisTheme.set("dark")');
 }
 await command('Emulation.setEmulatedMedia',{features:[]});
 console.log('AEGIS_SYSTEM_THEME_PERSISTENCE_PASS EN/FR device changes and explicit override');


 // Full public information surface, not only the four marketing routes.
 const audit=[];
 for(const width of [320,390,768,1440]){
  await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<900});
  for(const lang of ['en','fr']){
   const suffix=lang==='fr'?'/fr':'';
   for(const slug of ['','platform','institutions','research','engagement','trust','developers','privacy','terms']){
    const route=slug?'/'+slug+suffix:(suffix||'/');
    await navigate(route);
    await wait(async()=>await evaluate('document.documentElement.lang==='+JSON.stringify(lang+'-CA')+'&&!!document.querySelector(".ae-global-nav")'),'Wrong public route '+route);
    if(slug==='research')await wait(async()=>await evaluate('!document.querySelector("#ev-content").hidden&&!!document.querySelector(".ae-evidence-viz")'),'Scientific chart unavailable');
    if(['trust','developers','privacy','terms'].includes(slug))assert(await evaluate('document.querySelectorAll(".ae-policy-toc a").length>=2'),'Documentation navigation missing '+route);
    for(const theme of ['dark','light']){
     await evaluate('window.AegisTheme.set('+JSON.stringify(theme)+')');
     await wait(async()=>await evaluate('document.documentElement.dataset.aegisTheme==='+JSON.stringify(theme)),'Theme unavailable');
     const state=await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth,headings:document.querySelectorAll("main h1").length,broken:[...document.querySelectorAll("main a[href^=\\\"#\\\"]")].filter(a=>a.hash.length>1&&!document.getElementById(decodeURIComponent(a.hash.slice(1)))).map(a=>a.hash)})');
     assert(state.width<=width+3&&state.scroll<=state.width+3&&state.headings===1&&!state.broken.length,'Public layout/link defect '+route+' '+width+' '+theme+' '+JSON.stringify(state));
     const menu=width<1221;
     if(menu){
      await evaluate('document.querySelector(".ae-mobile-menu summary").click()');
      await wait(async()=>await evaluate('document.querySelector(".ae-mobile-menu").open'),'Mobile menu did not open');
      assert(await evaluate('(()=>{const r=document.querySelector(".ae-mobile-links").getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})()'),'Mobile menu clipped '+route+' '+width);
      await evaluate('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
      assert(await evaluate('!document.querySelector(".ae-mobile-menu").open&&document.activeElement===document.querySelector(".ae-mobile-menu summary")'),'Escape/focus return failed');
     }
     await evaluate('document.querySelector(".appearance-select summary").click()');
     assert(await evaluate('document.querySelector(".appearance-select").open'),'Appearance menu unavailable');
     await evaluate('document.querySelector(".appearance-select button[data-theme-choice=\\\"'+theme+'\\\"]").click()');
     assert(await evaluate('!document.querySelector(".appearance-select").open'),'Appearance menu did not close');
     if(slug==='research'){
      const chart=await evaluate('(()=>{const b=document.querySelector(".ae-evidence-viz [data-metric=medianMs]");b.click();return {active:b.getAttribute("aria-pressed"),rows:[...document.querySelectorAll(".ae-evidence-viz-row")].map(r=>({arm:r.dataset.arm,width:Number(r.querySelector("rect:last-child").getAttribute("width"))}))}})()');
      assert(chart.active==='true'&&chart.rows.length===3&&chart.rows.every(r=>r.width>=0&&r.width<=1000),'Scientific metric switch failed '+JSON.stringify(chart));
     }
     if(width===390||width===1440)await screenshot('15-premium-'+(slug||'home')+'-'+lang+'-'+width+'-'+theme+'.png');
     audit.push({route,width,theme,headings:state.headings,overflow:state.scroll-state.width});
    }
   }
  }
 }
 await writeFile(path.join(screenshots,'premium-public-audit.json'),JSON.stringify({scope:'source-isolated Chromium; public routes and themes, not external visual certification',count:audit.length,results:audit},null,2));
 console.log('AEGIS_PREMIUM_PUBLIC_AUDIT_PASS '+audit.length+' route/locale/viewport/theme combinations');


 console.log('CHROMIUM_QA_PASS EN/FR legacy login, private auth, native evidence, interactive lineage, 390px mobile and public tour');
 console.log('Browser evidence screenshots saved to '+screenshots);
}finally{
 if(ws)ws.close();
 // Chromium can still flush profile files after the successful last assertion.
 // Reap only our isolated child processes, then retry transient filesystem races.
 async function stop(child){
  if(!child||child.exitCode!==null||child.signalCode!==null)return;
  child.kill('SIGTERM');
  for(let i=0;i<20&&child.exitCode===null&&child.signalCode===null;i++)await sleep(100);
  if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
  for(let i=0;i<20&&child.exitCode===null&&child.signalCode===null;i++)await sleep(100);
  assert(child.exitCode!==null||child.signalCode!==null,'Isolated browser qualification child did not stop');
 }
 try{await stop(browser)}finally{await stop(server)}
 await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:150});
}
