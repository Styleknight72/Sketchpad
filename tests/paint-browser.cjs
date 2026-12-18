// Build 102 paint, step 1: Round brush, Flat brush and Paint opacity.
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
 const context=await browser.newContext({viewport:{width:430,height:932},hasTouch:true}),page=await context.newPage();const errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept()});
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
 await setSize(10);await pick('Round brush');assert.equal(await page.evaluate(()=>drawTool),'brush');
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
 await wipe();await pick('Flat brush');await draw(line(60,400,360,400),6);s=await page.evaluate(()=>{const s=strokes[strokes.length-1];return [s.tool,s.size,s.alpha]});assert.deepEqual(s,['flatbrush',30,undefined],'a Flat brush stroke at Size 10 is 30 wide');
 assert.deepEqual(await px(210,400),[217,72,59,255],'solid paint');const flatH=await thick(210,400,0,1);assert(flatH>=22&&flatH<=27,'a level stroke is part-way between thin and broad: '+flatH);

 // ---- 4. Paint opacity ----
 // The slider lives in the Colors box and in the Drawing window, only while a brush is in hand, and each brush keeps its own.
 await pick('Round brush');const chip=page.locator('#sk-color-chip'),pop=page.locator('#sk-color-pop');await chip.click();const row=pop.locator('.sk-opacity-row');
 assert.equal(await row.isVisible(),true,'Paint opacity shows in the Colors box for a brush');assert.equal(await row.locator('output').textContent(),'100%');
 await row.locator('input').evaluate(el=>{el.value='40';el.dispatchEvent(new Event('input',{bubbles:true}))});assert.equal(await row.locator('output').textContent(),'40%');assert.equal(await page.evaluate(()=>window.skPaint.opacity()),40);await pop.locator('.t button').click();
 await pick('Flat brush');assert.equal(await page.evaluate(()=>window.skPaint.opacity()),100,'Flat brush keeps its own opacity');
 await pick('Pencil');await chip.click();assert.equal(await pop.locator('.sk-opacity-row').isVisible(),false,'no Paint opacity for a pencil');await pop.locator('.t button').click();
 await pick('Round brush');assert.equal(await page.evaluate(()=>window.skPaint.opacity()),40,'Round brush still at 40%');
 assert.equal(await page.evaluate(()=>{const r=document.querySelector('.skrow .sk-opacity-row,.sk-opacity-row[data-keep]');return r&&!r.hidden&&r.querySelector('input').value}),'40','the Drawing window shows the same setting');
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
 await wipe();await pick('Pencil');await setSize(4);await draw([[60,620],[200,620],[200,760],[60,760],[60,621]],4);await page.evaluate(()=>window.skStayInside(true));await setSize(10);await pick('Round brush');
 await page.waitForTimeout(600);await draw(line(100,690,330,690),8);await page.waitForFunction(()=>!!strokes[strokes.length-1].clip,null,{timeout:5000});await page.waitForTimeout(200);
 assert((await px(140,690))[3]>0,'paint inside the outline');assert.equal((await px(260,690))[3],0,'no paint outside the outline');await page.evaluate(()=>window.skStayInside(false));

 // ---- 6. The eyedropper reads paint as it looks on the paper ----
 await wipe();await lay('brush','#2a6fdb',24,.4,line(60,260,360,260,60));await pick('Pencil');await chip.click();await pop.locator('[data-a=pick]').click();await page.waitForFunction(()=>window.skDropper.ready());await page.touchscreen.tap(X(210),Y(260));
 const picked=rgb(await page.evaluate(()=>document.getElementById('color').value));assert(close(picked,coat,2),'eyedropper picks the see-through blue as seen: '+picked+' vs '+coat);

 // ---- 7. Refresh keeps paint exactly: colour, opacity, shape ----
 await wipe();await pick('Round brush');await draw(line(40,200,380,200),6);await pick('Flat brush');await page.evaluate(()=>window.skPaint.opacity(60));await draw(line(210,140,210,300),6);
 const snap=await page.evaluate(()=>JSON.stringify(strokes)),before=[await px(210,200),await px(100,200),await px(210,280)];
 await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()&&f.url().includes('sk-recover='),timeout:45000}),page.evaluate(()=>document.getElementById('sk-refresh').click())]);
 await page.waitForFunction(()=>!new URL(location.href).searchParams.has('sk-recover'),null,{timeout:20000});await ready();await page.waitForFunction(()=>strokes.length===2,null,{timeout:20000});await page.waitForTimeout(400);
 assert.equal(await page.evaluate(()=>JSON.stringify(strokes)),snap,'strokes identical after Refresh');assert.deepEqual([await px(210,200),await px(100,200),await px(210,280)],before,'pixels identical after Refresh');
 assert.deepEqual(await page.evaluate(()=>[window.skPaint.opacity(undefined,'brush'),window.skPaint.opacity(undefined,'flatbrush'),drawTool]),[40,60,'flatbrush'],'each brush kept its opacity, and the brush is still in hand');

 // ---- 8. Speed: paint must not slow the app down ----
 // While a stroke is being drawn, only its moving end is repainted. Draw a very long stroke (2,000 points, with long
 // jumps) one frame at a time: (a) each frame stays cheap however long the stroke gets, (b) what is on screen while
 // drawing is the same picture as the finished stroke, and (c) the part already laid down never shifts.
 const liveRun=await page.evaluate(()=>{const cv=document.getElementById('pad'),g=cv.getContext('2d'),out={};
  const seenDiff=(A,B)=>{let n40=0,n128=0;for(let k=0;k<A.length;k+=4){const a=A[k+3]/255,b=B[k+3]/255;let e=0;for(let q=0;q<3;q++)e=Math.max(e,Math.abs((A[k+q]*a+255*(1-a))-(B[k+q]*b+255*(1-b))));if(e>40)n40++;if(e>128)n128++}return [n40,n128]};
  for(const tool of ['brush','flatbrush'])for(const alpha of [1,.4]){strokes.length=0;const all=[];for(let i=0;i<2000;i++)all.push([(40+340*(i%200)/200)/w,(100+i*.3+30*Math.sin(i/9))/h,.5,i*8]);
   const s={erase:false,tool,color:'#2a6fdb',size:24,points:[]};if(alpha<1)s.alpha=alpha;current=s;let early=0,ne=0,late=0,nl=0,worst=0,soft=0,hard=0,moved=0,prev=null;
   for(let i=0;i<2000;i++){s.points.push(all[i]);if(i%3)continue;const t=performance.now();render();g.getImageData(0,0,1,1);const ms=performance.now()-t;if(i>=150&&i<450){early+=ms;ne++}if(i>=1700){late+=ms;nl++;worst=Math.max(worst,ms)}
    if(i%60===0){const st=window.skPaint.stamps(s);if(prev){if(st.settled<prev.settled)moved++;for(let k=0;k<prev.settled;k++)if(Math.abs(st.X[k]-prev.X[k])+Math.abs(st.Y[k]-prev.Y[k])+Math.abs(st.R[k]-prev.R[k])>1e-6){moved++;break}}prev=st}
    if(i===30||i===300||i===1203||i===1998){const ref=document.createElement('canvas');ref.width=cv.width;ref.height=cv.height;const r=ref.getContext('2d');r.setTransform(g.getTransform());paint({...s,points:s.points.slice()},r);const d=seenDiff(g.getImageData(0,0,cv.width,cv.height).data,r.getImageData(0,0,cv.width,cv.height).data);soft+=d[0];hard+=d[1]}}
   const st=window.skPaint.stamps(s),t0=performance.now();for(let k=0;k<3;k++)paint({...s},g);g.getImageData(0,0,1,1);const full=(performance.now()-t0)/3;current=null;render();
   out[tool+'@'+alpha]={early:early/ne,late:late/nl,worst,soft,hard,moved,full,settled:st.settled,count:st.count}}
  return out});
 let liveNote='';for(const [k,v] of Object.entries(liveRun)){
  assert(v.late<20,k+': a frame late in a 2,000-point stroke took '+v.late.toFixed(2)+' ms (measured: about 1.5 ms in Chromium, 4 ms in WebKit here, 11 ms in WebKit on the slower online runner)');assert(v.late<v.early*2.5+2,k+': frames must not get slower as the stroke grows: '+v.early.toFixed(2)+' ms early, '+v.late.toFixed(2)+' ms late');
  assert.equal(v.hard,0,k+': while drawing, the stroke on screen has the same shape as the finished stroke');assert(v.soft<1200,k+': only scattered single edge pixels differ while drawing: '+v.soft+' pixels over 4 checks');
  assert.equal(v.moved,0,k+': paint already laid down never shifts while the stroke continues');assert(v.settled>v.count*.9,k+': almost all of a long stroke is settled: '+v.settled+' of '+v.count);
  assert(v.full<250,k+': repainting the whole 2,000-point stroke took '+v.full.toFixed(0)+' ms');liveNote+=' '+k+' '+v.late.toFixed(1)+'ms/frame';}
 // A busy painting: 300 see-through brush strokes, then a new 40-step stroke by hand.
 await page.evaluate(()=>{strokes.length=0;let seed=5;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;for(let k=0;k<300;k++){const x0=30+rnd()*300,y0=80+rnd()*650,pts=[];for(let i=0;i<=24;i++)pts.push([(x0+i*3)/w,(y0+Math.sin(i/4+k)*14)/h,.5,i*16]);strokes.push({erase:false,tool:k%2?'brush':'flatbrush',color:['#2a6fdb','#d9483b','#3bb04e','#f2b632'][k%4],size:k%2?24:30,alpha:.3+.1*(k%5),points:pts})}render()});
 await pick('Round brush');const t0=Date.now();await page.mouse.move(X(60),Y(400));await page.mouse.down();for(let k=1;k<=40;k++)await page.mouse.move(X(60+k*7),Y(400+Math.sin(k/5)*30));await page.mouse.up();const busyMs=Date.now()-t0;
 assert.equal(await page.evaluate(()=>strokes.length),301,'stroke committed on the busy painting');assert(busyMs<4000,'40-step stroke over 300 paint strokes took '+busyMs+' ms'); assert((await fullRepaintDiff())<10,'busy painting matches a full repaint');
 const fullMs=await page.evaluate(()=>{const c=document.getElementById('pad'),ref=document.createElement('canvas');ref.width=c.width;ref.height=c.height;const g=ref.getContext('2d');g.setTransform(c.getContext('2d').getTransform());const t=performance.now();for(const s of strokes)paint(s,g);return performance.now()-t});
 assert(fullMs<1500,'repainting all 301 paint strokes from scratch took '+fullMs.toFixed(0)+' ms');
 assert.deepEqual(errors,[],'no script errors: '+errors.join(' | '));
 console.log(name+': PASS paint (brush tools, taper '+w0+'/'+wm+'/'+we+' px, flat '+thin+'/'+broad+' px, opacity coats, undo/eraser/stay-inside, eyedropper, Refresh) · live:'+liveNote+' · busy stroke '+busyMs+' ms · full repaint '+fullMs.toFixed(0)+' ms');
 }finally{await browser.close()}}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 try{for(const [name,engine] of [['chromium',chromium],['webkit',webkit]])if(!process.env.ENGINE||process.env.ENGINE===name)await run(engine,name,url)}finally{server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
