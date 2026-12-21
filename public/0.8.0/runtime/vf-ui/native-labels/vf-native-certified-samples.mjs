// Bounded source-owned fallback. Never a replacement font or raster reference.
// Each accepted bit has an exact dyadic nonzero-winding proof for the original
// cubic under the supplied affine map. No numerical tolerance accepts a bit.
const fail=code=>Object.assign(Error(code),{code,status:'BLOCKED'});
const require=(v,c)=>{if(!v)throw fail(c);};
const storage=new DataView(new ArrayBuffer(8));
function dyad(x){
 require(Number.isFinite(x),'NATIVE_SAMPLE_NONFINITE');
 storage.setFloat64(0,x);const hi=storage.getUint32(0),lo=storage.getUint32(4),e=(hi>>>20)&2047;
 let n=(BigInt(hi&1048575)<<32n)|BigInt(lo);if(e)n|=1n<<52n;
 if(n===0n)return {n:0n,e:0};
 let power=e?e-1023-52:-1074;while((n&1n)===0n){n>>=1n;power++;}
 return {n:hi>>>31?-n:n,e:power};
}
function add(a,b){const e=Math.min(a.e,b.e);return {n:(a.n<<BigInt(a.e-e))+(b.n<<BigInt(b.e-e)),e};}
const mul=(a,b)=>({n:a.n*b.n,e:a.e+b.e});
const sum=(a,b,c)=>add(add(a,b),c);
function affine(m,p,dpr){return [sum(mul(dyad(m[0]),dyad(p[0])),mul(dyad(m[2]),dyad(p[1])),dyad(m[4])),sum(mul(dyad(m[1]),dyad(p[0])),mul(dyad(m[3]),dyad(p[1])),dyad(m[5]))].map(x=>mul(x,dyad(dpr)));}
const lo=a=>a.reduce((x,y)=>x<y?x:y),hi=a=>a.reduce((x,y)=>x>y?x:y);
const floorDiv=(a,b)=>a>=0n?a/b:-((-a+b-1n)/b);
function split([a,b,c,d]){
 const combination=(u,v,w)=>u+2n*v+w;
 const midX=a[0]+3n*(b[0]+c[0])+d[0],midY=a[1]+3n*(b[1]+c[1])+d[1];
 const midpoint=[midX,midY];
 return [
  [[8n*a[0],8n*a[1]],[4n*(a[0]+b[0]),4n*(a[1]+b[1])],
   [2n*combination(a[0],b[0],c[0]),2n*combination(a[1],b[1],c[1])],midpoint],
  [midpoint,[2n*combination(b[0],c[0],d[0]),2n*combination(b[1],c[1],d[1])],
   [4n*(c[0]+d[0]),4n*(c[1]+d[1])],[8n*d[0],8n*d[1]]],
 ];
}
function crossing(a,b,x,y){
 if(!((a[1]<=y&&y<b[1])||(b[1]<=y&&y<a[1])))return 0;
 const dy=b[1]-a[1],lhs=(a[0]-x)*dy+(b[0]-a[0])*(y-a[1]);
 // Strict ray x_intersection > x; exact equality follows that convention.
 return ((dy>0n&&lhs>0n)||(dy<0n&&lhs<0n))?(dy>0n?1:-1):0;
}
let rowKernel,lastEdges;
function nativeScan(edges,X,Y,length,spacing){
 if(rowKernel===undefined){
  try{
   const module=new WebAssembly.Module(Uint8Array.from(atob('AGFzbQEAAAABDQJgAAF/YAV/f39/fwADBAMAAAEFAwEABQc0BAZtZW1vcnkCAAxlZGdlX2FkZHJlc3MAAA12YWx1ZV9hZGRyZXNzAAEIc2Nhbl9yb3cAAgqlCAMFAEGACAsGAEGAiAcLlQgDCn8GfAV+AkAgA0EATA0AIANBA0sEQCADQfz///8HcSEFQYCIByEGA0AgBv0MAAAAAAAAAAAAAAAAAAAAAP0LBAAgB0GAiAtqQQA2AgAgBkEQaiEGIAUgB0EEaiIHRw0ACyADIAVGDQELIAVBAnRBgIgHaiEGA0AgBkEANgIAIAVBgIgLakEAOgAAIAZBBGohBiADIAVBAWoiBUcNAAsLIABBAEoEQCAEtyESIAG3IRMgA6whFiAErCEXQYCIBygCACEOQQAhBANAAkAgBEEcbCIFQZQIaigCACACSg0AIAVBgAhqIgwoAhggAkgNACAFQZAIaigCACELIAVBjAhqKAIAIgggBUGECGooAgAiB2shBiAFQYgIaigCACIJIAwoAgAiBWshDAJAIAIgB04iCiACIAhIIg1xRQRAIA0NASAKDQELIAasIAUgAWusfiAMrCACIAdrrH58Qn9CASAGQQBMIgobfiIVQX9BASAKGyIKIAZsrCAXfiIYfyIZIBUgGCAZfn1CAFWtfCIVQgBXDQBBgIgHIAogDmoiDjYCACAVIBZZDQAgFadBAnRBgIgHaiINIA0oAgAgCms2AgALAn8CfCAHIAhGBEAgBSAJIAUgCUobtyERIAUgCSAFIAlIG7cMAQsgByAIIAcgCEgbIgkgAiALayIKIAkgCkobIgkgByAIIAcgCEobIgggAiALaiIKIAggCkgbIghKDQIgDLciDyAJIAdrt6IgBrciEaMgBbciFKAiECAPIAggB2u3oiARoyAUoCIPIA8gEGMbIREgECAPIA8gEGQbCyALtyIQoUQAAAAAAAAAwKAgE6EgEqObIg+ZRAAAAAAAAOBBYwRAIA+qDAELQYCAgIB4CyIFQQAgBUEAShsiBSADAn8gESAQoEQAAAAAAAAAQKAgE6EgEqOcIhCZRAAAAAAAAOBBYwRAIBCqDAELQYCAgIB4C0EBaiIHIAMgB0gbIglODQAgCSAFayILQRBPBEAgBUGAiAtqIQYgBSALQXBxIghqIQUgCCEHA0AgBv0MAQEBAQEBAQEBAQEBAQEBAf0LAAAgBkEQaiEGIAdBEGsiBw0ACyAIIAtGDQELA0AgBUGAiAtqQQE6AAAgCSAFQQFqIgVHDQALCyAEQQFqIgQgAEcNAAsLAkAgA0EATA0AQQAhBkEAIQcgA0EBRwRAIANB/v///wdxIQBBgIgHIQUDQCAFQYCAfiAFKAIAIAdqIgEgBkGAiAtqLQAAGzYCACAFQQRqIgJBgIB+IAIoAgAgAWoiByAGQYGIC2otAAAbNgIAIAVBCGohBSAAIAZBAmoiBkcNAAsLIANBAXFFDQAgBkECdEGAiAdqIgBBgIB+IAAoAgAgB2ogBkGAiAtqLQAAGzYCAAsLAFIPdGFyZ2V0X2ZlYXR1cmVzBSsPbXV0YWJsZS1nbG9iYWxzKwdzaW1kMTI4KwhzaWduLWV4dCsPcmVmZXJlbmNlLXR5cGVzKwptdWx0aXZhbHVl'),c=>c.charCodeAt(0)));
   const {exports}=new WebAssembly.Instance(module);
   rowKernel={...exports,input:new Int32Array(exports.memory.buffer,exports.edge_address(),4096*7)};
  }catch{rowKernel=null;}
 }
 if(!rowKernel||edges.length>4096||length>16384)return null;
 if(lastEdges!==edges){
  const input=rowKernel.input;let i=0;
  for(const e of edges){input[i++]=e.x;input[i++]=e.y;input[i++]=e.u;input[i++]=e.v;input[i++]=e.e;input[i++]=e.low;input[i++]=e.high;}
  lastEdges=edges;
 }
 rowKernel.scan_row(edges.length,X,Y,length,spacing);
 return new Int32Array(rowKernel.memory.buffer,rowKernel.value_address(),length).slice();
}
export function compileNativeSampleProof(commands,matrix,{pixelRatio=1,maxDepth=48,maxNodes=2000000,onNode=()=>{},onAllocate=()=>{},onQuery=()=>{},reserveOptional,coordinateExponent=-3}={}){
 require(Array.isArray(commands)&&matrix?.length===6&&matrix.every(Number.isFinite)&&Number.isFinite(pixelRatio)&&pixelRatio>0,'NATIVE_SAMPLE_TRANSFORM');
 require(Number.isInteger(maxDepth)&&maxDepth>=0&&maxDepth<=64&&Number.isSafeInteger(maxNodes)&&maxNodes>0,'NATIVE_SAMPLE_LIMIT');
 const pending=[];let current,origin,open=false;
 const transform=p=>affine(matrix,p,pixelRatio);
 for(const c of commands){
  require(Array.isArray(c),'NATIVE_SAMPLE_COMMAND');
  if(c[0]==='M'){require(!open&&c.length===3,'NATIVE_SAMPLE_PATH');current=transform(c.slice(1));origin=current;open=true;}
  else if(c[0]==='L'){require(open&&c.length===3,'NATIVE_SAMPLE_PATH');const d=transform(c.slice(1));pending.push([current,d]);current=d;}
  else if(c[0]==='C'){require(open&&c.length===7,'NATIVE_SAMPLE_PATH');const d=transform(c.slice(5));pending.push([current,transform(c.slice(1,3)),transform(c.slice(3,5)),d]);current=d;}
  else if(c[0]==='Z'){require(open&&c.length===1,'NATIVE_SAMPLE_PATH');pending.push([current,origin]);open=false;current=origin;}
  else throw fail('NATIVE_SAMPLE_OPERATOR');
 }
 require(!open&&pending.length>0&&pending.length<=4096,'NATIVE_SAMPLE_UNCLOSED_OR_LIMIT');
 const exponent=Math.min(coordinateExponent,-3,...pending.flat(2).map(d=>d.e));
 const segments=pending.map(s=>s.map(p=>p.map(v=>v.n<<BigInt(v.e-exponent))));
 const unit=1n<<BigInt(-exponent),eighth=unit/8n;
 const hull=[0,1].map(k=>{const all=segments.flat().map(p=>p[k]);return [lo(all),hi(all)];});
 const pixelBounds=(min,max)=>[Number(floorDiv(min,unit)),Number(-floorDiv(-max,unit))];
 const bounds=hull.map(([min,max])=>pixelBounds(min,max));
 require(bounds.flat().every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=65536),'NATIVE_SAMPLE_COORDINATE_LIMIT');
 const stats={samples:0,nodes:0,splits:0,maxDepth:0,exactDyadic:true,ambiguous:0,queryNodes:0};
 const node=()=>{onNode();require(++stats.nodes<=maxNodes,'NATIVE_SAMPLE_NODE_BUDGET');};
 function cubic(p,x,y,depth){
  node();stats.maxDepth=Math.max(stats.maxDepth,depth);
  const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]);
  if(hi(ys)<=y||lo(ys)>y||hi(xs)<=x)return 0;
  // The whole Bezier convex hull is right of the ray origin: algebraic
  // crossing count depends only on endpoint sides, even through extrema.
  if(lo(xs)>x)return (p[0][1]<=y?1:0)-(p[3][1]<=y?1:0);
  if(depth===maxDepth){stats.ambiguous++;throw fail('NATIVE_SAMPLE_UNRESOLVED_BOUNDARY');}
  stats.splits++;const [a,b]=split(p);return cubic(a,x*8n,y*8n,depth+1)+cubic(b,x*8n,y*8n,depth+1);
 }
 function winding(ix,iy){require(Number.isSafeInteger(ix)&&Number.isSafeInteger(iy),'NATIVE_SAMPLE_INDEX');stats.samples++;
  const x=BigInt(2*ix+1)*eighth,y=BigInt(2*iy+1)*eighth;let w=0;
  for(const s of segments){if(s.length===2){node();w+=crossing(s[0],s[1],x,y);}else w+=cubic(s,x,y,0);}return w;
 }
 // A region is the inclusive rectangle of sample CENTERS, not pixel edges.
 // Return null unless EVERY segment has the same signed ray contribution
 // throughout that rectangle. Never infer a bit from approximate polygons.
 const regionChildren=new WeakMap();
 stats.regionSplits=0;
 function regionSegment(s,x0,y0,x1,y1,depth=0){
  node();
  const xs=s.map(p=>p[0]),ys=s.map(p=>p[1]);
  if(hi(ys)<=y0||lo(ys)>y1||hi(xs)<=x0)return 0;
  if(lo(xs)>x1){
   const side=p=>p[1]<=y0?1:p[1]>y1?0:null,a=side(s[0]),b=side(s.at(-1));
   return a===null||b===null?null:a-b;
  }
  // A fixed refinement depth bounds ONLY sharing work. It never accepts an
  // approximation: unresolved leaves return null and use exact sample proofs.
  if(s.length===2||depth===3)return null;
  let children=regionChildren.get(s);if(!children){children=split(s);regionChildren.set(s,children);stats.regionSplits++;}
  const a=regionSegment(children[0],x0*8n,y0*8n,x1*8n,y1*8n,depth+1);if(a===null)return null;
  const b=regionSegment(children[1],x0*8n,y0*8n,x1*8n,y1*8n,depth+1);return b===null?null:a+b;
 }
 function region(ix0,iy0,ix1,iy1){
  require([ix0,iy0,ix1,iy1].every(Number.isSafeInteger)&&ix0<=ix1&&iy0<=iy1,'NATIVE_SAMPLE_REGION');
  const x0=BigInt(2*ix0+1)*eighth,x1=BigInt(2*ix1+1)*eighth,
   y0=BigInt(2*iy0+1)*eighth,y1=BigInt(2*iy1+1)*eighth;let w=0;
  for(const s of segments){
   const contribution=regionSegment(s,x0,y0,x1,y1);if(contribution===null)return null;w+=contribution;
  }
  return w;
 }
 // An exact source decision node certifies its complete ray-domain
 // predicates, not one rounded phase. De Casteljau children and their integer
 // hulls are immutable source geometry. Arbitrary translated sample queries
 // evaluate that same certified decision DAG. Charge every newly constructed
 // node, including lines, once; separately report EVERY predicate evaluation.
 // Query population remains bounded by the owner's existing pixel budget.
 const decisions=new WeakMap();
 const allocationBytes=2048+32*Math.ceil((Math.abs(exponent)+256)/8);
 function decision(s){
  let d=decisions.get(s);
  if(!d){
   node();onAllocate(allocationBytes);
   const [x0,y0]=s[0];
   let minX=x0,maxX=x0,minY=y0,maxY=y0,previousY=y0;
   let ascending=true,descending=true;
   for(let i=1;i<s.length;i++){
    const [x,y]=s[i];
    if(x<minX)minX=x;
    if(x>maxX)maxX=x;
    if(y<minY)minY=y;
    if(y>maxY)maxY=y;
    if(y<previousY)ascending=false;
    if(y>previousY)descending=false;
    previousY=y;
   }
   d={minX,maxX,minY,maxY,monotoneY:ascending||descending};
   decisions.set(s,d);
  }
  return d;
 }
 function shared(s,x,y,depth=0,d=decision(s)){
  stats.queryNodes++;onQuery();
  if(s.length===2)return crossing(s[0],s[1],x,y);
  stats.maxDepth=Math.max(stats.maxDepth,depth);
  if(d.maxY<=y||d.minY>y||d.maxX<=x)return 0;
  if(d.minX>x)return (s[0][1]<=y?1:0)-(s[3][1]<=y?1:0);
  if(depth===maxDepth){stats.ambiguous++;throw fail('NATIVE_SAMPLE_UNRESOLVED_BOUNDARY');}
  if(!d.children){onAllocate(allocationBytes);d.children=split(s);stats.splits++;}
  return shared(d.children[0],x*8n,y*8n,depth+1)+shared(d.children[1],x*8n,y*8n,depth+1);
 }
 // On a 1/131072-device-pixel lattice, enclose a source curve around
 // its chord. The straight homotopy has the same winding at every sample
 // outside that enclosure. Samples in the enclosure take the original
 // exact dyadic path. No epsilon chooses a sample bit.
 const grid=131072,spacing=grid/4,bucket=grid/4,shiftBits=BigInt(-exponent-17);
 const fixed=v=>Number(shiftBits>=0n?v>>shiftBits:v<<(-shiftBits));
 let chordRows;
 function makeChordRows(){
  const bins=new Map();let edges=0,refs=0;
  function add(a,b,error){
   if(++edges>4096)return false;
   const [x,y]=a,[u,v]=b;
   // Exact integer lattice includes interval for the rounded sample itself.
   const e=error+2,low=Math.min(y,v)-e,high=Math.max(y,v)+e;
   const edge={x,y,u,v,dx:u-x,dy:v-y,e,low,high};
   for(let row=Math.floor(low/bucket);row<=Math.floor(high/bucket);row++){
    if(++refs>16384)return false;
    if(!bins.has(row))bins.set(row,[]);
    bins.get(row).push(edge);
   }
   return true;
  }
  function subdivide(a,b,c,d,error,depth){
   let residual=0;
   for(let k=0;k<2;k++)residual=Math.max(residual,Math.abs(3*b[k]-2*a[k]-d[k]),Math.abs(3*c[k]-a[k]-2*d[k]));
   const bound=error+Math.ceil(residual/3);
   if(bound<=40 || depth>=8)return add(a,d,bound);
   const mid=(p,q)=>[Math.floor((p[0]+q[0])/2),Math.floor((p[1]+q[1])/2)];
   const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),l=mid(ab,bc),r=mid(bc,cd),m=mid(l,r);
   return subdivide(a,ab,l,m,error+3,depth+1)&&subdivide(m,r,cd,d,error+3,depth+1);
  }
  for(const seg of segments){
   const pts=seg.map(p=>p.map(fixed));
   if(pts.some(p=>p.some(v=>!Number.isSafeInteger(v)||Math.abs(v)>2**22)))return false;
   if(!(pts.length===2?add(pts[0],pts[1],1):subdivide(...pts,1,0)))return false;
  }
  const bytes=edges*320+refs*24+bins.size*128;
  if(reserveOptional){if(!reserveOptional(bytes))return false;}
  else onAllocate(bytes);
  return bins;
 }
 function translated(next){
  require(next?.length===6&&next.every(Number.isFinite)&&next.slice(0,4).every((v,i)=>Object.is(v,matrix[i])),'NATIVE_SAMPLE_ATLAS_MATRIX');
  const shift=next.slice(4).map(v=>mul(dyad(v),dyad(pixelRatio)));
  require(shift.every(v=>v.e>=exponent),'NATIVE_SAMPLE_ATLAS_EXPONENT');
  const [dx,dy]=shift.map(v=>v.n<<BigInt(v.e-exponent));
  const movedBounds=hull.map(([min,max],i)=>pixelBounds(min+[dx,dy][i],max+[dx,dy][i]));
  require(movedBounds.flat().every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=65536),'NATIVE_SAMPLE_COORDINATE_LIMIT');
  let rowIndex,rowY,active=[];
  function prepareRow(iy){
   if(iy===rowIndex)return;
   rowIndex=iy;rowY=BigInt(2*iy+1)*eighth-dy;
   active=[];
   for(const segment of segments){
    stats.queryNodes++;onQuery();
    const d=decision(segment);
    // Half-open y intervals implement the same endpoint rule as crossing().
    if(d.minY<=rowY&&rowY<d.maxY)active.push([segment,d]);
   }
  }
  function rayAt(ix){return BigInt(2*ix+1)*eighth-dx;}
  let rayTable,rayStart,rayEnd;
  let hullSpans=new WeakMap(),spanStart,spanEnd;
  function sampleRay(first,end){
   if(end-first>512)return rayAt;
   if(!rayTable||first!==rayStart||end!==rayEnd){
    rayStart=first;rayEnd=end;
    rayTable=[];
    const step=2n*eighth;
    for(let ix=first,x=rayAt(first);ix<end;ix++,x+=step)rayTable.push(x);
   }
   return ix=>rayTable[ix-first];
  }
  return {bounds:movedBounds,
   winding(ix,iy){
    require(Number.isSafeInteger(ix)&&Number.isSafeInteger(iy),'NATIVE_SAMPLE_INDEX');
    stats.samples++;prepareRow(iy);
    const x=rayAt(ix);let w=0;
    for(const [segment,d] of active)w+=shared(segment,x,rowY,0,d);
    return w;
   },
   rowWinding(iy,first,end){
    const length=end-first;
    require([iy,first,end].every(Number.isSafeInteger)&&length>=0&&length<=262144,'NATIVE_SAMPLE_ROW');
    if(!length)return new Int32Array();
    if(chordRows===undefined)chordRows=makeChordRows();
    if(chordRows){
     const Y=fixed(BigInt(2*iy+1)*eighth-dy),X=fixed(rayAt(first));
     if(Math.abs(Y)<=2**23 && Math.abs(X)<=2**23 && length<=16384){
      const edges=chordRows.get(Math.floor(Y/bucket));
      if(!edges){stats.samples+=length;return new Int32Array(length);}
      const native=nativeScan(edges,X,Y,length,spacing);
      if(native){
       const t=globalThis.panTrace;if(t&&!t.stopped)t.compiledRows=(t.compiledRows||0)+1;
       stats.samples+=length;
       for(let i=0;i<length;i++)if(native[i]===-32768){
        prepareRow(iy);const exactX=rayAt(first+i);let v=0;
        for(const [seg,d] of active)v+=shared(seg,exactX,rowY,0,d);
        native[i]=v;
       }
       return native;
      }
      const values=new Int32Array(length),deltas=new Int32Array(length),uncertain=new Uint8Array(length);
      for(const e of chordRows.get(Math.floor(Y/bucket))||[]){
       if(Y<e.low||Y>e.high)continue;
       if((e.y<=Y&&Y<e.v)||(e.v<=Y&&Y<e.y)){
        const sign=e.dy>0?1:-1,num=sign*((e.x-X)*e.dy+(Y-e.y)*e.dx),den=Math.abs(e.dy)*spacing;
        // Products fit below 2^50 on this admitted grid.
        let endX=Math.trunc(num/den);
        if(endX*den<num)endX++;else if((endX-1)*den>=num)endX--;
        if(endX>0){deltas[0]+=sign;if(endX<length)deltas[endX]-=sign;}
       }
       let xlo=Math.min(e.x,e.u),xhi=Math.max(e.x,e.u);
       if(e.dy!==0){
        const lo=Math.max(Math.min(e.y,e.v),Y-e.e),hi=Math.min(Math.max(e.y,e.v),Y+e.e);
        if(lo>hi)continue;
        const a=e.x+(lo-e.y)*e.dx/e.dy,b=e.x+(hi-e.y)*e.dx/e.dy;
        xlo=Math.min(a,b);xhi=Math.max(a,b);
       }
       // Rounding this division out by two lattice units encloses its
       // floating error at the restricted coordinate/product bounds.
       const start=Math.max(0,Math.ceil((xlo-e.e-2-X)/spacing)),stop=Math.min(length,1+Math.floor((xhi+e.e+2-X)/spacing));
       if(start<stop)uncertain.fill(1,start,stop);
      }
      stats.samples+=length;let wind=0;
      for(let ix=0;ix<length;ix++){
       wind+=deltas[ix];
       if(uncertain[ix]){prepareRow(iy);const x=rayAt(first+ix);let v=0;for(const [seg,d] of active)v+=shared(seg,x,rowY,0,d);values[ix]=v;}
       else values[ix]=wind;
      }
      return values;
     }
    }
    stats.samples+=length;prepareRow(iy);
    const deltas=new Int32Array(length),values=new Int32Array(length);
    const ray=sampleRay(first,end);
    if(first!==spanStart||end!==spanEnd){
     hullSpans=new WeakMap();spanStart=first;spanEnd=end;
    }
    const firstRay=ray(first),step=2n*eighth;
    // A translated glyph uses the same x hulls on every row.
    const firstAtOrAfter=edge=>Math.min(length,Math.max(0,Number(-floorDiv(firstRay-edge,step))));
    for(const [segment,d] of active){
     let span=hullSpans.get(d);
     if(!span){
      span=[firstAtOrAfter(d.minX),firstAtOrAfter(d.maxX)];
      hullSpans.set(d,span);
     }
     let [low,high]=span;
     const sign=Number(segment[0][1]<=rowY)-Number(segment[segment.length-1][1]<=rowY);
     if(!d.monotoneY){
      // Left of the hull the crossings telescope to the endpoint difference.
      // At or right of its maximum x the strict ray has no crossings.
      if(low>0&&sign!==0){
       deltas[0]+=sign;
       if(low<length)deltas[low]-=sign;
      }
      for(let i=low;i<high;i++)values[i]+=shared(segment,ray(first+i),rowY,0,d);
      continue;
     }
     // A y-monotone segment crosses the row exactly once. Only samples in
     // its hull need exact curve queries to find the end of the prefix.
     while(low<high){
      const mid=low+Math.floor((high-low)/2);
      if(shared(segment,ray(first+mid),rowY,0,d)!==0)low=mid+1;
      else high=mid;
     }
     if(low===0)continue;
     deltas[0]+=sign;
     if(low<length)deltas[low]-=sign;
    }
    let winding=0;
    for(let i=0;i<length;i++){winding+=deltas[i];values[i]+=winding;}
    return values;
   }
  };
 }
 return {winding,region,translated,stats,bounds,policy:'nonzero; strict +x ray; centered 4x4; exact input binary64 affine product/sum, no float32 contour'};
}

