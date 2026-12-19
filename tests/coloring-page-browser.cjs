// Build 107: Coloring Page and Dual Velocity decals.
// Uses a test colouring page (tests/fixtures-coloring-page.png: a circle, a star, a house, a box with grey shading,
// a box with a 2 px gap and a box with a 30 px gap) and the built-in motorcycle. Every check is measured: fill areas,
// pixels read from the canvas, and pixels read from real screenshots (so the blending on screen is checked, not assumed).
// Run from repository root: node tests/coloring-page-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{let n=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(n==='/')n='/index.html';
 const ok=['/index.html','/sw.js','/manifest.webmanifest','/icon.svg','/apple-touch-icon.png','/icon-192.png'].includes(n)||/^\/coloring\/(decals\/)?[a-z0-9-]+\.png$/.test(n);
 const f=path.join(root,n);if(!ok||!fs.existsSync(f)){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(f)],'Cache-Control':'no-store'});res.end(fs.readFileSync(f))});
// A small PNG reader for screenshots and exported pictures (8-bit RGB or RGBA).
function readPng(buf){let p=8,w,h,ct,idat=[];while(p<buf.length){const len=buf.readUInt32BE(p),type=buf.toString('ascii',p+4,p+8),d=buf.subarray(p+8,p+8+len);if(type==='IHDR'){w=d.readUInt32BE(0);h=d.readUInt32BE(4);ct=d[9];assert.equal(d[8],8)}else if(type==='IDAT')idat.push(d);else if(type==='IEND')break;p+=12+len}
 const bpp=ct===6?4:ct===2?3:0;assert(bpp,'colour type '+ct);const raw=zlib.inflateSync(Buffer.concat(idat)),stride=w*bpp,out=Buffer.alloc(w*h*4);let prev=Buffer.alloc(stride);
 for(let y=0;y<h;y++){const f=raw[y*(stride+1)],line=Buffer.from(raw.subarray(y*(stride+1)+1,(y+1)*(stride+1)));for(let i=0;i<stride;i++){const a=i>=bpp?line[i-bpp]:0,b=prev[i],c=i>=bpp?prev[i-bpp]:0;let v=line[i];
   if(f===1)v+=a;else if(f===2)v+=b;else if(f===3)v+=(a+b)>>1;else if(f===4){const pp=a+b-c,pa=Math.abs(pp-a),pb=Math.abs(pp-b),pc=Math.abs(pp-c);v+=pa<=pb&&pa<=pc?a:pb<=pc?b:c}line[i]=v&255}
  for(let x=0;x<w;x++){for(let k=0;k<3;k++)out[(y*w+x)*4+k]=line[x*bpp+k];out[(y*w+x)*4+3]=bpp===4?line[x*bpp+3]:255}prev=line}
 return {w,h,at:(x,y)=>{x=Math.round(x);y=Math.round(y);const i=(y*w+x)*4;return [out[i],out[i+1],out[i+2],out[i+3]]}}}
