// Build 111: the Tools menu keeps a manageable size and its corner is always reachable.
// Steve's report (Dec 19, 7:10 pm): dragged all the way up the menu stretched very long; dragged down it ran under the
// status bar, and its corner could not be reached to shrink it.
// Checks (Chromium and WebKit, phone upright and turned): opens at most 60% of the space; moving it never changes its size;
// it stops at the toolbar and above the status bar, so the bottom edge and corner handles are always on screen; the corner
// and bottom edge resize it (min 160 px tall, 220 px wide); the handles don't close the menu; size and place are kept after
// reload; double-tapping the title puts it back.
// Run from repository root: node tests/tools-menu-size-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const name=files[new URL(req.url,'http://localhost').pathname];if(!name){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,name)))});
async function run(engine,name,url){const browser=await engine.launch();try{
 const context=await browser.newContext({viewport:{width:396,height:858},hasTouch:true}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.waitForFunction(()=>document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('visible'));
 const M=()=>page.evaluate(()=>{const m=document.getElementById('sk-master-menu'),q=m.getBoundingClientRect(),sb=document.getElementById('sk-statusbar').getBoundingClientRect(),tb=document.querySelector('.sk-toolbar').getBoundingClientRect(),c=document.getElementById('sk-master-grip-c').getBoundingClientRect(),e=document.getElementById('sk-master-grip-s').getBoundingClientRect();return {open:!m.hidden,top:q.top,h:q.height,w:q.width,bottom:q.bottom,right:q.right,sbTop:sb.top,tbBottom:tb.bottom,vw:innerWidth,c:{x:c.left,y:c.top,w:c.width,h:c.height,hidden:document.getElementById('sk-master-grip-c').hidden},e:{x:e.left,y:e.top,w:e.width,h:e.height}}});
 const drag=async(x0,y0,x1,y1)=>{await page.mouse.move(x0,y0);await page.mouse.down();await page.mouse.move((x0+x1)/2,(y0+y1)/2,{steps:6});await page.mouse.move(x1,y1,{steps:6});await page.mouse.up();await page.waitForTimeout(150)};
 const onScreen=(m,l)=>{assert(m.open,l+': menu still open');assert(m.top>=m.tbBottom-.5,l+': below the toolbar');assert(m.bottom<=m.sbTop+.5,l+': above the status bar: '+m.bottom+' / '+m.sbTop);
  assert(!m.c.hidden&&m.c.y>=m.top&&m.c.y+m.c.h<=m.sbTop+.5&&m.c.x+m.c.w<=m.vw+.5,l+': the corner handle is on screen and reachable');assert(m.e.y+m.e.h<=m.sbTop+.5&&m.e.w>40,l+': the bottom edge handle is reachable')};
 await page.locator('#sk-master-tools').click();await page.waitForTimeout(300);let m=await M();const space=m.sbTop-6-(m.tbBottom+4);onScreen(m,'opened');assert(m.h<=space*.6+2,'opens at most 60% of the space: '+m.h+' of '+space);const H=m.h;
 // Steve: drag it all the way down, then all the way up — its size does not change
 let t=await page.locator('#sk-master-menu').boundingBox();await drag(t.x+60,t.y+20,t.x+60,850);m=await M();onScreen(m,'dragged down');assert(Math.abs(m.h-H)<1,'dragging down does not change its size: '+m.h);
 t=await page.locator('#sk-master-menu').boundingBox();await drag(t.x+60,t.y+20,t.x+60,5);m=await M();onScreen(m,'dragged up');assert(Math.abs(m.h-H)<1,'dragging up does not stretch it: '+m.h);
 t=await page.locator('#sk-master-menu').boundingBox();await drag(t.x+60,t.y+20,t.x+60,850);m=await M();onScreen(m,'down again');
 // shrink it by the corner from down there
 await drag(m.c.x+13,m.c.y+13,m.c.x-90,m.c.y-200);m=await M();onScreen(m,'corner shrink');assert(m.h<H-150&&m.w<=306,'the corner made it smaller: '+m.w+'x'+m.h);const small={w:m.w,h:m.h};
 // smaller than the minimum is not possible
 await drag(m.c.x+13,m.c.y+13,m.c.x-400,m.c.y-600);m=await M();onScreen(m,'tiny');assert(m.h>=159.5&&m.w>=219.5,'never smaller than 220 x 160: '+m.w+'x'+m.h);
 // the bottom edge makes it taller, but not past the status bar
 await drag(m.e.x+m.e.w/2,m.e.y+7,m.e.x+m.e.w/2,m.e.y+250);m=await M();onScreen(m,'edge grow');assert(m.h>300,'the bottom edge made it taller: '+m.h);
 t=await page.locator('#sk-master-menu').boundingBox();await drag(t.x+60,t.y+20,t.x+60,5);m=await M();const kept={w:m.w,h:m.h,top:m.top};
 // the list inside still scrolls, and the handles stay put
 await page.locator('#sk-master-menu').evaluate(el=>el.scrollTop=200);await page.waitForTimeout(100);const m2=await M();assert(Math.abs(m2.c.y-m.c.y)<1,'the corner does not scroll away');
 // reload: kept
 await page.reload();await page.waitForFunction(()=>document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('visible'));await page.locator('#sk-master-tools').click();await page.waitForTimeout(300);m=await M();onScreen(m,'after reload');assert(Math.abs(m.w-kept.w)<1&&Math.abs(m.h-kept.h)<1&&Math.abs(m.top-kept.top)<1,'size and place kept after reload');
 // turned: still fits, handles reachable
 await page.setViewportSize({width:858,height:396});await page.waitForTimeout(500);if(!(await M()).open){await page.locator('#sk-master-tools').click();await page.waitForTimeout(300)}m=await M();onScreen(m,'turned');
 await page.setViewportSize({width:396,height:858});await page.waitForTimeout(500);if(!(await M()).open){await page.locator('#sk-master-tools').click();await page.waitForTimeout(300)}
 // double-tap the title: back to the starting size and place
 const tb=await page.locator('#sk-master-menu').boundingBox();await page.mouse.dblclick(tb.x+60,tb.y+20);await page.waitForTimeout(200);m=await M();onScreen(m,'reset');assert(Math.abs(m.h-H)<2,'double-tap puts the size back: '+m.h);
 // the menu still works: a tap on an item opens its window
 await page.getByRole('button',{name:'Open Colors tool window',exact:true}).click();await page.waitForTimeout(200);assert(await page.evaluate(()=>window.skOpenWindows().includes('Colors')),'menu item still opens its window');
 assert.deepEqual(errors,[],'no page errors');
 console.log(name+': PASS Tools menu size (opens at 60% at most, moving never stretches it, stays above the status bar, corner and edge always reachable, resize min 220x160, kept after reload, turned, double-tap reset)');
}finally{await browser.close()}}
server.listen(0,'127.0.0.1',async()=>{const url='http://127.0.0.1:'+server.address().port+'/';let code=0;
 for(const [e,n] of [[chromium,'chromium'],[webkit,'webkit']]){try{await run(e,n,url)}catch(err){code=1;console.error(n+': FAIL',err.message)}}server.close();process.exit(code)});
