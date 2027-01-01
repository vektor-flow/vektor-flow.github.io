// Live LaTeX: code on one side, typeset pages on the other.
import {PageView} from './draw.mjs';import {gestures} from './pan.mjs';import {long} from './long.mjs';
const $=s=>document.querySelector('.live-tex '+s),code=$('textarea'),lines=$('pre'),canvas=$('canvas'),note=$('.note'),time=$('.time'),pick=$('select');
const state=document.documentElement.dataset;
const say=t=>{note.textContent=t;note.hidden=!t};
const grammar={comment:{pattern:/(^|[^\\])%.*/,lookbehind:true},string:/\$(?:\\.|[^$\\])+\$/,keyword:/\\(?:begin|end|documentclass|usepackage|usetikzlibrary)\b/,function:/\\(?:[a-zA-Z@]+\*?|.)/,punctuation:/[{}[\]&]/};
// One element per source line, so an edit touches only the lines it changes
// and a place in the code has a known height.
let shown=[];
function color(){
  const now=code.value.split('\n');let p=0,q=0;const e=Math.min(now.length,shown.length);
  while(p<e&&now[p]===shown[p])p++;
  while(q<e-p&&now[now.length-1-q]===shown[shown.length-1-q])q++;
  const fresh=now.slice(p,now.length-q).map(l=>{const d=document.createElement('div');d.innerHTML=window.Prism.highlight(l,grammar,'latex')||'&#8203;';return d});
  const old=p===0&&q===0?null:[...lines.children].slice(p,shown.length-q);
  if(!old)lines.replaceChildren(...fresh);
  else if(old.length)old.forEach((d,i)=>i?d.replaceWith():d.replaceWith(...fresh));
  else if(p)lines.children[p-1].after(...fresh);
  else lines.prepend(...fresh);
  shown=now;
}
const sync=()=>{lines.scrollTop=code.scrollTop};
function lineOf(at){let n=0;for(let i=code.value.indexOf('\n');i>=0&&i<at;i=code.value.indexOf('\n',i+1))n++;return n}
let view,worker,id=0,first=null,dirty=false,ready=false,fresh=true,hand=false;
function draw(){
  dirty=false;view.render();
  if(first?.drawn){
    const {start:t,follow}=first;first=null;
    view.device.queue.onSubmittedWorkDone().then(()=>{const ms=performance.now()-t;state.drawn=ms;time.textContent=follow?`Drawn in ${ms<100?ms.toFixed(1):Math.round(ms)} ms`:`First page in ${(ms/1000).toFixed(1)} s`});
  }
}
const redraw=()=>{if(!dirty){dirty=true;queueMicrotask(draw)}};
function size(){
  const r=Math.min(3,devicePixelRatio||1),w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);if(fresh)fit();redraw();
}
// Show the whole page width, or on a phone the width of the text.
function fit(){
  const w=canvas.clientWidth,p=view.pages[0]?.w??612;view.angle=0;
  if(w<480&&p>400){view.x=126;view.zoom=w/(p-252);view.y=90}else{view.zoom=(w-24)/p;view.x=-12/view.zoom;view.y=-12/view.zoom}
}
function send(follow){
  if(!ready)return;
  first={start:performance.now(),id:++id,follow};
  worker.postMessage({text:code.value,follow,id,...(follow?{caret:code.selectionStart}:{})});
}
// Pick a point in the page column, accounting for the current rotation.
const number=$('.number input'),pdf=$('.pdf');
let controls,scrollTimer,exporting=false;
function position(x,y){
  const c=Math.cos(view.angle)/view.zoom,s=Math.sin(view.angle)/view.zoom;
  return [view.x+x*c+y*s,view.y-x*s+y*c];
}
function current(){
  const [,y]=position(canvas.clientWidth/2,canvas.clientHeight/2);
  let n=0;while(n+1<view.pages.length&&view.top(n+1)<=y)n++;
  return n;
}
function toolbar(){
  const total=view.pages.length,n=current();
  if(document.activeElement!==number)number.value=n+1;
  $('.total').textContent=total||'–';
  $('.prev').disabled=!n;$('.next').disabled=n+1>=total;
  number.disabled=$('.fit').disabled=$('.minus').disabled=$('.plus').disabled=!total;
  pdf.disabled=!total||exporting;
}
function jump(n){
  controls.stop();n=Math.max(0,Math.min(view.pages.length-1,n));
  fit();view.y+=view.top(n);number.value=n+1;onpan();redraw();
}
$('.prev').onclick=()=>jump(current()-1);
$('.next').onclick=()=>jump(current()+1);
$('.fit').onclick=()=>jump(current());
number.onfocus=()=>number.select();
number.onkeydown=e=>{if(e.key==='Enter')number.blur()};
number.onchange=()=>jump(/^\d+$/.test(number.value)?Number(number.value)-1:current());
function zoom(f){
  controls.stop();
  const x=canvas.clientWidth/2,y=canvas.clientHeight/2,[a,b]=position(x,y);
  view.zoom=Math.min(50,Math.max(.05,view.zoom*f));
  const [u,v]=position(x,y);view.x+=a-u;view.y+=b-v;
  view.limit();onpan();redraw();
}
$('.plus').onclick=()=>zoom(1.25);
$('.minus').onclick=()=>zoom(.8);
pdf.onclick=()=>{
  pick.disabled=exporting=true;toolbar();pdf.setAttribute('aria-busy','true');
  worker.postMessage({capture:code.value});
};
// Wait for movement to stop before looking up the corresponding source line.
// Never scroll the text under a finger that's placing the caret.
let handId=0;
function cancelFollow(){
  clearTimeout(scrollTimer);handId++;hand=false;controls?.stop();
}
function onpan(){
  fresh=false;hand=true;const ticket=++handId;
  clearTimeout(scrollTimer);
  scrollTimer=setTimeout(()=>{
    toolbar();
    const [x,y]=position(canvas.clientWidth/2,8);
    let n=0;while(n+1<view.pages.length&&view.top(n+1)<=y)n++;
    const p=view.pages[n];if(!p||!ready)return;
    worker.postMessage({find:[n,x,p.h-Math.max(0,y-view.top(n))],ticket});
  },90);
}
function got({data:d}){
  if(d.pdf||d.pdfError){
    pick.disabled=exporting=false;pdf.removeAttribute('aria-busy');toolbar();
    if(d.pdfError){say('PDF build failed. Check the source. '+d.pdfError.slice(-100));return}
    const link=document.createElement('a');link.href=URL.createObjectURL(d.pdf);
    link.download='paper.pdf';document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);return;
  }
  if(d.ready){ready=true;say('');send(false);return}
  if(d.page!==undefined){
    view.words(d.shapes,d.at);view.page(d.page,d);if(first?.id===d.edit)first.drawn=true;
    if(fresh&&d.page===0)fit();say('');redraw();
  }
  if(d.pages!==undefined){
    delete state.error;
    view.trim(d.pages);toolbar();if(first?.id===d.edit&&!first.drawn)first=null;redraw();
    state.settled=d.edit;$('.count').textContent=d.pages+(d.pages===1?' page':' pages');
    if(d.unsupported.length)say('Not shown yet: '+d.unsupported.join(', '));
  }
  if(d.spot&&d.edit===id&&!hand){
    // Keep the edited place in sight. Stay still when it already is.
    const [n,,y]=d.spot,p=view.pages[n];
    if(p){const at=view.top(n)+p.h-y,H=canvas.clientHeight/view.zoom;if(at<view.y+20||at>view.y+H-20){view.y=at-H/3;view.limit();fresh=false;redraw()}}
  }
  if(d.line!==undefined){
    if(d.ticket!==handId)return;
    if(hand&&lines.children.length){hand=false;code.scrollTop=lines.children[Math.min(lineOf(d.line),lines.children.length-1)].offsetTop-8;sync()}

  }
  if(d.error){first=null;state.error=d.error;say('TeX stopped: '+d.error.replace(/\s+/g,' ').trim().slice(-160)+'. The last good pages stay.')}
}
let run=0,settings;
function start(){
  worker?.terminate();ready=false;first=null;
  view.trim(0);toolbar();redraw();$('.count').textContent='';
  delete state.error;delete state.settled;
  worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});worker.onmessage=got;
  worker.onerror=()=>{
    pick.disabled=exporting=false;pdf.removeAttribute('aria-busy');toolbar();
    say('The TeX worker stopped. Reselect a paper to restart it.');
  };
  worker.postMessage(settings);
}
async function open(name){
  const request=++run;
  const text=name==='long'?long():await(await fetch(new URL(name,import.meta.url))).text();
  if(request!==run)return;
  cancelFollow();code.value=text;code.scrollTop=0;color();sync();fresh=true;time.textContent='';
  if(settings){say('Loading TeX …');start()}
}
// Send first, colour just before the next frame. Both show up together.
let colouring=false;
code.addEventListener('input',()=>{
  cancelFollow();send(true);
  if(!colouring){colouring=true;requestAnimationFrame(()=>{colouring=false;color();sync()})}
});
// Safari can place a first tap at a word boundary. Hit-test the actual
// highlighted glyphs, including wrapped lines, only for a short single tap.
let tap;
code.addEventListener('pointerdown',e=>{
  cancelFollow();
  tap=e.pointerType==='touch'&&e.isPrimary?{x:e.clientX,y:e.clientY,t:e.timeStamp,scroll:code.scrollTop}:null;
});
code.addEventListener('pointercancel',()=>{tap=null});
code.addEventListener('click',e=>{
  const pt=tap;tap=null;
  if(!pt||e.detail>1||e.timeStamp-pt.t>450||Math.hypot(e.clientX-pt.x,e.clientY-pt.y)>9||Math.abs(code.scrollTop-pt.scroll)>2||code.selectionStart!==code.selectionEnd)return;
  sync();
  lines.style.pointerEvents='auto';lines.style.zIndex='1';
  let node,offset;
  try{
    const hit=document.caretPositionFromPoint?.(pt.x,pt.y)??document.caretRangeFromPoint?.(pt.x,pt.y);
    node=hit?.offsetNode??hit?.startContainer;offset=hit?.offset??hit?.startOffset;
  }finally{lines.style.pointerEvents='';lines.style.zIndex=''}
  if(!node||!lines.contains(node)||node===lines)return;
  let row=node;while(row.parentNode!==lines)row=row.parentNode;
  const i=Array.prototype.indexOf.call(lines.children,row),r=document.createRange();
  r.setStart(row,0);r.setEnd(node,offset);
  let at=Math.min(shown[i].length,r.toString().length);
  for(let j=0;j<i;j++)at+=shown[j].length+1;
  code.setSelectionRange(at,at);
});
code.addEventListener('scroll',sync,{passive:true});
pick.addEventListener('change',()=>open(pick.value));
await open(pick.value);
try{
  say('Loading TeX …');view=await PageView.create(canvas);globalThis.liveLatex=view;
  controls=gestures(canvas,view,{panning_friction:.2,onpan});new ResizeObserver(size).observe(canvas);size();
  const base=new URL('.',import.meta.url).href,{inputs}=await(await fetch(base+'files.json')).json();
  settings={base,inputs,pack:'start.pack'};start();
}catch(e){say(/WebGPU/.test(e.message)?'The pages need WebGPU. Try a current version of Chrome, Edge or Safari.':'This did not start: '+e.message)}