/** Share exact ray decisions over convex-hull-separated sample regions.
 * Ambiguous regions split; singleton leaves use the original exact cubic
 * de Casteljau proof. Output runs/triangles are identical to the bounded
 * per-sample mesh, so no new approximate boundary geometry is introduced.
 */
export function certifiedNativeRegionMesh(commands,matrix,{pixelRatio=1,width,height,maxPixels=4096,maxTriangles=131072,...limits}={}){
 require(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0&&width*pixelRatio<=65536&&height*pixelRatio<=65536,'NATIVE_SAMPLE_VIEWPORT');
 require(Number.isSafeInteger(maxPixels)&&maxPixels>0&&Number.isSafeInteger(maxTriangles)&&maxTriangles>0,'NATIVE_SAMPLE_PIXEL_LIMIT');
 const proof=compileNativeSampleProof(commands,matrix,{pixelRatio,...limits});
 const [[lx,hx],[ly,hy]]=proof.bounds,x0=Math.max(0,lx),x1=Math.min(width*pixelRatio,hx),y0=Math.max(0,ly),y1=Math.min(height*pixelRatio,hy);
 const pixels=Math.max(0,x1-x0)*Math.max(0,y1-y0);
 require(pixels<=maxPixels,'NATIVE_SAMPLE_PIXEL_BUDGET');
 const rowRuns=new Map();let regionTests=0,sharedSamples=0,fallbackSamples=0;
 function occupy(a,b,c,d){for(let y=b;y<=d;y++){let runs=rowRuns.get(y);if(!runs)rowRuns.set(y,runs=[]);runs.push([a,c+1]);}}
 function visit(a,b,c,d){
  regionTests++;const w=proof.region(a,b,c,d);
  if(w!==null){sharedSamples+=(c-a+1)*(d-b+1);if(w!==0)occupy(a,b,c,d);return;}
  if(a===c&&b===d){fallbackSamples++;if(proof.winding(a,b)!==0)occupy(a,b,c,d);return;}
  if(c-a>=d-b){const m=Math.floor((a+c)/2);visit(a,b,m,d);visit(m+1,b,c,d);}
  else {const m=Math.floor((b+d)/2);visit(a,b,c,m);visit(a,m+1,c,d);}
 }
 if(pixels)visit(x0*4,y0*4,x1*4-1,y1*4-1);
 const rows=[],triangles=[],step=4*pixelRatio;
 for(let iy=y0*4;iy<y1*4;iy++){
  const sorted=(rowRuns.get(iy)??[]).sort((a,b)=>a[0]-b[0]),runs=[];
  for(const r of sorted){const last=runs.at(-1);if(last&&r[0]<=last[1])last[1]=Math.max(last[1],r[1]);else runs.push([...r]);}
  for(const [start,end] of runs){const a=[start/step,iy/step],b=[end/step,iy/step],c=[end/step,(iy+1)/step],d=[start/step,(iy+1)/step];require(triangles.length+2<=maxTriangles,'NATIVE_SAMPLE_TRIANGLE_BUDGET');triangles.push([a,b,c],[a,c,d]);}
  rows.push({iy,runs});
 }
 return {triangles,rows,stats:{...proof.stats,regionTests,sharedSamples,fallbackSamples,acceptedSamples:pixels*16},policy:proof.policy,
  sourceCommands:commands,sourceMatrix:matrix,pixelRatio,displayOnly:true,bounds:[x0,y0,x1,y1]};
}
/** A sample run is a rectangle whose edges lie halfway between sample centers.
 * Reusing the existing 4x area target keeps AA16 and premultiplied resolve.
 * Native commands remain the vector/selection/capture authority. These cells
 * are a display-only fallback and must not be exported as vector glyph paths.
 */
