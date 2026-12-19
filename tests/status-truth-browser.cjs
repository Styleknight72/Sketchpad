// Build 109: the toolbar and status bar always agree on what is in hand.
// Steve's report (Dec 19): his toolbar showed two identical brush buttons (the Drawing button copying the Flat brush next to
// the Flat brush's own button), the Actions window's button was the lit one, and nothing showed which tool was in hand.
// Checks: the Drawing button gets its own window picture when the tool in hand has its own button; the tool in hand stays
// marked while a window's button is lit; the status bar names the tool that actually paints the next stroke; the windows that
// are open show on the right of the status bar only when the tool's details fit in full; all of it after Refresh too.
// Run from repository root: node tests/status-truth-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const name=files[new URL(req.url,'http://localhost').pathname];if(!name){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,name)))});
async function run(engine,name,url){const browser=await engine.launch();try{
 const context=await browser.newContext({viewport:{width:430,height:932},hasTouch:true}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept().catch(()=>{}));
 await page.goto(url);await page.evaluate(()=>localStorage.setItem('sk-current-tools-v1',JSON.stringify(['Drawing','Flat brush','Eraser','Primitives','Actions'])));await page.reload();
 await page.waitForFunction(()=>window.skStatusBar&&window.skOpenWindows&&document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('5 visible'));
 const btn=n=>page.locator('#sk-current-tools button').nth(n);
 const state=()=>page.evaluate(()=>{const bs=[...document.querySelectorAll('#sk-current-tools button')];const w=document.querySelector('#sk-statusbar .win');return {svg:bs.map(b=>b.querySelector('svg')?.outerHTML||''),inHand:bs.map(b=>b.dataset.inHand==='true'),lit:bs.map(b=>b.dataset.lastUsed==='true'),on:bs.map(b=>b.dataset.lit==='true'),dot:bs.map(b=>b.dataset.windowOpen==='true'),ring:bs.map(b=>getComputedStyle(b).boxShadow),status:window.skStatusBar.text(),win:w.hidden?'':w.textContent,tool:drawTool}});
 // Steve's toolbar with the Flat brush in hand
 await btn(1).tap();await page.waitForTimeout(500);let S=await state();
 assert.equal(S.tool,'flatbrush');assert(S.status.startsWith('Flat brush'),'status names the Flat brush: '+S.status);
 assert.notEqual(S.svg[0],S.svg[1],'the Drawing button no longer copies the Flat brush picture');assert.deepEqual(S.inHand.slice(0,3),[false,true,false],'only the Flat brush button is marked in hand');
 assert(await btn(0).getAttribute('aria-label').then(l=>l.startsWith('Open Drawing window')),'the Drawing button says what it does');
 // open the Actions window: its button lights up, the brush stays marked, the status says so
 await page.locator('#sk-current-tools button[aria-label*="Actions"]').tap();await page.waitForTimeout(500);S=await state();
 /* Build 110 (Steve: two highlighted buttons, one tool in the status bar): only the tool in hand lights up; the open window's button gets a dot */assert.deepEqual(S.on,[false,true,false,false,false],'exactly one button lit, the Flat brush: '+S.on);assert.deepEqual(S.dot,[false,false,false,false,true],'the Actions button has the open-window dot');assert.equal(S.inHand[1],true,'the Flat brush is still marked in hand');
 assert(S.status.startsWith('Flat brush'),'status still names the Flat brush');
 // Steve's exact case (Dec 19, 5:22 pm): the Drawing window open with the Flat brush in hand
 for(let k=0;k<3;k++){const c=page.locator('.skpanel:visible button[aria-label^="Close "]').first();if(!await c.count())break;await c.evaluate(x=>x.click());await page.waitForTimeout(150)}
 await btn(0).tap();await page.waitForTimeout(600);S=await state();assert.deepEqual(S.on,[false,true,false,false,false],'Drawing window open: still one lit button, the Flat brush: '+S.on);assert.equal(S.dot[0],true,'the Drawing button has the open-window dot');
 {const bg=await page.evaluate(()=>[...document.querySelectorAll('#sk-current-tools button')].map(b=>getComputedStyle(b).boxShadow));assert(/rgb\(77, 151, 255\)/.test(bg[1])&&!/rgb\(77, 151, 255\)/.test(bg[0]),'only the Flat brush has the lit glow: '+bg.slice(0,2))}
 assert(S.status.startsWith('Flat brush'));
 {const tl=await page.evaluate(()=>{const b=document.getElementById('sk-statusbar'),t=b.querySelector('.tool'),x=b.querySelector('.txt'),w=b.querySelector('.win');return {cut:x.scrollWidth>x.clientWidth+1||t.scrollWidth>t.clientWidth+1,win:!w.hidden}});assert(!(tl.cut&&tl.win),'the window note never cuts the tool details short')}
 await page.locator('#sk-current-tools button[aria-label*="Actions"]').tap();await page.waitForTimeout(500);
 // the next stroke really is the Flat brush
 const st=await page.locator('#stage').boundingBox();await page.mouse.move(st.x+60,st.y+st.height*.7);await page.mouse.down();await page.mouse.move(st.x+260,st.y+st.height*.72,{steps:10});await page.mouse.up();await page.waitForTimeout(200);
 assert.equal(await page.evaluate(()=>strokes.at(-1)?.tool),'flatbrush','the stroke painted is the Flat brush, as the status bar said');
 // a short status leaves room for the window note
 await page.locator('#sk-current-tools button').nth(2).tap();await page.waitForTimeout(500);S=await state();assert(S.status.startsWith('Eraser'),S.status);assert.equal(S.win,'2 windows','the open windows show (Drawing and Actions): '+S.win);
 // picking another tool from the Drawing window: it gets a button of its own (the app's usual rule), and it is the one marked
 await page.evaluate(()=>document.getElementById('brushtool').click());await page.waitForTimeout(500);S=await state();
 const labels=await page.evaluate(()=>[...document.querySelectorAll('#sk-current-tools button')].map(b=>b.getAttribute('aria-label')));
 const marked=labels.filter((l,i)=>S.inHand[i]);assert.equal(marked.length,1,'exactly one button is marked in hand: '+marked);assert(marked[0].startsWith('Select Round brush'),marked[0]);
 assert.equal(new Set(S.svg).size,S.svg.length,'no two buttons on the toolbar have the same picture');
 // after Refresh: the same
 await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()&&f.url().includes('sk-recover='),timeout:45000}),page.evaluate(()=>document.getElementById('sk-refresh').click())]);
 await page.waitForFunction(()=>!new URL(location.href).searchParams.has('sk-recover')&&window.skStatusBar&&document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('5 visible'),null,{timeout:30000});await page.waitForTimeout(500);
 S=await state();assert(S.status.startsWith('Round brush'),'after Refresh: '+S.status);assert.equal(S.inHand.filter(Boolean).length,1,'after Refresh one button is marked in hand');assert.equal(new Set(S.svg).size,S.svg.length,'after Refresh no two buttons look the same');
 await btn(1).tap();await page.waitForTimeout(500);S=await state();assert.notEqual(S.svg[0],S.svg[1]);assert(S.status.startsWith('Flat brush'));
 assert.deepEqual(errors,[],'no page errors');
 console.log(name+': PASS status truth (no duplicate tool pictures, one lit button = the tool in hand, open-window dots, status names the tool that paints, open-window note, Refresh)');
}finally{await browser.close()}}
server.listen(0,'127.0.0.1',async()=>{const url='http://127.0.0.1:'+server.address().port+'/';let code=0;
 for(const [e,n] of [[chromium,'chromium'],[webkit,'webkit']]){try{await run(e,n,url)}catch(err){code=1;console.error(n+': FAIL',err.message)}}server.close();process.exit(code)});
