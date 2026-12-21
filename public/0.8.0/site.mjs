import {ensureBrowserIsolation} from './runtime/vkf-browser-isolation.mjs';
const $=s=>document.querySelector(s);
function median(values){
 const sorted=[...values].sort((a,b)=>a-b);
 const mid=Math.floor(sorted.length/2);
 return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
const format=values=>median(values).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3});
const sections=[...document.querySelectorAll('section:has(iframe)')];
async function start(){
  if(!crossOriginIsolated&&navigator.serviceWorker){
    try{await ensureBrowserIsolation()}catch(error){console.warn(error)}
  }
  const visible=new Set();
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const frame=entry.target;
      if(entry.isIntersecting){
        visible.add(frame);
        if(!frame.hasAttribute('src'))frame.src=frame.dataset.page;
      }else visible.delete(frame);
    }
    for(const section of sections){
      const frame=section.querySelector('iframe');
      if(!visible.has(frame)&&frame.getAttribute('src')){
        const box=frame.getBoundingClientRect();
        if(box.bottom<-innerHeight*.6||box.top>innerHeight*1.6)frame.removeAttribute('src');
      }
    }
  },{rootMargin:'100px'});
  for(const section of sections){
    const frame=section.querySelector('iframe');
    const buttons=section.querySelectorAll('.tabs button');
    function activate(active){
      for(const b of buttons)b.setAttribute('aria-pressed',String(b===active));
      const {file,motion,tex}=active.dataset;
      const path=motion??tex??('lab.html?example='+file);
      frame.dataset.page=path;
      section.querySelector('.caption a').href=path;
      if(frame.hasAttribute('src'))frame.src=path;
    }
    for(const button of buttons)button.onclick=()=>activate(button);
    activate(buttons[0]);
    observer.observe(frame);
  }
}
function table(id,headers,rows){
 const table=document.createElement('table');
 const heading=table.createTHead().insertRow(),body=table.createTBody();
 for(const title of headers){const th=document.createElement('th');th.scope='col';th.textContent=title;heading.append(th)}
 for(const row of rows){
   const tr=body.insertRow();
   for(const [i,value] of row.entries()){
     const cell=document.createElement(i?'td':'th');
     if(!i)cell.scope='row';
     cell.textContent=value;tr.append(cell);
   }
 }
 const container=$(id);container.className='scroll';container.replaceChildren(table);
}
async function load(path){
 const r=await fetch(path);
 if(!r.ok)throw Error('Could not load '+path);
 return r.json();
}
async function results(){
 const {linux,windows,latex}=await load('benchmarks/results.json');
 const names={'scalar-control':'Scalar loop','fixed-vector':'Four-vector','record-value':'State update','spectral-norm':'Spectral norm'};
 const label=r=>names[r.name]+' · '+r.n.toLocaleString('en-US');
 table('#compile',['Workload','Linux native · ms','Linux WASM · ms','Windows native · ms'],linux.results.map(r=>
   [label(r),format(r.compile.linux),format(r.compile.wasm),format(windows.results.find(item=>item.name===r.name).samples)]));
 table('#execution',['Workload','VKF via Linux · ms','VKF via WASM · ms','C++ · ms','JavaScript · ms','Python · ms'],linux.results.map(r=>
   [label(r),...['linux','wasm','cpp','js','python'].map(k=>format(r.execution[k]))]));
 table('#tex',['Scene','First draw · ms','First total · ms','Repeat draw · ms','Repeat total · ms'],latex.results.map(r=>{
   const first=r.samples.find(s=>s.round===0),repeat=r.samples.filter(s=>s.round>0);
   return [r.title,format([first.draw]),format([first.ms]),format(repeat.map(s=>s.draw)),format(repeat.map(s=>s.ms))];
 }));
 const {host}=linux;
 $('#machine').textContent=host.cpu+' · Linux '+host.linux+' · Node.js '+host.node+' · '+host.cpp+' · '+host.python+'. LaTeX ran in '+latex.browser+' on '+latex.gpu+' at '+latex.viewport+' with the renderer warmed up.';
}
async function downloads(){
 const release=await load('release.json');
 $('#example-total').textContent=Object.keys(release.examples).length;
 for(const {platform,description,file,bytes,sha256} of release.packages){
  const card=document.createElement('div'),title=document.createElement('h3'),p=document.createElement('p'),a=document.createElement('a');
  title.textContent=platform;p.textContent=description;
  a.className='button';a.href='downloads/'+file;a.download=file;a.textContent='Download ZIP · '+(bytes/1e6).toFixed(1)+' MB ↓';
  const details=document.createElement('details'),summary=document.createElement('summary'),code=document.createElement('code');
  summary.textContent='SHA-256';code.textContent=sha256;details.append(summary,code);
  card.append(title,p,a,details);$('#packages').append(card);
 }
}
start();
results().catch(e=>{$('#compile').textContent=e.message});
downloads().catch(e=>{$('#packages').textContent=e.message});
