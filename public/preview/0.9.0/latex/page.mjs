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
  if(w<480){view.x=126;view.zoom=w/(p-252);view.y=90}else{view.zoom=(w-24)/p;view.x=-12/view.zoom;view.y=-12/view.zoom}
}
function send(follow){
  if(!ready)return;
  first={start:performance.now(),id:++id,follow};
  worker.postMessage({text:code.value,follow,id,...(follow?{caret:code.selectionStart}:{})});
}
// The code follows the pages when a hand moves them, never while typing.
let again=false,finding=false;
function onpan(){
  fresh=false;hand=true;if(finding){again=true;return}
  let n=0;while(n<view.pages.length-1&&view.top(n+1)<=view.y+8)n++;
  const p=view.pages[n];if(!p||!ready)return;
  finding=true;again=false;worker.postMessage({find:[n,150,p.h-Math.max(0,view.y-view.top(n))-8]});
}
function got({data:d}){
  if(d.ready){ready=true;say('');send(false);return}
  if(d.page!==undefined){
    view.words(d.shapes,d.at);view.page(d.page,d);if(first?.id===d.edit)first.drawn=true;
    if(fresh&&d.page===0)fit();say('');redraw();
  }
  if(d.pages!==undefined){
    view.trim(d.pages);if(first?.id===d.edit&&!first.drawn)first=null;redraw();
    state.settled=d.edit;$('.count').textContent=d.pages+(d.pages===1?' page':' pages');
    if(d.unsupported.length)say('Not shown yet: '+d.unsupported.join(', '));
  }
  if(d.spot){
    // Keep the edited place in sight. Stay still when it already is.
    const [n,,y]=d.spot,p=view.pages[n];
    if(p){const at=view.top(n)+p.h-y,H=canvas.clientHeight/view.zoom;if(at<view.y+20||at>view.y+H-20){view.y=at-H/3;view.limit();fresh=false;redraw()}}
  }
  if(d.line!==undefined){
    finding=false;
    if(hand&&lines.children.length){hand=false;code.scrollTop=lines.children[Math.min(lineOf(d.line),lines.children.length-1)].offsetTop-8;sync()}
    if(again)onpan();
  }
  if(d.error){first=null;state.error=d.error;say('TeX stopped: '+d.error.replace(/\s+/g,' ').trim().slice(-160)+'. The last good pages stay.')}
}
async function open(name){
  const text=name==='long'?long():await(await fetch(new URL(name,import.meta.url))).text();
  code.value=text;code.scrollTop=0;color();sync();fresh=true;time.textContent='';send(false);
}
// Send first, colour just before the next frame. Both show up together.
let colouring=false;
code.addEventListener('input',()=>{
  hand=false;send(true);
  if(!colouring){colouring=true;requestAnimationFrame(()=>{colouring=false;color();sync()})}
});
code.addEventListener('scroll',sync,{passive:true});
pick.addEventListener('change',()=>open(pick.value));
await open(pick.value);
try{
  say('Loading TeX …');view=await PageView.create(canvas);globalThis.liveLatex=view;
  gestures(canvas,view,{panning_friction:.2,onpan});new ResizeObserver(size).observe(canvas);size();
  const base=new URL('.',import.meta.url).href,{inputs}=await(await fetch(base+'files.json')).json();
  worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});worker.onmessage=got;
  worker.onerror=()=>say('The TeX worker could not start in this browser.');
  worker.postMessage({base,inputs,pack:'start.pack'});
}catch(e){say(/WebGPU/.test(e.message)?'The pages need WebGPU. Try a current version of Chrome, Edge or Safari.':'This did not start: '+e.message)}
