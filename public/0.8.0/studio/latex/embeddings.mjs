const $=id=>document.getElementById(id);
const time=$('time'),jump=$('jump'),play=$('play'),info=$('info');

function controls(stack){
  const {views,duration}=stack,last=views.length-1;
  let frame,previous,target,direction=1,run=0;
  let offset=0,idle;
  time.max=1000*last;
  jump.replaceChildren(...views.map((v,i)=>new Option((i+1)+' · '+v.title,i)));
  for(const id of ['time','jump','play','reverse'])$(id).disabled=false;
  function pause(){
    run++;
    cancelAnimationFrame(idle);
    cancelAnimationFrame(frame);
    frame=null;
    play.textContent='Play';
  }
  function draw(){
    const t=time.valueAsNumber/1000,i=Math.min(Math.floor(t),last-1);
    $('prev').disabled=t===0;
    $('next').disabled=t===last;
    jump.selectedIndex=Math.round(t);
    const label=Number.isInteger(t)?'View '+(t+1)+' of '+views.length:
      views[i].title+' → '+views[i+1].title;
    if(info.textContent!==label)info.textContent=label;
    // The waves run independently at rest. Decelerate to the exact
    // authored phase of the first static view on the last moving leg.
    let phase=offset+.75*t;
    if(i===2){
      const start=offset+1.5,delta=Math.ceil(start+.25)-start,r=t-i;
      phase=start+.75*r*(1-r)**2+delta*r*r*(3-2*r);
    }
    return stack.draw(i,t-i,phase).catch(error=>{pause();info.textContent=error.message});
  }
  function animateWaves(){
    if(time.valueAsNumber>2000||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const active=run;
    let last=performance.now();
    async function wave(now){
      offset=(offset+Math.min(50,now-last)/4800)%1;
      last=now;
      await draw();
      if(active===run)idle=requestAnimationFrame(wave);
    }
    idle=requestAnimationFrame(wave);
  }
  async function tick(now){
    const active=run;
    const value=time.valueAsNumber;
    // Keep setup, tab suspension and slow frames out of the motion clock.
    // Present the exact boundary before starting another leg in either direction.
    const elapsed=previous==null?16:Math.min(50,now-previous);
    const step=Math.max(1,Math.round(elapsed/duration));
    const boundary=direction>0?1000*(Math.floor(value/1000)+1):
      1000*(Math.ceil(value/1000)-1);
    time.value=value+direction*Math.min(step,Math.abs(boundary-value));
    await draw();
    if(active!==run)return;
    if(time.valueAsNumber===target){pause();animateWaves();return}
    previous=time.valueAsNumber===boundary?null:now;
    frame=requestAnimationFrame(tick);
  }
  function travel(to){
    pause();
    target=to*1000;
    direction=Math.sign(target-time.valueAsNumber);
    if(!direction){direction=1;return}
    previous=null;
    jump.selectedIndex=Math.round(time.valueAsNumber/1000);
    play.textContent='Pause';
    frame=requestAnimationFrame(tick);
  }
  function resume(sign){
    if(time.valueAsNumber===(sign>0?1000*last:0))sign=-sign;
    travel(sign>0?last:0);
  }
  play.onclick=()=>frame?pause():resume(direction);
  $('reverse').onclick=()=>resume(-direction);
  time.oninput=()=>{pause();draw()};
  $('prev').onclick=()=>travel(Math.ceil(time.valueAsNumber/1000)-1);
  $('next').onclick=()=>travel(Math.floor(time.valueAsNumber/1000)+1);
  jump.onchange=()=>travel(jump.selectedIndex);
  draw();
  animateWaves();
}

try{
  const {open}=await import('./flow.mjs?v=6');
  controls(await open($('plot')));
}catch(error){info.textContent=error.message}
