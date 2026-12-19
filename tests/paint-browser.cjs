// Paint: Round brush, Flat brush, Paint opacity (Build 102); own brush sizes, Dry brush and Brush settings (Build 103).
// Every check is a measurement: pixel colours, stroke widths, counts and timings. No screenshots are judged by eye.
// Run from repository root: node tests/paint-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const name=files[new URL(req.url,'http://localhost').pathname];if(!name){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,name)))});
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const over=(top,a,under=[255,255,255])=>top.map((v,i)=>v*a+under[i]*(1-a));           // one coat of paint at opacity a over a colour
const close=(got,want,tol)=>got.slice(0,3).every((v,i)=>Math.abs(v-want[i])<=tol);
async function run(engine,name,url){const browser=await engine.launch();try{
 const context=await browser.newContext({viewport:{width:430,height:932},hasTouch:true}),page=await context.newPage();const errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept().catch(()=>{})});
 const ready=()=>page.waitForFunction(()=>window.skPaint&&window.skUseColor&&document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('available slots'));
 await page.goto(url);await ready();
 const pick=async n=>{await page.locator('#sk-master-tools').click();await page.locator('.sk-master-menu button').filter({hasText:new RegExp('^\\s*'+n+'\\s*$')}).first().click()};
 const st=await page.locator('#stage').boundingBox(),X=v=>st.x+v,Y=v=>st.y+v;
 const draw=async(pts,ms=0)=>{await page.mouse.move(X(pts[0][0]),Y(pts[0][1]));await page.mouse.down();for(const p of pts.slice(1)){await page.mouse.move(X(p[0]),Y(p[1]));if(ms)await page.waitForTimeout(ms)}await page.mouse.up()};
 const line=(x1,y1,x2,y2,n=30)=>Array.from({length:n+1},(_,i)=>[x1+(x2-x1)*i/n,y1+(y2-y1)*i/n]);
 // Pixel on the ink sheet at a paper position (CSS px), as [r,g,b,a].
 const px=(x,y)=>page.evaluate(([x,y])=>{const c=document.getElementById('pad'),r=c.getBoundingClientRect(),k=c.width/r.width;return [...c.getContext('2d').getImageData(Math.round(x*k),Math.round(y*k),1,1).data]},[x,y]);
 // What the eye sees there: the ink pixel over white paper.
 const seen=async(x,y)=>{const d=await px(x,y),a=d[3]/255;return d.slice(0,3).map(v=>v*a+255*(1-a))};
 // Thickness of paint along a line through (x,y) in direction (dx,dy), in CSS px: the longest run of covered pixels.
 const thick=(x,y,dx,dy)=>page.evaluate(([x,y,dx,dy])=>{const c=document.getElementById('pad'),r=c.getBoundingClientRect(),k=c.width/r.width,g=c.getContext('2d'),W=c.width,H=c.height,im=g.getImageData(0,0,W,H).data;let run=0,best=0;for(let t=-80;t<=80;t+=.25){const X=Math.round((x+dx*t)*k),Y=Math.round((y+dy*t)*k),on=X>=0&&Y>=0&&X<W&&Y<H&&im[(Y*W+X)*4+3]>60;if(on){run+=.25;if(run>best)best=run}else run=0}return best},[x,y,dx,dy]);
 // Put a stroke on the paper as plain data with exact timing (for exact measurements).
 const lay=(tool,color,size,alpha,pts,stepMs=16)=>page.evaluate(({tool,color,size,alpha,pts,stepMs})=>{const s={erase:false,tool,color,size,points:pts.map(([x,y],i)=>[x/w,y/h,.5,i*stepMs])};if(alpha<1)s.alpha=alpha;strokes.push(s);render()},{tool,color,size,alpha,pts,stepMs});
 const wipe=()=>page.evaluate(()=>{strokes.length=0;render()});
 const history=c=>page.evaluate(c=>document.querySelector('[data-history-command="'+c+'"]').click(),c);
 const fullRepaintDiff=()=>page.evaluate(()=>{const c=document.getElementById('pad'),ref=document.createElement('canvas');ref.width=c.width;ref.height=c.height;const g=ref.getContext('2d');g.setTransform(c.getContext('2d').getTransform());for(const s of strokes)paint(s,g);const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data,b=g.getImageData(0,0,c.width,c.height).data;let diff=0;
  // Compared as the eye sees it (paint over white paper) plus how much paint there is; the raw colour of a nearly clear pixel is not meaningful.
  // Up to 2 levels is rounding. Playwright's WebKit draws on the graphics chip, and a single edge pixel of a see-through stroke can come out
  // up to about 25 levels different depending on what else was drawn in the same batch (measured over 25 rounds: 1 pixel in 2 rounds, 11-13
  // levels; the same happens between two from-scratch repaints, so it is the engine, not the app). Fewer than 10 such pixels pass; any pixel
  // more than 40 levels (16%) off counts as 1000 and fails.
  for(let i=0;i<a.length;i+=4){const p=a[i+3]/255,q=b[i+3]/255;let e=Math.abs(a[i+3]-b[i+3]);for(let k=0;k<3;k++)e=Math.max(e,Math.abs((a[i+k]*p+255*(1-p))-(b[i+k]*q+255*(1-q))));if(e>40)diff+=1000;else if(e>2)diff++}return diff});
 const setSize=v=>page.evaluate(v=>{const s=document.getElementById('size');s.value=v;s.dispatchEvent(new Event('input',{bubbles:true}))},v);

 // ---- 1. The brushes are real tools: in the Tools menu, on the toolbar, with their own colour ----
 // Each brush owns its Size: a new brush starts wide (a pen's size would make it look like a pen), and the pens keep theirs.
 await setSize(6);await pick('Round brush');assert.equal(await page.evaluate(()=>drawTool),'brush');
 assert.deepEqual(await page.evaluate(()=>[document.getElementById('size').value,window.skPaint.size(),window.skPaint.dry(),window.skPaint.opacity()]),['14',14,25,100],'Round brush starts at Size 14, Dry brush 25%, full opacity');
 await pick('Flat brush');assert.deepEqual(await page.evaluate(()=>[document.getElementById('size').value,window.skPaint.dry()]),['12',35],'Flat brush starts at Size 12, Dry brush 35%');
 await pick('Pencil');assert.equal(await page.evaluate(()=>document.getElementById('size').value),'6','the pens kept their own size');
 await pick('Round brush');await setSize(20);await pick('Ballpoint');assert.equal(await page.evaluate(()=>document.getElementById('size').value),'6','changing the brush size leaves the pens alone');
 await page.locator('#sk-master-tools').click();await page.locator('.sk-master-menu button').filter({hasText:/^\s*Eraser\s*$/}).first().click();assert.equal(await page.evaluate(()=>document.getElementById('size').value),'6','the Eraser uses the pens\' size');
 await pick('Round brush');assert.equal(await page.evaluate(()=>document.getElementById('size').value),'20','the brush kept its size');
 await setSize(3);await pick('Flat brush');assert.equal(await page.evaluate(()=>document.getElementById('size').value),'12','each brush has its own size');
 // The measurements below are for a smooth (not dry) brush at Size 10.
 await page.evaluate(()=>{for(const t of ['brush','flatbrush']){window.skPaint.dry(0,t);window.skPaint.size(10,t)}});await pick('Round brush');assert.equal(await page.evaluate(()=>document.getElementById('size').value),'10');
 const dockBrush=page.locator('.sk-dock-item[data-tool-name="Round brush"]');assert.equal(await dockBrush.isVisible(),true,'Round brush is on the toolbar after choosing it');assert.equal(await dockBrush.locator('svg').count(),1,'with its icon');
 await page.evaluate(()=>window.skUseColor('#2a6fdb'));await pick('Flat brush');assert.equal(await page.evaluate(()=>drawTool),'flatbrush');await page.evaluate(()=>window.skUseColor('#d9483b'));
 await pick('Round brush');assert.equal(await page.evaluate(()=>document.getElementById('color').value),'#2a6fdb','Round brush kept its own colour');
 assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.sk-dock-item[data-tool-name="Round brush"] .sk-ink-indicator')).backgroundColor),'rgb(42, 111, 219)','its colour bar shows on the toolbar');

 // ---- 2. Drawing with a finger makes a paint stroke: solid colour at full opacity ----
 await draw(line(40,120,380,120),8);let s=await page.evaluate(()=>{const s=strokes[strokes.length-1];return {tool:s.tool,size:s.size,alpha:s.alpha,erase:s.erase,n:s.points.length}});
 assert.deepEqual([s.tool,s.size,s.alpha,s.erase],['brush',24,undefined,false],'a Round brush stroke at Size 10 is 24 wide, full opacity');
 assert.deepEqual(await px(210,120),[42,111,219,255],'solid paint in the middle of the stroke');
 // Tapered: fine at the start, full in the middle, a point at the end. (Measured top-to-bottom across the stroke.)
 await wipe();await lay('brush','#2a6fdb',24,1,line(40,120,380,120,85));
 const w0=await thick(44,120,0,1),wm=await thick(210,120,0,1),we=await thick(374,120,0,1),wend=await thick(379,120,0,1);
 assert(wm>=23&&wm<=26,'full width in the middle is about the brush size: '+wm);assert(w0>=7&&w0<=14,'starts fine: '+w0);assert(we<=7&&we>=1,'narrows toward the end: '+we);assert(wend<=4,'ends in a point: '+wend);
 assert(await thick(120,120,0,1)>=23,'full width is reached well before the middle');
 // A slow stroke lays down more paint than a fast one (same path, different speed).
 await wipe();await lay('brush','#2a6fdb',24,1,line(40,120,380,120,85),40);const slow=await thick(210,120,0,1);await wipe();await lay('brush','#2a6fdb',24,1,line(40,120,380,120,17),10);const fast=await thick(210,120,0,1);
 assert(slow-fast>=4,'slow stroke is fuller than a fast one: '+slow+' vs '+fast);assert(fast>=15,'a fast stroke still has body: '+fast);
 // A fast stroke with few points is still a smooth shape, not a row of beads: thickness changes gently along it.
 let prev=null,jump=0;for(let x=140;x<=280;x+=4){const t=await thick(x,120,0,1);if(prev!==null)jump=Math.max(jump,Math.abs(t-prev));prev=t}assert(jump<=1.25,'no beading along a fast stroke: largest step '+jump);
 // A single touch leaves a dot.
 await wipe();await page.mouse.click(X(200),Y(300));assert.equal((await px(200,300))[3],255,'one touch leaves a dot of paint');const dot=await thick(200,300,1,0);assert(dot>=17&&dot<=21,'dot size '+dot);

 // ---- 3. Flat brush: broad one way, thin the other ----
 await wipe();const SL=-.7,cx=Math.cos(SL),sy=Math.sin(SL);
 await lay('flatbrush','#d9483b',30,1,line(215-120*cx,400-120*sy,215+120*cx,400+120*sy,60));const thin=await thick(215,400,-sy,cx);
 await wipe();await lay('flatbrush','#d9483b',30,1,line(215+100*sy,400-100*cx,215-100*sy,400+100*cx,60));const broad=await thick(215,400,cx,sy);
 assert(thin>=5&&thin<=7.5,'along the slant the stroke is thin (a fifth of the brush): '+thin);assert(broad>=29&&broad<=32,'across the slant it is as broad as the brush: '+broad);
 // The edge of a flat stroke is a clean line: the same thickness all along a straight stroke, and the area of the swept bar.
 let lo=99,hi=0;for(let k=-60;k<=60;k+=6){const v=await thick(215-k*sy,400+k*cx,cx,sy);lo=Math.min(lo,v);hi=Math.max(hi,v)}assert(hi-lo<=1.5,'flat stroke thickness is steady along its length (within pixel-grid error): '+lo+' to '+hi);
 {const area=await page.evaluate(()=>{const c=document.getElementById('pad'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let a=0;for(let i=3;i<d.length;i+=4)a+=d[i]/255;return a/((c.width/c.getBoundingClientRect().width)**2)}),ideal=200*30+30*6;assert(Math.abs(area-ideal)/ideal<.015,'the flat stroke covers exactly the area the bar sweeps: '+area.toFixed(0)+' of '+ideal+' square px')}
 await wipe();await pick('Flat brush');await draw(line(60,400,360,400),6);s=await page.evaluate(()=>{const s=strokes[strokes.length-1];return [s.tool,s.size,s.alpha,s.dry]});assert.deepEqual(s,['flatbrush',30,undefined,undefined],'a Flat brush stroke at Size 10 is 30 wide');
 assert.deepEqual(await px(210,400),[217,72,59,255],'solid paint');const flatH=await thick(210,400,0,1);assert(flatH>=22&&flatH<=27,'a level stroke is part-way between thin and broad: '+flatH);

 // ---- 4. Paint opacity ----
 // The slider lives in the Colors box and in the Drawing window, only while a brush is in hand, and each brush keeps its own.
 await pick('Round brush');const chip=page.locator('#sk-color-chip'),pop=page.locator('#sk-color-pop');await chip.click();const row=pop.locator('.sk-brush-block [data-f=opacity]');
 assert.equal(await row.isVisible(),true,'Paint opacity shows in the Colors box for a brush');assert.equal(await row.locator('output').textContent(),'100%');
 await row.locator('input').evaluate(el=>{el.value='40';el.dispatchEvent(new Event('input',{bubbles:true}))});assert.equal(await row.locator('output').textContent(),'40%');assert.equal(await page.evaluate(()=>window.skPaint.opacity()),40);await pop.locator('.t button').click();
 await pick('Flat brush');assert.equal(await page.evaluate(()=>window.skPaint.opacity()),100,'Flat brush keeps its own opacity');
 await pick('Pencil');await chip.click();assert.equal(await pop.locator('.sk-brush-block').isVisible(),false,'no brush settings for a pencil');await pop.locator('.t button').click();
 await pick('Round brush');assert.equal(await page.evaluate(()=>window.skPaint.opacity()),40,'Round brush still at 40%');
 assert.equal(await page.evaluate(()=>{const r=document.querySelector('.skpanel[aria-label="Drawing"] .sk-brush-block');return r&&!r.hidden&&r.querySelector('[data-f=opacity] input').value}),'40','the Drawing window shows the same setting');
 // One coat: exactly 40% of the colour over white paper, the same everywhere inside the stroke.
 await wipe();await draw(line(40,120,380,120),8);assert.equal(await page.evaluate(()=>strokes[strokes.length-1].alpha),.4,'the stroke remembers 40%');
 const blue=rgb('#2a6fdb'),coat=over(blue,.4);assert(close(await seen(210,120),coat,2),'one coat at 40%: '+await seen(210,120)+' vs '+coat);assert(close(await seen(150,116),coat,2)&&close(await seen(260,125),coat,2),'even coat across the stroke');
 // A stroke that crosses itself does not darken at the crossing (it is one coat).
 await wipe();await lay('brush','#2a6fdb',24,.4,[...line(60,200,360,320,50),...line(360,320,360,200,20).slice(1),...line(360,200,60,320,50).slice(1)]);
 assert(close(await seen(210,260),coat,2),'crossing itself stays one coat: '+await seen(210,260));assert(close(await seen(120,224),coat,2),'arm of the stroke is the same coat');
 // Two separate strokes build up where they overlap: the second coat goes over the first.
 await wipe();await lay('brush','#2a6fdb',24,.4,line(60,260,360,260,60));await lay('brush','#2a6fdb',24,.4,line(210,160,210,360,40));
 const two=over(blue,.4,coat);assert(close(await seen(210,260),two,3),'two coats where strokes overlap: '+await seen(210,260)+' vs '+two);assert(close(await seen(120,260),coat,2),'one coat elsewhere');
 // A different colour over the top mixes by its opacity.
 await lay('flatbrush','#d9483b',30,.5,line(120,200,120,320,30));const mix=over(rgb('#d9483b'),.5,coat);assert(close(await seen(120,260),mix,3),'red at 50% over blue at 40%: '+await seen(120,260)+' vs '+mix);
 // What is on screen always equals a from-scratch repaint of every stroke.
 assert((await fullRepaintDiff())<10,'canvas matches a full repaint');

 // ---- 5. Paint behaves like every other stroke: Undo, Redo, Eraser, Stay inside the lines, rotation ----
 await wipe();await pick('Round brush');await draw(line(40,500,380,500),6);await draw(line(210,440,210,560),6);const base=over(blue,.4,coat);assert(close(await seen(210,500),base,3));
 await history('undo');assert(close(await seen(210,500),coat,2),'Undo takes off the second coat');assert.equal((await px(210,450))[3],0);
 await history('redo');assert(close(await seen(210,500),base,3),'Redo puts it back');assert((await fullRepaintDiff())<10,'matches a full repaint after undo and redo');
 await page.locator('#sk-master-tools').click();await page.locator('.sk-master-menu button').filter({hasText:/^\s*Eraser\s*$/}).first().click();await draw(line(300,470,300,530),6);assert.equal((await px(300,500))[3],0,'the Eraser removes paint');assert(close(await seen(120,500),coat,2),'and leaves the rest');
 await history('undo');assert(close(await seen(300,500),coat,2),'Undo brings back erased paint');
 await page.setViewportSize({width:932,height:430});await page.waitForTimeout(300);assert((await fullRepaintDiff())<10,'matches a full repaint after turning the phone');await page.setViewportSize({width:430,height:932});await page.waitForTimeout(300);assert((await fullRepaintDiff())<10,'and after turning it back');
 // Stay inside the lines keeps paint inside a pencil outline.
 await wipe();await pick('Pencil');await setSize(4);await draw([[60,620],[200,620],[200,760],[60,760],[60,621]],4);await page.evaluate(()=>window.skStayInside(true));await pick('Round brush');
 await page.waitForTimeout(600);await draw(line(100,690,330,690),8);await page.waitForFunction(()=>!!strokes[strokes.length-1].clip,null,{timeout:5000});await page.waitForTimeout(200);
 assert((await px(140,690))[3]>0,'paint inside the outline');assert.equal((await px(260,690))[3],0,'no paint outside the outline');await page.evaluate(()=>window.skStayInside(false));

 // ---- 6. The eyedropper reads paint as it looks on the paper ----
 await wipe();await lay('brush','#2a6fdb',24,.4,line(60,260,360,260,60));await pick('Pencil');await chip.click();await pop.locator('[data-a=pick]').click();await page.waitForFunction(()=>window.skDropper.ready());await page.touchscreen.tap(X(210),Y(260));
 const picked=rgb(await page.evaluate(()=>document.getElementById('color').value));assert(close(picked,coat,2),'eyedropper picks the see-through blue as seen: '+picked+' vs '+coat);

 // ---- 6b. Dry brush: the stroke is laid as hairs that run short of paint ----
 const cover=(x0,y0,x1,y1)=>page.evaluate(([x0,y0,x1,y1])=>{const c=document.getElementById('pad'),r=c.getBoundingClientRect(),k=c.width/r.width,d=c.getContext('2d').getImageData(Math.round(x0*k),Math.round(y0*k),Math.round((x1-x0)*k),Math.round((y1-y0)*k)).data;let n=0,mx=0;for(let i=3;i<d.length;i+=4){if(d[i]>60)n++;if(d[i]>mx)mx=d[i]}return {n,mx}},[x0,y0,x1,y1]);
 for(const [tool,size] of [['brush',24],['flatbrush',30]]){
  await wipe();await lay(tool,'#2a6fdb',size,1,line(40,300,390,300,88));const solid=await cover(40,270,390,330),sEarly=await cover(60,270,120,330),sLate=await cover(300,270,360,330);
  // Where a stroke starts seeds its hairs, so this is measured at five places, not one (a single place can pass or fail by luck).
  let share=0;for(const y of [280,290,300,305,310]){await wipe();await lay(tool,'#2a6fdb',size,1,line(40,y,390,y,88));const sol=await cover(40,y-30,390,y+30);await wipe();await page.evaluate(({tool,size,y})=>{strokes.push({erase:false,tool,color:'#2a6fdb',size,dry:.8,points:Array.from({length:89},(_,i)=>[(40+350*i/88)/w,y/h,.5,i*16])});render()},{tool,size,y});share+=(await cover(40,y-30,390,y+30)).n/sol.n/5}
  assert(share<.85&&share>.4,tool+': at Dry brush 80% a stroke leaves clear gaps but is still a stroke: '+(share*100).toFixed(0)+'% covered on average');
  await wipe();await page.evaluate(({tool,size})=>{strokes.push({erase:false,tool,color:'#2a6fdb',size,dry:.8,points:Array.from({length:89},(_,i)=>[(40+350*i/88)/w,300/h,.5,i*16])});render()},{tool,size});
  const dry=await cover(40,270,390,330),dEarly=await cover(60,270,120,330),dLate=await cover(300,270,360,330);
  assert(dEarly.n/sEarly.n>dLate.n/sLate.n+.08,tool+': the brush runs out as it goes: '+(dEarly.n/sEarly.n).toFixed(2)+' covered early, '+(dLate.n/sLate.n).toFixed(2)+' late');
  assert(dEarly.n>sEarly.n*.7,tool+': a dry stroke starts nearly full: '+(dEarly.n/sEarly.n).toFixed(2));
  // See-through and dry: still one even coat. No pixel is darker than one coat, even where hairs overlap.
  await wipe();await page.evaluate(({tool,size})=>{strokes.push({erase:false,tool,color:'#2a6fdb',size,dry:.5,alpha:.4,points:Array.from({length:89},(_,i)=>[(40+350*i/88)/w,(300+30*Math.sin(i/9))/h,.5,i*16])});render()},{tool,size});
  const c40=await cover(30,240,400,360);assert(c40.mx<=104&&c40.mx>=100,tool+': dry and see-through is one even coat (40% = 102 of 255): strongest pixel '+c40.mx);
  assert((await fullRepaintDiff())<10,tool+': dry stroke repaints the same every time');}
 // Drawn by hand, a stroke remembers the brush's dryness; a smooth brush stores none.
 await wipe();await pick('Round brush');await page.evaluate(()=>window.skPaint.dry(60));await draw(line(40,300,380,300),6);assert.equal(await page.evaluate(()=>strokes[strokes.length-1].dry),.6,'the stroke remembers Dry brush 60%');
 await page.evaluate(()=>window.skPaint.dry(0));await draw(line(40,360,380,360),6);assert.equal(await page.evaluate(()=>strokes[strokes.length-1].dry),undefined);

 // ---- 6c. Brush settings: Size, Paint opacity, Dry brush and a sample, wherever he looks for them ----
 const inked=loc=>loc.evaluate(cv=>{const d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>60)n++;return n});
 await chip.click();const blk=pop.locator('.sk-brush-block');assert.equal(await blk.isVisible(),true);assert.equal(await blk.locator('.h').textContent(),'Round brush settings');
 const sm=blk.locator('canvas.sample');await page.waitForTimeout(100);const smooth=await inked(sm);assert(smooth>500,'the sample shows a stroke: '+smooth+' pixels');
 const slide=async(f,v)=>blk.locator('[data-f='+f+'] input').evaluate((el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}))},v);
 await slide('dry',90);assert.equal(await page.evaluate(()=>window.skPaint.dry()),90);assert.equal(await blk.locator('[data-f=dry] output').textContent(),'90%');const dried=await inked(sm);assert(dried<smooth*.92,'the sample shows the dry streaks: '+dried+' vs '+smooth);
 await slide('size',20);assert.deepEqual(await page.evaluate(()=>[window.skPaint.size(),document.getElementById('size').value]),[20,'20'],'Brush size in the Colors box drives the brush');assert(await inked(sm)>dried*1.3,'and the sample grows');
 await slide('size',10);await slide('dry',0);await pop.locator('.t button').click();
 // The Transform window, where he looked for brush options, and the Drawing window carry the same block.
 await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Transform tool window',exact:true}).click();const tblk=page.locator('.skpanel[aria-label="Transform"] .sk-brush-block');
 assert.equal(await tblk.isVisible(),true,'Brush settings show in the Transform window while a brush is in hand');await page.waitForTimeout(100);assert(await inked(tblk.locator('canvas.sample'))>500,'with a sample stroke');
 await tblk.locator('[data-f=size] input').evaluate(el=>{el.value='16';el.dispatchEvent(new Event('input',{bubbles:true}))});assert.equal(await page.evaluate(()=>window.skPaint.size()),16);assert.equal(await page.evaluate(()=>drawTool),'brush','the brush is still in hand');
 // Brush and Transform work together (Build 105). Opening Transform with a brush in hand does not put the brush down:
 // the app stays in drawing mode, the brush keeps its place on the toolbar, the window is just the brush settings, and painting goes on.
 const tpanel=page.locator('.skpanel[aria-label="Transform"]'),inkMode=()=>page.evaluate(()=>+getComputedStyle(document.getElementById('pad')).zIndex>+getComputedStyle(document.getElementById('objects')).zIndex);
 assert.equal(await page.evaluate(()=>window.skPaint.inHand()),true,'brush in hand with Transform open');assert.equal(await inkMode(),true,'still in drawing mode');
 assert.equal(await page.locator('.sk-dock-item[data-tool-name="Round brush"]').getAttribute('data-drawing-active'),'true','the brush is still the active tool on the toolbar');
 assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.skpanel[aria-label="Transform"] .sk-window-body>*')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.textContent.trim())),['Select / Move'],'the window shows only the brush settings and Select / Move');
 const th=(await tpanel.boundingBox()).height;assert(th<420,'the window is compact, leaving room to paint: '+th+' px tall');
 let nS=await page.evaluate(()=>strokes.length);await draw(line(40,720,380,720),6);
 assert.deepEqual(await page.evaluate(()=>[strokes.length,strokes.at(-1).tool,strokes.at(-1).size]),[nS+1,'brush',16*2.4],'painting works with the Transform window open, at the size just set');
 // Select / Move puts the brush down everywhere: no brush settings, the pens' size is back, and a touch on the paper does not paint.
 await page.evaluate(()=>document.querySelector('.skpanel[aria-label="Transform"] .sk-select-move').click());
 assert.equal(await page.evaluate(()=>window.skPaint.inHand()),false,'Select / Move puts the brush down');assert.equal(await tblk.isVisible(),false,'so Transform no longer shows brush settings');
 assert(await page.evaluate(()=>[...document.querySelectorAll('.skpanel[aria-label="Transform"] .sk-window-body>*')].filter(e=>getComputedStyle(e).display!=='none').length)>3,'and shows its own controls again');
 assert.equal(await page.evaluate(()=>document.getElementById('size').value),'4','the Size slider is the pens\' again');
 await chip.click();assert.equal(await pop.locator('.sk-brush-block').isVisible(),false,'no brush settings in the Colors box either');await pop.locator('.t button').click();
 await draw(line(40,760,380,760),6);assert.equal(await page.evaluate(()=>strokes.length),nS+1,'a touch on the paper does not paint in Select / Move');
 // One tap on the brush on the toolbar picks it up again, with its settings and the window as it was.
 await page.locator('.sk-dock-item[data-tool-name="Round brush"]').click();await page.waitForFunction(()=>window.skPaint.inHand(),null,{timeout:3000});
 assert.equal(await tblk.isVisible(),true,'brush settings are back');assert.equal(await page.evaluate(()=>document.getElementById('size').value),'16');
 await draw(line(40,790,380,790),6);assert.equal(await page.evaluate(()=>strokes.length),nS+2,'and it paints again');
 await tblk.locator('[data-f=size] input').evaluate(el=>{el.value='10';el.dispatchEvent(new Event('input',{bubbles:true}))});
 await page.locator('.skpanel[aria-label="Transform"] .sk-palette-title button[aria-label^="Close"]').click();
 await pick('Pencil');await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Transform tool window',exact:true}).click();assert.equal(await tblk.isVisible(),false,'no brush settings in Transform for a pencil');assert.equal(await inkMode(),false,'with a pencil, opening Transform still switches to Select / Move as before');await page.locator('.skpanel[aria-label="Transform"] .sk-palette-title button[aria-label^="Close"]').click();

 // ---- 7. Refresh keeps paint exactly: colour, opacity, shape ----
 await wipe();await pick('Round brush');await draw(line(40,200,380,200),6);await pick('Flat brush');await page.evaluate(()=>window.skPaint.opacity(60));await draw(line(210,140,210,300),6);
 const snap=await page.evaluate(()=>JSON.stringify(strokes)),before=[await px(210,200),await px(100,200),await px(210,280)];
 await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()&&f.url().includes('sk-recover='),timeout:45000}),page.evaluate(()=>document.getElementById('sk-refresh').click())]);
 await page.waitForFunction(()=>!new URL(location.href).searchParams.has('sk-recover'),null,{timeout:20000});await ready();await page.waitForFunction(()=>strokes.length===2,null,{timeout:20000});await page.waitForTimeout(400);
 assert.equal(await page.evaluate(()=>JSON.stringify(strokes)),snap,'strokes identical after Refresh');assert((await fullRepaintDiff())<10,'right after Refresh, the paper matches a full repaint (see-through paint is not drawn solid)');assert.deepEqual([await px(210,200),await px(100,200),await px(210,280)],before,'pixels identical after Refresh');
 assert.deepEqual(await page.evaluate(()=>[window.skPaint.opacity(undefined,'brush'),window.skPaint.opacity(undefined,'flatbrush'),drawTool,window.skPaint.size(undefined,'brush'),window.skPaint.size(undefined,'flatbrush'),document.getElementById('size').value,window.skPaint.penSize()]),[40,60,'flatbrush',10,10,'10',4],'each brush kept its opacity and size, the pens kept theirs (4, set for the pencil outline above), and the brush is still in hand');

 // ---- 8. Speed: paint must not slow the app down ----
 // While a stroke is being drawn, only its moving end is repainted. Draw a very long stroke (2,000 points, with long
 // jumps) one frame at a time: (a) each frame stays cheap however long the stroke gets, (b) what is on screen while
 // drawing is the same picture as the finished stroke, and (c) the part already laid down never shifts.
 const liveRun=await page.evaluate(()=>{const cv=document.getElementById('pad'),g=cv.getContext('2d'),out={};
  const seenDiff=(A,B)=>{let n40=0,n128=0;for(let k=0;k<A.length;k+=4){const a=A[k+3]/255,b=B[k+3]/255;let e=0;for(let q=0;q<3;q++)e=Math.max(e,Math.abs((A[k+q]*a+255*(1-a))-(B[k+q]*b+255*(1-b))));if(e>40)n40++;if(e>128)n128++}return [n40,n128]};
  for(const tool of ['brush','flatbrush'])for(const [alpha,dry] of [[1,0],[.4,0],[.4,.6]]){strokes.length=0;const all=[];for(let i=0;i<2000;i++)all.push([(40+340*(i%200)/200)/w,(100+i*.3+30*Math.sin(i/9))/h,.5,i*8]);
   const s={erase:false,tool,color:'#2a6fdb',size:24,points:[]};if(alpha<1)s.alpha=alpha;if(dry)s.dry=dry;current=s;let early=0,ne=0,late=0,nl=0,worst=0,soft=0,hard=0,moved=0,prev=null;
   for(let i=0;i<2000;i++){s.points.push(all[i]);if(i%3)continue;const t=performance.now();render();g.getImageData(0,0,1,1);const ms=performance.now()-t;if(i>=150&&i<450){early+=ms;ne++}if(i>=1700){late+=ms;nl++;worst=Math.max(worst,ms)}
    if(i%60===0){const st=window.skPaint.stamps(s);if(prev){if(st.settled<prev.settled)moved++;for(let k=0;k<prev.settled;k++)if(Math.abs(st.X[k]-prev.X[k])+Math.abs(st.Y[k]-prev.Y[k])+Math.abs(st.R[k]-prev.R[k])>1e-6){moved++;break}}prev=st}
    if(i===30||i===300||i===1203||i===1998){const ref=document.createElement('canvas');ref.width=cv.width;ref.height=cv.height;const r=ref.getContext('2d');r.setTransform(g.getTransform());paint({...s,points:s.points.slice()},r);const d=seenDiff(g.getImageData(0,0,cv.width,cv.height).data,r.getImageData(0,0,cv.width,cv.height).data);soft+=d[0];hard+=d[1]}}
   const st=window.skPaint.stamps(s),t0=performance.now();for(let k=0;k<3;k++)paint({...s},g);g.getImageData(0,0,1,1);const full=(performance.now()-t0)/3;current=null;render();
   out[tool+'@'+alpha+(dry?'dry':'')]={early:early/ne,late:late/nl,worst,soft,hard,moved,full,settled:st.settled,count:st.count}}
  return out});
 let liveNote='';for(const [k,v] of Object.entries(liveRun)){
  assert(v.late<20,k+': a frame late in a 2,000-point stroke took '+v.late.toFixed(2)+' ms (measured: about 1.5 ms in Chromium, 4 ms in WebKit here, 11 ms in WebKit on the slower online runner)');assert(v.late<v.early*2.5+2,k+': frames must not get slower as the stroke grows: '+v.early.toFixed(2)+' ms early, '+v.late.toFixed(2)+' ms late');
  assert.equal(v.hard,0,k+': while drawing, the stroke on screen has the same shape as the finished stroke');assert(v.soft<1200,k+': only scattered single edge pixels differ while drawing: '+v.soft+' pixels over 4 checks');
  assert.equal(v.moved,0,k+': paint already laid down never shifts while the stroke continues');assert(v.settled>v.count*.9,k+': almost all of a long stroke is settled: '+v.settled+' of '+v.count);
  assert(v.full<250,k+': repainting the whole 2,000-point stroke took '+v.full.toFixed(0)+' ms');liveNote+=' '+k+' '+v.late.toFixed(1)+'ms/frame';}
 // A busy painting: 300 see-through brush strokes, then a new 40-step stroke by hand.
 await page.evaluate(()=>{strokes.length=0;let seed=5;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;for(let k=0;k<300;k++){const x0=30+rnd()*300,y0=80+rnd()*650,pts=[];for(let i=0;i<=24;i++)pts.push([(x0+i*3)/w,(y0+Math.sin(i/4+k)*14)/h,.5,i*16]);const s={erase:false,tool:k%2?'brush':'flatbrush',color:['#2a6fdb','#d9483b','#3bb04e','#f2b632'][k%4],size:k%2?24:30,alpha:.3+.1*(k%5),points:pts};if(k%3)s.dry=.2+.2*(k%4);strokes.push(s)}render()});
 await pick('Round brush');const t0=Date.now();await page.mouse.move(X(60),Y(400));await page.mouse.down();for(let k=1;k<=40;k++)await page.mouse.move(X(60+k*7),Y(400+Math.sin(k/5)*30));await page.mouse.up();const busyMs=Date.now()-t0;
 assert.equal(await page.evaluate(()=>strokes.length),301,'stroke committed on the busy painting');assert(busyMs<4000,'40-step stroke over 300 paint strokes took '+busyMs+' ms'); assert((await fullRepaintDiff())<10,'busy painting matches a full repaint');
 const fullMs=await page.evaluate(()=>{const c=document.getElementById('pad'),ref=document.createElement('canvas');ref.width=c.width;ref.height=c.height;const g=ref.getContext('2d');g.setTransform(c.getContext('2d').getTransform());const t=performance.now();for(const s of strokes)paint(s,g);return performance.now()-t});
 assert(fullMs<1500,'repainting all 301 paint strokes (two-thirds of them dry) from scratch took '+fullMs.toFixed(0)+' ms');
 assert.deepEqual(errors,[],'no script errors: '+errors.join(' | '));
 console.log(name+': PASS paint (own sizes, brush settings, dry brush, taper '+w0+'/'+wm+'/'+we+' px, flat '+thin+'/'+broad+' px, opacity coats, undo/eraser/stay-inside, eyedropper, Refresh) · live:'+liveNote+' · busy stroke '+busyMs+' ms · full repaint '+fullMs.toFixed(0)+' ms');
 }finally{await browser.close()}}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 try{for(const [name,engine] of [['chromium',chromium],['webkit',webkit]])if(!process.env.ENGINE||process.env.ENGINE===name)await run(engine,name,url)}finally{server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