const near=(a,b,t)=>a.slice(0,3).every((v,i)=>Math.abs(v-b[i])<=t);
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
async function run(engine,name,url){const browser=await engine.launch();try{
 const context=await browser.newContext({viewport:{width:430,height:932},hasTouch:true,acceptDownloads:true}),page=await context.newPage();const errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept().catch(()=>{})});
 const ready=()=>page.waitForFunction(()=>window.skPageChooser&&window.skAddPage&&window.skStatusBar&&document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('available slots'));
 await page.goto(url);await ready();
 const st={};const restage=async()=>Object.assign(st,await page.locator('#stage').boundingBox());await restage();   // Build 108: the paper takes the page's shape, so where it sits is read again when that can change
 const screen=async()=>readPng(await page.screenshot());
 const tool=id=>page.evaluate(id=>document.getElementById(id).click(),id);
 const fills=()=>page.evaluate(()=>strokes.filter(s=>s.tool==='fill').map(s=>s.fill.n));
 const tap=async(x,y)=>{await page.mouse.click(x,y);await page.waitForTimeout(80)};
 const waitFills=n=>page.waitForFunction(n=>strokes.filter(s=>s.tool==='fill').length===n,n,{timeout:8000});
 // where a point of the test page (u,v in its own 1000 x 1400 pixels) is on screen
 const pageAt=async(u,v)=>{await restage();const p=await page.evaluate(()=>window.skPages()[0]);return [st.x+p.x-p.w/2+u*p.w/1000,st.y+p.y-p.h/2+v*p.h/1400,p.w/1000]};

 // ---- 1. Tools menu: Coloring Page has its icon and opens the chooser; the menu closes ----
 await page.locator('#sk-master-tools').click();const entry=page.locator('.sk-master-menu button').filter({hasText:/^\s*Coloring Page\s*$/}).first();
 assert.equal(await entry.locator('svg').count(),1,'Coloring Page has an icon in the Tools menu');
 assert.equal(await entry.evaluate(e=>getComputedStyle(e).fontSize),await page.locator('.sk-master-menu button').filter({hasText:/^\s*Pencil\s*$/}).first().evaluate(e=>getComputedStyle(e).fontSize),'same text size as the other entries');
 assert.equal(await page.locator('.sk-master-menu button').filter({hasText:/^\s*Add Photo\s*$/}).first().evaluate(e=>getComputedStyle(e).fontSize),'15px','Add Photo matches the other entries too');
 await entry.click();const pop=page.locator('#sk-page-pop');assert.equal(await pop.isVisible(),true,'chooser opens');assert.equal(await page.locator('#sk-master-menu').isHidden(),true,'and the Tools menu closes');
 assert.equal(await pop.locator('[data-a=remove]').isHidden(),true,'no Remove while there is no page');
 assert.equal(await pop.locator('[data-page=motorcycle] img').evaluate(i=>i.complete&&i.naturalWidth),1536,'the motorcycle preview loads');

 // ---- 2. Your own page (PNG): fitted, centred, locked; nothing else changes ----
 await pop.locator('[data-a=close]').click();assert.equal(await pop.isHidden(),true);
 await page.setInputFiles('#sk-page-file',path.join(__dirname,'fixtures-coloring-page.png'));await page.waitForFunction(()=>window.skPages().length===1);await page.waitForTimeout(60);await restage();
 let P=await page.evaluate(()=>window.skPages()[0]);const W=await page.evaluate(()=>document.getElementById('stage').clientWidth),H=await page.evaluate(()=>document.getElementById('stage').clientHeight);
 assert(Math.abs(P.x-W/2)<.5&&Math.abs(P.y-H/2)<.5,'centred');assert(Math.abs(P.w/P.h-1000/1400)<.002,'keeps its shape');assert(Math.abs(P.w-(W-8))<.5||Math.abs(P.h-(H-8))<.5,'as large as the paper allows');
 assert.equal(await page.evaluate(()=>window.skPages()[0].locked),true,'locked so it cannot be dragged by accident');
 assert.equal(await page.evaluate(()=>document.querySelectorAll('#objects image').length),0,'not drawn in the object layer');assert.equal(await page.evaluate(()=>document.querySelectorAll('#sk-page-lines image').length),1,'drawn in the page layer');
 assert.deepEqual(await page.evaluate(()=>{const l=getComputedStyle(document.getElementById('sk-page-lines'));return [l.mixBlendMode,l.pointerEvents,+l.zIndex>+getComputedStyle(document.getElementById('pad')).zIndex]}),['multiply','none',true],'multiplied on top of the paint, never takes a touch');

 // ---- 3. Fill stays inside the page's lines ----
 await tool('filltool');const k=P.w/1000,inner=(r)=>Math.PI*(r*k)**2*4;   // fill sizes are counted on a 2x grid
 await page.evaluate(()=>window.skUseColor('#d9483b'));let [x,y]=await pageAt(300,300);await tap(x,y);await waitFills(1);
 let n=(await fills())[0],want=inner(176-2/k);assert(Math.abs(n/want-1)<.12,'circle: the paint fills the circle and stops at its line: '+n+' vs '+Math.round(want));
 const inkA=(x,y)=>page.evaluate(([x,y])=>{const c=document.getElementById('pad'),r=c.getBoundingClientRect(),q=c.width/r.width;return c.getContext('2d').getImageData(Math.round((x-r.left)*q),Math.round((y-r.top)*q),1,1).data[3]},[x,y]);
 [x,y]=await pageAt(300,300);assert.equal(await inkA(x,y),255,'inside the circle is painted');[x,y]=await pageAt(500,300);assert.equal(await inkA(x,y),0,'just outside the circle is not');[x,y]=await pageAt(300,520);assert.equal(await inkA(x,y),0,'nor below it');
 // the grey shading inside a box is not a border: one tap fills the whole box, shaded part included
 await page.evaluate(()=>window.skUseColor('#2a6fdb'));[x,y]=await pageAt(780,630);await tap(x,y);await waitFills(2);n=(await fills())[1];want=(272*k)*(272*k)*4;
 assert(Math.abs(n/want-1)<.12,'shaded box fills completely (grey shading is not a border): '+n+' vs '+Math.round(want));
 // a 2 px gap holds; a 30 px gap lets the paint out (closing big gaps is not attempted: it would also close real openings)
 await page.evaluate(()=>window.skUseColor('#3bb04e'));[x,y]=await pageAt(780,1050);await tap(x,y);await waitFills(3);n=(await fills())[2];want=(272*k)*(252*k)*4;assert(Math.abs(n/want-1)<.12,'box with a 2 px gap holds the paint: '+n+' vs '+Math.round(want));
 await page.evaluate(()=>window.skUseColor('#f2b632'));[x,y]=await pageAt(350,1190);await tap(x,y);await waitFills(4);n=(await fills())[3];want=(392*k)*(272*k)*4;assert(n>want*3,'box with a 30 px gap: the paint runs out, as expected: '+n+' vs box '+Math.round(want));
 await page.locator('[data-history-command="undo"]').click();await waitFills(3);
 // house: roof, wall and door are three separate areas
 await page.evaluate(()=>window.skUseColor('#7a3fc0'));[x,y]=await pageAt(350,600);await tap(x,y);await waitFills(4);[x,y]=await pageAt(220,760);await tap(x,y);await waitFills(5);
 [x,y]=await pageAt(350,880);assert.equal(await inkA(x,y),0,'the door is its own area');

 // ---- 4. On screen the lines stay dark on top of the paint, in drawing mode and in Select / Move ----
 const lineChecks=async(label)=>{const s=await screen();let [x,y]=await pageAt(480,300);assert(Math.max(...s.at(x,y).slice(0,3))<90,label+': circle line is dark over the paint: '+s.at(x,y));
  [x,y]=await pageAt(300,300);assert(near(s.at(x,y),hex('#d9483b'),6),label+': inside the circle shows the paint: '+s.at(x,y));
  [x,y]=await pageAt(780,630);assert(near(s.at(x,y),hex('#2a6fdb').map(v=>v*209/255),8),label+': the grey shading shows through the paint, as on paper: '+s.at(x,y));
  [x,y]=await pageAt(500,300);assert(near(s.at(x,y),[255,255,255],3),label+': unpainted paper stays white: '+s.at(x,y))};
 await lineChecks('drawing mode');
 await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Transform tool window',exact:true}).click();await page.evaluate(()=>document.querySelector('.skpanel[aria-label="Transform"] .sk-select-move').click());
 for(const b of await page.locator('.skpanel:not([hidden]) .sk-palette-title button[aria-label^="Close"]').all())await b.click();
 await lineChecks('Select / Move');await tool('filltool');

 // ---- 5. Zoom: the page layer moves with the paper ----
 await page.evaluate(()=>window.skSetZoom(2,-150,-200));await page.waitForTimeout(400);
 assert.equal(await page.evaluate(()=>document.getElementById('sk-page-lines').style.transform),await page.evaluate(()=>document.getElementById('objects').style.transform),'same zoom as the paper');
 {await restage();const s=await screen(),p=await page.evaluate(()=>window.skPages()[0]),zx=(u,v)=>[st.x-150+2*(p.x-p.w/2+u*p.w/1000),st.y-200+2*(p.y-p.h/2+v*p.h/1400)];let [x,y]=zx(480,300);assert(Math.max(...s.at(x,y).slice(0,3))<90,'zoomed: line still dark at its place: '+s.at(x,y));[x,y]=zx(300,300);assert(near(s.at(x,y),hex('#d9483b'),6),'zoomed: paint still inside: '+s.at(x,y))}
 await page.evaluate(()=>window.skSetZoom(1,0,0));await page.waitForTimeout(300);

 // ---- 6. Turning the phone: the page stays with its paint ----
 await page.setViewportSize({width:932,height:430});await page.waitForTimeout(600);await restage();
 {P=await page.evaluate(()=>window.skPages()[0]);const s=await screen(),sb=await page.locator('#stage').boundingBox(),at=(u,v)=>[sb.x+P.x-P.w/2+u*P.w/1000,sb.y+P.y-P.h/2+v*P.h/1400];let [x,y]=at(300,300);assert(near(s.at(x,y),hex('#d9483b'),6),'landscape: paint still inside the circle: '+s.at(x,y));
  [x,y]=at(480,300);assert(Math.max(...s.at(x,y).slice(0,3))<100,'landscape: circle line still over its edge: '+s.at(x,y));[x,y]=at(500,300);assert(near(s.at(x,y),[255,255,255],8),'landscape: outside still clean: '+s.at(x,y))}
 await page.setViewportSize({width:430,height:932});await page.waitForTimeout(600);await restage();P=await page.evaluate(()=>window.skPages()[0]);assert(Math.abs(P.w/P.h-1000/1400)<.003,'back in portrait the page has its shape again');

 // ---- 7. Stay inside the lines with a brush ----
 await page.evaluate(()=>{document.getElementById('brushtool').click();window.skPaint.dry(0);window.skStayInside(true);window.skUseColor('#ff7aa8')});await page.waitForTimeout(700);
 const n0=await page.evaluate(()=>strokes.length);[x,y]=await pageAt(700,300);const [x2]=await pageAt(960,300);await page.mouse.move(x,y);await page.mouse.down();for(let i=1;i<=12;i++)await page.mouse.move(x+(x2-x)*i/12,y);await page.mouse.up();
 await page.waitForFunction(n=>strokes.length===n+1&&strokes[n].clip,n0,{timeout:6000});await page.waitForTimeout(200);[x,y]=await pageAt(720,300);assert.equal(await inkA(x,y),255,'brush paint inside the star');[x,y]=await pageAt(940,300);assert.equal(await inkA(x,y),0,'and none outside it');
 await page.evaluate(()=>window.skStayInside(false));

 // ---- 8. Eyedropper reads the page as seen ----
 [x,y]=await pageAt(480,300);assert(Math.max(...hex(await page.evaluate(([x,y])=>window.skDropper.colorAt(x,y),[x,y])))<90,'eyedropper on a line: dark');
 [x,y]=await pageAt(300,300);assert(near(hex(await page.evaluate(([x,y])=>window.skDropper.colorAt(x,y),[x,y])),hex('#d9483b'),6),'eyedropper inside: the paint');

 // ---- 9. Decals ----
 await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Stickers tool window',exact:true}).click();
 assert.equal(await page.locator('.sk-decals button[data-decal]').count(),18,'18 decals in the Stickers window');
 for(const im of await page.locator('.sk-decals img').all()){await im.scrollIntoViewIfNeeded();assert((await im.evaluate(i=>new Promise(r=>i.complete?r(i.naturalWidth):i.onload=()=>r(i.naturalWidth))))>100,'decal preview loads')}
 await page.locator('.sk-decals button[data-decal="number-67"]').click();await page.waitForFunction(()=>window.skDecals().length===1);
 assert.equal(await page.locator('.skpanel[aria-label="Stickers"]').isHidden(),true,'the window closes after adding');assert.equal(await page.evaluate(()=>window.skStatusBar.text()).then(t=>t.startsWith('Select / Move · Decal: Number 67')),true,'the decal is selected, ready to move');
 // drag it so its middle sits on the painted circle, then back to drawing
 let D=await page.evaluate(()=>window.skDecals()[0]);[x,y]=await pageAt(300,300);await page.mouse.move(st.x+D.x,st.y+D.y);await page.mouse.down();await page.mouse.move((st.x+D.x+x)/2,(st.y+D.y+y)/2,{steps:5});await page.mouse.move(x,y,{steps:5});await page.mouse.up();
 D=await page.evaluate(()=>window.skDecals()[0]);assert(Math.abs(st.x+D.x-x)<2&&Math.abs(st.y+D.y-y)<2,'the decal moved where it was dragged');
 await tool('pen');await page.waitForTimeout(300);
 {const s=await screen(),c=s.at(st.x+D.x,st.y+D.y),cnt=(()=>{let white=0,red=0;for(let dx=-D.w/2;dx<D.w/2;dx+=2)for(let dy=-D.h/2;dy<D.h/2;dy+=2){const q=s.at(st.x+D.x+dx,st.y+D.y+dy);if(q[0]>240&&q[1]>240&&q[2]>240)white++;if(near(q,[210,20,30],60))red++}return {white,red}})();
  assert(cnt.white>40,'the decal\'s white numbers show on top of the red paint: '+JSON.stringify(cnt))}
 assert.deepEqual(await page.evaluate(()=>[+getComputedStyle(document.getElementById('sk-decals')).zIndex,getComputedStyle(document.getElementById('sk-decals')).pointerEvents]),[4,'none'],'decal layer above the page lines and the paint, never takes a touch');
 {// eyedropper picture vs screen, averaged over a 5 x 5 patch on the decal (single pixels on a sharp edge round differently)
  const s=await screen(),pts=[];for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)pts.push([st.x+D.x+i*D.w/10,st.y+D.y+j*D.h/10]);
  const drop=await page.evaluate(async pts=>{const out=[];for(const [x,y] of pts)out.push(await window.skDropper.colorAt(x,y));return out},pts);
  /* Build 108: judged point by point. The decal is black lettering on white, so a point that lands on a letter's edge can round to either side in the two pictures; an average over 25 such points swung by up to 16 levels with where the paper sits. Most points must match closely, and the colours seen are the decal's (not the paint under it). */const pairs=pts.map(([x,y],i)=>[hex(drop[i]),s.at(x,y)]),same=pairs.filter(([a,b])=>near(a,b,12)).length;assert(same>=20,'eyedropper sees the decal as on screen at '+same+' of 25 points: '+JSON.stringify(pairs.map(([a,b])=>[a,b.slice(0,3)])))}
 await page.locator('[data-history-command="undo"]').click();await page.waitForTimeout(150);D=await page.evaluate(()=>window.skDecals()[0]);assert(Math.abs(st.x+D.x-x)>5,'Undo takes the move back');
 await page.locator('[data-history-command="undo"]').click();await page.waitForFunction(()=>window.skDecals().length===0);await page.locator('[data-history-command="redo"]').click();await page.waitForFunction(()=>window.skDecals().length===1);
 await page.locator('[data-history-command="redo"]').click();await page.waitForTimeout(150);D=await page.evaluate(()=>window.skDecals()[0]);assert(Math.abs(st.x+D.x-x)<2,'Undo and Redo of a decal');

 // ---- 10. Refresh keeps the page, the paint and the decal ----
 const before=await screen(),spots=[[300,300],[480,300],[780,630],[500,300]];const spotXY=[];for(const [u,v] of spots)spotXY.push(await pageAt(u,v));spotXY.push([st.x+D.x,st.y+D.y]);
 const snap=await page.evaluate(()=>JSON.stringify({p:window.skPages(),d:window.skDecals(),f:strokes.length}));
 await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()&&f.url().includes('sk-recover='),timeout:45000}),page.evaluate(()=>document.getElementById('sk-refresh').click())]);
 await page.waitForFunction(()=>!new URL(location.href).searchParams.has('sk-recover'),null,{timeout:20000});await ready();await page.waitForFunction(()=>window.skPages().length===1&&window.skDecals().length===1,null,{timeout:20000});await page.waitForTimeout(60);await restage();await page.evaluate(()=>window.skPagesReady());await page.waitForTimeout(700);
 assert.equal(await page.evaluate(()=>JSON.stringify({p:window.skPages(),d:window.skDecals(),f:strokes.length})),snap,'page, decal and paint all come back after Refresh');
 {const after=await screen();for(const [x,y] of spotXY)assert(near(after.at(x,y),before.at(x,y),6),'same on screen after Refresh at '+[x,y].map(Math.round)+': '+after.at(x,y)+' vs '+before.at(x,y))}

 // ---- 11. Export PNG and Save / Open Project (Chromium can catch the downloaded files) ----
 if(name==='chromium'){
  const [dl]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Export PNG').click())]);const png=readPng(fs.readFileSync(await dl.path()));
  const q=png.w/W;let [x,y]=await pageAt(480,300);assert(Math.max(...png.at((x-st.x)*q,(y-st.y)*q).slice(0,3))<90,'exported picture: lines on top');[x,y]=await pageAt(300,300);
  const ctr=png.at((st.x+D.x-st.x)*q,(st.y+D.y-st.y)*q),scr=(await screen()).at(st.x+D.x,st.y+D.y);assert(near(ctr,scr,12),'exported picture: decal on top, as on screen: '+ctr+' vs '+scr);
  const [pj]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Save Project').click())]);const saved=fs.readFileSync(await pj.path(),'utf8'),proj=JSON.parse(saved);
  assert.equal(proj.items.filter(o=>o.page).length,1,'the page is in the saved project');assert.equal(proj.items.filter(o=>o.decal).length,1,'and the decal');assert(proj.items.find(o=>o.page).src.startsWith('data:image/png;base64,'),'with its picture');
  await page.evaluate(()=>{window.skRemovePages();document.getElementById('clearobjects').click();strokes.length=0;render()});await page.waitForFunction(()=>window.skPages().length===0&&window.skDecals().length===0);await page.waitForTimeout(60);await restage();
  await page.setInputFiles("input[accept='.sketchpad,.json,application/json']",{name:'colouring.sketchpad',mimeType:'application/json',buffer:Buffer.from(saved)});await page.waitForFunction(()=>window.skPages().length===1&&window.skDecals().length===1,null,{timeout:10000});await page.waitForTimeout(60);await restage();
  assert(!dialogs.some(m=>/Unable to open/i.test(m)),'the project opens: '+dialogs.join(' | '));assert.equal(await page.evaluate(()=>JSON.stringify({p:window.skPages(),d:window.skDecals()})),JSON.stringify({p:JSON.parse(snap).p,d:JSON.parse(snap).d}),'page and decal exactly as saved');
 }

 // ---- 11b. A JPG page (compression speckles) fills the same as the PNG ----
 await page.evaluate(()=>{strokes.length=0;render()});await page.setInputFiles('#sk-page-file',path.join(__dirname,'fixtures-coloring-page.jpg'));
 await page.waitForFunction(()=>window.skPages().length===1&&window.skPages()[0].src.length>1000);await page.waitForTimeout(60);await restage();await page.waitForTimeout(300);await tool('filltool');
 {const nf=(await fills()).length;let [x,y]=await pageAt(300,300);await tap(x,y);await waitFills(nf+1);const nJ=(await fills()).at(-1),wantJ=inner(176-2/k);assert(Math.abs(nJ/wantJ-1)<.12,'JPG page: circle fills to its line: '+nJ+' vs '+Math.round(wantJ));
  [x,y]=await pageAt(780,630);await tap(x,y);await waitFills(nf+2);const nB=(await fills()).at(-1),wantB=(272*k)*(272*k)*4;assert(Math.abs(nB/wantB-1)<.12,'JPG page: shaded box fills completely: '+nB+' vs '+Math.round(wantB))}
 // ---- 12. The built-in motorcycle replaces the page; Remove takes it away; Undo brings it back ----
 await page.locator('#sk-master-tools').click();await page.locator('.sk-master-menu button').filter({hasText:/^\s*Coloring Page\s*$/}).first().click();assert.equal(await pop.locator('[data-a=remove]').isVisible(),true,'Remove shows when there is a page');
 await pop.locator('[data-page=motorcycle]').click();await page.waitForFunction(()=>window.skPages().length===1&&window.skPages()[0].src.length>1000&&Math.abs(window.skPages()[0].w/window.skPages()[0].h-1.5)<.002,null,{timeout:10000});await page.waitForTimeout(60);await restage();
 assert.equal(await page.evaluate(()=>window.skPages().length),1,'one page at a time');
 // the motorcycle's parts are separate areas: the fuel tank fills without spilling into the seat or fairing
 // a new page keeps the paint already on the paper (by design); clear it so the motorcycle starts clean
 await page.evaluate(()=>{strokes.length=0;render()});await tool('filltool');await page.evaluate(()=>window.skUseColor('#d9483b'));const M=await page.evaluate(()=>window.skPages()[0]),mAt=(u,v)=>[st.x+M.x-M.w/2+u*M.w/1536,st.y+M.y-M.h/2+v*M.h/1024];
 const nf=(await fills()).length;[x,y]=mAt(760,270);await tap(x,y);await waitFills(nf+1);n=(await fills()).at(-1);assert(n>1500&&n<30000,'motorcycle tank: a part, not the whole page: '+n);
 [x,y]=mAt(520,330);assert.equal(await inkA(x,y),0,'the seat beside it is untouched');
 await page.locator('#sk-master-tools').click();await page.locator('.sk-master-menu button').filter({hasText:/^\s*Coloring Page\s*$/}).first().click();await pop.locator('[data-a=remove]').click();await page.waitForFunction(()=>window.skPages().length===0);await page.waitForTimeout(60);await restage();
 await page.locator('[data-history-command="undo"]').click();await page.waitForFunction(()=>window.skPages().length===1);await page.waitForTimeout(60);await restage();
 // ---- 13. Fill never uses the borders of a page that has just been replaced (this failed before Build 107) ----
 for(let r=0;r<3;r++){await page.setInputFiles('#sk-page-file',path.join(__dirname,'fixtures-coloring-page.png'));await page.waitForFunction(()=>window.skPages()[0]?.w/window.skPages()[0]?.h<1);await page.waitForTimeout(60);await restage();
  await page.evaluate(()=>{document.getElementById('filltool').click();strokes.length=0;render()});await page.evaluate(()=>window.skFillAt(5,5));
  await page.evaluate(()=>window.skPageChooser.builtin('motorcycle'));await page.waitForFunction(()=>Math.abs(window.skPages()[0].w/window.skPages()[0].h-1.5)<.002);
  await page.waitForTimeout(60);await restage();const Q=await page.evaluate(()=>window.skPages()[0]),c0=await page.evaluate(()=>strokes.filter(s=>s.tool==='fill').length);await page.mouse.click(st.x+Q.x-Q.w/2+760*Q.w/1536,st.y+Q.y-Q.h/2+270*Q.h/1024);
  await page.waitForFunction(c0=>strokes.filter(s=>s.tool==='fill').length===c0+1,c0,{timeout:8000});const nT=await page.evaluate(()=>strokes.filter(s=>s.tool==='fill').at(-1).fill.n);
  assert(nT<30000,'round '+r+': the tap right after the page changed used the new page\'s borders: '+nT)}
 assert.deepEqual(errors,[],'no script errors: '+errors.join(' | '));
 console.log(name+': PASS coloring page (menu, own PNG page, fill areas inside lines, shading not a border, 2 px gap holds, lines on top in both modes, zoom, turning the phone, stay inside with a brush, eyedropper, 18 decals above paint, undo/redo, Refresh'+(name==='chromium'?', export PNG, save/open project':'')+', JPG page, motorcycle parts, replace/remove/undo, no stale borders after a page change)');
 }finally{await browser.close()}}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 try{for(const [name,engine] of [['chromium',chromium],['webkit',webkit]])if(!process.env.ENGINE||process.env.ENGINE===name)await run(engine,name,url)}finally{server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