export function certifiedNativeSampleMesh(commands,matrix,{pixelRatio=1,width,height,maxPixels=4096,maxTriangles=131072,...limits}={}){
 require(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0&&width*pixelRatio<=65536&&height*pixelRatio<=65536,'NATIVE_SAMPLE_VIEWPORT');
 require(Number.isSafeInteger(maxPixels)&&maxPixels>0&&Number.isSafeInteger(maxTriangles)&&maxTriangles>0,'NATIVE_SAMPLE_PIXEL_LIMIT');
 const proof=compileNativeSampleProof(commands,matrix,{pixelRatio,...limits});
 const [[lx,hx],[ly,hy]]=proof.bounds,x0=Math.max(0,lx),x1=Math.min(width*pixelRatio,hx),y0=Math.max(0,ly),y1=Math.min(height*pixelRatio,hy);
 require(Math.max(0,x1-x0)*Math.max(0,y1-y0)<=maxPixels,'NATIVE_SAMPLE_PIXEL_BUDGET');
 const triangles=[],rows=[];const step=4*pixelRatio;
 for(let iy=y0*4;iy<y1*4;iy++){
  const runs=[];let start=null;
  for(let ix=x0*4;ix<=x1*4;ix++){
   const inside=ix<x1*4&&proof.winding(ix,iy)!==0;
   if(inside&&start===null)start=ix;
   if(!inside&&start!==null){const a=[start/step,iy/step],b=[ix/step,iy/step],c=[ix/step,(iy+1)/step],d=[start/step,(iy+1)/step];require(triangles.length+2<=maxTriangles,'NATIVE_SAMPLE_TRIANGLE_BUDGET');triangles.push([a,b,c],[a,c,d]);runs.push([start,ix]);start=null;}
  }
  rows.push({iy,runs});
 }
 return {triangles,rows,stats:{...proof.stats},policy:proof.policy,sourceCommands:commands,sourceMatrix:matrix,pixelRatio,displayOnly:true,bounds:[x0,y0,x1,y1]};
}
/** One exact source/linear-map proof atlas can serve arbitrary translations.
 * Spatial decisions are proven against the source cubics, not a fitted mesh.
 * The owner charges every new region/curve decision and retained allocation.
 */
