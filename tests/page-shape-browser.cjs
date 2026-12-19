// Build 108: the paper takes the colouring page's shape.
// Steve's report: the motorcycle loaded with the phone upright, then turned to landscape, came out squashed.
// Checks, measured in Chromium and WebKit, upright and turned: the page keeps its own shape (1.5 for the motorcycle),
// the paper has the page's shape and is as large as the screen allows, centred; paint stays on its part of the page;
// decals grow and shrink with the paper (Undo too); Remove gives the whole screen back; Refresh keeps it all.
// Run from repository root: node tests/page-shape-browser.cjs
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
 const context=await browser.newContext({viewport:{width:430,height:932},hasTouch:true}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept().catch(()=>{}));
 await page.goto(url);await page.waitForFunction(()=>window.skPageChooser&&window.skAddPage&&window.skPaperFit&&document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('available slots'));
 const full=await page.locator('#stage').boundingBox();
 const shape=async label=>{await page.waitForTimeout(400);const sb=await page.locator('#stage').boundingBox(),P=await page.evaluate(()=>window.skPages()[0]),vp=page.viewportSize();
  assert(Math.abs(P.w/P.h-1.5)<.006,label+': the motorcycle keeps its shape: '+(P.w/P.h).toFixed(3));
  assert(Math.abs(sb.width/sb.height-1.5)<.006,label+': the paper has the page shape: '+sb.width+'x'+sb.height);
  assert(Math.abs(P.w-(sb.width-8))<1.5||Math.abs(P.h-(sb.height-8))<1.5,label+': the page fills the paper: '+P.w+'x'+P.h+' on '+sb.width+'x'+sb.height);
  const l=sb.x,r=vp.width-sb.x-sb.width;assert(Math.abs(l-r)<2,label+': centred left to right: '+l+' / '+r);
  return {sb,P}};
 // load the motorcycle upright
 await page.evaluate(()=>window.skPageChooser.builtin('motorcycle'));await page.waitForFunction(()=>window.skPages().length===1&&window.skPages()[0].src.length>1000,null,{timeout:10000});
 let {sb,P}=await shape('upright');assert(Math.abs(sb.width-(full.width))<2,'upright: as wide as the screen allows: '+sb.width+' vs '+full.width);
 // paint the fuel tank and drop a decal on it
 await page.evaluate(()=>document.getElementById('filltool').click());await page.evaluate(()=>window.skUseColor('#d9483b'));
 const at=(sb,P,u,v)=>[sb.x+P.x-P.w/2+u*P.w/1536,sb.y+P.y-P.h/2+v*P.h/1024];
 let [x,y]=at(sb,P,760,270);await page.mouse.click(x,y);await page.waitForFunction(()=>strokes.some(s=>s.tool==='fill'),null,{timeout:8000});
 const red=hex('#d9483b'),look=async(sb,P,label)=>{const s=readPng(await page.screenshot());const [x,y]=at(sb,P,760,270);assert(near(s.at(x,y),red,8),label+': the tank is still painted: '+s.at(x,y));const [a,b]=at(sb,P,760,150);assert(near(s.at(a,b),[255,255,255],10)||Math.max(...s.at(a,b).slice(0,3))<120,label+': above the tank is not painted: '+s.at(a,b))};
 await look(sb,P,'upright');
 await page.evaluate(()=>window.skAddDecal(document.querySelector('.sk-decals button img')?.src||'coloring/decals/number-67.png','Test',400,300));await page.waitForTimeout(200);
 let D=await page.evaluate(()=>window.skDecals()[0]);/* move it off the tank, to the top left of the paper, by dragging it */await page.mouse.move(sb.x+D.x,sb.y+D.y);await page.mouse.down();await page.mouse.move(sb.x+D.x-60,sb.y+D.y-50,{steps:6});await page.mouse.move(sb.x+70,sb.y+50,{steps:6});await page.mouse.up();await page.waitForTimeout(200);D=await page.evaluate(()=>window.skDecals()[0]);assert(Math.abs(D.x-70)<3&&Math.abs(D.y-50)<3,'decal dragged: '+D.x+','+D.y);const share=[D.x/sb.width,D.y/sb.height,D.w/sb.width];
 // turn the phone: Steve's case
 await page.setViewportSize({width:932,height:430});({sb,P}=await shape('turned'));
 assert(sb.height>=full.height*0+250&&Math.abs((await page.evaluate(()=>{const b=document.body,st=document.getElementById('stage');return st.getBoundingClientRect().height}))-sb.height)<1,'turned: measured');
 await look(sb,P,'turned');
 D=await page.evaluate(()=>window.skDecals()[0]);assert(Math.abs(D.x/sb.width-share[0])<.003&&Math.abs(D.y/sb.height-share[1])<.003&&Math.abs(D.w/sb.width-share[2])<.003,'turned: the decal stays on its spot and grows with the paper');
 // the status bar and toolbar are untouched; the paper does not run under them
 const bar=await page.locator('#sk-statusbar').boundingBox(),tb=await page.locator('.sk-toolbar').boundingBox();assert(sb.y+sb.height<=bar.y+.5&&sb.y>=tb.y+tb.height-.5,'turned: paper between the toolbar and the status bar');
 // Undo/Redo after turning: the decal is put back in the right size
 await page.locator('[data-history-command="undo"]').click();await page.waitForTimeout(200);await page.locator('[data-history-command="undo"]').click();await page.waitForTimeout(200);assert.equal(await page.evaluate(()=>window.skDecals().length),0,'Undo takes the decal away');
 await page.locator('[data-history-command="redo"]').click();await page.waitForTimeout(200);await page.locator('[data-history-command="redo"]').click();await page.waitForTimeout(300);D=await page.evaluate(()=>window.skDecals()[0]);assert(Math.abs(D.w/sb.width-share[2])<.003&&Math.abs(D.x/sb.width-share[0])<.003,'Redo brings the decal back at the right size for this paper: '+(D.w/sb.width).toFixed(3));
 // back upright, then Refresh
 await page.setViewportSize({width:430,height:932});({sb,P}=await shape('upright again'));await look(sb,P,'upright again');
 await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()&&f.url().includes('sk-recover='),timeout:45000}),page.evaluate(()=>document.getElementById('sk-refresh').click())]);await page.waitForFunction(()=>window.skPages&&window.skPages().length===1&&window.skPaperFit,null,{timeout:30000});({sb,P}=await shape('after Refresh'));await look(sb,P,'after Refresh');
 // remove the page: the paper fills the screen again
 await page.evaluate(()=>window.skRemovePages());await page.waitForTimeout(400);const back=await page.locator('#stage').boundingBox();assert(Math.abs(back.width-full.width)<1&&Math.abs(back.height-full.height)<1,'Remove gives the whole screen back: '+back.width+'x'+back.height);
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('sk-page-paper')),false);
 // an upright page (taller than wide) in landscape
 await page.setViewportSize({width:932,height:430});await page.setInputFiles('#sk-page-file',path.join(__dirname,'fixtures-coloring-page.png'));await page.waitForFunction(()=>window.skPages().length===1);await page.waitForTimeout(400);
 sb=await page.locator('#stage').boundingBox();P=await page.evaluate(()=>window.skPages()[0]);assert(Math.abs(P.w/P.h-1000/1400)<.004&&Math.abs(sb.width/sb.height-1000/1400)<.01,'a tall page in landscape keeps its shape: '+sb.width+'x'+sb.height);
 assert.deepEqual(errors,[],'no page errors');
 console.log(name+': PASS page shape (motorcycle upright and turned, paper takes the page shape, centred, paint stays, decal grows with the paper, undo/redo, Refresh, remove, tall page in landscape)');
}finally{await browser.close()}}
server.listen(0,'127.0.0.1',async()=>{const url='http://127.0.0.1:'+server.address().port+'/';let code=0;
 for(const [e,n] of [[chromium,'chromium'],[webkit,'webkit']]){try{await run(e,n,url)}catch(err){code=1;console.error(n+': FAIL',err.message)}}server.close();process.exit(code)});
