// Run from repository root: npm install --no-save --no-package-lock playwright
// npx playwright install chromium webkit
// node tests/adaptive-dock-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const name=files[new URL(req.url,'http://localhost').pathname];if(!name){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,name)))});
const build=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/name="sketchpad-build" content="(\d+)"/)[1];
const tools=['Pencil','Ballpoint','Calligraphy pen','Highlighter','Eraser','Equipment','Primitives','Layers','Transform','File'];
async function run(engine,url){
 const browser=await engine.launch({headless:true});try{
  const page=await browser.newPage({viewport:{width:430,height:932},hasTouch:true,deviceScaleFactor:3,isMobile:true});
  const errors=[],dialogs=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());await d.accept()});
  await page.goto(url);const menu=page.locator('#sk-master-tools'),dock=page.locator('#sk-current-tools'),buttons=dock.locator('button');
  await menu.waitFor();await page.waitForFunction(()=>document.querySelector('#sk-current-tools')?.getAttribute('aria-label')?.includes('available slots'));
  for(const [i,name] of tools.entries()){await menu.click();await page.getByRole('button',{name:i<5?'Add and select '+name:'Open '+name+' tool window',exact:true}).click();if(i>=5)await page.getByRole('button',{name:'Close '+name,exact:true}).click()}
  const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sk-current-tools-v1')||'[]'));
  assert.deepEqual(await stored(),tools);
  const compact=await buttons.count();assert(compact>0&&compact<tools.length);
  const checkBounds=async()=>{const overflow=await dock.evaluate(d=>{const r=d.getBoundingClientRect();return [...d.querySelectorAll('button')].some(b=>{const t=b.getBoundingClientRect();return t.right>r.right+1||t.left<r.left-1})});assert.equal(overflow,false)};
  await checkBounds();
  await page.setViewportSize({width:932,height:430});await page.waitForFunction(n=>document.querySelectorAll('#sk-current-tools button').length>n,compact);await checkBounds();assert.deepEqual(await stored(),tools);
  await page.setViewportSize({width:1366,height:1024});await page.waitForFunction(n=>document.querySelectorAll('#sk-current-tools button').length===n,tools.length);await checkBounds();
  await page.setViewportSize({width:430,height:932});await page.waitForFunction(n=>document.querySelectorAll('#sk-current-tools button').length===n,compact);assert.deepEqual(await stored(),tools);
  await menu.click();await page.getByRole('button',{name:'Add and select Pencil',exact:true}).click();
  const rect=await page.locator('#pad').boundingBox();await page.mouse.move(rect.x+40,rect.y+80);await page.mouse.down();await page.mouse.move(rect.x+130,rect.y+120,{steps:8});await page.mouse.up();
  await page.waitForFunction(()=>strokes.length===1);await page.locator('.sk-dock-history button[aria-label="Undo"]').click();await page.waitForFunction(()=>strokes.length===0);await page.locator('.sk-dock-history button[aria-label="Redo"]').click();await page.waitForFunction(()=>strokes.length===1);
  await menu.click();await page.locator('#sk-refresh').click();await page.waitForFunction(()=>!document.querySelector('#sk-refresh').disabled,{},{timeout:30000});assert(dialogs.some(d=>d.includes('latest published')));
  await page.reload();await page.waitForFunction(n=>document.querySelector('#sk-master-tools')?.getAttribute('aria-label')==='Tools, build '+n,build);assert.deepEqual(await stored(),tools);
  assert.deepEqual(errors,[]);console.log(engine.name()+': PASS portrait/landscape/tablet sizing, persistence, drawing, Undo/Redo, Refresh, reload');
 }finally{await browser.close()}
}
server.listen(0,'127.0.0.1',async()=>{try{const url='http://127.0.0.1:'+server.address().port+'/';for(const engine of [chromium,webkit])await run(engine,url)}catch(e){console.error(e);process.exitCode=1}finally{server.close()}});