export function createNativeSampleAtlas(commands,linear,limits={}){
 require(Array.isArray(linear)&&linear.length===4,'NATIVE_SAMPLE_ATLAS_MATRIX');
 const atlas=compileNativeSampleProof(commands,[...linear,0,0],{coordinateExponent:-1074,...limits});refs.set(atlas,()=>baseline.createNativeSampleAtlas(commands,linear,{pixelRatio:limits.pixelRatio,maxDepth:limits.maxDepth,coordinateExponent:limits.coordinateExponent}));return atlas;
}
function candidateMesh(atlas,commands,matrix,{pixelRatio=1,width,height,clip=true,maxPixels=4096,maxTriangles=131072,materializeTriangles=true,packedCells=false}={}){
 require(typeof clip==='boolean','NATIVE_SAMPLE_CLIP');
 require(typeof materializeTriangles==='boolean','NATIVE_SAMPLE_TRIANGLE_OUTPUT');
 require(typeof packedCells==='boolean','NATIVE_SAMPLE_CELL_OUTPUT');
 require(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0&&width*pixelRatio<=65536&&height*pixelRatio<=65536,'NATIVE_SAMPLE_VIEWPORT');
 require(Number.isSafeInteger(maxPixels)&&maxPixels>0&&Number.isSafeInteger(maxTriangles)&&maxTriangles>0,'NATIVE_SAMPLE_PIXEL_LIMIT');
 const proof=atlas.translated(matrix),[[lx,hx],[ly,hy]]=proof.bounds;
 const x0=clip?Math.max(0,lx):lx,x1=clip?Math.min(width*pixelRatio,hx):hx,y0=clip?Math.max(0,ly):ly,y1=clip?Math.min(height*pixelRatio,hy):hy;
 const pixels=Math.max(0,x1-x0)*Math.max(0,y1-y0);require(pixels<=maxPixels,'NATIVE_SAMPLE_PIXEL_BUDGET');
 const rows=[],cells=[],triangles=[],step=4*pixelRatio;
 let triangleCount=0;
 for(let iy=y0*4;iy<y1*4;iy++){
  const runs=packedCells?null:[];let start=null;
  const rowHeader=cells.length;
  if(packedCells)cells.push(iy,0);
  const first=x0*4,end=x1*4;
  const row=end>first&&proof.rowWinding?.(iy,first,end);
  for(let ix=first;ix<=end;ix++){
   const inside=ix<end&&(row?row[ix-first]:proof.winding(ix,iy))!==0;
   if(inside&&start===null)start=ix;
   if(!inside&&start!==null){
    triangleCount+=2;
    require(triangleCount<=maxTriangles,'NATIVE_SAMPLE_TRIANGLE_BUDGET');
    if(materializeTriangles){
     const a=[start/step,iy/step],b=[ix/step,iy/step],c=[ix/step,(iy+1)/step],d=[start/step,(iy+1)/step];
     triangles.push([a,b,c],[a,c,d]);
    }
    if(packedCells){cells[rowHeader+1]++;cells.push(start,ix);}
    else runs.push([start,ix]);
    start=null;
   }
  }
  if(!packedCells)rows.push({iy,runs});
 }
 return {...(materializeTriangles?{triangles}:{triangleCount}),...(packedCells?{cells}:{rows}),stats:{...atlas.stats},policy:atlas.policy,sourceCommands:commands,sourceMatrix:matrix,pixelRatio,displayOnly:true,bounds:[x0,y0,x1,y1]};
}

