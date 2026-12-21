import {properties} from './properties.mjs';
import {registerVektorFlowPrism} from '../editor/prism-vektorflow.mjs';
registerVektorFlowPrism(window.Prism);
const el=id=>document.getElementById(id);
import {initialize,unpack,mount,prepare,smokeLayer} from './plot.mjs';
const code=el('code'),plot=el('plot'),steps=el('steps');
const query=new URLSearchParams(location.search);
const mixed=el('gallery')&&(query.get('studies')==='mixed'||!location.search);
document.querySelector('#left .bar b').textContent=mixed?'mixed.vkf':'views.vkf';
let initial,original,player,events,frame;
const tabs=[el('inspect'),el('edit')];
for(const tab of tabs)tab.onclick=e=>{
  e.stopPropagation();
  for(const button of tabs){
    const open=button===tab && button.getAttribute('aria-pressed')!=='true';
    el(button.getAttribute('aria-controls')).hidden=!open;
    button.setAttribute('aria-pressed',open);
  }
};
function status(msg,error=false){
  if(error)el('count').textContent=msg;
  el('status').textContent=msg;el('status').classList.toggle('error',error);
}
function highlight(){
  el('source').textContent=code.value+'\n';
  Prism.highlightElement(el('source'));
  el('lines').textContent=code.value.split('\n').map((_,i)=>i+1).join('\n')+'\n';
  code.onscroll();
}
code.onscroll=()=>{
  el('lines').scrollTop=el('mirror').scrollTop=code.scrollTop;
  el('mirror').scrollLeft=code.scrollLeft;
};
code.oninput=()=>{highlight();status('Edited · Run to rebuild Views')};
async function install(packet){
  let views=unpack(packet);
  if(mixed){
    const size=Math.max(13,Math.min(29,Math.floor(Math.min(plot.clientWidth/34,plot.clientHeight/23))));
    views=views.map(v=>({...v,mixed:true,texts:v.texts.map(label=>({...label,font_size:size}))}));
  }
  else if(el('gallery')&&query.has('studies'))
    views=await (await import('./studies.mjs')).studies(views[0]);
  const {navigation,duration,transition}=packet.metadata.scene;
  if(!views.length || transition!=='morph' || !navigation)throw Error('Use show with morph and navigation buttons.');
  const buttons=Object.entries(navigation).map(([id,delta])=>{
    const button=el(id);
    if(!(button instanceof HTMLButtonElement) || !button.closest('footer'))throw Error('Unknown presentation button '+id);
    return {button,delta};
  });
  events?.abort();
  cancelAnimationFrame(frame);
  player?.dispose();
  events=new AbortController();
  const {signal}=events;
  const params=new URLSearchParams(location.search),selected=params.get('view');
  let index=Math.max(0,packet.metadata.scene.views.findIndex(v=>v.view_name===selected));
  if(views[params.get('from')-1])index=params.get('from')-1;
  const destination=params.get('to')-1;
  player=mount(plot,packet,views[index]);
  await player.ready;
  if(signal.aborted)return;
  const smoke=smokeLayer(plot);
  signal.addEventListener('abort',()=>smoke.dispose());
  const play=el('play'),time=el('time'),select=el('transition'),toSelect=el('destination');
  const studio=el('gallery')?{...await import('./studio.mjs'),duration}:null;
  const updatePair=studio?.gallery(views,load,followEdge);
  const charts=studio?await studio.tracker(seek,signal,player.restoreInk,duration):properties(seek,signal,player.restoreInk);
  let edge,playing=false,preparing=false,rendering=false,pending,queued,origin,direction=1;
  steps.max=views.length;
  for(const picker of [select,toSelect])
    picker.replaceChildren(...views.map((view,i)=>new Option((i+1)+' · '+view.view_name,i)));
  function report(){
    play.disabled=time.disabled=false;
    if(studio&&plot.dataset.view===String(index+1)&&plot.dataset.moving===String(playing))return;
    play.textContent=playing?'Ⅱ':'▶';
    play.setAttribute('aria-label',playing?'Pause':'Play');
    plot.dataset.view=index+1;
    plot.dataset.moving=playing;
    status('View '+(index+1)+' / '+views.length+' · '+duration+' s · ← →');
  }
  const fps=el("fps"), stamps=[];
  function position(q){
    edge.q=q;time.value=q;
    el('clock').textContent=(duration*q).toFixed(2)+' / '+duration+' s';
    if(fps&&playing){
      const now=performance.now();
      stamps.push(now);
      if(stamps.length>31)stamps.shift();
      if(stamps.length>=3&&(stamps.length%5===0||now-Number(fps.dataset.last)>200||q===1||q===0)){
        fps.textContent=((stamps.length-1)*1000/(now-stamps[0])).toFixed(1)+' fps';
        fps.dataset.last=now;
      }
    }
    charts.position(q);
    steps.value=1+edge.from+(edge.to-edge.from)*q;
  }
  // Plans retain their own arena. Scope the two most recent edges to
  // this installation and viewport. Reversing uses the same clear path.
  const plans=new Map();
  async function transitionPlan(from,to){
    const key=[Math.min(from,to),Math.max(from,to),plot.clientWidth,plot.clientHeight].join('/');
    let plan=plans.get(key);
    if(!plan&&views[from].profile)plan={from,sample:(await import('./studies.mjs')).studyPlan(views[from],views[to],packet.arena)};
    if(!plan)plan={from,sample:await prepare(packet,views[from],views[to],plot,studio)};
    plans.delete(key);plans.set(key,plan);
    if(plans.size>2)plans.delete(plans.keys().next().value);
    if(from===plan.from)return plan.sample;
    return Object.assign(t=>plan.sample(1-t),{
      temperatures:plan.sample.temperatures,
      events:plan.sample.events.map(event=>({...event,out:!event.out}))
    });
  }
  // Render the actual transition into a second VKF frame before starting
  // its clock. This gives even the last derivative a full neighborhood.
  async function measurePath(next,sample){
    const probe=document.createElement('div');
    probe.className=plot.className;
    probe.setAttribute('aria-hidden','true');
    Object.assign(probe.style,{position:'fixed',inset:'0 auto auto 0',opacity:'0',pointerEvents:'none',
      width:plot.clientWidth+'px',height:plot.clientHeight+'px'});
    let ref;
    try{
      const count=48;
      for(let j=0;j<=count;j++){
        if(signal.aborted||edge!==next)return;
        if(j%6===0)el('fps').textContent='Plot '+Math.round(100*j/count)+'%';
        const q=j/count,data=sample(studio.progress(q));
        if(!data.fields){
          if(!ref){
            document.body.append(probe);
            ref=mount(probe,packet,views[next.from],player.liveView());
            await ref.ready;
          }else if(j===count)await ref.render(views[next.to]);
          else await ref.render(data.scene,data.arena);
          data.probe=probe;
          data.restoreInk=ref.restoreInk;
        }
        if(signal.aborted||edge!==next)return;
        await charts.prime(q,data);
      }
    }finally{ref?.dispose();probe.remove()}
  }
  let due=false;
  function pause(){
    due=false;
    playing=false;cancelAnimationFrame(frame);report();
  }
  function fail(error){
    preparing=false;pause();smoke.end(false);status(error.message,true);console.error(error);
  }
  function record(q,t,data){
    charts.record(q,t,data).catch(error=>{if(!signal.aborted)console.error(error)});
  }
  async function load(from,to,autoplay=0,seekTo,plan){
    pause();pending=seekTo;
    if(rendering){
      // Match the newest pair while the previous frame is still presenting.
      queued=[from,to,transitionPlan(from,to).catch(error=>({error}))];preparing=true;
      if(autoplay)start(autoplay);
      return;
    }
    const initial=autoplay<0?to:from;
    if(edge?.active)smoke.end(false);
    const next=edge={from,to,q:0,active:false};
    select.value=from;toSelect.value=to;updatePair?.(from,to);
    el('caption').textContent=views[from].view_name+' → '+views[to].view_name;
    charts.reset();position(autoplay<0?1:0);
    preparing=true;
    if(autoplay)start(autoplay);
    try{
      if(initial!==index||plot.dataset.scrub==='true'){
        rendering=true;
        try{if(!views[initial].profile)await player.render(views[initial])}finally{rendering=false}
        if(signal.aborted)return;
        index=initial;plot.dataset.scrub='false';report();
        if(queued)return switchPair();
      }
      const sample=await (plan??transitionPlan(from,to));
      if(sample.error)throw sample.error;
      if(signal.aborted||edge!==next)return;
      edge.sample=sample;
      const temperature=el('temperature');
      if(temperature){
        const levels=sample.temperatures??[];
        temperature.hidden=!levels.length;
        temperature.dataset.layers=levels.join(',');
        const counts=new Map();
        for(const level of levels)counts.set(level,(counts.get(level)??0)+1);
        const names=['fixed','translation','rotation','shear','stretch','non-affine'];
        temperature.title='Geometry layers · '+[...counts].sort(([a],[b])=>a-b)
          .map(([level,n])=>n+' '+names[level/100]+' ('+level+' K)').join(' · ');
        temperature.textContent=levels.length?'Peak '+Math.max(...levels)+' K':'';
      }
      if(studio){
        el('fps').textContent='Measuring…';
        await measurePath(next,sample);
        if(signal.aborted||edge!==next)return;
        el('fps').textContent='– fps';
      }
      await charts.record(edge.q,edge.q,sample(edge.q));
      if(signal.aborted||edge!==next)return;
      preparing=false;
      if(pending!==undefined){const q=pending;pending=undefined;return draw(q)}
      if(playing)start(direction);
    }catch(error){if(!signal.aborted&&edge===next)fail(error)}
  }
  function switchPair(){
    const [from,to,plan]=queued;
    queued=undefined;
    return load(from,to,playing?direction:0,pending,plan);
  }
  // Serialize writes to the retained arena. Keep only the newest seek while
  // a previous frame is being presented.
  async function draw(q){
    if(preparing||signal.aborted||!edge?.sample)return;
    if(rendering){pending=q;return}
    rendering=true;
    try{
      const {sample,from,to}=edge;
      let data,t=q;
      if(q===0||q===1){
        const next=q===1?to:from;
        if(edge.active){smoke.end(next!==index);edge.active=false}
        index=next;plot.dataset.scrub='false';
        if(!views[next].profile)await player.render(views[next]);
        data=sample(q);
      }else{
        if(!edge.active){
          smoke.begin(index===from?sample.events:sample.events.map(e=>({...e,out:!e.out})));
          edge.active=true;
        }
        const weight=studio?studio.progress(q):q*q;
        smoke.sample(index===from?weight:1-weight);
        t=weight;data=sample(weight);
        const {scene,arena}=data;
        if(!scene.profile)await player.render(scene,arena);
        plot.dataset.scrub='true';
      }
      if(signal.aborted)return;
      position(q);record(q,t,data);
      if(playing&&q===(direction===1?1:0))pause();
      else report();
    }catch(error){if(!signal.aborted)fail(error)}
    finally{rendering=false}
    if(signal.aborted)return;
    if(queued)return switchPair();
    if(pending!==undefined){const next=pending;pending=undefined;return draw(next)}
    if(playing){
      if(!studio)frame=requestAnimationFrame(tick);
      else if(due)tick(performance.now());
      else if(!frame)frame=requestAnimationFrame(tick);
    }
  }
  function tick(now){
    frame=0;
    if(!playing||signal.aborted)return;
    // Reserve the next display tick while this submission is in flight.
    // Never sample the shared arena until the renderer has released it.
    if(studio&&rendering){due=true;return}
    due=false;
    if(studio)frame=requestAnimationFrame(tick);
    const q=(now-origin)/(duration*1000);
    draw(Math.min(1,Math.max(0,direction===1?q:1-q)));
  }
  function start(sign){
    direction=sign;playing=true;report();
    if(preparing)return;
    stamps.length=0;
    const phase=sign===1?edge.q:1-edge.q;
    origin=performance.now()-(phase===1?0:phase)*duration*1000;
    cancelAnimationFrame(frame);
    frame=0;due=false;
    if(!rendering)frame=requestAnimationFrame(tick);
  }
  function seek(q){
    pause();
    if(preparing){pending=q;return}
    draw(q);
  }
  // Keep the current sample, its chart and its arena when reversing.
  // Only leave an example after reaching the requested endpoint.
  function followEdge(delta){
    if(!edge)return false;
    const end=delta<0?0:1;
    if(edge.q===end){
      if(!playing&&!rendering)return false;
      // A reversal requested before the first rendered tick must not
      // restart at the far end of the edge.
      if(direction!==delta)seek(end);
      return true;
    }
    if(!playing||direction!==delta)start(delta);
    return true;
  }
  function move(delta){
    if(studio){
      el('gallery').querySelector('[data-step="'+delta+'"]').click();
      return;
    }
    if(playing||edge.q>0&&edge.q<1){
      if(!playing||direction!==delta)start(delta);
      return;
    }
    const target=(index+delta+views.length)%views.length;
    if(index===edge.from&&delta>0)start(1);
    else if(index===edge.to&&delta<0)start(-1);
    else if(delta>0)load(index,target,1);
    else load(target,index,-1);
  }
  play.onclick=e=>{e.stopPropagation();if(playing)pause();else start(direction)};
  time.oninput=e=>{e.stopPropagation();seek(+time.value)};
  select.onchange=toSelect.onchange=e=>{
    direction=1;
    const from=e.target===toSelect&&edge.q===1?edge.to:+select.value,to=+toSelect.value;
    if(from===to)load(edge.to,edge.from);
    else load(from,to);
  };
  load(index,views[destination]&&destination!==index?destination:(index+1)%views.length,studio?1:0);
  for(const {button,delta} of buttons){
    button.addEventListener('click',e=>{e.stopPropagation();move(delta)},{signal});
    document.addEventListener('keydown',e=>{
      if(e.target.matches("input,textarea,select") || e.key!==button.getAttribute('aria-keyshortcuts'))return;
      e.preventDefault();e.stopPropagation();if(!studio||!e.repeat)move(delta);
    },{signal,capture:true});
  }
}
async function run(){
  el('run').disabled=true;el('reset').disabled=true;
  const source=code.value;
  status('Compiling and rendering in VKF…');
  try{
    const {compile}=await import('./compile.mjs');
    const packets=mixed?await (await import("./compile-mixed.mjs")).compileMixed(source,compile):await compile(source);
    if(source===code.value)await install(packets[0]);
    else status('Edited during compilation · Run again');
  }catch(e){status(e.message,true)}
  finally{el('run').disabled=false;el('reset').disabled=false}
}
el('run').onclick=run;
el('reset').onclick=()=>{code.value=original;code.scrollTop=code.scrollLeft=0;highlight();install(initial).catch(e=>status(e.message,true))};
el('left').addEventListener('click',e=>e.stopPropagation());
code.onkeydown=e=>{
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();el('run').click()}
};
try{
  el('run').disabled=el('reset').disabled=true;
  const [source,[metadata],buffer]=await Promise.all([
    fetch(mixed?'mixed.vkf':'views.vkf').then(r=>r.text()),fetch(mixed?'mixed.json':'meta.json').then(r=>r.json()),
    fetch(mixed?'mixed.bin':'arena.bin').then(r=>r.arrayBuffer()),initialize()]);
  original=code.value=source;highlight();
  initial={schema:metadata.schema,version:metadata.version,metadata,arena:new Uint8Array(buffer)};
  await install(initial);
  if(el("gallery") && !query.has("studies") && !el("properties").hidden)el("edit").click();
  el('run').disabled=el('reset').disabled=false;
}catch(e){status(e.message,true);console.error(e)}
