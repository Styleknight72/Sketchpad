// Build 68 stability checks: photos and long drawings must stay responsive, and nothing may be lost.
// Run from repository root: npm install --no-save --no-package-lock playwright
// npx playwright install chromium webkit
// node tests/performance-stability-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const name=files[new URL(req.url,'http://localhost').pathname];if(!name){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,name)))});

// A camera-sized photo with noise, so its PNG is as large as a real one (about 11 MB of text once stored).
async function cameraPhoto(page){
 const b64=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=4032;c.height=3024;const g=c.getContext('2d'),img=g.createImageData(c.width,c.height),d=img.data;let s=7;for(let i=0;i<d.length;i+=4){s=(s*1103515245+12345)&0x7fffffff;const n=(s>>16)%60;d[i]=200+n/3;d[i+1]=110+n;d[i+2]=30+n/2;d[i+3]=255}g.putImageData(img,0,0);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));const a=new Uint8Array(await blob.arrayBuffer());let t='';for(let i=0;i<a.length;i+=32768)t+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(t)});
 return {name:'camera.jpg',mimeType:'image/jpeg',buffer:Buffer.from(b64,'base64')};
}
const objectCount=page=>page.evaluate(()=>document.querySelectorAll('#objects image').length);
const svgSize=page=>page.evaluate(()=>document.querySelector('#objects').innerHTML.length);
const history=(page,command)=>page.evaluate(c=>document.querySelector('[data-history-command="'+c+'"]').click(),command);
// Compare the canvas with a from-scratch repaint of every stroke (the pre-cache way of drawing).
const inkMatchesFullRepaint=page=>page.evaluate(()=>{const c=document.getElementById('pad'),ref=document.createElement('canvas');ref.width=c.width;ref.height=c.height;const g=ref.getContext('2d');g.setTransform(c.getContext('2d').getTransform());for(const s of strokes)paint(s,g);const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data,b=g.getImageData(0,0,c.width,c.height).data;let diff=0;for(let i=0;i<a.length;i++)if(Math.abs(a[i]-b[i])>2)diff++;return diff});

