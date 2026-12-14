// Run: node tests/stability-regression.cjs
const fs=require('node:fs'),path=require('node:path');
function run(html,worker){
const assert=(x,m)=>{if(!x)throw Error(m);results.push(m)},results=[];
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))new Function(m[1]);new Function(worker);const build=html.match(/name="sketchpad-build" content="(\d+)"/)?.[1];assert(!!build&&worker.match(/const BUILD=(\d+),/)?.[1]===build,'version alignment');
const extract=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);if(i<0||j<0)throw Error('Missing '+a);return html.slice(i,j)};
const history=extract('const snapshot=()=>','const fileMenu=group'),end=extract('function end(e)','c.onpointerup=c.onpointercancel');
const body=String.raw`let strokes=[],items=[],hoses=[],layerOrder=[],pvcJoints=[],redo=[],current=null,pointer=null,drag=null,start=null,gesture=null,fingers=new Map(),selected=null;const historyBar={children:[{dataset:{historyCommand:'undo'}},{dataset:{historyCommand:'redo'}}]},handlers={},events={},winEvents={},get=id=>handlers[id]??(handlers[id]={});const document={hidden:false,addEventListener:(n,fn)=>events[n]=fn},window={render:()=>{},addEventListener:(n,fn)=>winEvents[n]=fn};const q=[];const setTimeout=fn=>q.push(fn);function flush(){while(q.length)q.shift()()}function orderedDrawables(){return []}function render(){}function select(o){selected=o;render()}const released=[];const pad={hasPointerCapture:()=>true,releasePointerCapture:id=>released.push(id)},svg={contains:t=>t===svg,hasPointerCapture:()=>true,releasePointerCapture:id=>released.push(id)};`;
const tests=String.raw`
const stroke={points:[[0,0]],size:4};const ink=()=>({points:[[1,2]],size:4});
strokes.push(stroke);recordHistory();get('undo').onclick();assert(strokes.length===0,'ink undo');get('redo').onclick();assert(strokes.length===1,'ink redo');assert(historyBar.children[1].dataset.available==='false','empty redo indicated');get('undo').onclick();assert(historyBar.children[1].dataset.available==='true','redo available after undo');get('redo').onclick();assert(historyBar.children[0].dataset.available==='true','undo available after redo');
events.pointerdown({pointerId:7,target:pad});assert(activePointers.has(7),'canvas gesture tracked');events.lostpointercapture({pointerId:7});flush();assert(activePointers.size===0,'lost capture clears history guard');
events.pointerdown({pointerId:8,target:{matches:()=>false}});assert(activePointers.size===0,'toolbar taps never block history');events.pointerdown({pointerId:8,target:{matches:()=>true}});assert(activePointers.has(8),'range edit tracked');events.pointercancel({pointerId:8});flush();assert(activePointers.size===0,'cancel clears range edit');
pointer=9;current=ink();restoreHistory(past[past.length-1]);assert(pointer===null&&current===null&&released.includes(9),'restore releases ink capture');end({pointerId:9});assert(strokes.length===1&&!strokes.includes(null),'late release cannot append null');
pointer=10;current=null;end({pointerId:10});assert(pointer===null&&!strokes.includes(null),'invalid current stroke rejected');
pointer=11;current=ink();activePointers.add(11);winEvents.blur();flush();assert(strokes.length===2&&pointer===null&&!activePointers.size,'blur preserves interrupted ink and clears guards');get('undo').onclick();assert(strokes.length===1,'interrupted stroke undo');get('redo').onclick();assert(strokes.length===2,'interrupted stroke redo');
drag={pointer:12};fingers.set(12,[1,1]);activePointers.add(12);winEvents.pagehide();flush();assert(!drag&&!fingers.size&&!activePointers.size&&released.includes(12),'pagehide releases object drag');
pointer=13;current=ink();activePointers.add(13);document.hidden=true;events.visibilitychange();flush();assert(pointer===null&&strokes.length===3,'hidden app commits interrupted ink');end({pointerId:13});assert(strokes.length===3,'duplicate release ignored');
activePointers.add(14);strokes.push(ink());get('undo').onclick();assert(strokes.length===3&&!activePointers.size,'undo recovers stale history pointer');get('redo').onclick();assert(strokes.length===4,'redo after stale pointer recovery');
items.push({id:1});recordHistory();get('undo').onclick();assert(items.length===0,'object undo');get('redo').onclick();assert(items.length===1,'object redo');get('undo').onclick();items.push({id:2});recordHistory();assert(future.length===0,'new edit clears redo');
// A capture listener can run before the target handler; do not commit in that interval.
events.pointerdown({pointerId:19,target:pad});pointer=19;current=ink();events.pointerup({pointerId:19});flush();const before=past.length;assert(current!==null&&past.length===before,'history never snapshots a live stroke');end({pointerId:19});recordHistory();assert(past.length===before+1,'committed stroke captured once');
pointer=20;current=ink();events['sk-before-mode']();flush();assert(pointer===null&&current===null,'mode switch settles stroke');
const oldPast=past;past=['a'.repeat(HISTORY_CHAR_BUDGET), 'b','c'];trimHistory();assert(past.length===2&&past[0]==='b','history memory budget retains latest undo');past=Array.from({length:70},(_,i)=>String(i));trimHistory();assert(past.length===61&&past.at(-1)==='69','history count capped');past=oldPast;
`;
new Function('assert',body+history+end+tests)(assert);
return results}

const root=path.join(__dirname,'..');const results=run(fs.readFileSync(path.join(root,'index.html'),'utf8'),fs.readFileSync(path.join(root,'sw.js'),'utf8'));for(const r of results)console.log('PASS',r);console.log(results.length+' checks passed');
