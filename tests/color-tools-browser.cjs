// Build 101 colour tools: SketchPad's own any-colour picker, the movable colour popup, and the eyedropper.
// Every check compares measured values (colour codes, positions, counts), not screenshots.
// Run from repository root: node tests/color-tools-browser.cjs
const {chromium,webkit}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const name=files[new URL(req.url,'http://localhost').pathname];if(!name){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,name)))});
// A plain one-colour PNG, built by hand so the test needs no image library.
function solidPng(w,h,[r,g,b]){const crc=buf=>{let c,n=~0;for(const v of buf){c=(n^v)&255;for(let k=0;k<8;k++)c=c&1?c>>>1^0xedb88320:c>>>1;n=n>>>8^c}return ~n>>>0};
 const chunk=(t,d)=>{const len=Buffer.alloc(4);len.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]),c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([len,td,c])};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;const row=Buffer.concat([Buffer.from([0]),Buffer.concat(Array(w).fill(Buffer.from([r,g,b])))]);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(Buffer.concat(Array(h).fill(row)))),chunk('IEND',Buffer.alloc(0))])}
const near=(a,b,tol=3)=>{const p=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));const x=p(a),y=p(b);return x.every((v,i)=>Math.abs(v-y[i])<=tol)};
async function run(engine,name,url){const browser=await engine.launch();try{
 const context=await browser.newContext({viewport:{width:430,height:932},hasTouch:true}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept().catch(()=>{}));
 await page.goto(url);await page.waitForFunction(()=>window.skShade&&window.skDropper&&window.skColorPop&&window.skUseColor);
 const color=()=>page.evaluate(()=>document.getElementById('color').value),chip=page.locator('#sk-color-chip'),pop=page.locator('#sk-color-pop'),shade=page.locator('#sk-shade');
 const box=async l=>{const r=await l.boundingBox();assert(r,'visible');return r};
 const drag=async(x1,y1,x2,y2)=>{await page.mouse.move(x1,y1);await page.mouse.down();await page.mouse.move((x1+x2)/2,(y1+y2)/2,{steps:4});await page.mouse.move(x2,y2,{steps:4});await page.mouse.up()};

 // ---- 1. More colors opens SketchPad's own picker (no hidden system picker involved) ----
 await page.evaluate(()=>{HTMLInputElement.prototype.click=function(){window.__nativePicker=(window.__nativePicker||0)+1}});
 await page.locator('.sk-dock-item[data-tool-name="Ballpoint"]').click();const before=await color();
 await chip.click();await pop.locator('[data-a=more]').click();assert.equal(await shade.isVisible(),true,'any-colour picker opens');assert.equal(await pop.isHidden(),true,'popup gets out of the way');
 assert.equal(await page.evaluate(()=>window.__nativePicker||0),0,'the hidden system picker is not used');
 assert.equal((await shade.locator('.p input').inputValue()).toLowerCase(),before,'starts on the current colour');
 // Rainbow strip then shade square, by touch: the code box follows, and nothing changes until "Use color".
 let hu=await box(shade.locator('.hue')),sv=await box(shade.locator('.sv'));
 await page.touchscreen.tap(hu.x+hu.width*2/3,hu.y+hu.height/2);await page.touchscreen.tap(sv.x+sv.width*.5,sv.y+sv.height*.5);await drag(sv.x+sv.width*.5,sv.y+sv.height*.5,sv.x+sv.width+30,sv.y-30);
 let code=(await shade.locator('.p input').inputValue()).toLowerCase();assert(near(code,'#0000ff',6),'two-thirds along the rainbow, dragged past the top-right corner of the square is pure blue: '+code);assert.equal(await color(),before,'not applied before Use color');
 await drag(sv.x+sv.width*.9,sv.y+sv.height*.1,sv.x+sv.width*.5,sv.y+sv.height*.5);code=(await shade.locator('.p input').inputValue()).toLowerCase();
 assert(near(code,'#404080',6),'dragging to the middle gives a half-strength, half-bright blue: '+code);
 await shade.locator('[data-a=use]').click();assert.equal(await shade.isHidden(),true);assert.equal(await color(),code,'Use color sets the tool colour');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sk-recent-colors-v1'))[0]),code,'and it joins Recent');
 // Typing a colour code, then Cancel and the close button leave the colour alone.
 await chip.click();await pop.locator('[data-a=more]').click();await shade.locator('.p input').fill('#12AB9C');await shade.locator('[data-a=use]').click();assert.equal(await color(),'#12ab9c','typed colour code is used');
 await chip.click();await pop.locator('[data-a=more]').click();await shade.locator('.p input').fill('#ff00ff');await shade.locator('.r [data-a=cancel]').click();assert.equal(await color(),'#12ab9c','Cancel keeps the old colour');
 await chip.click();await pop.locator('[data-a=more]').click();await shade.locator('.p input').fill('zzz');await shade.locator('.t [data-a=cancel]').click();assert.equal(await color(),'#12ab9c','a bad code changes nothing');
 // Only this tool changed (own colour per tool), and the stroke really uses the colour.
 await page.locator('.sk-dock-item[data-tool-name="Pencil"]').click();assert.notEqual(await color(),'#12ab9c','Pencil kept its own colour');await page.locator('.sk-dock-item[data-tool-name="Ballpoint"]').click();
 const st=await box(page.locator('#stage'));await page.evaluate(()=>{document.getElementById('size').value=24;document.getElementById('size').dispatchEvent(new Event('input',{bubbles:true}))});
 await drag(st.x+50,st.y+200,st.x+380,st.y+200);assert.equal(await page.evaluate(()=>strokes[strokes.length-1].color),'#12ab9c');
 // The picker is its own window: drag by the title bar, and it stays inside the screen.
 await chip.click();await pop.locator('[data-a=more]').click();let a=await box(shade),t=await box(shade.locator('.t'));
 await drag(t.x+60,t.y+16,t.x+60-80,t.y+16+300);let b2=await box(shade);assert(Math.abs(b2.x-(a.x-80))<=2&&Math.abs(b2.y-(a.y+300))<=2,'any-colour picker moves with its title bar');
 await drag(b2.x+60,b2.y+16,-200,b2.y+16);b2=await box(shade);assert(b2.x>=0&&b2.x+b2.width<=430,'and cannot be dragged off the screen');await shade.locator('.t [data-a=cancel]').click();

 // ---- 2. The colour popup moves, stays where it is put, and comes back on a double-tap ----
 await chip.click();const home=await box(pop);t=await box(pop.locator('.t'));await drag(t.x+50,t.y+16,t.x+50-90,t.y+16+260);
 const moved=await box(pop);assert(Math.abs(moved.x-(home.x-90))<=2&&Math.abs(moved.y-(home.y+260))<=2,'popup follows the drag: '+JSON.stringify([home,moved]));
 assert.equal(await pop.isVisible(),true,'still open after moving');await pop.locator('.t button').click();assert.equal(await pop.isHidden(),true,'close button');
 await chip.click();let again=await box(pop);assert(Math.abs(again.x-moved.x)<=1&&Math.abs(again.y-moved.y)<=1,'reopens where it was left');
 await pop.locator('#sk-pop-box button').nth(27).click();assert.equal(await pop.isHidden(),true);assert.equal(await color(),'#3bb04e','swatches still work after moving');
 await page.reload();await page.waitForFunction(()=>window.skShade&&window.skDropper&&window.skColorPop&&window.skUseColor);await chip.click();again=await box(pop);
 assert(Math.abs(again.x-moved.x)<=1&&Math.abs(again.y-moved.y)<=1,'position survives a reload');
 await pop.locator('.t span').dblclick();const back=await box(pop);assert(Math.abs(back.x-home.x)<=1&&Math.abs(back.y-home.y)<=1,'double-tap on the title bar sends it home');await pop.locator('.t button').click();

 // ---- 3. Eyedropper ----
 // Ground truth for a point: the ink canvas pixel over white paper.
 const inkAt=(x,y)=>page.evaluate(({x,y})=>{const c=document.getElementById('pad'),r=c.getBoundingClientRect(),d=c.getContext('2d').getImageData(Math.floor((x-r.left)/r.width*c.width),Math.floor((y-r.top)/r.height*c.height),1,1).data,a=d[3]/255,h=v=>Math.round(v*a+255*(1-a)).toString(16).padStart(2,'0');return '#'+h(d[0])+h(d[1])+h(d[2])},{x,y});
 await page.evaluate(()=>{strokes.length=0;render();document.getElementById('clearobjects').click()});
 await page.locator('.sk-dock-item[data-tool-name="Ballpoint"]').click();await page.evaluate(()=>{window.skUseColor('#c2185b');const s=document.getElementById('size');s.value=24;s.dispatchEvent(new Event('input',{bubbles:true}))});
 await drag(st.x+50,st.y+200,st.x+380,st.y+200);const truth=await inkAt(st.x+200,st.y+200);assert(near(truth,'#c2185b',40),'a wide Ballpoint line is on the paper: '+truth);
 await page.locator('.sk-dock-item[data-tool-name="Pencil"]').click();await page.evaluate(()=>window.skUseColor('#222222'));
 const counts=()=>page.evaluate(()=>[strokes.length,document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length]);const n0=await counts();
 const startDrop=async()=>{await chip.click();await pop.locator('[data-a=pick]').click();await page.waitForFunction(()=>window.skDropper.ready());assert.equal(await pop.isHidden(),true);assert.equal(await page.locator('#sk-dropper-bar').isVisible(),true,'eyedropper hint shows')};
 await startDrop();await page.touchscreen.tap(st.x+200,st.y+200);
 assert.equal(await page.evaluate(()=>window.skDropper.active()),false,'one touch picks and finishes');assert.equal(await color(),truth,'picked exactly the ink colour under the finger');
 assert.deepEqual(await counts(),n0,'picking draws nothing and moves nothing');assert.equal(await page.evaluate(()=>drawTool),'pencil','the tool in hand is unchanged');
 await page.locator('.sk-dock-item[data-tool-name="Ballpoint"]').click();assert.equal(await color(),'#c2185b','only the tool in hand took the colour');await page.locator('.sk-dock-item[data-tool-name="Pencil"]').click();
 // Blank paper gives white. Sliding the finger shows a preview and picks where the finger lifts.
 await startDrop();await page.mouse.move(st.x+200,st.y+500);await page.mouse.down();assert.equal(await page.locator('#sk-dropper-loupe').isVisible(),true,'preview bubble while touching');
 assert.equal((await page.locator('#sk-dropper-loupe b').textContent()).toLowerCase(),'#ffffff');await page.mouse.move(st.x+200,st.y+200,{steps:5});await page.mouse.up();assert.equal(await color(),truth,'picks where the finger lifts');
 // Cancel leaves everything alone.
 await page.evaluate(()=>window.skUseColor('#222222'));await startDrop();await page.locator('#sk-dropper-bar button').click();assert.equal(await page.evaluate(()=>window.skDropper.active()),false);assert.equal(await color(),'#222222','Cancel picks nothing');
 // A photo: its colour can be picked.
 await page.setInputFiles('input[type=file][accept="image/*"]',{name:'teal.png',mimeType:'image/png',buffer:solidPng(64,64,[20,150,160])});
 await page.waitForFunction(()=>document.querySelectorAll('#objects image').length===1);const im=await box(page.locator('#objects image').first());
 await page.locator('.sk-dock-item[data-tool-name="Pencil"]').click();const n1=await counts();await startDrop();
 // The app's own 'resize' signals must not switch the eyedropper off.
 await page.evaluate(()=>dispatchEvent(new Event('resize')));await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>window.skDropper.active()&&window.skDropper.ready()),true,'eyedropper survives a resize signal');
 const diag=await page.evaluate(({x,y})=>{const e=document.elementFromPoint(x,y);return JSON.stringify({hit:e&&(e.tagName+'#'+e.id),note:window.skDropper.note(),cover:document.getElementById('sk-dropper').getBoundingClientRect().toJSON(),errors:0})},{x:im.x+im.width/2,y:im.y+im.height/2});
 await page.touchscreen.tap(im.x+im.width/2,im.y+im.height/2);assert.equal(await page.evaluate(()=>window.skDropper.active()),false,'the touch on the photo was taken by the eyedropper '+diag+' im='+JSON.stringify(im)+' note='+await page.evaluate(()=>window.skDropper.note())+' errs='+errors.join('|'));
 assert(near(await color(),'#1496a0',2),'picked the photo colour: '+await color());assert.deepEqual(await counts(),n1,'the photo was not moved or selected away');
 // Ink drawn over a photo. The eyedropper picks whatever is on top on screen: with a drawing tool in hand the ink is on top;
 // in Select / Move the photo is on top.
 await page.locator('.sk-dock-item[data-tool-name="Ballpoint"]').click();await page.evaluate(()=>{window.skUseColor('#c2185b');const s=document.getElementById('size');s.value=24;s.dispatchEvent(new Event('input',{bubbles:true}))});
 await drag(im.x-20,im.y+im.height/2,im.x+im.width+20,im.y+im.height/2);const onPhoto=await inkAt(im.x+im.width/2,im.y+im.height/2);assert(near(onPhoto,'#c2185b',40),'ink is on the photo: '+onPhoto);
 assert.equal(await page.evaluate(()=>+getComputedStyle(document.getElementById('pad')).zIndex>+getComputedStyle(document.getElementById('objects')).zIndex),true,'with a drawing tool, ink is stacked above the photo');
 await page.locator('.sk-dock-item[data-tool-name="Pencil"]').click();await page.evaluate(()=>window.skUseColor('#222222'));await startDrop();await page.touchscreen.tap(im.x+im.width/2,im.y+im.height/2);
 assert.equal(await color(),onPhoto,'picked the ink that is on top of the photo: '+await color()+' vs '+onPhoto);
 await startDrop();await page.touchscreen.tap(im.x+im.width/2,im.y+im.height/4);assert(near(await color(),'#1496a0',2),'beside the ink, still the photo colour: '+await color());
 assert(near(await page.evaluate(async({x,y})=>{const b=[...document.querySelectorAll('.skpanel[aria-label="Transform"] button')].find(b=>b.textContent.trim()==='Select / Move');b.click();const c=await window.skDropper.colorAt(x,y);return c},{x:im.x+im.width/2,y:im.y+im.height/2}),'#1496a0',2),'in Select / Move the photo is on top, and that is what is picked');
 await page.evaluate(()=>{document.getElementById('pen').click();strokes.pop();render()});
 // A shape: its colour can be picked.
 await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
 await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Stickers tool window',exact:true}).click();await page.locator('.skpanel:not([hidden]) button').filter({hasText:'Heart'}).first().click();
 const g=page.locator('#objects g[data-o]:not(.sk-handle)').first();await g.waitFor();const want=await page.evaluate(()=>{const o=document.querySelector('#objects g[data-o]:not(.sk-handle)');const f=[...o.querySelectorAll('[fill]')].map(e=>e.getAttribute('fill')).filter(v=>/^#[0-9a-f]{6}$/i.test(v));return f});
 const hb=await box(g);const got=await page.evaluate(({x,y})=>window.skDropper.colorAt(x,y),{x:hb.x+hb.width/2,y:hb.y+hb.height*.6});
 assert(want.some(w=>near(got,w.toLowerCase(),3)),'sticker colour under the finger is one of the sticker\'s own colours: '+got+' vs '+want.join(','));
 await page.evaluate(()=>document.getElementById('clearobjects').click());for(const b of await page.locator('.skpanel:not([hidden]) .sk-palette-title button[aria-label^="Close"]').all())await b.click();
 // Zoomed in: the colour under the finger is still the right one.
 await page.evaluate(()=>window.skSetZoom(3,-300,-350));await page.waitForTimeout(500);
 const spot=await page.evaluate(()=>{const c=document.getElementById('pad'),r=c.getBoundingClientRect();return {x:r.left+200*3,y:r.top+200*3}});assert(spot.x>0&&spot.x<430&&spot.y>st.y&&spot.y<932,'zoomed line is on screen '+JSON.stringify(spot));
 await page.locator('.sk-dock-item[data-tool-name="Pencil"]').click();await page.evaluate(()=>window.skUseColor('#222222'));await startDrop();await page.touchscreen.tap(spot.x,spot.y);assert(near(await color(),truth,2),'zoomed pick: '+await color()+' vs '+truth);
 await startDrop();await page.touchscreen.tap(spot.x,spot.y+150);assert.equal(await color(),'#ffffff','zoomed pick on blank paper');
 assert.deepEqual(await page.evaluate(()=>[skView.z,skView.x,skView.y]),[3,-300,-350],'picking does not disturb the zoom');await page.evaluate(()=>window.skSetZoom(1,0,0));

 // ---- 4. The colour box editor uses the same picker ----
 await chip.click();await pop.locator('[data-a=edit]').click();await page.locator('#sk-colors-edit').click();const sw0=page.locator('.skpanel:not([hidden]) button[data-index="0"]');await sw0.click();
 assert.equal(await shade.isVisible(),true,'editing a swatch opens the any-colour picker');await shade.locator('.p input').fill('#0a7d5c');await shade.locator('[data-a=use]').click();
 assert.equal(await page.evaluate(()=>window.skPalette()[0]),'#0a7d5c','the swatch changed');assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sk-palette-v1'))[0]),'#0a7d5c','and is saved');
 await page.locator('#sk-colors-reset').click();
 // ---- 5. Transform shows the line controls (Line color, Thickness, ...) only while a line is selected ----
 for(const b of await page.locator('.skpanel:not([hidden]) .sk-palette-title button[aria-label^="Close"]').all())await b.click();
 const lc=page.locator('#sk-line-controls');await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Transform tool window',exact:true}).click();
 assert.equal(await page.locator('.skpanel[aria-label="Transform"]').isVisible(),true);assert.equal(await lc.isVisible(),false,'no Line color with nothing selected');
 await page.locator('.skpanel[aria-label="Transform"] .sk-palette-title button[aria-label^="Close"]').click();
 await page.locator('#sk-master-tools').click();await page.locator('.sk-master-menu button').filter({hasText:/^\s*Line\s*$/}).first().click();await drag(st.x+80,st.y+600,st.x+320,st.y+600);
 await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===1);
 await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Transform tool window',exact:true}).click();
 await page.evaluate(()=>[...document.querySelectorAll('.skpanel[aria-label="Transform"] button')].find(b=>b.textContent.trim()==='Select / Move').click());
 const tp=await box(page.locator('.skpanel[aria-label="Transform"]'));const lineBox=await box(page.locator('#objects g[data-o]:not(.sk-handle)').first());
 // the Transform window may sit over the line: move it out of the way by its title bar, then touch the line
 if(tp.y<lineBox.y+lineBox.height+10&&tp.y+tp.height>lineBox.y-10){const tb=await box(page.locator('.skpanel[aria-label="Transform"] .sk-palette-title'));await drag(tb.x+40,tb.y+12,tb.x+40,tb.y+12-(tp.y+tp.height-lineBox.y+60))}
 await page.touchscreen.tap(lineBox.x+lineBox.width/2,lineBox.y+lineBox.height/2);await page.waitForTimeout(150);
 assert.equal(await lc.isVisible(),true,'Line color and the other line controls show for a selected line');assert.equal(await page.locator('#lcolor').isVisible(),true);
 // With a drawing tool in hand they are put away (the Transform window is then about the brush or pen), and they come back with Select / Move.
 await page.evaluate(()=>document.getElementById('pen').click());assert.equal(await lc.isVisible(),false,'put away while a drawing tool is in hand');
 await page.evaluate(()=>[...document.querySelectorAll('.skpanel[aria-label="Transform"] button')].find(b=>b.textContent.trim()==='Select / Move').click());assert.equal(await lc.isVisible(),true,'back with Select / Move: the line is still selected');
 await page.evaluate(()=>document.getElementById('clearobjects').click());await page.waitForFunction(()=>document.querySelectorAll('#objects g[data-o]:not(.sk-handle)').length===0);
 await page.locator('#sk-master-tools').click();await page.getByRole('button',{name:'Open Transform tool window',exact:true}).click();assert.equal(await lc.isVisible(),false,'and gone once the line is gone');
 assert.deepEqual(errors,[],'no script errors: '+errors.join(' | '));
 const notes=await page.evaluate(()=>window.skDropper.notes());if(notes.length)console.log(name+': eyedropper fell back to ink-only '+notes.length+' time(s): '+notes.join(' | '));
 console.log(name+': PASS colour tools (own any-colour picker, movable popup, eyedropper on ink/photo/ink-over-photo/shape/zoom, colour box editing, line controls only for a line)');
 }finally{await browser.close()}}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
 try{for(const [name,engine] of [['chromium',chromium],['webkit',webkit]])await run(engine,name,url)}finally{server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
