// Adapt the descriptor + pair-cost stages of libraries 6e9735c to native
// outline coverage. The GPU sees unlabeled edge sets, not glyph names,
// object IDs or producer sequence numbers. Coincident masks can stay put.

const shader=`
struct Shape { span:vec4f, color:vec4f, range:vec4u, local:vec4f }
struct Edge { a:vec4f, b:vec4f }
@group(0) @binding(0) var<storage,read> shapes:array<Shape>;
@group(0) @binding(1) var<storage,read> edges:array<Edge>;
@group(0) @binding(2) var<storage,read_write> coverage:array<f32>;
@group(0) @binding(3) var<storage,read_write> costs:array<f32>;
@group(0) @binding(4) var<uniform> counts:vec4u;
@compute @workgroup_size(8,8)
fn raster(@builtin(global_invocation_id) id:vec3u){
  let s=shapes[id.z];let p=vec2f(id.xy)+.5-16.;
  var winding=0;var nearest=1e8;
  for(var i=0u;i<s.range.y;i++){
    let e=edges[s.range.x+i];let a=e.a.xy;let b=e.b.xy;
    let u=b-a;let v=p-a;
    let offset=v-u*clamp(dot(v,u)/max(1e-10,dot(u,u)),0.,1.);
    nearest=min(nearest,dot(offset,offset));
    if((a.y>p.y)!=(b.y>p.y)){
      if(p.x<a.x+(p.y-a.y)*u.x/u.y){winding+=select(-1,1,b.y>a.y);}
    }
  }
  nearest=sqrt(nearest);
  let ink=select(clamp(1.25-nearest,0.,1.),clamp(.5+select(-nearest,nearest,winding!=0),0.,1.),s.range.z!=0u);
  coverage[id.z*1024u+id.y*32u+id.x]=ink;
}
// Coverage, ink area, boundary variation and local quarter-turn defect.
var<workgroup> loss:array<vec4f,64>;
fn features(index:u32,k:u32)->vec4f{
  let off=index*1024u;let x=k%32u;let y=k/32u;
  let v=coverage[off+k];
  let right=coverage[off+y*32u+min(31u,x+1u)];
  let down=coverage[off+min(31u,y+1u)*32u+x];
  let rotated=coverage[off+x*32u+31u-y];
  return vec4f(v,v,abs(v-right)+abs(v-down),abs(v-rotated));
}
// Area, boundary and symmetry depend on one shape, so reduce them
// once per outline. Only the squared pixel difference is pair-specific.
@group(0) @binding(7) var<storage,read_write> totals:array<vec4f>;
@compute @workgroup_size(64)
fn summarize(@builtin(workgroup_id) g:vec3u,@builtin(local_invocation_index) lane:u32){
  var d=vec4f(0.);
  for(var k=lane;k<1024u;k+=64u){d+=features(g.x,k);}
  loss[lane]=d;workgroupBarrier();
  for(var stride=32u;stride>0u;stride>>=1u){
    if(lane<stride){loss[lane]+=loss[lane+stride];}
    workgroupBarrier();
  }
  if(lane==0u){totals[g.x]=loss[0];}
}
// Occupied texels are weighted material samples. Build cumulative mass
// along rows and within rows. Matching conditional quantiles gives an
// order-preserving map even when corresponding strokes change thickness.
var<workgroup> prefix:array<f32,2048>;
var<workgroup> rowMass:array<f32,64>;
@compute @workgroup_size(64)
fn flow(@builtin(workgroup_id) g:vec3u,@builtin(local_invocation_index) lane:u32){
  let base=g.x*2048u;
  var s=0.;
  for(var x=0u;x<32u;x++){
    let i=lane*32u+x;
    s+=coverage[base+i];prefix[i]=s;
  }
  rowMass[lane]=s;
  workgroupBarrier();
  if(lane<2u){
    var total=0.;
    for(var y=0u;y<32u;y++){
      let i=lane*32u+y;
      total+=rowMass[i];rowMass[i]=total;
    }
  }
  workgroupBarrier();
  var stats=vec4f(0.);
  let a=shapes[2u*g.x];let b=shapes[2u*g.x+1u];
  for(var k=lane;k<1024u;k+=64u){
    let m=coverage[base+k];
    if(m<=0.){continue;}
    let y=k/32u;let x=k%32u;
    let v=(rowMass[y]-prefix[32u*y+31u]*.5)*rowMass[63]/max(.00001,rowMass[31]);
    var j=32u;
    for(var h=16u;h>0u;h>>=1u){if(rowMass[j+h-1u]<=v){j+=h;}}
    let u=(prefix[k]-.5*m)*prefix[j*32u+31u]/max(.00001,prefix[y*32u+31u]);
    var i=0u;
    for(var h=16u;h>0u;h>>=1u){if(prefix[j*32u+i+h-1u]<=u){i+=h;}}
    let p=(vec2f(f32(x),f32(y))-15.5)*a.local.z+a.local.xy;
    let q=(vec2f(f32(i),f32(j-32u))-15.5)*b.local.z+b.local.xy;
    stats+=m*vec4f(p,dot(q-p,q-p),1.);
  }
  loss[lane]=stats;workgroupBarrier();
  for(var h=32u;h>0u;h>>=1u){
    if(lane<h){loss[lane]+=loss[lane+h];}
    workgroupBarrier();
  }
  if(lane==0u){
    let total=loss[0];
    totals[g.x]=vec4f(total.xyz/max(.00001,total.w),total.w*a.local.z*a.local.z);
  }
}
var<workgroup> distanceSum:array<f32,64>;
@compute @workgroup_size(64)
fn compare(@builtin(workgroup_id) g:vec3u,@builtin(local_invocation_index) lane:u32){
  let i=g.x;let j=g.y+counts.x;
  let a=shapes[i];let b=shapes[j];
  var d=0.;
  for(var k=lane;k<1024u;k+=64u){
    let delta=coverage[1024u*i+k]-coverage[1024u*j+k];
    d+=delta*delta;
  }
  distanceSum[lane]=d;workgroupBarrier();
  for(var stride=32u;stride>0u;stride>>=1u){
    if(lane<stride){distanceSum[lane]+=distanceSum[lane+stride];}
    workgroupBarrier();
  }
  if(lane==0u){
    let shape=distanceSum[0]/1024.;
    let residual=dot(abs(totals[i].yzw-totals[j].yzw),vec3f(.003,.01,.004));
    let sizes=length((a.span-b.span)/max(max(a.span,b.span),vec4f(.0001)));
    let color=length(a.color-b.color);
    let same=shape<1e-7 && sizes<.0001 && a.range.w==b.range.w;
    // Coincident equal outlines can change paint without moving material.
    let pinned=same && a.local.z>0. && b.local.z>0. && distance(a.local.xy,b.local.xy)<.00001;
    let tier=select(select(400.,select(200.,100.,color<.0001),same),0.,pinned);
    costs[i*counts.y+g.y]=tier+shape*80.+residual+sizes+color+select(5.,0.,a.range.w==b.range.w);
  }
}

// Adapt the unchanged-group reservation from libraries 6e9735c to
// rendered ink. A common translation of identical masks preserves a run,
// including repeated symbols. Placement is local to the typeset box.
@group(0) @binding(8) var<storage,read_write> inkCosts:array<f32>;
@compute @workgroup_size(64)
fn reserve(@builtin(global_invocation_id) id:vec3u){
  let n=counts.x;let m=counts.y;let k=id.x;
  if(k>=n*m){return;}
  let shift=shapes[k/m].local.xy-shapes[n+k%m].local.xy;
  let travel=length(shift);
  let cost=costs[k];
  let unit=f32(n+1u);
  let countsScale=bitcast<f32>(counts.z);
  if(cost>=101.){
    // Once surviving ink is reserved, deform the nearby residual in
    // place. Do not send unrelated letters across the expression.
    // A residual assignment must not consume a contributor that can
    // preserve a repeated mask in full, even before the reuse pass.
    var reserved=0.;
    for(var i=0u;i<n;i++){
      if(costs[i*m+k%m]<101.){reserved=1.;break;}
    }
    inkCosts[k]=unit+reserved+min(.95,dot(shift,shift)*countsScale)+.000001*min(cost,900.);
    return;
  }
  var support=0u;
  for(var i=0u;i<n;i++){
    for(var j=0u;j<m;j++){
      if(costs[i*m+j]>=101.){continue;}
      let delta=shapes[i].local.xy-shapes[n+j].local.xy;
      if(length(delta-shift)<.01){support++;break;}
    }
  }
  inkCosts[k]=select(.35+.4*travel/(travel+10.)+.2/f32(max(1u,support)),0.,travel<.001);
}

// Rectangular Hungarian assignment. The augmenting paths depend on each
// other. Keep the matrix resident and return just one owner per column.
// Newly allocated WebGPU storage starts at zero, including the sentinel.
struct Column { u:f32, v:f32, best:f32, used:u32, parent:u32 }
@group(0) @binding(5) var<storage,read_write> cols:array<Column>;
@group(0) @binding(6) var<storage,read_write> owner:array<u32>;
// A typeset run may split or join adjacent ink, but cannot permute.
// Column j continues the current source or advances exactly one source.
// Reuse the two score buffers for the cumulative cost and back pointers.
@compute @workgroup_size(1)
fn alignRun(){
  let n=counts.x;let m=counts.y;
  costs[0]=inkCosts[0];
  for(var j=1u;j<m;j++){
    for(var i=0u;i<min(n,j+1u);i++){
      let k=i*m+j;
      var prev=select(1e30,costs[k-1u],i<j);
      var advance=0.;
      if(i>0u && costs[k-m-1u]<=prev){
        prev=costs[k-m-1u];advance=1.;
      }
      costs[k]=prev+inkCosts[k];
      inkCosts[k]=advance;
    }
  }
  var row=n-1u;
  for(var j=m;j>0u;j--){
    owner[j]=row+1u;
    if(j>1u){row-=u32(inkCosts[row*m+j-1u]);}
  }
}
@compute @workgroup_size(1)
fn assign(){
  let m=counts.y;
  for(var i=1u;i<=counts.x;i++){
    owner[0]=i;
    for(var k=0u;k<=m;k++){cols[k].best=1e30;cols[k].used=0u;}
    var j=0u;
    loop{
      cols[j].used=1u;
      let row=owner[j];
      var next=0u;var delta=1e30;
      for(var k=1u;k<=m;k++){
        if(cols[k].used!=0u){continue;}
        let d=costs[(row-1u)*m+k-1u]-cols[row].u-cols[k].v;
        if(d<cols[k].best){cols[k].best=d;cols[k].parent=j;}
        if(cols[k].best<delta){delta=cols[k].best;next=k;}
      }
      if(next==0u){return;}
      for(var k=0u;k<=m;k++){
        if(cols[k].used!=0u){cols[owner[k]].u+=delta;cols[k].v-=delta;}
        else{cols[k].best-=delta;}
      }
      j=next;
      if(owner[j]==0u){break;}
    }
    while(j!=0u){
      let prev=cols[j].parent;
      owner[j]=owner[prev];j=prev;
    }
  }
  owner[0]=0u;
}
@compute @workgroup_size(64)
fn reuse(@builtin(global_invocation_id) id:vec3u){
  // Price the incremental load of each extra contributor. Reserve exact
  // coverage matches first so unrelated ink cannot monopolize a stroke.
  if(counts.w==1u){
    if(id.x!=0u){return;}
    let n=counts.x;let m=counts.y;
    for(var k=0u;k<n;k++){cols[k].used=0u;cols[k].best=0.;}
    for(var j=0u;j<m;j++){
      if(owner[j+1u]==0u){continue;}
      let k=owner[j+1u]-1u;
      if(costs[k*m+j]<1.){cols[k].best=1.;}
    }
    for(var stage=0u;stage<2u;stage++){
      for(var j=0u;j<m;j++){
        if(owner[j+1u]!=0u){continue;}
        var score=1e30;var chosen=n;
        for(var k=0u;k<n;k++){
          let cost=costs[k*m+j];
          if(stage==0u && cost>=1.){continue;}
          let price=cost+f32(cols[k].used)*.006+select(0.,1.,stage==1u)*cols[k].best;
          if(price<score){score=price;chosen=k;}
        }
        if(chosen<n){
          owner[j+1u]=chosen+1u;cols[chosen].used++;
          if(stage==0u){cols[chosen].best=1.;}
        }
      }
    }
    // Uncross residual assignments on the same baseline. The exchange
    // decreases squared horizontal transport and preserves destination
    // loads, unchanged masks and the vertical cost of the assignment.
    for(var sweep=0u;sweep<min(4u,m);sweep++){
      var changed=false;
      for(var l=0u;l<m;l++){
        for(var r=l+1u;r<m;r++){
          let a=owner[l+1u]-1u;let b=owner[r+1u]-1u;
          if(a==b || costs[a*m+l]<1. || costs[b*m+r]<1.){continue;}
          let srcDelta=shapes[n+l].local.xy-shapes[n+r].local.xy;
          let dstDelta=shapes[a].local.xy-shapes[b].local.xy;
          if(srcDelta.x*dstDelta.x<0. && abs(srcDelta.y*dstDelta.y)<.00001){
            owner[l+1u]=b+1u;owner[r+1u]=a+1u;changed=true;
          }
        }
      }
      if(!changed){break;}
    }
    return;
  }
  let j=id.x;
  if(j>=counts.y || owner[j+1u]!=0u){return;}
  var best=0u;
  for(var k=1u;k<counts.x;k++){
    if(costs[k*counts.y+j]<costs[best*counts.y+j]){best=k;}
  }
  owner[j+1u]=best+1u;
}`;
let deviceJob;
async function setup(){
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)throw Error('Pixel correspondence requires WebGPU.');
  const device=await adapter.requestDevice();
  const module=device.createShaderModule({code:shader});
  const diagnostics=await module.getCompilationInfo();
  const errors=diagnostics.messages.filter(m=>m.type==='error');
  if(errors.length)throw Error(errors.map(m=>m.message).join(' '));
  const pipeline=entryPoint=>device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint}});
  const [raster,summarize,compare,reserve,alignRun,assign,reuse,flow]=await Promise.all(['raster','summarize','compare','reserve','alignRun','assign','reuse','flow'].map(pipeline));
  device.lost.then(()=>{deviceJob=null});
  return {device,raster,summarize,compare,reserve,alignRun,assign,reuse,flow};
}
export function ready(){return deviceJob??=setup()}

