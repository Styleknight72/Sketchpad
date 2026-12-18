// Build 100 toolbar tidy: measured, not eyeballed.
// Undo/Redo match the other buttons, the colour dot sits centred with even gaps in portrait,
// the Eraser shows no colour bar, and each drawing tool keeps its own colour.
// Run from repository root: node tests/toolbar-tidy-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const name=files[new URL(req.url,'http://localhost').pathname];if(!name){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,name)))});
const measure=page=>page.evaluate(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));window.skToolbarBalance();
 const R=e=>e.getBoundingClientRect(),dock=document.getElementById('sk-current-tools'),items=[...dock.querySelectorAll('.sk-dock-item')].map(R),dot=R(document.querySelector('#sk-color-chip span')),menu=R(document.getElementById('sk-master-tools')),hist=[...document.querySelectorAll('.sk-history-item')].map(R),d=R(dock);
 const gaps=[];for(let i=1;i<items.length;i++)gaps.push(items[i].left-items[i-1].right);
 return {n:items.length,gaps,left:dot.left-items[items.length-1].right,right:menu.left-dot.right,dotMid:(dot.top+dot.bottom)/2,itemTop:items[0].top,itemH:items[0].height,hist:hist.map(h=>[h.top,h.height,h.width]),inside:items.every(t=>t.right<=d.right+1&&t.left>=d.left-1)&&dot.left>=items[items.length-1].right,menuMid:(menu.top+menu.bottom)/2}});
async function run(engine,name,url){const browser=await engine.launch();try{
 const context=await browser.newContext({viewport:{width:430,height:932},hasTouch:true}),page=await context.newPage();await page.goto(url);
 await page.waitForFunction(()=>document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('available slots')&&window.skToolbarBalance);
 // iPhone Pro Max portrait: 5 slots, every gap the same, colour dot centred between the last tool and the menu.
 let m=await measure(page);assert.equal(m.n,5);
 const all=[...m.gaps,m.left,m.right];assert(Math.max(...all)-Math.min(...all)<=0.6,'even gaps at 430: '+JSON.stringify(all));assert(Math.abs(m.left-m.right)<=0.6,'colour dot centred');
 for(const [top,h] of m.hist){assert.equal(h,m.itemH,'Undo/Redo same height as tool buttons');assert(Math.abs(top-m.itemTop)<=0.5,'Undo/Redo on the same line as tool buttons')}
 assert(Math.abs(m.dotMid-m.menuMid)<=0.5,'colour dot vertically centred on the row');
 // Undo's touch area reaches up to the top of the toolbar, but never down toward the paper (a tap on the separator must not Undo).
 const u=await page.locator('.sk-history-item[aria-label="Undo"]').boundingBox();
 assert.equal(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('[data-history-command="undo"]'),{x:u.x+u.width/2,y:u.y-6}),true,'Undo touch area reaches up');
 assert.equal(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('[data-history-command]'),{x:u.x+u.width/2,y:u.y+u.height+2}),false,'Undo touch area stops at the button bottom');
 // Eraser: no colour bar. Pens: a colour bar each.
 assert.equal(await page.evaluate(()=>{const b=document.querySelector('.sk-dock-item[data-tool-name="Eraser"] .sk-ink-indicator');return !b||getComputedStyle(b).display==='none'}),true,'Eraser shows no colour bar');
 assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.sk-dock-item[data-tool-name="Pencil"] .sk-ink-indicator')).display!=='none'),true,'Pencil shows its colour bar');
 // Independent colours: changing the Pencil colour leaves Ballpoint alone, and each bar shows its own tool's colour.
 assert.equal(await page.evaluate(()=>window.skSharedColor()),false,'own colours by default');
 await page.locator('.sk-dock-item[data-tool-name="Pencil"]').click();await page.evaluate(()=>window.skUseColor('#e0402e'));
 await page.locator('.sk-dock-item[data-tool-name="Ballpoint"]').click();
 assert.equal(await page.evaluate(()=>document.getElementById('color').value),'#222222','Ballpoint kept its own colour');
 await page.evaluate(()=>window.skUseColor('#3bb04e'));
 const bar=n=>page.evaluate(n=>getComputedStyle(document.querySelector('.sk-dock-item[data-tool-name="'+n+'"] .sk-ink-indicator')).backgroundColor,n);
 assert.equal(await bar('Pencil'),'rgb(224, 64, 46)','Pencil bar shows the Pencil colour');assert.equal(await bar('Ballpoint'),'rgb(59, 176, 78)','Ballpoint bar shows the Ballpoint colour');
 // Eraser selected: the pens keep their colours, and choosing a colour does not recolour anything through the eraser.
 await page.locator('.sk-dock-item[data-tool-name="Eraser"]').click();assert.equal(await bar('Pencil'),'rgb(224, 64, 46)');assert.equal(await bar('Ballpoint'),'rgb(59, 176, 78)');
 await page.locator('.sk-dock-item[data-tool-name="Pencil"]').click();assert.equal(await page.evaluate(()=>document.getElementById('color').value),'#e0402e','Pencil colour returns with the Pencil');
 // Colours survive a reload.
 await page.reload();await page.waitForFunction(()=>window.skToolbarBalance&&document.querySelector('.sk-dock-item[data-tool-name="Ballpoint"] .sk-ink-indicator'));
 assert.equal(await bar('Pencil'),'rgb(224, 64, 46)');assert.equal(await bar('Ballpoint'),'rgb(59, 176, 78)');
 // Other sizes: nothing overlaps or spills, and the dot is never closer to one neighbour by more than a pixel when space is tight.
 for(const [w,h] of [[375,812],[390,844],[393,852],[402,874],[440,956],[932,430],[1366,1024]]){await page.setViewportSize({width:w,height:h});await page.waitForTimeout(250);m=await measure(page);
  assert(m.inside,'tools stay inside the toolbar at '+w);assert(m.left>=1.5&&m.right>=1.5,'colour dot clear of its neighbours at '+w+': '+m.left+' / '+m.right);
  if(w<h)assert(Math.abs(m.left-m.right)<=0.6,'colour dot centred at '+w+': '+m.left+' / '+m.right);
  for(const [top,hh] of m.hist){assert.equal(hh,m.itemH);assert(Math.abs(top-m.itemTop)<=0.5)}}
 console.log(name+': PASS toolbar tidy (even gaps, centred colour dot, Undo/Redo size, Eraser bar, own colours)');
 }finally{await browser.close()}}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 try{for(const [name,engine] of [['chromium',chromium],['webkit',webkit]])await run(engine,name,url)}finally{server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
