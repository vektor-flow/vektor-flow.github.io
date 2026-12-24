import {mix,bounds} from './embedding.mjs';

// Eight persistent tracks. Adjacent siblings share the same centre at a merge.
const tau=2*Math.PI;
const circle=(u)=>[80*Math.sin(tau*u),-80*Math.cos(tau*u)];
const wave=cycles=>u=>[270*(u-.5),-66*Math.sin(tau*cycles*u)];
const row=(u)=>[180*(u-.5),0];
const scenes=[
  ['SEED',1,54,row],
  ['PAIR',2,38,row],
  ['QUAD',4,26,circle,true],
  ['RING',8,17,circle,true],
  ['LINK',8,9,circle,true,3],
  ['WAVE',8,7,wave(1)],
  ['FOLD',8,7,wave(2)],
  ['PEAK',8,8,u=>[270*(u-.5),140*Math.abs(2*u-1)-70]],
  ['STEP',4,16,u=>[246*(u-.5),Math.round(3*u)*-42+63]],
  ['PAIR',2,34,row],
  ['CORE',1,48,row]
].map(([word,count,radius,point,closed,chord])=>{
  const nodes=Array.from({length:8},(_,i)=>point(count===1 ? .5:Math.floor(i*count/8)/(closed?count:count-1)));
  // Sample each edge in its own parameter interval, keeping its ends on nodes.
  const path=Array.from({length:113},(_,i)=>{
    const j=Math.min(6,Math.floor(i/16)),u=i/16-j;
    if(count===8&&!closed)return point((j+u)/7);
    return nodes[j].map((x,k)=>mix(x,nodes[j+1][k],u));
  });
  return {word,count,radius,nodes,path,chord,closed};
});
export const jumps=scenes.length-1;
export function sceneAt(time){
  const i=Math.min(Math.floor(time),jumps-1),t=time-i;
  const a=scenes[i],b=scenes[i+1];
  const blend=(p,q)=>p.map((x,k)=>mix(x,q[k],t));
  return {i,t,a,b,nodes:a.nodes.map((p,j)=>blend(p,b.nodes[j])),
    path:a.path.map((p,j)=>blend(p,b.path[j])),radius:mix(a.radius,b.radius,t)};
}
export function geometry(ctx,{nodes,path,radius,a,b,t},mesh,box){
  ctx.lineWidth=2;ctx.strokeStyle='#72c9ec';
  ctx.beginPath();path.forEach(p=>ctx.lineTo(...p));ctx.stroke();
  if(a.closed||b.closed){
    ctx.globalAlpha=mix(Number(!!a.closed),Number(!!b.closed),t);
    ctx.beginPath();ctx.moveTo(...nodes[7]);ctx.lineTo(...nodes[0]);ctx.stroke();
    ctx.globalAlpha=1;
  }
  const chord=a.chord||b.chord;
  if(chord){
    ctx.globalAlpha=a.chord?1-t:t;
    ctx.beginPath();
    nodes.forEach((p,j)=>{ctx.moveTo(...p);ctx.lineTo(...nodes[(j+chord)%8])});
    ctx.stroke();ctx.globalAlpha=1;
  }
  ctx.beginPath();
  for(const [x,y] of nodes){ctx.moveTo(x+radius,y);ctx.arc(x,y,radius,0,tau)}
  ctx.strokeStyle='#70efd2';ctx.lineWidth=3;ctx.stroke();
  ctx.fillStyle='#17554f';ctx.fill();
  if(mesh){
    ctx.lineWidth=.85;ctx.strokeStyle='#69ddc991';ctx.fillStyle='#ffbb74';
    for(const [x,y] of nodes){
      ctx.beginPath();
      for(let j=0;j<12;j++){
        ctx.moveTo(x,y);ctx.lineTo(x+radius*Math.cos(j*tau/12),y+radius*Math.sin(j*tau/12));
      }
      ctx.stroke();ctx.beginPath();ctx.arc(x,y,2.7,0,tau);ctx.fill();
    }
  }
  if(box){
    const [l,u,r,v]=bounds(nodes);
    ctx.strokeStyle='#9fb7cd99';ctx.lineWidth=1;ctx.setLineDash([4,5]);
    ctx.strokeRect(l-radius,u-radius,r-l+2*radius,v-u+2*radius);
    ctx.setLineDash([]);
  }
}
