// Run from repository root: npm install --no-save --no-package-lock playwright
// npx playwright install chromium webkit
// node tests/adaptive-dock-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const name=files[new URL(req.url,'http://localhost').pathname];if(!name){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-store'});res.end(name==='index.html'?instrumentHTML(fs.readFileSync(path.join(root,name),'utf8')):fs.readFileSync(path.join(root,name)))});
// Diagnostic-only instrumentation of the HTML served by this test.
function instrumentHTML(html){
 const edits=[
  ['function runHistoryCommand(command){','function runHistoryCommand(command){\n window.__skTrace("command:before",{command,past:past.length,future:future.length,strokes:strokes.length,items:items.length});'],
  [" syncHistoryButtons();\n}\nget('undo')"," syncHistoryButtons();\n window.__skTrace('command:after',{command,past:past.length,future:future.length,strokes:strokes.length,items:items.length});\n}\nget('undo')"],
  ['function completeHistory(q,e){','function completeHistory(q,e){\n window.__skTrace("complete",{command:q?.button?.dataset.historyCommand,done:q?.done,cancelled:q?.cancelled,busy:refreshBusy,hit:historyHit(e)?.dataset.historyCommand,distance:q?Math.hypot(e.clientX-q.x,e.clientY-q.y):null,x:e.clientX,y:e.clientY});'],
  ['function resetHistoryContacts(){','function resetHistoryContacts(event){window.__skTrace("reset",{event:event?.type,pointer:historyContact?.id,touch:historyTouch?.id});'],
  ['function stopHistoryEvent(e){','function stopHistoryEvent(e){window.__skTrace("suppress",{event:e.type,pointer:historyContact?.id,touch:historyTouch?.id,pointerCommand:historyContact?.q.button.dataset.historyCommand,touchCommand:historyTouch?.q.button.dataset.historyCommand});']
 ];
 for(const [a,b] of edits){assert.equal(html.split(a).length,2,'diagnostic anchor: '+a);html=html.replace(a,b)}
 return html;
}
const build=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/name="sketchpad-build" content="(\d+)"/)[1];
const tools=['Pencil','Ballpoint','Calligraphy pen','Highlighter','Eraser','Equipment','Primitives','Layers','Transform','File'];
async function run(engine,url){
 const browser=await engine.launch({headless:true});try{
  // Model a native standalone cold launch with zero CSS safe-area inset: no duplicated top padding.
  const cold=await browser.newPage({viewport:{width:430,height:932},hasTouch:true,deviceScaleFactor:3,isMobile:true});
  try{
   await cold.addInitScript(()=>{Object.defineProperty(navigator,'standalone',{value:true,configurable:true});window.__skTrace=()=>{}});
   await cold.goto(url);await cold.locator('#sk-master-tools').waitFor();
   assert.equal(await cold.evaluate(()=>{const root=document.documentElement,edge=document.querySelector('#sk-status-edge'),bar=document.querySelector('.sk-master-toolbar');return root.classList.contains('sk-ios-standalone')&&!root.classList.contains('sk-rotated')&&parseFloat(getComputedStyle(document.body).paddingTop)===0&&bar.getBoundingClientRect().top===0&&getComputedStyle(edge).position==='fixed'&&getComputedStyle(edge).pointerEvents==='none'}),true,'cold launch must not duplicate native top clearance');
  }finally{await cold.close()}
  const page=await browser.newPage({viewport:{width:430,height:932},hasTouch:true,deviceScaleFactor:3,isMobile:true});
  const errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());await d.accept().catch(()=>{})});
  await page.addInitScript(()=>{
   const trace=[];window.__skTrace=(kind,data={})=>{trace.push({kind,t:Math.round(performance.now()),...data});if(trace.length>240)trace.shift()};window.__skTraceBuffer=trace;
   const describe=el=>el?.closest?.('button')?.getAttribute('aria-label')||el?.id||el?.tagName||null;
   for(const type of ['pointerdown','pointerup','pointercancel','gotpointercapture','lostpointercapture','touchstart','touchend','touchcancel','click','resize','orientationchange','blur']){
    window.addEventListener(type,e=>{
     const p=e.changedTouches?.[0]||e,x=p.clientX,y=p.clientY;
     const data={event:type,target:describe(e.target),hit:Number.isFinite(x)?describe(document.elementFromPoint(x,y)):null,x,y,pointerId:e.pointerId,pointerType:e.pointerType,touchId:p.identifier,touchCount:e.touches?.length,detail:e.detail,view:[innerWidth,innerHeight],toolbar:document.querySelector('.sk-master-toolbar')?.getBoundingClientRect().toJSON()};
     window.__skTrace('event:capture',data);
     queueMicrotask(()=>window.__skTrace('event:after',{event:type,prevented:e.defaultPrevented,target:data.target}));
    },{capture:true,passive:true});
   }
  });
  await page.goto(url);const menu=page.locator('#sk-master-tools'),dock=page.locator('#sk-current-tools'),buttons=dock.locator('button');
  await menu.waitFor();await page.waitForFunction(()=>document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('available slots'));
  const names=()=>buttons.evaluateAll(bs=>bs.map(b=>b.dataset.toolName));
  const highlight=()=>dock.locator('[data-last-used=true]').evaluateAll(bs=>bs.map(b=>b.dataset.toolName));
  const defaults=['Pencil','Ballpoint','Eraser','Primitives','Layers','Equipment','Transform','Text','Smart Connect'];
  await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===5);
  assert.deepEqual(await names(),defaults.slice(0,5));
  const checkBounds=async()=>{await page.evaluate(()=>document.fonts?.ready);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const overflow=await dock.evaluate(d=>{const r=d.getBoundingClientRect();const bad=[...d.querySelectorAll('button')].some(b=>{const t=b.getBoundingClientRect();return t.right>r.right+1||t.left<r.left-1});return bad?JSON.stringify({dock:[r.left,r.right,d.clientWidth,d.getAttribute('aria-label')],btns:[...d.querySelectorAll('button')].map(b=>{const t=b.getBoundingClientRect();return [Math.round(t.left),Math.round(t.right)]}),bar:[...document.querySelector('.sk-master-toolbar').children].map(e=>(e.id||e.className||e.tagName)+':'+Math.round(e.getBoundingClientRect().width))}):false});assert.equal(overflow,false,'dock overflow '+overflow)};
  await checkBounds();
  await page.setViewportSize({width:932,height:430});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===9);assert.deepEqual(await names(),defaults);await checkBounds();
  await dock.locator('[data-tool-name="Pencil"]').click();await page.waitForFunction(()=>document.querySelector('[data-tool-name="Pencil"]').dataset.lastUsed==='true');assert.deepEqual(await highlight(),['Pencil']);
  await dock.locator('[data-tool-name="Equipment"]').click();await page.waitForFunction(()=>document.querySelector('[data-tool-name="Equipment"]').dataset.lastUsed==='true');assert.deepEqual(await highlight(),['Equipment']);await page.getByRole('button',{name:'Close Equipment',exact:true}).click();
  await page.setViewportSize({width:430,height:932});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===5);assert.deepEqual(await highlight(),['Equipment']);assert((await names()).includes('Equipment'));
  await page.setViewportSize({width:932,height:430});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===9);assert.deepEqual(await names(),defaults);
  await dock.locator('[data-tool-name="Layers"]').dblclick();await page.getByRole('button',{name:'Add and select Highlighter',exact:true}).click();assert.equal((await names())[4],'Highlighter');assert.deepEqual(await highlight(),['Equipment']);
  await page.setViewportSize({width:1366,height:1024});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===9);await checkBounds();
  await menu.click();await page.getByRole('button',{name:'Add and select Pencil',exact:true}).click();assert.deepEqual(await highlight(),['Pencil']);
  const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sk-current-tools-v1')||'[]'));
  const expected=defaults.slice();expected[4]='Highlighter';assert.deepEqual(await stored(),expected);
  const rect=await page.locator('#pad').boundingBox();await page.mouse.move(rect.x+40,rect.y+80);await page.mouse.down();await page.mouse.move(rect.x+130,rect.y+120,{steps:8});await page.mouse.up();
  await page.waitForFunction(()=>strokes.length===1);await page.locator('.sk-dock-history button[aria-label="Undo"]').click();await page.waitForFunction(()=>strokes.length===0);await page.locator('.sk-dock-history button[aria-label="Redo"]').click();await page.waitForFunction(()=>strokes.length===1);
  // Touchscreen taps (not mouse clicks) exercise WebKit and Chromium event dispatch.
  const undo=page.locator('.sk-dock-history button[aria-label="Undo"]'),redo=page.locator('.sk-dock-history button[aria-label="Redo"]');
  const tap=async locator=>{const r=await locator.boundingBox();assert(r);await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2)};
  await tap(menu);await tap(undo);await page.waitForFunction(()=>strokes.length===0);assert.equal(await page.locator('#sk-master-menu').isVisible(),false);
  await tap(redo);await page.waitForFunction(()=>strokes.length===1);
  for(let i=0;i<8;i++){await page.touchscreen.tap(rect.x+50+i*12,rect.y+160);await page.waitForFunction(n=>strokes.length===n,i+2)}
  for(let i=9;i>0;i--){await tap(undo);await page.waitForFunction(n=>strokes.length===n,i-1)}
  for(let i=1;i<=9;i++){await tap(redo);await page.waitForFunction(n=>strokes.length===n,i)}
  await tap(menu);await tap(page.getByRole('button',{name:'Open Primitives tool window',exact:true}));await tap(page.getByRole('button',{name:'Rectangle',exact:true}));
  const objs=page.locator('#objects g[data-o]:not(.sk-handle)');await objs.first().waitFor();
  await tap(undo);await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
  await tap(redo);await objs.first().waitFor();
  await tap(menu);await tap(page.getByRole('button',{name:'Open Equipment tool window',exact:true}));await tap(page.getByRole('button',{name:'Close Equipment',exact:true}));
  await tap(undo);await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
  await tap(redo);await objs.first().waitFor();
  assert.equal(await page.evaluate(()=>strokes.length),9);
  await page.setViewportSize({width:430,height:932});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===5);
  await tap(undo);await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);await tap(redo);await objs.first().waitFor();
  await page.setViewportSize({width:1366,height:1024});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===9);
  // A Pencil tap must switch tools immediately, even when followed by a history command.
  await tap(dock.locator('[data-tool-name="Pencil"]'));
  assert.equal(await page.evaluate(()=>drawTool),'pencil');
  assert.deepEqual(await highlight(),['Pencil']);
  await tap(undo);await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
  assert.equal(await redo.getAttribute('data-available'),'true');
  await tap(redo);await objs.first().waitFor();
  assert.equal(await redo.getAttribute('data-available'),'false');
  assert.equal(await page.evaluate(()=>drawTool),'pencil');
  // Reproduce the reported symptom by deliberately dispatching a canvas-targeted
  // pointer at toolbar coordinates. It must execute history without adding ink.
  const wrongTargetTap=async locator=>{const r=await locator.boundingBox();await page.evaluate(({x,y})=>{const pad=document.querySelector('#pad');for(const type of ['pointerdown','pointerup'])pad.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'touch',button:0,clientX:x,clientY:y}))},{x:r.x+r.width/2,y:r.y+r.height/2})};
  await wrongTargetTap(undo);await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);assert.equal(await page.evaluate(()=>strokes.length),9);
  await wrongTargetTap(redo);await objs.first().waitFor();assert.equal(await page.evaluate(()=>strokes.length),9);
  const hit=await undo.boundingBox();assert.equal(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('[data-history-command="undo"]'),{x:hit.x+hit.width/2,y:hit.y+hit.height/2}),true);
  // Test toolbar and drawing region separation in phone portrait, including a lower-half tap.
  await page.setViewportSize({width:430,height:932});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===5);
  const bounds=await undo.boundingBox();const boundary=await page.locator('#sk-input-boundary').boundingBox(),canvas=await page.locator('#pad').boundingBox();assert(boundary.y>=bounds.y+bounds.height-1);assert(canvas.y>=boundary.y+boundary.height-1);
  await page.touchscreen.tap(bounds.x+bounds.width/2,bounds.y+bounds.height-5);await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);assert.equal(await page.evaluate(()=>strokes.length),9);
  await tap(redo);await objs.first().waitFor();assert.equal(await page.evaluate(()=>strokes.length),9);
  await page.touchscreen.tap(bounds.x+bounds.width/2,boundary.y+boundary.height/2);assert.equal(await page.evaluate(()=>strokes.length),9);assert.equal(await objs.count(),1,'separator must not trigger Undo');
  await page.setViewportSize({width:1366,height:1024});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===9);
  // Simulate standalone iOS reporting a zero safe-area inset after rotation, with the 59 px status-bar inset measured at startup. Repeat the reported sequence.
  await page.evaluate(()=>{document.documentElement.classList.add('sk-ios-standalone');document.documentElement.style.setProperty('--sk-portrait-inset','59px')});
  for(let cycle=0;cycle<4;cycle++){
    await page.setViewportSize({width:430,height:932});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===5);
    await page.waitForFunction(()=>document.querySelector('.sk-master-toolbar').getBoundingClientRect().top===59);
    const r=await undo.boundingBox();assert(r.y>=59&&r.y<64+10,'toolbar sits under the real status-bar inset, without a second band');assert.equal(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('[data-history-command="undo"]'),{x:r.x+r.width/2,y:r.y+r.height/2}),true);
    assert.equal(await page.evaluate(()=>{const edge=document.querySelector('#sk-status-edge'),r=edge.getBoundingClientRect(),toolbar=document.querySelector('.sk-master-toolbar').getBoundingClientRect(),style=getComputedStyle(edge);return r.top===0&&r.left===0&&Math.abs(r.width-innerWidth)<=1&&Math.abs(r.bottom-toolbar.top)<=1&&style.position==='fixed'&&style.pointerEvents==='none'&&style.backgroundColor==='rgb(24, 53, 99)'&&style.display!=='none'}),true,'opaque status edge stays above toolbar without intercepting input');
    await page.evaluate(cycle=>window.__skTrace('standalone:before-undo',{cycle}),cycle);
    await tap(undo);await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
    await page.evaluate(()=>window.__skTrace('standalone:before-redo'));
    await tap(redo);
    try{await objs.first().waitFor({timeout:5000})}catch(e){console.error('INPUT TRACE '+JSON.stringify(await page.evaluate(()=>window.__skTraceBuffer)));console.error('rotation redo failure',engine.name(),cycle,await page.evaluate(()=>({touches:document.querySelector('.sk-master-toolbar').getBoundingClientRect().toJSON(),undo:document.querySelector('[data-history-command="undo"]').title,redo:document.querySelector('[data-history-command="redo"]').title,strokes:strokes.length,objects:document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length})));throw e}
    console.log('ROTATION TRACE '+engine.name()+' '+cycle+' '+JSON.stringify(await page.evaluate(()=>window.__skTraceBuffer.slice(-35))));
    await page.setViewportSize({width:932,height:430});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===9);
    assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.body).paddingTop)),0);
    assert.equal(await page.locator('#sk-status-edge').isVisible(),false,'portrait status edge must not cover landscape controls');
    assert.equal(await page.evaluate(()=>strokes.length),9);
  }
  await page.setViewportSize({width:1366,height:1024});await page.waitForFunction(()=>document.querySelectorAll('#sk-current-tools button').length===9);
  // Refresh the current build for real, retaining drawing, object Redo, dock and preferences.
  await tap(undo);await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
  assert.equal(await redo.getAttribute('data-available'),'true');
  const beforeRefresh=await page.evaluate(()=>{window.__skBeforeRefresh=true;return JSON.stringify(strokes)});
  await menu.click();
  await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()&&f.url().includes('sk-recover='),timeout:45000}),page.locator('#sk-refresh').click()]);
  await page.waitForFunction(()=>!window.__skBeforeRefresh&&!new URL(location.href).searchParams.has('sk-recover')&&document.querySelector('#sk-refresh')&&!document.querySelector('#sk-refresh').disabled&&strokes.length===9,{},{timeout:45000});
  assert.equal(await page.evaluate(()=>JSON.stringify(strokes)),beforeRefresh);
  assert.equal(await objs.count(),0);assert.equal(await redo.getAttribute('data-available'),'true');
  (await (async()=>{for(let i=0;i<50&&!dialogs.some(d=>d.includes('SketchPad refreshed')&&d.includes('Your drawing was restored'));i++)await new Promise(r=>setTimeout(r,100))})(),assert(dialogs.some(d=>d.includes('SketchPad refreshed')&&d.includes('Your drawing was restored'))));
  await tap(redo);await objs.first().waitFor();assert.equal(await page.evaluate(()=>JSON.stringify(strokes)),beforeRefresh);
  assert.deepEqual(await stored(),expected);assert.deepEqual(await highlight(),['Pencil']);
  await page.reload();await page.waitForFunction(n=>document.querySelector('#sk-master-tools')?.getAttribute('aria-label')==='Tools, build '+n,build);assert.deepEqual(await stored(),expected);assert.deepEqual(await highlight(),['Pencil']);
  assert.deepEqual(errors,[]);console.log(engine.name()+': PASS portrait/landscape/tablet sizing, persistence, drawing, Undo/Redo, Refresh, reload');
 }finally{await browser.close()}
}
server.listen(0,'127.0.0.1',async()=>{try{const url='http://127.0.0.1:'+server.address().port+'/';for(const engine of [chromium,webkit])await run(engine,url)}catch(e){console.error(e);process.exitCode=1}finally{server.close()}});
