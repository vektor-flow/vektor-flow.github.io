import {ensureBrowserIsolation} from './runtime/vkf-browser-isolation.mjs';
const $=s=>document.querySelector(s);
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
start();