export async function matchPixels(left,right,describe,merge=false,ink=false){
  if(left.length>right.length)return (await matchPixels(right,left,describe,merge,ink)).map(([q,p])=>[p,q]);
  if(!left.length)return right.map(item=>[undefined,item]);
  if(right.length===1)return [[left[0],right[0]]];
  // Use native baseline coordinates, never the producer's item order.
  const baseline=items=>items.every(p=>Math.abs(p.y-items[0].y)<1e-5);
  const run=ink&&merge&&baseline(left)&&baseline(right);
  if(run){
    const along=(a,b)=>a.x-b.x;
    left=left.slice().sort(along);right=right.slice().sort(along);
    if(left.length===right.length)return left.map((p,i)=>[p,right[i]]);
  }
  // With reuse and a single owner there is no assignment choice.
  if(merge&&left.length===1)return right.map(item=>[left[0],item]);
  const {device,raster,summarize,compare,reserve,alignRun,assign,reuse}=await ready();
  const n=left.length,m=right.length;
  const objects=[...left,...right],table=new Float32Array(objects.length*16);
  const ranges=new Uint32Array(table.buffer),edges=[];
  objects.forEach((item,i)=>{
    const {paths,color,width,kind,fill,local}=describe(item);
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const path of paths)for(const p of path)for(let k=0;k<3;k++){
      lo[k]=Math.min(lo[k],p[k]??0);hi[k]=Math.max(hi[k],p[k]??0);
    }
    const span=lo.map((x,k)=>hi[k]-x),scale=29/Math.max(...span,1e-8);
    const emit=p=>edges.push(...lo.map((x,k)=>((p[k]??0)-(x+hi[k])/2)*scale),0);
    const start=edges.length/8;
    for(const path of paths)for(let j=0;j<path.length;j++){
      if(j===0&&!fill&&path.length>1)continue;
      emit(path[(j+path.length-1)%path.length]);emit(path[j]);
    }
    table.set([...span,width],16*i);table.set(color,16*i+4);
    if(local)table.set(local,16*i+12);
    else if(!ink)table.set([(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,1],16*i+12);
    ranges.set([start,edges.length/8-start,+fill,kind],16*i+8);
  });
  const buffers=[],U=GPUBufferUsage;
  function buffer(size,usage,data){
    const value=device.createBuffer({size,usage:usage|(data?U.COPY_DST:0)});
    buffers.push(value);
    if(data)device.queue.writeBuffer(value,0,data);
    return value;
  }
  try{
    const bytes=(m+1)*4;
    const size=ink?Math.max(1,...objects.map(p=>Math.max(Math.abs(p.x),Math.abs(p.y)))):1;
    const scale=new Uint32Array(new Float32Array([.1/(size*size)]).buffer)[0];
    const resources=[buffer(table.byteLength,U.STORAGE,table),buffer(edges.length*4,U.STORAGE,new Float32Array(edges)),
      buffer(objects.length*4096,U.STORAGE),buffer(n*m*4,U.STORAGE),buffer(16,U.UNIFORM,new Uint32Array([n,m,scale,+ink])),
      buffer(bytes*5,U.STORAGE),buffer(bytes,U.STORAGE|U.COPY_SRC),buffer(objects.length*16,U.STORAGE)];
    const out=buffer(bytes,U.COPY_DST|U.MAP_READ),encoder=device.createCommandEncoder();
    function dispatch(pipeline,bindings,x,y,z){
      const pass=encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
        entries:bindings.map(binding=>({binding,resource:{buffer:resources[binding]}}))}));
      pass.dispatchWorkgroups(x,y,z);pass.end();
    }
    dispatch(raster,[0,1,2],4,4,n+m);
    dispatch(summarize,[2,7],n+m,1,1);
    dispatch(compare,[0,2,3,4,7],n,m,1);
    if(ink){
      resources[8]=buffer(n*m*4,U.STORAGE);
      dispatch(reserve,[0,3,4,8],Math.ceil(n*m/64),1,1);
      if(!run)resources[3]=resources[8];
    }
    if(run)dispatch(alignRun,[3,4,6,8],1,1,1);
    else{
      dispatch(assign,[3,4,5,6],1,1,1);
      if(merge&&m>n)dispatch(reuse,[0,3,4,5,6],ink?1:Math.ceil(m/64),1,1);
    }
    encoder.copyBufferToBuffer(resources[6],0,out,0,bytes);
    device.queue.submit([encoder.finish()]);
    await out.mapAsync(GPUMapMode.READ);
    const owners=new Uint32Array(out.getMappedRange());
    if(owners[0] || new Set(owners).size!==n+1 || owners.some(i=>i>n))
      throw Error('Incomplete GPU assignment');
    const paired=right.map((item,j)=>[left[owners[j+1]-1],item]);
    out.unmap();
    return paired;
  }finally{for(const buffer of buffers)buffer.destroy()}
}