const baseline=(()=>{// Bounded source-owned fallback. Never a replacement font or raster reference.
// Each accepted bit has an exact dyadic nonzero-winding proof for the original
// cubic under the supplied affine map. No numerical tolerance accepts a bit.
const fail=code=>Object.assign(Error(code),{code,status:'BLOCKED'});
const require=(v,c)=>{if(!v)throw fail(c);};
const storage=new DataView(new ArrayBuffer(8));
function dyad(x){
 require(Number.isFinite(x),'NATIVE_SAMPLE_NONFINITE');
 storage.setFloat64(0,x);const hi=storage.getUint32(0),lo=storage.getUint32(4),e=(hi>>>20)&2047;
 let n=(BigInt(hi&1048575)<<32n)|BigInt(lo);if(e)n|=1n<<52n;
 if(n===0n)return {n:0n,e:0};
 let power=e?e-1023-52:-1074;while((n&1n)===0n){n>>=1n;power++;}
 return {n:hi>>>31?-n:n,e:power};
}
function add(a,b){const e=Math.min(a.e,b.e);return {n:(a.n<<BigInt(a.e-e))+(b.n<<BigInt(b.e-e)),e};}
const mul=(a,b)=>({n:a.n*b.n,e:a.e+b.e});
const sum=(a,b,c)=>add(add(a,b),c);
function affine(m,p,dpr){return [sum(mul(dyad(m[0]),dyad(p[0])),mul(dyad(m[2]),dyad(p[1])),dyad(m[4])),sum(mul(dyad(m[1]),dyad(p[0])),mul(dyad(m[3]),dyad(p[1])),dyad(m[5]))].map(x=>mul(x,dyad(dpr)));}
const lo=a=>a.reduce((x,y)=>x<y?x:y),hi=a=>a.reduce((x,y)=>x>y?x:y);
const floorDiv=(a,b)=>a>=0n?a/b:-((-a+b-1n)/b);
function split([a,b,c,d]){
 const combination=(u,v,w)=>u+2n*v+w;
 const midX=a[0]+3n*(b[0]+c[0])+d[0],midY=a[1]+3n*(b[1]+c[1])+d[1];
 const midpoint=[midX,midY];
 return [
  [[8n*a[0],8n*a[1]],[4n*(a[0]+b[0]),4n*(a[1]+b[1])],
   [2n*combination(a[0],b[0],c[0]),2n*combination(a[1],b[1],c[1])],midpoint],
  [midpoint,[2n*combination(b[0],c[0],d[0]),2n*combination(b[1],c[1],d[1])],
   [4n*(c[0]+d[0]),4n*(c[1]+d[1])],[8n*d[0],8n*d[1]]],
 ];
}
function crossing(a,b,x,y){
 if(!((a[1]<=y&&y<b[1])||(b[1]<=y&&y<a[1])))return 0;
 const dy=b[1]-a[1],lhs=(a[0]-x)*dy+(b[0]-a[0])*(y-a[1]);
 // Strict ray x_intersection > x; exact equality follows that convention.
 return ((dy>0n&&lhs>0n)||(dy<0n&&lhs<0n))?(dy>0n?1:-1):0;
}
function compileNativeSampleProof(commands,matrix,{pixelRatio=1,maxDepth=48,maxNodes=2000000,onNode=()=>{},onAllocate=()=>{},onQuery=()=>{},coordinateExponent=-3}={}){
 require(Array.isArray(commands)&&matrix?.length===6&&matrix.every(Number.isFinite)&&Number.isFinite(pixelRatio)&&pixelRatio>0,'NATIVE_SAMPLE_TRANSFORM');
 require(Number.isInteger(maxDepth)&&maxDepth>=0&&maxDepth<=64&&Number.isSafeInteger(maxNodes)&&maxNodes>0,'NATIVE_SAMPLE_LIMIT');
 const pending=[];let current,origin,open=false;
 const transform=p=>affine(matrix,p,pixelRatio);
 for(const c of commands){
  require(Array.isArray(c),'NATIVE_SAMPLE_COMMAND');
  if(c[0]==='M'){require(!open&&c.length===3,'NATIVE_SAMPLE_PATH');current=transform(c.slice(1));origin=current;open=true;}
  else if(c[0]==='L'){require(open&&c.length===3,'NATIVE_SAMPLE_PATH');const d=transform(c.slice(1));pending.push([current,d]);current=d;}
  else if(c[0]==='C'){require(open&&c.length===7,'NATIVE_SAMPLE_PATH');const d=transform(c.slice(5));pending.push([current,transform(c.slice(1,3)),transform(c.slice(3,5)),d]);current=d;}
  else if(c[0]==='Z'){require(open&&c.length===1,'NATIVE_SAMPLE_PATH');pending.push([current,origin]);open=false;current=origin;}
  else throw fail('NATIVE_SAMPLE_OPERATOR');
 }
 require(!open&&pending.length>0&&pending.length<=4096,'NATIVE_SAMPLE_UNCLOSED_OR_LIMIT');
 const exponent=Math.min(coordinateExponent,-3,...pending.flat(2).map(d=>d.e));
 const segments=pending.map(s=>s.map(p=>p.map(v=>v.n<<BigInt(v.e-exponent))));
 const unit=1n<<BigInt(-exponent),eighth=unit/8n;
 const hull=[0,1].map(k=>{const all=segments.flat().map(p=>p[k]);return [lo(all),hi(all)];});
 const pixelBounds=(min,max)=>[Number(floorDiv(min,unit)),Number(-floorDiv(-max,unit))];
 const bounds=hull.map(([min,max])=>pixelBounds(min,max));
 require(bounds.flat().every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=65536),'NATIVE_SAMPLE_COORDINATE_LIMIT');
 const stats={samples:0,nodes:0,splits:0,maxDepth:0,exactDyadic:true,ambiguous:0,queryNodes:0};
 const node=()=>{onNode();require(++stats.nodes<=maxNodes,'NATIVE_SAMPLE_NODE_BUDGET');};
 function cubic(p,x,y,depth){
  node();stats.maxDepth=Math.max(stats.maxDepth,depth);
  const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]);
  if(hi(ys)<=y||lo(ys)>y||hi(xs)<=x)return 0;
  // The whole Bezier convex hull is right of the ray origin: algebraic
  // crossing count depends only on endpoint sides, even through extrema.
  if(lo(xs)>x)return (p[0][1]<=y?1:0)-(p[3][1]<=y?1:0);
  if(depth===maxDepth){stats.ambiguous++;throw fail('NATIVE_SAMPLE_UNRESOLVED_BOUNDARY');}
  stats.splits++;const [a,b]=split(p);return cubic(a,x*8n,y*8n,depth+1)+cubic(b,x*8n,y*8n,depth+1);
 }
 function winding(ix,iy){require(Number.isSafeInteger(ix)&&Number.isSafeInteger(iy),'NATIVE_SAMPLE_INDEX');stats.samples++;
  const x=BigInt(2*ix+1)*eighth,y=BigInt(2*iy+1)*eighth;let w=0;
  for(const s of segments){if(s.length===2){node();w+=crossing(s[0],s[1],x,y);}else w+=cubic(s,x,y,0);}return w;
 }
 // A region is the inclusive rectangle of sample CENTERS, not pixel edges.
 // Return null unless EVERY segment has the same signed ray contribution
 // throughout that rectangle. Never infer a bit from approximate polygons.
 const regionChildren=new WeakMap();
 stats.regionSplits=0;
 function regionSegment(s,x0,y0,x1,y1,depth=0){
  node();
  const xs=s.map(p=>p[0]),ys=s.map(p=>p[1]);
  if(hi(ys)<=y0||lo(ys)>y1||hi(xs)<=x0)return 0;
  if(lo(xs)>x1){
   const side=p=>p[1]<=y0?1:p[1]>y1?0:null,a=side(s[0]),b=side(s.at(-1));
   return a===null||b===null?null:a-b;
  }
  // A fixed refinement depth bounds ONLY sharing work. It never accepts an
  // approximation: unresolved leaves return null and use exact sample proofs.
  if(s.length===2||depth===3)return null;
  let children=regionChildren.get(s);if(!children){children=split(s);regionChildren.set(s,children);stats.regionSplits++;}
  const a=regionSegment(children[0],x0*8n,y0*8n,x1*8n,y1*8n,depth+1);if(a===null)return null;
  const b=regionSegment(children[1],x0*8n,y0*8n,x1*8n,y1*8n,depth+1);return b===null?null:a+b;
 }
 function region(ix0,iy0,ix1,iy1){
  require([ix0,iy0,ix1,iy1].every(Number.isSafeInteger)&&ix0<=ix1&&iy0<=iy1,'NATIVE_SAMPLE_REGION');
  const x0=BigInt(2*ix0+1)*eighth,x1=BigInt(2*ix1+1)*eighth,
   y0=BigInt(2*iy0+1)*eighth,y1=BigInt(2*iy1+1)*eighth;let w=0;
  for(const s of segments){
   const contribution=regionSegment(s,x0,y0,x1,y1);if(contribution===null)return null;w+=contribution;
  }
  return w;
 }
 // An exact source decision node certifies its complete ray-domain
 // predicates, not one rounded phase. De Casteljau children and their integer
 // hulls are immutable source geometry. Arbitrary translated sample queries
 // evaluate that same certified decision DAG. Charge every newly constructed
 // node, including lines, once; separately report EVERY predicate evaluation.
 // Query population remains bounded by the owner's existing pixel budget.
 const decisions=new WeakMap();
 const allocationBytes=2048+32*Math.ceil((Math.abs(exponent)+256)/8);
 function decision(s){
  let d=decisions.get(s);
  if(!d){
   node();onAllocate(allocationBytes);
   const [x0,y0]=s[0];
   let minX=x0,maxX=x0,minY=y0,maxY=y0,previousY=y0;
   let ascending=true,descending=true;
   for(let i=1;i<s.length;i++){
    const [x,y]=s[i];
    if(x<minX)minX=x;
    if(x>maxX)maxX=x;
    if(y<minY)minY=y;
    if(y>maxY)maxY=y;
    if(y<previousY)ascending=false;
    if(y>previousY)descending=false;
    previousY=y;
   }
   d={minX,maxX,minY,maxY,monotoneY:ascending||descending};
   decisions.set(s,d);
  }
  return d;
 }
 function shared(s,x,y,depth=0,d=decision(s)){
  stats.queryNodes++;onQuery();
  if(s.length===2)return crossing(s[0],s[1],x,y);
  stats.maxDepth=Math.max(stats.maxDepth,depth);
  if(d.maxY<=y||d.minY>y||d.maxX<=x)return 0;
  if(d.minX>x)return (s[0][1]<=y?1:0)-(s[3][1]<=y?1:0);
  if(depth===maxDepth){stats.ambiguous++;throw fail('NATIVE_SAMPLE_UNRESOLVED_BOUNDARY');}
  if(!d.children){onAllocate(allocationBytes);d.children=split(s);stats.splits++;}
  return shared(d.children[0],x*8n,y*8n,depth+1)+shared(d.children[1],x*8n,y*8n,depth+1);
 }
 function translated(next){
  require(next?.length===6&&next.every(Number.isFinite)&&next.slice(0,4).every((v,i)=>Object.is(v,matrix[i])),'NATIVE_SAMPLE_ATLAS_MATRIX');
  const shift=next.slice(4).map(v=>mul(dyad(v),dyad(pixelRatio)));
  require(shift.every(v=>v.e>=exponent),'NATIVE_SAMPLE_ATLAS_EXPONENT');
  const [dx,dy]=shift.map(v=>v.n<<BigInt(v.e-exponent));
  const movedBounds=hull.map(([min,max],i)=>pixelBounds(min+[dx,dy][i],max+[dx,dy][i]));
  require(movedBounds.flat().every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=65536),'NATIVE_SAMPLE_COORDINATE_LIMIT');
  let rowIndex,rowY,active=[];
  function prepareRow(iy){
   if(iy===rowIndex)return;
   rowIndex=iy;rowY=BigInt(2*iy+1)*eighth-dy;
   active=[];
   for(const segment of segments){
    stats.queryNodes++;onQuery();
    const d=decision(segment);
    // Half-open y intervals implement the same endpoint rule as crossing().
    if(d.minY<=rowY&&rowY<d.maxY)active.push([segment,d]);
   }
  }
  function rayAt(ix){return BigInt(2*ix+1)*eighth-dx;}
  let rayTable,rayStart,rayEnd;
  let hullSpans=new WeakMap(),spanStart,spanEnd;
  function sampleRay(first,end){
   if(end-first>512)return rayAt;
   if(!rayTable||first!==rayStart||end!==rayEnd){
    rayStart=first;rayEnd=end;
    rayTable=[];
    const step=2n*eighth;
    for(let ix=first,x=rayAt(first);ix<end;ix++,x+=step)rayTable.push(x);
   }
   return ix=>rayTable[ix-first];
  }
  return {bounds:movedBounds,
   winding(ix,iy){
    require(Number.isSafeInteger(ix)&&Number.isSafeInteger(iy),'NATIVE_SAMPLE_INDEX');
    stats.samples++;prepareRow(iy);
    const x=rayAt(ix);let w=0;
    for(const [segment,d] of active)w+=shared(segment,x,rowY,0,d);
    return w;
   },
   rowWinding(iy,first,end){
    const length=end-first;
    require([iy,first,end].every(Number.isSafeInteger)&&length>=0&&length<=262144,'NATIVE_SAMPLE_ROW');
    if(!length)return new Int32Array();
    stats.samples+=length;prepareRow(iy);
    const deltas=new Int32Array(length),values=new Int32Array(length);
    const ray=sampleRay(first,end);
    if(first!==spanStart||end!==spanEnd){
     hullSpans=new WeakMap();spanStart=first;spanEnd=end;
    }
    const firstRay=ray(first),step=2n*eighth;
    // A translated glyph uses the same x hulls on every row.
    const firstAtOrAfter=edge=>Math.min(length,Math.max(0,Number(-floorDiv(firstRay-edge,step))));
    for(const [segment,d] of active){
     let span=hullSpans.get(d);
     if(!span){
      span=[firstAtOrAfter(d.minX),firstAtOrAfter(d.maxX)];
      hullSpans.set(d,span);
     }
     let [low,high]=span;
     const sign=Number(segment[0][1]<=rowY)-Number(segment[segment.length-1][1]<=rowY);
     if(!d.monotoneY){
      // Left of the hull the crossings telescope to the endpoint difference.
      // At or right of its maximum x the strict ray has no crossings.
      if(low>0&&sign!==0){
       deltas[0]+=sign;
       if(low<length)deltas[low]-=sign;
      }
      for(let i=low;i<high;i++)values[i]+=shared(segment,ray(first+i),rowY,0,d);
      continue;
     }
     // A y-monotone segment crosses the row exactly once. Only samples in
     // its hull need exact curve queries to find the end of the prefix.
     while(low<high){
      const mid=low+Math.floor((high-low)/2);
      if(shared(segment,ray(first+mid),rowY,0,d)!==0)low=mid+1;
      else high=mid;
     }
     if(low===0)continue;
     deltas[0]+=sign;
     if(low<length)deltas[low]-=sign;
    }
    let winding=0;
    for(let i=0;i<length;i++){winding+=deltas[i];values[i]+=winding;}
    return values;
   }
  };
 }
 return {winding,region,translated,stats,bounds,policy:'nonzero; strict +x ray; centered 4x4; exact input binary64 affine product/sum, no float32 contour'};
}

