import {phaseFit,phaseLoss} from "./phase.mjs";
// Each leg has affine centers and extents. Intersection of the open slab
// intervals gives the entire unsafe time interval, independent of frame rate.
export function overlapInterval(a,b,c,d){
  let lo=0,hi=1;
  for(let k=0;k<a.center.length;k++)for(let sign=-1;sign<=1;sign+=2){
    const start=sign*(a.center[k]-c.center[k])-a.half[k]-c.half[k];
    const end=sign*(b.center[k]-d.center[k])-b.half[k]-d.half[k];
    if(start>=0&&end>=0)return null;
    if(start>=0)lo=Math.max(lo,start/(start-end));
    if(end>=0)hi=Math.min(hi,start/(start-end));
    if(lo>=hi)return null;
  }
  return [lo,hi];
}

const mix=(x,y,t)=>x===y?x:x+(y-x)*t;
function between(a,b,t){
  return {center:a.center.map((x,k)=>mix(x,b.center[k],t)),
    half:a.half.map((x,k)=>mix(x,b.half[k],t))};
}
// Blend adjacent velocities with an integrated smoothstep. Round a turn
// only inside a convex corridor certified by one separating slab per pair.
function cornerRadius(frames,i){
  if(!i||i===frames.length-1)return 0;
  const mid=frames[i];
  for(let r=.5;r>=1/64;r/=2){
    const hull=[mid,...[i-1,i+1].map(n=>mid.map((p,j)=>between(p,frames[n][j],r)))];
    let clear=true;
    for(let a=0;a<mid.length&&clear;a++)for(let b=0;b<a;b++){
      if(touches(mid[a],mid[b])&&hull.every(row=>touches(row[a],row[b])))continue;
      if(!mid[a].center.some((_,k)=>[-1,1].some(sign=>hull.every(row=>
        sign*(row[a].center[k]-row[b].center[k])>=row[a].half[k]+row[b].half[k])))){
        clear=false;break;
      }
    }
    if(clear)return r;
  }
  return 0;
}
function timeline(frames){
  const radii=frames.map((_,i)=>cornerRadius(frames,i));
  return t=>{
    if(t<=0)return frames[0];
    if(t>=1)return frames.at(-1);
    const u=t*(frames.length-1),i=Math.floor(u);
    const k=Math.round(u),r=radii[k];
    if(Math.abs(u-k)<r){
      const z=(u-k+r)/(2*r),w=r*z**3*(2-z),v=w-(u-k);
      return frames[k].map((p,j)=>between(between(p,frames[k-1][j],v/(1-w)),frames[k+1][j],w));
    }
    return frames[i].map((p,j)=>between(p,frames[i+1][j],u-i));
  };
}
const touches=(a,b)=>overlapInterval(a,a,b,b)!==null;
function crossing(frames){
  const first=frames[0],last=frames.at(-1);
  for(let i=0;i<first.length;i++)for(let j=0;j<i;j++){
    // Explicit joins and existing compound ink can be in contact at an
    // endpoint. Once separated, they cannot reunite except at a final join.
    let connected=touches(first[i],first[j]),final=false;
    for(let k=1;k<frames.length;k++){
      const p=frames[k-1],q=frames[k];
      const hit=overlapInterval(p[i],q[i],p[j],q[j]);
      if(!hit){
        if(final)return [i,j];
        connected=false;continue;
      }
      if(!connected){
        if(!touches(last[i],last[j])||hit[1]<1)return [i,j];
        final=true;
      }
      if(hit[1]<1)connected=false;
    }
  }
  return null;
}

function offset(p,k,d){
  const center=p.center.slice();center[k]+=d;
  return {...p,center};
}