async function run(engine,name,url){
 const browser=await engine.launch({headless:true});const report=[];const ok=m=>{report.push(m)};
 try{
  const context=await browser.newContext({viewport:{width:430,height:932},hasTouch:true,deviceScaleFactor:3,acceptDownloads:true});
  // Record how many screen updates happened with the full toolbar present before any alert appears.
  await context.addInitScript(()=>{let frames=0;const tick=()=>{if(document.getElementById('sk-master-tools'))frames++;requestAnimationFrame(tick)};requestAnimationFrame(tick);const original=window.alert.bind(window);const t0=performance.now();window.alert=m=>{window.__alertFrames=frames;window.__alertWait=performance.now()-t0;window.__alertToolbar=!!document.getElementById('sk-master-tools');return original(m)}});
  const page=await context.newPage();const errors=[],dialogs=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());await d.accept(d.type()==='prompt'?'Stability check':undefined)});
  await page.goto(url);await page.locator('#sk-master-tools').waitFor();
  const photo=await cameraPhoto(page);

  // 0. Tool windows: × and − work from the touch itself, even when iPhone loses the click that should follow it.
  const tapAt=async loc=>{await loc.scrollIntoViewIfNeeded().catch(()=>{});const b=await loc.boundingBox();await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);await page.waitForTimeout(250)};
  const openDrawing=async()=>{await tapAt(page.locator('#sk-master-tools'));await tapAt(page.locator('[aria-label="Open Drawing tool window"]'));assert.equal(await drawingOpen(),true,'Drawing window opened')};
  const drawingOpen=()=>page.evaluate(()=>!document.querySelector('[aria-label="Close Drawing"]').closest('.skpanel').hidden);
  const minimized=()=>page.evaluate(()=>document.querySelector('[aria-label="Close Drawing"]').closest('.skpanel').classList.contains('sk-minimized'));
  await openDrawing();
  assert.ok(await page.evaluate(()=>{const p=document.querySelector('[aria-label="Close Drawing"]').closest('.skpanel').getBoundingClientRect();return p.top>=document.getElementById('stage').getBoundingClientRect().top}),'window sits below the toolbar separator');
  await page.evaluate(()=>{window.__dropTouchClicks=true;document.addEventListener('click',e=>{if(window.__dropTouchClicks&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation()}},true)});
  await tapAt(page.getByRole('button',{name:'Minimize Drawing'}));assert.equal(await minimized(),true,'− minimizes with no click');
  await tapAt(page.getByRole('button',{name:'Restore Drawing'}));assert.equal(await minimized(),false,'□ restores with no click');
  await tapAt(page.getByRole('button',{name:'Close Drawing'}));assert.equal(await drawingOpen(),false,'× closes with no click');
  await page.evaluate(()=>{window.__dropTouchClicks=false});
  await openDrawing();await tapAt(page.getByRole('button',{name:'Minimize Drawing'}));assert.equal(await minimized(),true,'one tap minimizes once, not twice');
  await tapAt(page.getByRole('button',{name:'Restore Drawing'}));await tapAt(page.getByRole('button',{name:'Close Drawing'}));assert.equal(await drawingOpen(),false,'× closes with a normal tap');
  await openDrawing();await page.getByRole('button',{name:'Close Drawing'}).click();assert.equal(await drawingOpen(),false,'× closes with a mouse click');
  // A deliberate click right after a touch on × must not be mistaken for that touch's own click.
  await openDrawing();await tapAt(page.getByRole('button',{name:'Close Drawing'}));await page.evaluate(()=>{document.querySelector('[aria-label="Close Drawing"]').closest('.skpanel').hidden=false});
  await page.getByRole('button',{name:'Close Drawing'}).click({delay:0});assert.equal(await drawingOpen(),false,'a mouse click straight after a touch still closes');
  ok('tool window × and − work by touch (also when the click is lost) and by mouse');

  // Edge to edge: the drawing area reaches both sides; at the bottom it meets the status bar (Build 106), which reaches the screen's bottom edge.
  // On a landscape phone the paper sits 19 px from the sides with the status bar under it; toolbar buttons stay outside the safe-area insets.
  const layout=()=>page.evaluate(()=>{const st=document.getElementById('stage').getBoundingClientRect(),btns=[...document.querySelectorAll('.sk-master-toolbar button, .sk-master-toolbar .sk-brand')].filter(x=>x.getBoundingClientRect().width>0).map(x=>x.getBoundingClientRect());const sb=document.getElementById('sk-statusbar').getBoundingClientRect();return {st:[st.left,st.right,st.bottom].map(Math.round),sb:[sb.top,sb.bottom].map(Math.round),vw:innerWidth,vh:innerHeight,minX:Math.min(...btns.map(x=>x.left)),maxX:Math.max(...btns.map(x=>x.right))}});
  let L=await layout();assert.deepEqual(L.st,[0,L.vw,L.sb[0]],'portrait drawing area reaches both sides and meets the status bar');assert.equal(L.sb[1],L.vh,'the status bar reaches the bottom edge');
  await page.setViewportSize({width:932,height:430});await page.evaluate(()=>{const r=document.documentElement.style;r.setProperty('--sk-sa-l','59px');r.setProperty('--sk-sa-r','59px')});await page.waitForTimeout(400);
  L=await layout();assert.deepEqual(L.st.slice(0,2),[19,L.vw-19],'landscape drawing area 19 px from the sides');assert.ok(L.sb[0]-L.st[2]>=4&&L.sb[0]-L.st[2]<=8&&L.sb[1]===L.vh,'landscape: a small gap, then the status bar to the bottom edge '+JSON.stringify(L));assert.ok(L.minX>=59+7&&L.maxX<=L.vw-59-7,'toolbar buttons clear of the safe-area insets '+JSON.stringify(L));
  await page.evaluate(()=>{const r=document.documentElement.style;r.removeProperty('--sk-sa-l');r.removeProperty('--sk-sa-r')});await page.setViewportSize({width:430,height:932});await page.waitForTimeout(400);
  ok('edge to edge: portrait paper meets the status bar at the bottom, landscape 19 px side gaps, buttons clear of the camera');

  // PVC reducer coupling: listed in Equipment, added upright (taller than wide), and a saved project containing it opens again.
  assert.equal(await page.evaluate(()=>{const n=document.querySelectorAll('.sk-equipment-list button');return n[n.length-1].textContent.trim()}),'PVC reducer coupling');
  await page.evaluate(()=>{const k=document.getElementById('kind');k.value='15';document.getElementById('add').click()});
  const red=await page.locator('#objects g[data-o]:not(.sk-handle)').last().boundingBox();assert.ok(red&&red.height>red.width,'reducer stands upright '+JSON.stringify(red));
  if(name==='chromium'){
   const [dl]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Save Project').click())]);
   const saved=fs.readFileSync(await dl.path(),'utf8');assert.ok(JSON.parse(saved).items.some(o=>o.kind===18),'reducer saved in the project');
   await page.setInputFiles("input[accept='.sketchpad,.json,application/json']",{name:'reducer.sketchpad',mimeType:'application/json',buffer:Buffer.from(saved)});
   await page.waitForTimeout(600);assert.ok(!dialogs.some(m=>/Unsupported|could not|failed/i.test(m)),'project with reducer opens: '+JSON.stringify(dialogs.slice(-2)));
  }
  // Opening Transform with a pen active switches to Select / Move: a tap on the reducer selects it and draws nothing.
  {const g=page.locator('#objects g[data-o]:not(.sk-handle)').last(),r0=await g.boundingBox();await page.mouse.move(r0.x+r0.width/2,r0.y+r0.height*.3);await page.mouse.down();await page.mouse.move(r0.x+r0.width/2-80,r0.y+r0.height*.3+300,{steps:6});await page.mouse.up();
   await tapAt(page.locator('#sk-current-tools [data-tool-name="Pencil"]'));
   await tapAt(page.locator('#sk-master-tools'));await tapAt(page.locator('[aria-label="Open Transform tool window"]'));
   const n0=await page.evaluate(()=>strokes.length),r=await g.boundingBox();await page.touchscreen.tap(r.x+r.width/2,r.y+r.height*.3);await page.waitForTimeout(300);
   assert.equal(await page.evaluate(()=>strokes.length),n0,'tap on the reducer with Transform open draws nothing');
   assert.equal(await page.evaluate(()=>document.getElementById('ow').value+'x'+document.getElementById('oh').value),'70x100','tap selects the reducer');
   await page.evaluate(()=>{const e=document.getElementById('oa');e.value='30';e.dispatchEvent(new Event('input',{bubbles:true}))});const r2=await g.boundingBox();assert.ok(r2.width>r.width+10,'Rotate turns the reducer');
   await page.evaluate(()=>document.querySelector('[aria-label="Close Transform"]').click());}
  // Layers list shows a picture of every object; tapping the bottom row selects that object even when it is covered.
  await page.evaluate(()=>{const k=document.getElementById('kind');k.value='4';document.getElementById('add').click()});
  await tapAt(page.locator('#sk-master-tools'));await tapAt(page.locator('[aria-label="Open Layers tool window"]'));
  assert.ok(await page.evaluate(()=>{const rows=[...document.querySelectorAll('.sk-layer-entry')];return rows.length>=2&&rows.every(r=>r.querySelector('.sk-layer-thumb svg'))}),'every layer row has a picture');
  await page.evaluate(()=>{const rows=document.querySelectorAll('.sk-layer-entry');rows[rows.length-1].click()});
  assert.equal(await page.evaluate(()=>document.getElementById('ow').value+'x'+document.getElementById('oh').value),'70x100','bottom row selects the reducer under the pipe');
  await page.evaluate(()=>document.querySelector('[aria-label="Close Layers"]').click());
  // Windows-style selection box: eight squares; a corner keeps the shape and the opposite corner fixed, an edge stretches one side.
  {await page.evaluate(()=>{const k=document.getElementById('kind');k.value='15';document.getElementById('add').click()});
   assert.equal(await page.locator('.sk-handle').count(),8,'eight selection squares');
   const c=async s=>{const r=await page.locator('.sk-handle[data-handle="'+s+'"] rect').boundingBox();return [r.x+r.width/2,r.y+r.height/2]};
   const drag=async(p,dx,dy)=>{await page.mouse.move(p[0],p[1]);await page.mouse.down();await page.mouse.move(p[0]+dx,p[1]+dy,{steps:8});await page.mouse.up();await page.waitForTimeout(150)};
   const sz=()=>page.evaluate(()=>[+document.getElementById('ow').value,+document.getElementById('oh').value]);
   const tl=await c('-1,-1');await drag(await c('1,1'),35,50);const tl2=await c('-1,-1');
   const _s=await sz();assert.deepEqual(_s,[105,150],'corner scales keeping the shape');assert.ok(Math.hypot(tl2[0]-tl[0],tl2[1]-tl[1])<0.6,'opposite corner stays put');
   await drag(await c('1,0'),40,0);assert.deepEqual(await sz(),[145,150],'edge stretches width only');}
  await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
  ok('PVC reducer coupling: in the Equipment list, added upright'+(name==='chromium'?', saved project with it reopens':''));

  // Tools menu moves: drag its title bar, it follows, stays on screen, and reopens where it was left.
  {await tapAt(page.locator('#sk-master-tools'));const h=page.locator('.sk-master-heading');const pop=page.locator('.sk-master-menu');
   const r0=await pop.boundingBox(),hb=await h.boundingBox();const x=hb.x+40,y=hb.y+hb.height/2;
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-120,y+90,{steps:6});await page.mouse.up();
   const r1=await pop.boundingBox();assert.ok(Math.abs((r1.x-r0.x)-(-Math.min(120,r0.x-8)))<3&&Math.abs((r1.y-r0.y)-90)<3,'Tools menu follows the drag '+JSON.stringify([r0,r1]));
   assert.equal(await pop.isVisible(),true,'menu still open after drag');
   await page.locator('.sk-master-close').click();await tapAt(page.locator('#sk-master-tools'));const r2=await pop.boundingBox();
   assert.ok(Math.abs(r2.x-r1.x)<2&&Math.abs(r2.y-r1.y)<2,'reopens where it was left');
   await page.mouse.move(r2.x+40,r2.y+15);await page.mouse.down();await page.mouse.move(5000,5000,{steps:4});await page.mouse.up();
   const vp=page.viewportSize(),r3=await pop.boundingBox();assert.ok(r3.x>=7&&r3.x+r3.width<=vp.width-7&&r3.y+120<=vp.height,'kept on screen');
   await page.locator('.sk-master-heading span').dblclick();const r4=await pop.boundingBox();assert.ok(Math.abs(r4.x-r0.x)<2&&Math.abs(r4.y-r0.y)<2,'double-tap title puts it back');assert.equal(await page.evaluate(()=>localStorage.getItem('sk-tools-menu-pos-v1')),null);
   await page.locator('.sk-master-close').click();
   ok('Tools menu: drag title bar to move it, stays on screen, reopens in place');}

  // Pinch zoom (real touch input in Chromium): two fingers zoom and pan without drawing; one finger draws at the right spot; reset badge.
  if(name==='chromium'){const cdp=await context.newCDPSession(page);const pause=ms=>new Promise(r=>setTimeout(r,ms));
   const T=async(type,pts)=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map((p,i)=>({x:p[0],y:p[1],id:p[2]??i}))});await pause(16)};
   const st=await page.locator('#stage').boundingBox(),cx=st.x+st.width/2,cy=st.y+st.height/2,n0=await page.evaluate(()=>strokes.length);
   await T('touchStart',[[cx-30,cy,0]]);await T('touchStart',[[cx-30,cy,0],[cx+30,cy,1]]);for(let i=1;i<=10;i++)await T('touchMove',[[cx-30-6*i,cy,0],[cx+30+6*i,cy,1]]);await T('touchEnd',[[cx+90,cy,1]]);await T('touchEnd',[]);await pause(350);
   const v=await page.evaluate(()=>({...skView}));assert.ok(Math.abs(v.z-3)<.05,'pinch zooms to 300% '+JSON.stringify(v));
   assert.equal(await page.evaluate(()=>strokes.length),n0,'pinching leaves no ink behind');
   assert.equal(await page.locator('#sk-zoom-reset').isVisible(),true,'zoom badge shows');
   await page.locator('#sk-current-tools [data-tool-name="Pencil"]').tap();await pause(150);const n1=await page.evaluate(()=>strokes.length);
   await T('touchStart',[[cx,cy]]);await T('touchMove',[[cx+3,cy]]);await T('touchEnd',[]);
   assert.equal(await page.evaluate(()=>strokes.length),n1+1,'one finger draws while zoomed');const p=await page.evaluate(()=>strokes.at(-1).points[0]);assert.ok(Math.abs(p[0]-.5)<.01&&Math.abs(p[1]-.5)<.01,'drawing lands where the finger is while zoomed '+p);
   assert.ok(await page.evaluate(()=>pad.width>pad.clientWidth*3),'ink is sharper while zoomed');
   await page.locator('#sk-zoom-reset').tap();await pause(300);assert.deepEqual(await page.evaluate(()=>({...skView})),{z:1,x:0,y:0},'reset to 100%');
   await page.evaluate(()=>{strokes.length=0;render()});
   ok('Pinch zoom: two fingers zoom/pan with no stray ink, drawing lands right when zoomed, sharper ink, reset')}

  // Quick action bar: shows above a selected item; Flip, Copy, Lock (disables Delete/Flip/Front), Delete, and Undo brings it back; hidden while drawing.
  {const qa=page.locator('#sk-quick-actions');assert.equal(await qa.isHidden(),true,'no bar with nothing selected');
   await tapAt(page.locator('#sk-master-tools'));await tapAt(page.locator('[aria-label="Open Stickers tool window"]'));
   await page.evaluate(()=>[...document.querySelectorAll('.skpanel:not([hidden]) button')].find(b=>b.textContent.trim()==='Star').click());
   const it=()=>page.locator('#objects g[data-o]:not(.sk-handle)');const n0=await it().count();
   await page.waitForFunction(()=>{const q=document.getElementById('sk-quick-actions'),g=[...document.querySelectorAll('#objects g[data-o]:not(.sk-handle)')].pop();if(!q||q.hidden||!g)return false;return q.getBoundingClientRect().bottom<=g.getBoundingClientRect().top+0.5},null,{timeout:3000}).catch(()=>{});
   const ib=await it().last().boundingBox(),qb=await qa.boundingBox();assert.ok(qb&&qb.y+qb.height<=ib.y+0.5,'bar sits above the item '+JSON.stringify([ib,qb]));
   await qa.locator('[data-act=flip]').click();assert.ok((await it().last().getAttribute('transform')).includes('scale(-1 1)'),'Flip mirrors it');
   await qa.locator('[data-act=copy]').click();assert.equal(await it().count(),n0+1,'Copy adds one');
   await qa.locator('[data-act=lock]').click();assert.ok(await page.evaluate(()=>['delete','flip','front'].every(k=>document.querySelector('#sk-quick-actions [data-act='+k+']').disabled)),'Lock disables Delete, Flip, Front');
   await qa.locator('[data-act=lock]').click();await qa.locator('[data-act=delete]').click();assert.equal(await it().count(),n0,'Delete removes it');
   await page.locator('#sk-current-tools [data-tool-name="Pencil"]').click();assert.equal(await qa.isHidden(),true,'hidden while drawing');
   await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
   ok('Quick action bar: above the item, Flip, Copy, Lock, Delete, hidden while drawing')}

  // Install guide: never shows to automation/installed app by default; forced view shows the card, Not now hides it and remembers.
  {const p2=await context.newPage();await p2.goto(url);await p2.waitForTimeout(2200);assert.equal(await p2.locator('#sk-install').count(),0,'no install card unless needed');
   await p2.goto(url+(url.includes('?')?'&':'?')+'sk-install=show');await p2.locator('#sk-install').waitFor({timeout:3000});
   assert.ok((await p2.locator('#sk-install h2').textContent()).includes('Get SketchPad as an app'),'install card shows');
   await p2.locator('#sk-install .sk-in-later').click();assert.equal(await p2.locator('#sk-install').count(),0,'Not now hides it');
   assert.ok(await p2.evaluate(()=>!!localStorage.getItem('sk-install-dismissed-v1')),'remembers Not now');await p2.evaluate(()=>localStorage.removeItem('sk-install-dismissed-v1'));await p2.close();
   ok('Install guide: hidden when not needed, shows with steps, Not now remembered')}

  // Line and Arrow tools: drag draws a straight item (no ink), snaps to 45°, a tap adds nothing, pinch still zooms, Pencil goes back to ink.
  {const pick=async n=>{await tapAt(page.locator('#sk-master-tools'));await page.locator('.sk-master-menu button,.sk-master-menu [role=menuitem]').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
   const objs=()=>page.evaluate(()=>[...document.querySelectorAll('#objects g[data-o]:not(.sk-handle)')].map(g=>g.getAttribute('transform')));
   const st=await page.locator('#stage').boundingBox(),n0=await page.evaluate(()=>strokes.length),o0=(await objs()).length;
   await pick('Arrow');await page.mouse.move(st.x+60,st.y+200);await page.mouse.down();await page.mouse.move(st.x+330,st.y+206,{steps:10});await page.mouse.up();
   let o=await objs();assert.equal(o.length,o0+1,'Arrow adds one item');assert.ok(/rotate\(0\)/.test(o.at(-1)),'near-flat arrow snaps level '+o.at(-1));
   assert.equal(await page.evaluate(()=>strokes.length),n0,'no ink from the Arrow tool');
   await pick('Line');await page.mouse.move(st.x+80,st.y+300);await page.mouse.down();await page.mouse.move(st.x+180,st.y+395,{steps:8});await page.mouse.up();
   o=await objs();assert.ok(/rotate\(45\)/.test(o.at(-1)),'diagonal line snaps to 45° '+o.at(-1));
   await page.mouse.click(st.x+300,st.y+520);assert.equal((await objs()).length,o0+2,'a tap with the Line tool adds nothing');
   if(name==='chromium'){const cdp=await context.newCDPSession(page);const T=async(type,pts)=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map((p,i)=>({x:p[0],y:p[1],id:p[2]??i}))});await new Promise(r=>setTimeout(r,16))};const cx=st.x+st.width/2,cy=st.y+st.height/2;
    await T('touchStart',[[cx-30,cy,0]]);await T('touchStart',[[cx-30,cy,0],[cx+30,cy,1]]);for(let i=1;i<=8;i++)await T('touchMove',[[cx-30-5*i,cy,0],[cx+30+5*i,cy,1]]);await T('touchEnd',[[cx+70,cy,1]]);await T('touchEnd',[]);await new Promise(r=>setTimeout(r,300));
    assert.ok(await page.evaluate(()=>skView.z>1.5),'pinch zooms while the Line tool is on');assert.equal((await objs()).length,o0+2,'pinch with Line tool adds no line');await page.evaluate(()=>window.skSetZoom(1,0,0))}
   await pick('Pencil');assert.equal(await page.evaluate(()=>window.skLineTool()),null,'Pencil turns the Line tool off');
   await page.mouse.move(st.x+60,st.y+600);await page.mouse.down();await page.mouse.move(st.x+120,st.y+620,{steps:4});await page.mouse.up();assert.equal(await page.evaluate(()=>strokes.length),n0+1,'Pencil draws ink again');
   await page.evaluate(()=>{strokes.length=0;render();document.getElementById('clearobjects').click()});await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
   ok('Line and Arrow: straight items, 45° snap, tap adds nothing, pinch still zooms, Pencil back to ink')}

  // Line ends snap together: drawing start and end, moving a line, stretching with a handle; ring clears on release.
  {const pick=async n=>{await tapAt(page.locator('#sk-master-tools'));await page.locator('.sk-master-menu button').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
   const st=await page.locator('#stage').boundingBox(),X=v=>st.x+v,Y=v=>st.y+v;const drag=async(a,b2)=>{await page.mouse.move(X(a[0]),Y(a[1]));await page.mouse.down();await page.mouse.move(X(b2[0]),Y(b2[1]),{steps:8});await page.mouse.up()};
   const ends=()=>page.evaluate(()=>window.skLineEnds());
   await pick('Line');await drag([60,200],[260,200]);await drag([268,206],[300,330]);await drag([120,400],[255,207]);
   let e=await ends();assert.deepEqual(e[1][0],[260,200],'start snaps onto an end');assert.deepEqual(e[2][1],[260,200],'finish snaps onto an end');
   await drag([60,600],[200,600]);await tapAt(page.locator('#sk-master-tools'));await page.locator('[aria-label="Open Transform tool window"]').click();
   const g=page.locator('#objects g[data-o]:not(.sk-handle)').last(),bb=await g.boundingBox();
   await page.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2);await page.mouse.down();await page.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2-392,{steps:10});
   assert.equal(await page.locator('#sk-snap-mark circle').count(),1,'blue ring shows the join');await page.mouse.up();
   e=await ends();assert.deepEqual(e[3][0],[60,200],'moved line snaps its end on');assert.equal(await page.locator('#sk-snap-mark').count(),0,'ring clears on release');
   await page.evaluate(()=>{const p=[...document.querySelectorAll('.skpanel')].find(p=>!p.hidden&&/Select \/ Move/.test(p.textContent));p?.querySelector('button[aria-label^="Minimize"],.sk-min,button[title^="Minimize"]')?.click()});
   const vis=await page.evaluate(()=>{const h=document.querySelector('#objects g.sk-handle[data-handle="1,0"]');if(!h)return 'nohandle';const r=h.getBoundingClientRect(),el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return el&&el.closest('g.sk-handle')?'ok':(el?el.outerHTML.slice(0,80):'none')});assert.equal(vis,'ok','handle reachable');
   const h=page.locator('#objects g.sk-handle[data-handle="1,0"]');const hb=await h.boundingBox();
   await page.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);await page.mouse.down();await page.mouse.move(X(296),Y(325),{steps:10});await page.mouse.up();
   e=await ends();assert.deepEqual(e[3][0],[60,200],'far end stays put');assert.deepEqual(e[3][1],[300,330],'stretched end snaps on');
   await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
   await page.locator('.skpanel:not([hidden]) button[aria-label*="Close"]').first().click().catch(()=>{});
   ok('Line ends snap: drawing, moving and stretching, with a ring that clears')}

  // Line split: a new line crossing another splits it there; ending on a line's middle (T-joint) splits it; split points are magnetic; Undo; switch off.
  {const pick=async n=>{await tapAt(page.locator('#sk-master-tools'));await page.locator('.sk-master-menu button').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
   const st=await page.locator('#stage').boundingBox(),X=v=>st.x+v,Y=v=>st.y+v;const drag=async(a,b2)=>{await page.mouse.move(X(a[0]),Y(a[1]));await page.mouse.down();await page.mouse.move(X(b2[0]),Y(b2[1]),{steps:8});await page.mouse.up()};
   const ends=()=>page.evaluate(()=>window.skLineEnds());
   await pick('Arrow');await drag([60,200],[360,200]);await pick('Line');await drag([200,100],[200,320]);
   let e=await ends();assert.deepEqual(e.slice(0,2),[[[60,200],[200,200]],[[200,200],[360,200]]],'arrow split where the line crossed');
   assert.equal(await page.locator('#sk-line-nodes .sk-split-pulse').count(),1,'split flashes a pulse');assert.equal(await page.evaluate(()=>window.skLineJoints()),1,'the split shows a filled join dot');
   assert.equal(await page.evaluate(()=>[...document.querySelectorAll('#objects g[data-o]:not(.sk-handle) path')].filter(p=>/ 15L96 50/.test(p.getAttribute('d'))).length),1,'only the piece with the head is an arrow');
   await drag([100,420],[280,205]);e=await ends();assert.ok(e.some(s=>JSON.stringify(s)==='[[200,200],[280,200]]')&&e.some(s=>JSON.stringify(s)==='[[280,200],[360,200]]'),'T-joint splits the line it ends on');
   const n1=e.length;await drag([30,560],[192,207]);e=await ends();const last=e.at(-1)[1];assert.ok(Math.hypot(last[0]-200,last[1]-200)<0.6,'split point is magnetic '+last);
   await page.locator('.sk-dock-history button[aria-label="Undo"]').click();await page.waitForFunction(n=>window.skLineEnds().length===n,n1);
   await page.evaluate(()=>window.skSplitLines(false));const n2=(await ends()).length;await drag([120,150],[120,260]);assert.equal((await ends()).length,n2+1,'switch off: crossing does not split');await page.evaluate(()=>window.skSplitLines(true));
   await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
   assert.equal(await page.evaluate(()=>window.skLineJoints()),0,'no joints after clearing');
   ok('Line split: crossing and T-joints split, arrowhead stays, split points magnetic, Undo, off switch')}

  // Curves: Curve tool fits a smooth curve; a line across it splits it twice; bend handle bends a straight line; Primitives circle -> Points -> 4 joined curves; Undo.
  {const pick=async n=>{await tapAt(page.locator('#sk-master-tools'));await page.locator('.sk-master-menu button').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
   const st=await page.locator('#stage').boundingBox(),X=v=>st.x+v,Y=v=>st.y+v;const path_=async pts=>{await page.mouse.move(X(pts[0][0]),Y(pts[0][1]));await page.mouse.down();for(const p of pts.slice(1))await page.mouse.move(X(p[0]),Y(p[1]));await page.mouse.up()};
   const C=()=>page.evaluate(()=>window.skCurves());
   await pick('Curve');const arc=[];for(let i=0;i<=30;i++){const t=i/30;arc.push([60+260*t,250-120*Math.sin(Math.PI*t)])}await path_(arc);
   let c=await C();assert.equal(c.length,1);assert.ok(c[0].curved,'Curve tool makes a curve');assert.deepEqual(c[0].ends,[[60,250],[320,250]],'curve keeps its ends');assert.ok(Math.abs(c[0].mid[1]-140)<4,'curve follows the finger '+c[0].mid);
   await pick('Line');await path_([[40,200],[200,200],[360,200]]);c=await C();assert.equal(c.map(x=>x.curved?'C':'L').join(''),'CCCL','a line across the curve splits it at both crossings');assert.equal(await page.evaluate(()=>window.skLineJoints()),2);
   await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>!window.skCurves().length);
   await pick('Line');await path_([[80,500],[200,500],[330,500]]);await tapAt(page.locator('#sk-master-tools'));await page.locator('[aria-label="Open Transform tool window"]').click();
   await page.evaluate(()=>{const p=[...document.querySelectorAll('.skpanel')].find(p=>!p.hidden&&/Select \/ Move/.test(p.textContent));p?.querySelector('button[aria-label^="Minimize"]')?.click()});
   const bb=await page.locator('#objects g[data-o]:not(.sk-handle)').last().boundingBox();await page.mouse.click(bb.x+bb.width*.3,bb.y+bb.height/2);
   const hb=await page.locator('#objects g.sk-handle[data-handle="bend"]').boundingBox();await page.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);await page.mouse.down();await page.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2-90,{steps:8});await page.mouse.up();
   c=await C();assert.ok(c[0].curved&&Math.abs(c[0].mid[1]-410)<2,'bend handle bends the line '+JSON.stringify(c[0]));assert.deepEqual(c[0].ends,[[80,500],[330,500]],'ends stay put while bending');
   assert.equal(await page.locator('#objects g.sk-handle[data-handle="c1"]').count(),1,'curve shows control handles');
   await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>!window.skCurves().length);
   await tapAt(page.locator('#sk-master-tools'));await page.locator('[aria-label="Open Primitives tool window"]').click();await page.getByRole('button',{name:'Circle',exact:true}).click();
   await page.locator('#sk-quick-actions [data-act=points]').click();c=await C();assert.equal(c.map(x=>x.curved?'C':'L').join(''),'CCCC','circle becomes 4 curves');assert.equal(await page.evaluate(()=>window.skLineJoints()),4,'joined at 4 points');
   await page.locator('.sk-dock-history button[aria-label="Undo"]').click();await page.waitForFunction(()=>!window.skCurves().length);
   await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
   ok('Curves: Curve tool, split curve, bend handle, circle to editable points, Undo')}

  // Line-aware Transform: line controls replace box controls; Smooth join removes the corner (measured); thickness, colour, dashes, arrowheads, bend, reverse, length.
  {const pick=async n=>{await tapAt(page.locator('#sk-master-tools'));await page.locator('.sk-master-menu button').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
   const st=await page.locator('#stage').boundingBox(),X=v=>st.x+v,Y=v=>st.y+v;const path_=async pts=>{await page.mouse.move(X(pts[0][0]),Y(pts[0][1]));await page.mouse.down();for(const p of pts.slice(1))await page.mouse.move(X(p[0]),Y(p[1]));await page.mouse.up()};
   await pick('Curve');for(const x0 of [60,200]){const a=[];for(let i=0;i<=20;i++){const t=i/20;a.push([x0+140*t,200-60*Math.sin(Math.PI*t)])}await path_(a)}
   const ang=()=>page.evaluate(()=>{const [A,B]=window.skCurveCtrl();const d1=[A[3][0]-A[2][0],A[3][1]-A[2][1]],d2=[B[1][0]-B[0][0],B[1][1]-B[0][1]];return Math.round(Math.abs(Math.atan2(d1[0]*d2[1]-d1[1]*d2[0],d1[0]*d2[0]+d1[1]*d2[1]))*180/Math.PI)});
   assert.ok(await ang()>60,'there is a corner before smoothing');
   await tapAt(page.locator('#sk-master-tools'));await page.locator('[aria-label="Open Transform tool window"]').click();
   const mid=await page.evaluate(()=>window.skCurves()[0].mid);await page.mouse.click(X(mid[0]),Y(mid[1]));
   assert.equal(await page.locator('#sk-line-controls').isVisible(),true,'line controls show for a line');assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById('oh').parentElement).display),'none','box controls hidden for a line');
   await page.locator('#lsmooth').click();assert.ok(await ang()<=1,'Smooth join leaves no corner');
   const setv=(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))},[id,v]);
   await setv('lwidth',8);await setv('lcolor','#d03030');await setv('lstyle','dash');await setv('lheads','both');
   const g=await page.evaluate(()=>{const g=document.querySelector('#objects g[data-o]:not(.sk-handle)');return {paths:g.querySelectorAll('path').length,dash:!!g.querySelector('[stroke-dasharray]'),stroke:g.querySelector('g').getAttribute('stroke'),w:g.querySelector('g').getAttribute('stroke-width')}});
   assert.deepEqual(g,{paths:3,dash:true,stroke:'#d03030',w:'8'},'colour, thickness, dashes and both arrowheads');
   await page.locator('#lreverse').click();assert.deepEqual((await page.evaluate(()=>window.skCurves()[0].ends)),[[200,200],[60,200]],'Reverse swaps the ends');
   await setv('llen',300);assert.equal(await page.evaluate(()=>{const e=window.skCurves()[0].ends;return Math.round(Math.hypot(e[1][0]-e[0][0],e[1][1]-e[0][1]))}),300,'Length sets the length');
   await setv('lbend',0);assert.equal(await page.evaluate(()=>window.skCurves()[0].curved),false,'Bend 0 makes it straight');
   await page.locator('[aria-label="Open Transform tool window"]').count();await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
   ok('Line Transform: line controls, Smooth join measured, colour, thickness, dashes, arrowheads, Reverse, Length, Bend')}

  // Coloring: Colors box with 64 swatches; a swatch sets the ink; Crayon and Colored pencil draw textured ink in that colour; a swatch can be changed and is kept.
  {const pick=async n=>{await tapAt(page.locator('#sk-master-tools'));await page.locator('.sk-master-menu button').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
   const openColors=async()=>{await tapAt(page.locator('#sk-master-tools'));await page.locator('[aria-label="Open Colors tool window"]').click()};
   const st=await page.locator('#stage').boundingBox(),n0=await page.evaluate(()=>strokes.length);
   await pick('Crayon');await openColors();assert.equal(await page.locator('#sk-color-box button').count(),64,'64 colours');
   await page.locator('#sk-color-box button[data-index="20"]').click();assert.equal(await page.evaluate(()=>document.getElementById('color').value),'#f6dc4a','swatch sets the ink');
   assert.ok(await page.locator('#sk-recent-colors button').count()>=1,'recent colours row');
   await page.evaluate(()=>{const p=[...document.querySelectorAll('.skpanel')].find(p=>!p.hidden&&p.querySelector('#sk-color-box'));p?.querySelector('button[aria-label^="Close"]')?.click()});
   await page.mouse.move(st.x+60,st.y+200);await page.mouse.down();await page.mouse.move(st.x+300,st.y+230,{steps:12});await page.mouse.up();
   await pick('Colored pencil');await page.mouse.move(st.x+60,st.y+300);await page.mouse.down();await page.mouse.move(st.x+300,st.y+330,{steps:12});await page.mouse.up();
   const s=await page.evaluate(n=>strokes.slice(n).map(x=>x.tool),n0);assert.deepEqual(s,['crayon','cpencil'],'crayon and coloured pencil strokes');
   const px=await page.evaluate(()=>{const c=document.getElementById('pad'),x=c.getContext('2d'),d=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)n++;return n});assert.ok(px>500,'textured ink is painted');
   await openColors();await page.locator('#sk-colors-edit').click();await page.evaluate(()=>document.querySelector('#sk-color-box button[data-index="0"]').click());await page.locator('#sk-shade .p input').fill('#123456');await page.locator('#sk-shade [data-a=use]').click();assert.equal(await page.locator('#sk-shade').isHidden(),true,'any-colour picker closes after Use color');
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sk-palette-v1'))[0]),'#123456','changed swatch is kept');
   await page.locator('#sk-colors-edit').click();await page.evaluate(()=>{localStorage.removeItem('sk-palette-v1');localStorage.removeItem('sk-recent-colors-v1');const p=[...document.querySelectorAll('.skpanel')].find(p=>!p.hidden&&p.querySelector('#sk-color-box'));p?.querySelector('button[aria-label^="Close"]')?.click();strokes.length=0;render()});
   await pick('Pencil');ok('Coloring: 64-colour box, swatch sets ink, Crayon and Colored pencil, editable swatches kept')}

  // Fill and Stay inside the lines: tap fills inside a pencil outline with a small gap and inside a Line-tool triangle, not outside; refill replaces; Undo; crayon kept inside.
  {const pick=async n=>{await tapAt(page.locator('#sk-master-tools'));await page.locator('.sk-master-menu button').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
   const st=await page.locator('#stage').boundingBox(),X=v=>st.x+v,Y=v=>st.y+v;const path_=async pts=>{await page.mouse.move(X(pts[0][0]),Y(pts[0][1]));await page.mouse.down();for(const p of pts.slice(1))await page.mouse.move(X(p[0]),Y(p[1]),{steps:4});await page.mouse.up()};
   const px=(x,y)=>page.evaluate(([x,y])=>{const c=document.getElementById('pad'),r=c.getBoundingClientRect(),k=c.width/r.width;return [...c.getContext('2d').getImageData(Math.round(x*k),Math.round(y*k),1,1).data]},[x,y]);
   const waitPx=async(x,y,want)=>{for(let i=0;i<40;i++){const p=await px(x,y);if(p.slice(0,3).join()===want.join())return p;await page.waitForTimeout(100)}return px(x,y)};
   await pick('Pencil');await path_([[40,100],[160,100],[160,220],[40,220],[40,103]]);
   await pick('Line');await path_([[220,220],[360,220]]);await path_([[360,220],[290,100]]);await path_([[290,100],[220,220]]);
   await pick('Fill');await page.evaluate(()=>window.skUseColor('#e0402e'));await page.mouse.click(X(100),Y(160));
   assert.deepEqual((await waitPx(100,160,[224,64,46])).slice(0,3),[224,64,46],'fills inside a pencil outline with a small gap');assert.equal((await px(100,260))[3],0,'nothing filled outside');
   await page.evaluate(()=>window.skUseColor('#3bb04e'));await page.mouse.click(X(290),Y(180));assert.deepEqual((await waitPx(290,180,[59,176,78])).slice(0,3),[59,176,78],'fills inside a Line-tool triangle');assert.equal((await px(200,160))[3],0);
   await page.evaluate(()=>window.skUseColor('#1a67a8'));await page.mouse.click(X(100),Y(160));assert.deepEqual((await waitPx(100,160,[26,103,168])).slice(0,3),[26,103,168],'filling again replaces the colour');
   assert.equal(await page.evaluate(()=>strokes.filter(s=>s.tool==='fill').length),2,'old fill replaced, not stacked');
   await page.locator('.sk-dock-history button[aria-label="Undo"]').click();assert.deepEqual((await waitPx(100,160,[224,64,46])).slice(0,3),[224,64,46],'Undo brings back the previous fill');
   await page.evaluate(()=>window.skStayInside(true));await pick('Crayon');await page.evaluate(()=>window.skUseColor('#8746c6'));await path_([[290,190],[290,300],[380,320]]);await page.waitForTimeout(400);
   assert.equal((await px(290,290))[3],0,'Stay inside the lines: crayon stops at the outline');assert.notDeepEqual((await px(290,200)).slice(0,3),[59,176,78],'crayon colours inside');
   await page.evaluate(()=>{window.skStayInside(false);strokes.length=0;render();document.getElementById('clearobjects').click()});await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
   await pick('Pencil');ok('Fill: inside outlines with gaps closed, replaces on refill, Undo; Stay inside the lines clips crayon')}

  // Colour button: always on the toolbar; a colour picked before choosing a tool stays (one shared colour); the popup sets the colour in one tap; "each tool keeps its own color" still works.
  {const pick=async n=>{await tapAt(page.locator('#sk-master-tools'));await page.locator('.sk-master-menu button').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
   const st=await page.locator('#stage').boundingBox(),line=async y=>{await page.mouse.move(st.x+60,st.y+y);await page.mouse.down();await page.mouse.move(st.x+300,st.y+y+10,{steps:6});await page.mouse.up()};
   assert.equal(await page.locator('#sk-color-chip').isVisible(),true,'colour button on the toolbar');const n0=await page.evaluate(()=>strokes.length);
   assert.equal(await page.evaluate(()=>window.skSharedColor()),false,'Build 100: each tool keeps its own colour by default');await page.evaluate(()=>window.skSharedColor(true));
   await page.locator('#sk-color-chip').click();await page.locator('#sk-pop-box button').nth(27).click();assert.equal(await page.locator('#sk-color-pop').isHidden(),true,'one tap sets the colour and closes');
   await pick('Colored pencil');await line(150);await pick('Crayon');await line(250);
   assert.deepEqual(await page.evaluate(n=>strokes.slice(n).map(s=>s.tool+':'+s.color),n0),['cpencil:#3bb04e','crayon:#3bb04e'],'colour chosen first stays when switching tools');
   await page.evaluate(()=>window.skSharedColor(false));await page.locator('#sk-color-chip').click();await page.locator('#sk-pop-box button').nth(3).click();await pick('Colored pencil');
   assert.equal(await page.evaluate(()=>document.getElementById('color').value),'#3bb04e','own-colour mode: Colored pencil keeps its colour');await pick('Crayon');assert.equal(await page.evaluate(()=>document.getElementById('color').value),'#e0402e','own-colour mode: Crayon keeps its colour');
   await page.evaluate(()=>{window.skSharedColor(false);localStorage.removeItem('sk-recent-colors-v1');strokes.length=0;render()});await pick('Pencil');
   ok('Colour button: own colour per tool by default, shared colour option, one-tap popup')}

  // Stickers: in Create, nine stickers, a pick places one with the selection box, recolourable, and saved projects accept it.
  {await tapAt(page.locator('#sk-master-tools'));await tapAt(page.locator('[aria-label="Open Stickers tool window"]'));
   const names=await page.evaluate(()=>[...[...document.querySelectorAll('.skpanel')].find(p=>!p.hidden&&p.textContent.includes('Ribbon bow')).querySelectorAll('button')].map(b=>b.textContent.trim()).filter(t=>t&&!/^[−×–-]$/.test(t)));
   for(const n of ['Ribbon bow','Heart','Star','Camera','Gift','Rainbow','Cupcake','Speech bubble','Sparkles'])assert.ok(names.includes(n),'sticker '+n+' listed');
   await page.evaluate(()=>[...document.querySelectorAll('.skpanel:not([hidden]) button')].find(b=>b.textContent.trim()==='Cupcake').click());
   assert.equal(await page.locator('.sk-handle').count(),8,'placed sticker is selected with handles');
   await page.evaluate(()=>{const e=document.getElementById('oc');e.value='#7fd0f5';e.dispatchEvent(new Event('input',{bubbles:true}))});
   assert.ok(await page.evaluate(()=>document.querySelector('#objects').innerHTML.includes('#7fd0f5')),'sticker takes the chosen colour');
   await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
   ok('Stickers: nine original stickers in Create, placed with handles, recolourable');}

  // 1. Three camera photos: the object layer stays small and dragging stays fast.
  for(let i=0;i<3;i++){await page.setInputFiles('input[type=file][accept="image/*"]',photo);await page.waitForFunction(n=>document.querySelectorAll('#objects image').length===n,i+1,{timeout:20000})}
  assert.ok(await svgSize(page)<20000,'object layer no longer carries the photo data');ok('3 camera photos: object layer '+await svgSize(page)+' characters');
  const box=await page.locator('#stage').boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2,before=await svgSize(page);
  const beforeMarkup=await page.evaluate(()=>document.querySelector('#objects').innerHTML);
  let t=Date.now();await page.mouse.move(cx,cy);await page.mouse.down();for(let k=1;k<=30;k++)await page.mouse.move(cx+k*3,cy+k*2);await page.mouse.up();const dragMs=Date.now()-t;
  assert.notEqual(await page.evaluate(()=>document.querySelector('#objects').innerHTML),beforeMarkup,'photo moved');
  assert.ok(dragMs<4000,'30-step photo drag took '+dragMs+' ms');ok('photo drag, 30 steps: '+dragMs+' ms');

  // 2. Undo keeps every photo step (the photos used to push older steps out of the history budget).
  for(let i=0;i<4;i++)await history(page,'undo');
  assert.equal(await objectCount(page),0,'undo back to an empty page');
  for(let i=0;i<4;i++)await history(page,'redo');
  assert.equal(await objectCount(page),3,'redo restores all photos');
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('#objects image')].every(i=>i.getAttribute('href').startsWith('blob:'))),'photos drawn from cached images');ok('undo x4 / redo x4 with photos: all steps kept');

  // 3. Save Project still writes the full photo data.
  if(name==='chromium'){
   const [download]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Save Project').click())]);
   const project=JSON.parse(fs.readFileSync(await download.path(),'utf8')),photos=project.items.filter(o=>o.kind===10);
   assert.equal(photos.length,3);assert.ok(photos.every(o=>o.src.startsWith('data:image/png;base64,')&&o.src.length>1e6),'project carries the pixels');
   assert.ok(!JSON.stringify(project).includes('sk-photo:'),'no internal references in saved projects');ok('Save Project: 3 photos saved with full pixel data');
   // 4. Export PNG still contains the photo pixels.
   const [png]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Export PNG').click())]);
   const pngB64=fs.readFileSync(await png.path()).toString('base64');
   const pixel=await page.evaluate(async b=>{const bmp=await createImageBitmap(await (await fetch('data:image/png;base64,'+b)).blob()),c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;const g=c.getContext('2d');g.drawImage(bmp,0,0);return [...g.getImageData(Math.round(bmp.width/2)+20,Math.round(bmp.height/2)+20,1,1).data]},pngB64);
   assert.ok(pixel[0]>180&&pixel[2]<120,'exported image shows the photo, got '+pixel);ok('Export PNG: photo pixels present ('+pixel.slice(0,3)+')');
  }

  // 5. Refresh keeps the photos and their undo steps.
  const photosBefore=await objectCount(page);
  await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()&&f.url().includes('sk-recover='),timeout:45000}).catch(e=>{throw Error('Refresh did not reload; dialogs: '+JSON.stringify(dialogs.slice(-3))+' errors: '+JSON.stringify(errors))}),page.evaluate(()=>document.getElementById('sk-refresh').click())]);
  await page.waitForFunction(()=>!new URL(location.href).searchParams.has('sk-recover'),null,{timeout:20000});
  await page.waitForFunction(n=>document.querySelectorAll('#objects image').length===n,photosBefore,{timeout:20000});
  for(let i=0;i<100&&!dialogs.some(m=>/drawing was restored/.test(m));i++)await page.waitForTimeout(100);assert.ok(dialogs.some(m=>/drawing was restored/.test(m)),'refresh restore confirmed: '+JSON.stringify(dialogs.slice(-2)));assert.ok(await page.evaluate(()=>window.__alertToolbar&&(window.__alertFrames>=2||window.__alertWait>=450)),'the restore message waits until the full toolbar is on screen (two frames or the half-second fallback), '+await page.evaluate(()=>JSON.stringify({frames:window.__alertFrames,wait:Math.round(window.__alertWait),toolbar:window.__alertToolbar})));
  let steps=0;while(await objectCount(page)>=photosBefore&&steps<20){await history(page,'undo');steps++}
  assert.ok(await objectCount(page)<photosBefore,'undo reaches a photo step after Refresh; '+steps+' steps, '+await page.evaluate(()=>document.querySelector('[data-history-command=undo]').title)+', strokes '+await page.evaluate(()=>strokes.length));
  for(let i=0;i<steps;i++)await history(page,'redo');assert.equal(await objectCount(page),photosBefore,'photo undo steps survive Refresh');ok('Refresh: '+photosBefore+' photos and their undo steps restored');

  // 6. A long drawing: drawing a new stroke does not get slower, and the picture is unchanged.
  await page.locator('#sk-current-tools [data-tool-name="Pencil"]').click();
  await page.evaluate(()=>{for(let i=0;i<1500;i++){let x=Math.random(),y=Math.random();const pts=[];for(let k=0;k<120;k++){x+=(Math.random()-.5)*.01;y+=(Math.random()-.5)*.006;pts.push([x,y,.5,k*8])}strokes.push({erase:false,tool:i%3?'pencil':'highlighter',color:'#225588',size:4,points:pts})}window.render()});
  const pad=await page.locator('#pad').boundingBox(),count=await page.evaluate(()=>strokes.length);
  t=Date.now();await page.mouse.move(pad.x+60,pad.y+pad.height-200);await page.mouse.down();for(let k=1;k<=40;k++)await page.mouse.move(pad.x+60+k*5,pad.y+pad.height-200+k*2);await page.mouse.up();const inkMs=Date.now()-t;
  assert.equal(await page.evaluate(()=>strokes.length),count+1,'stroke committed');assert.ok(inkMs<4000,'40-step stroke over 1500 strokes took '+inkMs+' ms');ok('new stroke over 1,500 strokes, 40 steps: '+inkMs+' ms');
  await page.locator('#sk-current-tools [data-tool-name="Eraser"]').click();
  await page.mouse.move(pad.x+80,pad.y+pad.height-190);await page.mouse.down();for(let k=1;k<=20;k++)await page.mouse.move(pad.x+80+k*6,pad.y+pad.height-190+k);await page.mouse.up();
  assert.equal(await inkMatchesFullRepaint(page),0,'canvas matches a full repaint after pencil and eraser');
  await history(page,'undo');assert.equal(await inkMatchesFullRepaint(page),0,'canvas matches a full repaint after undo');
  await history(page,'redo');assert.equal(await inkMatchesFullRepaint(page),0,'canvas matches a full repaint after redo');
  await page.setViewportSize({width:932,height:430});await page.waitForTimeout(300);assert.equal(await inkMatchesFullRepaint(page),0,'canvas matches a full repaint after rotation');
  await page.setViewportSize({width:430,height:932});await page.waitForTimeout(300);ok('pencil, eraser, undo, redo, rotation: canvas identical to a full repaint');

  assert.deepEqual(errors,[],'no page errors');
  for(const m of report)console.log(name+': PASS '+m);
  await context.close();
 }finally{await browser.close()}
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 try{for(const [name,engine] of [['chromium',chromium],['webkit',webkit]])await run(engine,name,url)}finally{server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