/** Share exact ray decisions over convex-hull-separated sample regions.
 * Ambiguous regions split; singleton leaves use the original exact cubic
 * de Casteljau proof. Output runs/triangles are identical to the bounded
 * per-sample mesh, so no new approximate boundary geometry is introduced.
 */
function certifiedNativeRegionMesh(commands,matrix,{pixelRatio=1,width,height,maxPixels=4096,maxTriangles=131072,...limits}={}){
 require(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0&&width*pixelRatio<=65536&&height*pixelRatio<=65536,'NATIVE_SAMPLE_VIEWPORT');
 require(Number.isSafeInteger(maxPixels)&&maxPixels>0&&Number.isSafeInteger(maxTriangles)&&maxTriangles>0,'NATIVE_SAMPLE_PIXEL_LIMIT');
 const proof=compileNativeSampleProof(commands,matrix,{pixelRatio,...limits});
 const [[lx,hx],[ly,hy]]=proof.bounds,x0=Math.max(0,lx),x1=Math.min(width*pixelRatio,hx),y0=Math.max(0,ly),y1=Math.min(height*pixelRatio,hy);
 const pixels=Math.max(0,x1-x0)*Math.max(0,y1-y0);
 require(pixels<=maxPixels,'NATIVE_SAMPLE_PIXEL_BUDGET');
 const rowRuns=new Map();let regionTests=0,sharedSamples=0,fallbackSamples=0;
 function occupy(a,b,c,d){for(let y=b;y<=d;y++){let runs=rowRuns.get(y);if(!runs)rowRuns.set(y,runs=[]);runs.push([a,c+1]);}}
 function visit(a,b,c,d){
  regionTests++;const w=proof.region(a,b,c,d);
  if(w!==null){sharedSamples+=(c-a+1)*(d-b+1);if(w!==0)occupy(a,b,c,d);return;}
  if(a===c&&b===d){fallbackSamples++;if(proof.winding(a,b)!==0)occupy(a,b,c,d);return;}
  if(c-a>=d-b){const m=Math.floor((a+c)/2);visit(a,b,m,d);visit(m+1,b,c,d);}
  else {const m=Math.floor((b+d)/2);visit(a,b,c,m);visit(a,m+1,c,d);}
 }
 if(pixels)visit(x0*4,y0*4,x1*4-1,y1*4-1);
 const rows=[],triangles=[],step=4*pixelRatio;
 for(let iy=y0*4;iy<y1*4;iy++){
  const sorted=(rowRuns.get(iy)??[]).sort((a,b)=>a[0]-b[0]),runs=[];
  for(const r of sorted){const last=runs.at(-1);if(last&&r[0]<=last[1])last[1]=Math.max(last[1],r[1]);else runs.push([...r]);}
  for(const [start,end] of runs){const a=[start/step,iy/step],b=[end/step,iy/step],c=[end/step,(iy+1)/step],d=[start/step,(iy+1)/step];require(triangles.length+2<=maxTriangles,'NATIVE_SAMPLE_TRIANGLE_BUDGET');triangles.push([a,b,c],[a,c,d]);}
  rows.push({iy,runs});
 }
 return {triangles,rows,stats:{...proof.stats,regionTests,sharedSamples,fallbackSamples,acceptedSamples:pixels*16},policy:proof.policy,
  sourceCommands:commands,sourceMatrix:matrix,pixelRatio,displayOnly:true,bounds:[x0,y0,x1,y1]};
}
/** A sample run is a rectangle whose edges lie halfway between sample centers.
 * Reusing the existing 4x area target keeps AA16 and premultiplied resolve.
 * Native commands remain the vector/selection/capture authority. These cells
 * are a display-only fallback and must not be exported as vector glyph paths.
 */
