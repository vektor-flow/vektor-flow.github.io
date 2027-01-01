// Panning that glides on after the finger leaves. Nothing here depends on
// pages, so plots can use it too.
// panning_friction is the share of the speed lost every 0.1 s: 1 stops at
// once, 0 never slows down. Screen refresh rate makes no difference.
export class Glide{
  constructor(friction=.2){this.friction=friction;this.stop()}
  set friction(f){if(!(f>=0&&f<=1))throw new RangeError('panning_friction must be from 0 to 1');this.rate=f===1?Infinity:-Math.log(1-f)/100}
  get friction(){return 1-Math.exp(-100*this.rate)}
  stop(){this.vx=this.vy=0;this.track=[]}
  // The finger moved by dx, dy at time t in ms.
  move(dx,dy,t){this.track.push([dx,dy,t]);while(this.track[0][2]<t-80)this.track.shift()}
  // The finger left. True when the view goes on moving.
  release(t){
    const k=this.track.filter(s=>s[2]>=t-80);this.stop();
    if(k.length<2||t-k.at(-1)[2]>40||this.rate===Infinity)return false;
    const d=Math.max(8,k.at(-1)[2]-k[0][2]);
    for(const [dx,dy] of k.slice(1)){this.vx+=dx/d;this.vy+=dy/d}
    return Math.hypot(this.vx,this.vy)>.05;
  }
  // How far to move in the next dt ms. Null when it has stopped.
  step(dt){
    const r=this.rate,left=Math.exp(-r*dt),s=r?(1-left)/r:dt,d=[this.vx*s,this.vy*s];
    this.vx*=left;this.vy*=left;
    if(Math.hypot(this.vx,this.vy)<.01){this.stop();if(!d[0]&&!d[1])return null}
    return d;
  }
}
// One finger or the mouse pans, two fingers zoom and turn, the wheel scrolls
// and with Ctrl zooms. view has x, y, zoom, angle, limit() and render().
export function gestures(element,view,{panning_friction=.2,onpan}={}){
  const glide=new Glide(panning_friction),down=new Map();let frame=0,last=0,queued=false;
  element.style.touchAction='none';
  const draw=()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;view.render()})}};
  const pan=(dx,dy)=>{
    const c=Math.cos(view.angle)/view.zoom,s=Math.sin(view.angle)/view.zoom,x=view.x-dx*c-dy*s,y=view.y+dx*s-dy*c;
    view.x=x;view.y=y;view.limit?.();onpan?.();draw();
    // At an edge the view must not keep its speed.
    return Math.hypot(view.x-x,view.y-y)*view.zoom<.5;
  };
  const spot=e=>{const r=element.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
  // Measure from a fixed pair. Clamping or snapping one frame must not
  // change the scale, pivot or unsnapped angle used by the next frame.
  const pair=()=>{
    const [[x,y],[u,v]]=[...down.values()];
    return {x:(x+u)/2,y:(y+v)/2,length:Math.hypot(u-x,v-y),angle:Math.atan2(v-y,u-x)};
  };
  const anchor=({x,y})=>{
    const c=Math.cos(view.angle)/view.zoom,s=Math.sin(view.angle)/view.zoom;
    return {px:view.x+x*c+y*s,py:view.y-x*s+y*c};
  };
  const turn=({px,py},{x,y},zoom,angle)=>{
    view.zoom=Math.min(50,Math.max(.05,zoom));view.angle=angle;
    const c=Math.cos(angle)/view.zoom,s=Math.sin(angle)/view.zoom;
    view.x=px-x*c-y*s;view.y=py+x*s-y*c;view.limit?.();onpan?.();draw();
  };
  const halt=()=>{cancelAnimationFrame(frame);frame=0;glide.stop()};
  let start;
  const reset=()=>{halt();start=null;down.clear()};
  const run=t=>{const d=glide.step(Math.min(50,t-last));last=t;frame=0;if(d&&pan(...d))frame=requestAnimationFrame(run);else glide.stop()};
  const on={
    pointerdown(e){
      if(e.button||down.size>=2)return;
      if(e.isPrimary&&e.pointerType==='touch')reset();
      halt();down.set(e.pointerId,spot(e));
      try{element.setPointerCapture(e.pointerId)}catch{}
      if(down.size===2){
        const p=pair();
        start={...anchor(p),length:Math.max(p.length,1),angle:p.angle,rotation:view.angle,zoom:view.zoom};
      }
    },
    pointermove(e){
      const a=down.get(e.pointerId);if(!a)return;
      const b=spot(e);down.set(e.pointerId,b);
      if(!start){
        const dx=b[0]-a[0],dy=b[1]-a[1];
        pan(dx,dy);glide.move(dx,dy,e.timeStamp);return;
      }
      const p=pair();if(p.length<2)return;
      const raw=start.rotation+p.angle-start.angle,quarter=Math.PI/2;
      const snap=Math.round(raw/quarter)*quarter;
      const angle=Math.abs(raw-snap)<Math.PI/30?snap:raw;
      turn(start,p,start.zoom*p.length/start.length,Math.atan2(Math.sin(angle),Math.cos(angle)));
    },
    pointerup(e){
      if(!down.delete(e.pointerId))return;
      start=null;
      if(down.size)glide.stop();
      else if(glide.release(e.timeStamp)){last=performance.now();frame=requestAnimationFrame(run)}
    },
    pointercancel:reset,
    lostpointercapture(e){if(down.has(e.pointerId))reset()},
    wheel(e){
      e.preventDefault();halt();const k=e.deltaMode===1?16:1;
      if(e.ctrlKey){const [x,y]=spot(e),p={x,y};turn(anchor(p),p,view.zoom*Math.exp(-e.deltaY*k/200),view.angle)}
      else pan(-e.deltaX*k,-e.deltaY*k);
    },
  };
  const events=[[window,'blur'],[window,'pagehide'],[document,'visibilitychange']];
  for(const [target,key] of events)target.addEventListener(key,reset);
  for(const k in on)element.addEventListener(k,on[k],{passive:false});
  return {glide,get moving(){return frame!==0},stop:reset,set panning_friction(f){glide.friction=f},get panning_friction(){return glide.friction},
    remove(){reset();for(const k in on)element.removeEventListener(k,on[k]);for(const [target,key] of events)target.removeEventListener(key,reset)}};
}
