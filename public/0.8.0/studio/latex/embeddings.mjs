const $=id=>document.getElementById(id);
const time=$('time'),jump=$('jump'),play=$('play'),info=$('info');

function controls(stack){
  const {views,duration}=stack,last=views.length-1;
  let frame,previous,target,direction=1;
  time.max=1000*last;
  jump.replaceChildren(...views.map((v,i)=>new Option((i+1)+' · '+v.title,i)));
  for(const id of ['time','jump','play','reverse'])$(id).disabled=false;
  function pause(){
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
    stack.draw(i,t-i).catch(error=>{pause();info.textContent=error.message});
  }
  function tick(now){
    const value=time.valueAsNumber+direction*(now-previous)/duration;
    previous=now;
    const arrived=direction*(value-target)>=0;
    time.value=arrived?target:Math.round(value);
    draw();
    if(arrived||time.valueAsNumber===target)pause();
    else frame=requestAnimationFrame(tick);
  }
  function travel(to){
    pause();
    target=to*1000;
    direction=Math.sign(target-time.valueAsNumber);
    if(!direction){direction=1;return}
    previous=performance.now();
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
}

try{
  const {open}=await import('./flow.mjs?v=3');
  controls(await open($('plot')));
}catch(error){info.textContent=error.message}