// Only the glyphs responsible for a crossing leave their baseline. Lift
// the longer traveller first so a surviving run can slide together.
function localTextRoute(start,end,lengths){
  const lifted=new Set();
  const top=Math.max(...start.concat(end).map(p=>p.center[1]+p.half[1]));
  const bottom=Math.min(...start.concat(end).map(p=>p.center[1]-p.half[1]));
  const lanes=[top,-bottom];
  const up=start.slice(),across=end.slice();
  for(let n=0;n<4;n++){
    const frames=[start,up,across,end];
    const hit=crossing(frames);
    if(!hit){
      // Try a single flight before accepting lift / translate / land.
      // The parabola has constant vertical acceleration for fixed endpoints
      // and midpoint clearance. All bodies share the same progress.
      for(const lift of [1,1.5,2]){
        const rows=Array.from({length:25},(_,j)=>{
          const u=j/24;
          return start.map((p,i)=>{
            const q=between(p,end[i],u);
            if(lifted.has(i)){
              const dy=up[i].center[1]-(p.center[1]+end[i].center[1])/2;
              q.center[1]+=lift*4*u*(1-u)*dy;
            }
            return q;
          });
        });
        if(!crossing(rows))return rows;
      }
      return frames;
    }
    const i=hit.filter(j=>lengths[j]>1e-8&&!lifted.has(j)).sort((i,j)=>lengths[j]-lengths[i])[0];
    if(i===undefined)break;
    const half=Math.max(start[i].half[1],end[i].half[1]);
    const side=n%2,level=(side?-1:1)*(lanes[side]+half+.08);
    lanes[side]+=2*half+.16;
    up[i]=offset(start[i],1,level-start[i].center[1]);
    across[i]=offset(end[i],1,level-end[i].center[1]);
    lifted.add(i);
  }
  return null;
}

// A line of type can always permute through adjacent exchanges. Keep the
// glyphs full size. Vacate the baseline before moving through a neighbor's x.
function typeset(start,end){
  const order=start.map((_,i)=>i).sort((i,j)=>start[i].center[0]-start[j].center[0]);
  const maxH=Math.max(...start.concat(end).map(p=>p.half[1]));
  const width=start.map((p,i)=>Math.max(p.half[0],end[i].half[0]));
  const base=(Math.min(...start.map(p=>p.center[1]))+Math.max(...start.map(p=>p.center[1])))/2;
  const mid=start.map((p,i)=>between(p,end[i],.5));
  function pack(){
    let x=(Math.min(...mid.map(p=>p.center[0]))+Math.max(...mid.map(p=>p.center[0])))/2-width.reduce((s,w)=>s+w+.05,0);
    const row=[];
    for(const i of order){
      row[i]={...mid[i],center:[x+width[i],base]};
      x+=2*width[i]+.1;
    }
    return row;
  }
  const spread=(boxes,row)=>boxes.map((p,i)=>({...p,center:[row[i].center[0],p.center[1]]}));
  const row=pack();
  const frames=[start,spread(start,row),row];
  for(let pass=0;pass<order.length;pass++){
    const up=frames.at(-1).slice(),moves=[];
    for(let k=pass%2;k+1<order.length;k+=2){
      const i=order[k],j=order[k+1];
      if(end[i].center[0]<=end[j].center[0])continue;
      moves.push([i,j]);order[k]=j;order[k+1]=i;
    }
    if(!moves.length)continue;
    const row=pack(),across=row.slice();
    for(const [i,j] of moves)for(const [id,sign] of [[i,1],[j,-1]]){
      const dy=sign*(maxH+.2);
      up[id]=offset(up[id],1,dy);across[id]=offset(row[id],1,dy);
    }
    frames.push(up,across,row);
  }
  frames.push(spread(end,frames.at(-1)),end);
  return frames;
}