// One batch for both directions. Only the moments leave the GPU.
export async function materialFlow(pairs){
  if(!pairs.length)return [];
  const {device,raster,flow}=await ready();
  const shapes=pairs.flatMap(([a,b])=>[a,b,b,a]);
  const table=new Float32Array(16*shapes.length),ranges=new Uint32Array(table.buffer),edges=[];
  shapes.forEach(({paths,center,half},i)=>{
    const step=Math.max(...half)*2/29,first=edges.length/8;
    for(const ring of paths)for(let k=0;k<ring.length;k++){
      for(const p of [ring[k],ring[(k+1)%ring.length]])
        edges.push((p[0]-center[0])/step,(p[1]-center[1])/step,0,0);
    }
    ranges.set([first,edges.length/8-first,1,1],16*i+8);
    table.set([...center,step,0],16*i+12);
  });
  const U=GPUBufferUsage,buffers=[];
  function make(size,usage,data){
    const b=device.createBuffer({size,usage:usage|(data?U.COPY_DST:0)});
    buffers.push(b);
    if(data)device.queue.writeBuffer(b,0,data);
    return b;
  }
  try{
    const size=pairs.length*32;
    const bindings=[make(table.byteLength,U.STORAGE,table),make(Math.max(32,edges.length*4),U.STORAGE,new Float32Array(edges)),
      make(shapes.length*4096,U.STORAGE)];
    bindings[7]=make(size,U.STORAGE|U.COPY_SRC);
    const read=make(size,U.COPY_DST|U.MAP_READ),encoder=device.createCommandEncoder();
    for(const pipeline of [raster,flow]){
      const pass=encoder.beginComputePass();
      const slots=pipeline===flow?[0,2,7]:[0,1,2];
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
        entries:slots.map(binding=>({binding,resource:{buffer:bindings[binding]}}))}));
      if(pipeline===flow)pass.dispatchWorkgroups(pairs.length*2);
      else pass.dispatchWorkgroups(4,4,shapes.length);
      pass.end();
    }
    encoder.copyBufferToBuffer(bindings[7],0,read,0,size);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const data=new Float32Array(read.getMappedRange());
    return pairs.map((_,i)=>{
      const [x,y,d,m,u,v,e,n]=data.subarray(8*i,8*i+8);
      return {a:[x,y],b:[u,v],travel:Math.sqrt((d+e)/2),mass:(m+n)/2};
    });
  }finally{for(const buffer of buffers)buffer.destroy()}
}