function certifiedNativeSampleMesh(commands,matrix,{pixelRatio=1,width,height,maxPixels=4096,maxTriangles=131072,...limits}={}){
 require(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0&&width*pixelRatio<=65536&&height*pixelRatio<=65536,'NATIVE_SAMPLE_VIEWPORT');
 require(Number.isSafeInteger(maxPixels)&&maxPixels>0&&Number.isSafeInteger(maxTriangles)&&maxTriangles>0,'NATIVE_SAMPLE_PIXEL_LIMIT');
 const proof=compileNativeSampleProof(commands,matrix,{pixelRatio,...limits});
 const [[lx,hx],[ly,hy]]=proof.bounds,x0=Math.max(0,lx),x1=Math.min(width*pixelRatio,hx),y0=Math.max(0,ly),y1=Math.min(height*pixelRatio,hy);
 require(Math.max(0,x1-x0)*Math.max(0,y1-y0)<=maxPixels,'NATIVE_SAMPLE_PIXEL_BUDGET');
 const triangles=[],rows=[];const step=4*pixelRatio;
 for(let iy=y0*4;iy<y1*4;iy++){
  const runs=[];let start=null;
  for(let ix=x0*4;ix<=x1*4;ix++){
   const inside=ix<x1*4&&proof.winding(ix,iy)!==0;
   if(inside&&start===null)start=ix;
   if(!inside&&start!==null){const a=[start/step,iy/step],b=[ix/step,iy/step],c=[ix/step,(iy+1)/step],d=[start/step,(iy+1)/step];require(triangles.length+2<=maxTriangles,'NATIVE_SAMPLE_TRIANGLE_BUDGET');triangles.push([a,b,c],[a,c,d]);runs.push([start,ix]);start=null;}
  }
  rows.push({iy,runs});
 }
 return {triangles,rows,stats:{...proof.stats},policy:proof.policy,sourceCommands:commands,sourceMatrix:matrix,pixelRatio,displayOnly:true,bounds:[x0,y0,x1,y1]};
}
/** One exact source/linear-map proof atlas can serve arbitrary translations.
 * Spatial decisions are proven against the source cubics, not a fitted mesh.
 * The owner charges every new region/curve decision and retained allocation.
 */
