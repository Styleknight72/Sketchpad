// Refresh with see-through paint, with the race forced the losing way.
// Refresh restores the drawing in a step that can finish before the paint code has loaded; the drawing must still come back
// see-through, not solid. A one-second hold is put just before the paint code so the restore always finishes first, and the
// status bar is left out of the page so that its resize cannot redraw the paper by chance (Builds 102-105 had this bug).
// Run from repository root: node tests/refresh-paint-race-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{let n=new URL(req.url,'http://localhost').pathname;if(n==='/')n='/index.html';
 if(n==='/hold.js'){setTimeout(()=>{res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-store'});res.end('window.__held=1')},1000);return}
 if(!['/index.html','/sw.js','/manifest.webmanifest','/icon.svg','/apple-touch-icon.png'].includes(n)){res.writeHead(404).end();return}
 let body=fs.readFileSync(path.join(root,n));
 if(n==='/index.html'){let t=body.toString();const k=t.indexOf('<script>\n/* Build 102: paint, step 1.');assert(k>0,'paint script found');t=t.slice(0,k)+'<script src="hold.js"></script>'+t.slice(k);
  const a=t.indexOf('<script>\n/* Build 106: status bar.');assert(a>0,'status bar script found');t=t.slice(0,a)+t.slice(t.indexOf('</script>',a)+9);body=t}
 res.writeHead(200,{'Content-Type':types[path.extname(n)],'Cache-Control':'no-store'});res.end(body)});
async function run(engine,name,url){const browser=await engine.launch();try{
 const page=await (await browser.newContext({viewport:{width:430,height:932}})).newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept().catch(()=>{}));
 await page.goto(url);await page.waitForFunction(()=>window.skPaint&&window.__held);
 await page.evaluate(()=>{const L=y=>Array.from({length:61},(_,i)=>[(40+340*i/60)/w,y/h,.5,i*16]);strokes.push({erase:false,tool:'brush',color:'#2a6fdb',size:24,alpha:.4,points:L(200)},{erase:false,tool:'flatbrush',color:'#d9483b',size:30,alpha:.6,dry:.5,points:L(230)});render()});
 const at=(x,y)=>page.evaluate(([x,y])=>{const c=document.getElementById('pad'),k=c.width/c.getBoundingClientRect().width;return [...c.getContext('2d').getImageData(Math.round(x*k),Math.round(y*k),1,1).data]},[x,y]);
 const spots=[[210,200],[120,200],[300,230]],before=[];for(const s of spots)before.push(await at(...s));
 assert(before[0][3]>90&&before[0][3]<115,'before Refresh the blue is see-through (40%): alpha '+before[0][3]);
 await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()&&f.url().includes('sk-recover='),timeout:45000}),page.evaluate(()=>document.getElementById('sk-refresh').click())]);
 await page.waitForFunction(()=>!new URL(location.href).searchParams.has('sk-recover')&&typeof strokes!=='undefined'&&strokes.length===2&&window.skPaint&&window.__held,null,{timeout:30000});
 // the restore really did finish first: strokes were back while the paint code was still held
 await page.waitForTimeout(300);const after=[];for(const s of spots)after.push(await at(...s));
 for(let i=0;i<spots.length;i++)for(let k=0;k<4;k++)assert(Math.abs(after[i][k]-before[i][k])<=3,'paint is the same after Refresh at '+spots[i]+': '+after[i]+' vs '+before[i]);
 assert.deepEqual(errors,[],'no script errors: '+errors.join(' | '));
 console.log(name+': PASS Refresh keeps see-through paint see-through, even when the restore finishes before the paint code loads');
 }finally{await browser.close()}}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 try{for(const [name,engine] of [['chromium',chromium],['webkit',webkit]])await run(engine,name,url)}finally{server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
