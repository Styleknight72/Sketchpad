// Build 106 status bar: the navy strip under the paper reports the tool in hand and the selection.
// Checks the words shown, that the bar sits under the paper without covering it, and that it never takes a touch.
// Run from repository root: node tests/status-bar-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const name=files[new URL(req.url,'http://localhost').pathname];if(!name){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,name)))});
async function run(engine,name,url){const browser=await engine.launch();try{
 const context=await browser.newContext({viewport:{width:430,height:932},hasTouch:true}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept().catch(()=>{}));
 await page.goto(url);await page.waitForFunction(()=>window.skStatusBar&&window.skPaint&&document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('available slots'));
 const text=async()=>{await page.waitForTimeout(60);return page.evaluate(()=>window.skStatusBar.text())},zoom=async()=>{await page.waitForTimeout(60);return page.evaluate(()=>window.skStatusBar.zoom())};
 const pick=async n=>{await page.locator('#sk-master-tools').click();await page.locator('.sk-master-menu button').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
 const bar=page.locator('#sk-statusbar'),st=await page.locator('#stage').boundingBox();
 const layout=()=>page.evaluate(()=>{const r=e=>e.getBoundingClientRect(),s=r(document.getElementById('stage')),b=r(document.getElementById('sk-statusbar')),t=r(document.querySelector('.sk-master-toolbar'));return {stageTop:s.top,stageBottom:s.bottom,stageLeft:s.left,stageRight:s.right,barTop:b.top,barBottom:b.bottom,barH:b.height,barLeft:b.left,barRight:b.right,toolbarBottom:t.bottom,vw:innerWidth,vh:innerHeight,bg:getComputedStyle(document.getElementById('sk-statusbar')).backgroundColor,pageBg:getComputedStyle(document.documentElement).backgroundColor,pe:getComputedStyle(document.getElementById('sk-statusbar')).pointerEvents}});

 // ---- Where it sits ----
 let L=await layout();assert.equal(await bar.isVisible(),true,'the status bar is on screen');
 assert(Math.abs(L.barBottom-L.vh)<=.5,'it reaches the bottom of the screen: '+L.barBottom+' of '+L.vh);assert(Math.abs(L.barTop-L.stageBottom)<=.5,'it starts where the paper ends (no overlap, no gap)');
 assert(L.barH>=24&&L.barH<=30,'it is slim: '+L.barH+' px');assert.equal(L.barLeft,0);assert.equal(L.barRight,L.vw,'full width');
 assert.equal(L.bg,L.pageBg,'same navy as the strip below the page on an iPhone, so the two read as one');assert.equal(L.pe,'none','it never takes a touch');
 assert(L.stageBottom-L.stageTop>780,'the paper keeps nearly all of the height: '+(L.stageBottom-L.stageTop)+' px');

 // ---- What it says while drawing ----
 assert.equal(await text(),'Pencil · Size 4','pencil and its size');assert.equal(await zoom(),'100%');
 assert.equal(await page.evaluate(()=>{const d=document.querySelector('#sk-statusbar .dot');return !d.hidden&&getComputedStyle(d).backgroundColor}),'rgb(34, 34, 34)','a dot in the pencil\'s colour');
 await page.evaluate(()=>window.skUseColor('#e0402e'));await page.waitForTimeout(60);assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#sk-statusbar .dot')).backgroundColor),'rgb(224, 64, 46)','the dot follows a colour change');
 await page.evaluate(()=>{const s=document.getElementById('size');s.value=9;s.dispatchEvent(new Event('input',{bubbles:true}))});assert.equal(await text(),'Pencil · Size 9','follows the size slider');
 await pick('Round brush');assert.equal(await text(),'Round brush · Size 14 · Opacity 100% · Dry 25%','a brush shows its own size, opacity and dryness');
 await page.evaluate(()=>{window.skPaint.opacity(60);window.skPaint.dry(0)});assert.equal(await text(),'Round brush · Size 14 · Opacity 60% · Smooth','follows the brush settings');
 await pick('Flat brush');assert.equal(await text(),'Flat brush · Size 12 · Opacity 100% · Dry 35%');
 await pick('Eraser');assert.equal(await text(),'Eraser · Size 9','the eraser: no colour');await page.waitForTimeout(60);assert.equal(await page.locator('#sk-statusbar .dot').isHidden(),true,'and no colour dot');
 await pick('Fill');assert.equal(await text(),'Fill');assert.equal(await page.locator('#sk-statusbar .dot').isVisible(),true);
 await pick('Calligraphy pen');await page.evaluate(()=>window.skStayInside(true));assert.equal(await text(),'Calligraphy pen · Size 9 · Inside the lines','Stay inside the lines is shown when on');await page.evaluate(()=>window.skStayInside(false));
 await pick('Line');assert.equal(await text(),'Line · Thickness 9');

 // ---- What it says in Select / Move ----
 const drag=async(x1,y1,x2,y2)=>{await page.mouse.move(x1,y1);await page.mouse.down();await page.mouse.move((x1+x2)/2,(y1+y2)/2,{steps:4});await page.mouse.move(x2,y2,{steps:4});await page.mouse.up()};
 await drag(st.x+80,st.y+600,st.x+320,st.y+600);await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===1);
 await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Transform tool window',exact:true}).click();
 await page.evaluate(()=>document.querySelector('.skpanel[aria-label="Transform"] .sk-select-move').click());assert.equal(await text(),'Select / Move · Nothing selected');
 await page.locator('.skpanel[aria-label="Transform"] .sk-palette-title button[aria-label^="Close"]').click();
 const g=await page.locator('#objects g[data-o]:not(.sk-handle)').first().boundingBox();await page.touchscreen.tap(g.x+g.width/2,g.y+g.height/2);
 const want=await page.evaluate(()=>{const o=window.skSelection().item;return 'Select / Move · Line · Length '+Math.round(o.w*.92)});assert(Math.abs(+want.split(' ').pop()-240)<=6,'the line drawn is about 240 long: '+want);assert.equal(await text(),want,'a selected line: its length');
 // a selected shape shows its size and turn, and Locked when locked
 await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
 await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Primitives tool window',exact:true}).click();await page.locator('.skpanel:not([hidden]) button').filter({hasText:/^\s*Rectangle\s*$/}).first().click();
 await page.waitForFunction(()=>window.skSelection().item);assert.equal(await text(),'Select / Move · Rectangle · 140 × 100','a new rectangle: name and size');
 await page.evaluate(()=>{const r=document.getElementById('oa');r.value='30';r.dispatchEvent(new Event('input',{bubbles:true}))});assert.equal(await text(),'Select / Move · Rectangle · 140 × 100 · 30°','its turn');
 await page.evaluate(()=>document.getElementById('lock').click());assert.equal(await text(),'Select / Move · Rectangle · 140 × 100 · 30° · Locked','and Locked');
 for(const b of await page.locator('.skpanel:not([hidden]) .sk-palette-title button[aria-label^="Close"]').all())await b.click();

 // ---- Zoom ----
 await page.evaluate(()=>window.skSetZoom(2.5,-100,-100));assert.equal(await zoom(),'250%','zoom');await page.evaluate(()=>window.skSetZoom(1,0,0));assert.equal(await zoom(),'100%');

 // ---- It never gets in the way: a touch on it does nothing, and drawing right down to the paper's edge still works ----
 await page.evaluate(()=>document.getElementById('pen').click());const n0=await page.evaluate(()=>strokes.length);L=await layout();
 await drag(st.x+60,L.stageBottom-4,st.x+360,L.stageBottom-4);assert.equal(await page.evaluate(()=>strokes.length),n0+1,'a stroke along the bottom edge of the paper');
 await page.touchscreen.tap(200,L.barTop+L.barH/2);assert.equal(await page.evaluate(()=>strokes.length),n0+1,'a tap on the status bar draws nothing');

 // ---- Other screens ----
 for(const [w,h] of [[375,812],[390,844],[932,430],[1366,1024]]){await page.setViewportSize({width:w,height:h});await page.waitForTimeout(300);L=await layout();
  assert(Math.abs(L.barBottom-h)<=.5&&L.barTop>=L.stageBottom-.5,'bar at the bottom, under the paper, at '+w+'x'+h);
  assert.equal(await page.evaluate(()=>{const e=document.querySelector('#sk-statusbar .txt');return e.scrollWidth<=e.clientWidth+1||getComputedStyle(e).textOverflow==='ellipsis'}),true,'text fits or ends with … at '+w)}
 await page.setViewportSize({width:375,height:812});await pick('Round brush');await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>{const z=document.querySelector('#sk-statusbar .zoom').getBoundingClientRect();return z.right<=375&&z.width>20}),true,'the zoom stays visible on a small phone with a long brush line');
 assert.deepEqual(errors,[],'no script errors: '+errors.join(' | '));
 console.log(name+': PASS status bar (position, tool/size/colour/brush settings, eraser, fill, inside-the-lines, selection name/size/turn/locked, zoom, never takes a touch, 5 screen sizes)');
 }finally{await browser.close()}}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 try{for(const [name,engine] of [['chromium',chromium],['webkit',webkit]])if(!process.env.ENGINE||process.env.ENGINE===name)await run(engine,name,url)}finally{server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