// Port of RoutedScene._plan_axis and _plan_plane from libraries 5e54bdb, rigid_routes.py.
// Work in plot/font units. Use exact swept box intervals for each lattice
// edge, then accept smoothing only if it preserves those intervals.
const lattices=new Map();
function lattice(axis){
  if(lattices.has(axis))return lattices.get(axis);
  const planar=axis===null;
  const levels=[];
  for(let x=-10;x<=10;x++)for(let y=-10;y<=10;y++)
    if(planar||(!x&&axis===1)||(!y&&axis===0))levels.push([x,y]);
  const count=levels.length,zero=(count-1)/2;
  const neighbors=levels.map(([x,y])=>levels.flatMap(([u,v],i)=>
    Math.max(Math.abs(x-u),Math.abs(y-v))<=(planar?1:4)?[[i,(x-u)**2+(y-v)**2]]:[]));
  const graph={levels,count,zero,neighbors};
  lattices.set(axis,graph);
  return graph;
}
function corridor(start,end,axis,priority,extent){
  const planar=axis===null,steps=24,spacing=extent*(planar ? .8 : .45);
  const {levels,count,zero,neighbors}=lattice(axis);
  function shift(point,[x,y]){
    const center=point.center.slice();
    center[0]+=x*spacing;center[1]+=y*spacing;
    return {center,half:point.half};
  }
  const frames=Array.from({length:steps+1},(_,k)=>start.map((p,i)=>between(p,end[i],k/steps)));
  let energy=0;
  for(const body of priority){
    const others=start.map((_,i)=>i).filter(i=>i!==body&&
      !touches(start[i],start[body])&&!touches(end[i],end[body]));
    const clear=(k,a,b)=>others.every(i=>!overlapInterval(a,b,frames[k][i],frames[k+1][i]));
    const base=frames.map(row=>row[body]);
    if(base.slice(1).every((p,k)=>clear(k,base[k],p)))continue;
    let cost=new Float64Array(count).fill(Infinity);
    cost[zero]=0;
    const parents=[];
    let previous=new Array(count).fill(base[0]);
    for(let k=1;k<=steps;k++){
      const next=new Float64Array(count).fill(Infinity);
      const parent=new Int32Array(count),row=new Array(count);
      for(let j=0;j<count;j++){
        if(k===steps&&j!==zero)continue;
        const b=row[j]=shift(base[k],levels[j]);
        const penalty=.002*(levels[j][0]**2+levels[j][1]**2);
        for(const [l,travel] of neighbors[j]){
          const score=cost[l]+travel+penalty;
          if(score>=next[j])continue;
          if(clear(k-1,previous[l],b)){
            next[j]=score;parent[j]=l;
          }
        }
      }
      parents.push(parent);cost=next;previous=row;
    }
    if(!Number.isFinite(cost[zero]))return null;
    const path=Array.from({length:steps+1},()=>[0,0]);
    for(let k=steps,j=zero;k>0;k--){
      path[k]=levels[j].slice();
      j=parents[k-1][j];
    }
    const at=k=>shift(base[k],path[k]);
    // Bounded coordinate descent inside the accepted corridor.
    for(const dim of planar?[0,1]:[axis]){
      for(let sweep=0;sweep<12;sweep++)for(let j=1;j<steps;j++){
        const k=sweep%2?steps-j:j,old=path[k][dim];
        const target=(path[k-1][dim]+path[k+1][dim])/2.002;
        for(const fraction of [1,.5,.25,.125]){
          path[k][dim]=mix(old,target,fraction);
          if(clear(k-1,at(k-1),at(k))&&clear(k,at(k),at(k+1)))break;
          path[k][dim]=old;
        }
      }
      for(let k=1;k<steps;k++){
        const value=path[k][dim];
        energy+=.002*value**2+(value-path[k-1][dim])**2+
          100*(path[k-1][dim]-2*value+path[k+1][dim])**2;
      }
    }
    for(let k=1;k<steps;k++)frames[k][body]=at(k);
  }
  return crossing(frames)?null:{frames,energy};
}

export function route(tracks,{text=false}={}){
  const start=tracks.map(p=>p.a),end=tracks.map(p=>p.b);
  const direct=[start,end];
  if(!crossing(direct))return timeline(direct);
  let best,loss=Infinity;
  function consider(frames){
    if(!frames||crossing(frames))return;
    const candidate=timeline(frames);
    const score=phaseLoss(candidate,tracks);
    if(score<loss){best=candidate;loss=score}
  }
  function finish(frames){
    consider(frames);
    consider(phaseFit(frames,tracks,overlapInterval));
    return best;
  }
  const extent=Math.max(...start.concat(end).flatMap(p=>p.half),.01);
  const lengths=tracks.map(({a,b})=>Math.hypot(...a.center.map((v,k)=>v-b.center[k])));
  const order=tracks.map((_,i)=>i).filter(i=>lengths[i]>1e-10).sort((i,j)=>lengths[j]-lengths[i]);
  if(text){
    const local=localTextRoute(start,end,lengths);
    if(local)finish(local);
  }
  // Opposite priorities let either traveller yield. The entire group
  // is scored together, including the unmodified feasible seeds.
  for(const priority of [order,order.slice().reverse()]){
    for(const axis of [1,0]){
      const candidate=corridor(start,end,axis,priority,extent);
      if(candidate)finish(candidate.frames);
    }
  }
  if(best)return best;
  if(text){
    const frames=typeset(start,end);
    if(!crossing(frames))return finish(frames);
  }
  for(let k=0;k<Math.min(order.length,4);k++){
    const result=corridor(start,end,null,order.slice(k).concat(order.slice(0,k)),extent);
    if(result)return finish(result.frames);
  }
  throw Error('No clear translation path. The current View was kept.');
}

export function bounds(points,pad=0){
  const lo=points[0].slice(),hi=lo.slice();
  for(const p of points)for(let k=0;k<p.length;k++){
    lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);
  }
  return {center:lo.map((x,k)=>(x+hi[k])/2),half:lo.map((x,k)=>(hi[k]-x)/2+pad)};
}