function createNativeSampleAtlas(commands,linear,limits={}){
 require(Array.isArray(linear)&&linear.length===4,'NATIVE_SAMPLE_ATLAS_MATRIX');
 return compileNativeSampleProof(commands,[...linear,0,0],{coordinateExponent:-1074,...limits});
}
function certifiedNativeAtlasMesh(atlas,commands,matrix,{pixelRatio=1,width,height,clip=true,maxPixels=4096,maxTriangles=131072,materializeTriangles=true,packedCells=false}={}){
 require(typeof clip==='boolean','NATIVE_SAMPLE_CLIP');
 require(typeof materializeTriangles==='boolean','NATIVE_SAMPLE_TRIANGLE_OUTPUT');
 require(typeof packedCells==='boolean','NATIVE_SAMPLE_CELL_OUTPUT');
 require(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0&&width*pixelRatio<=65536&&height*pixelRatio<=65536,'NATIVE_SAMPLE_VIEWPORT');
 require(Number.isSafeInteger(maxPixels)&&maxPixels>0&&Number.isSafeInteger(maxTriangles)&&maxTriangles>0,'NATIVE_SAMPLE_PIXEL_LIMIT');
 const proof=atlas.translated(matrix),[[lx,hx],[ly,hy]]=proof.bounds;
 const x0=clip?Math.max(0,lx):lx,x1=clip?Math.min(width*pixelRatio,hx):hx,y0=clip?Math.max(0,ly):ly,y1=clip?Math.min(height*pixelRatio,hy):hy;
 const pixels=Math.max(0,x1-x0)*Math.max(0,y1-y0);require(pixels<=maxPixels,'NATIVE_SAMPLE_PIXEL_BUDGET');
 const rows=[],cells=[],triangles=[],step=4*pixelRatio;
 let triangleCount=0;
 for(let iy=y0*4;iy<y1*4;iy++){
  const runs=packedCells?null:[];let start=null;
  const rowHeader=cells.length;
  if(packedCells)cells.push(iy,0);
  const first=x0*4,end=x1*4;
  const row=end>first&&proof.rowWinding?.(iy,first,end);
  for(let ix=first;ix<=end;ix++){
   const inside=ix<end&&(row?row[ix-first]:proof.winding(ix,iy))!==0;
   if(inside&&start===null)start=ix;
   if(!inside&&start!==null){
    triangleCount+=2;
    require(triangleCount<=maxTriangles,'NATIVE_SAMPLE_TRIANGLE_BUDGET');
    if(materializeTriangles){
     const a=[start/step,iy/step],b=[ix/step,iy/step],c=[ix/step,(iy+1)/step],d=[start/step,(iy+1)/step];
     triangles.push([a,b,c],[a,c,d]);
    }
    if(packedCells){cells[rowHeader+1]++;cells.push(start,ix);}
    else runs.push([start,ix]);
    start=null;
   }
  }
  if(!packedCells)rows.push({iy,runs});
 }
 return {...(materializeTriangles?{triangles}:{triangleCount}),...(packedCells?{cells}:{rows}),stats:{...atlas.stats},policy:atlas.policy,sourceCommands:commands,sourceMatrix:matrix,pixelRatio,displayOnly:true,bounds:[x0,y0,x1,y1]};
}

return {createNativeSampleAtlas,certifiedNativeAtlasMesh};})();
const refs=new WeakMap(),oracles=new WeakMap();
export function certifiedNativeAtlasMesh(atlas,commands,m,opts){
 const actual=candidateMesh(atlas,commands,m,opts),trace=globalThis.panTrace;
 if(globalThis.__vfReadOrbitFront && trace && !trace.stopped){
  let oracle=oracles.get(atlas);if(!oracle){oracle=refs.get(atlas)();oracles.set(atlas,oracle);}
  const expected=baseline.certifiedNativeAtlasMesh(oracle,commands,m,opts);
  if(JSON.stringify(actual.cells)!==JSON.stringify(expected.cells) || JSON.stringify(actual.bounds)!==JSON.stringify(expected.bounds))throw Error('Native AA cells differ from original source proof');
  const check=trace.sourceOracle??={poses:0,packedValues:0};check.poses++;check.packedValues+=actual.cells.length;
 }
 return actual;
}