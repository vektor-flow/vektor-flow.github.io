import {createNativeSampleAtlas,certifiedNativeAtlasMesh} from './vf-native-certified-samples.mjs?sha256=e47396550051d726b9f58b8048f77ef8d4d87192007020270290836eadaf72f0';

const need=(v,code)=>{if(!v)throw Object.assign(Error(code),{code,status:'BLOCKED'});};
const freeze=v=>{if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;};
const numberKey=n=>Object.is(n,-0)?'-0':String(n);
const exactKey=v=>JSON.stringify(v,(_,x)=>typeof x==='number'?{binary64:numberKey(x)}:x);
const immutableCommands=new WeakMap();
const copy=v=>Array.isArray(v)?v.map(copy):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,copy(x)])):v;
function sameOrdered(a,b){
 if(Object.is(a,b))return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const keys=Object.keys(a),other=Object.keys(b);
 return keys.length===other.length&&keys.every((key,i)=>key===other[i]&&sameOrdered(a[key],b[key]));
}
function commandSnapshot(input){
 let known=immutableCommands.get(input);if(known)return known;
 const commands=input.map(c=>{need(Array.isArray(c)&&['M','L','C','Z'].includes(c[0])&&c.length===({M:3,L:3,C:7,Z:1}[c[0]])&&c.slice(1).every(Number.isFinite),'OUTLINE_CACHE_COMMAND');return [...c];});
 const points=commands.flatMap(c=>{const out=[];for(let k=1;k<c.length;k+=2)out.push([c[k],c[k+1]]);return out;});
 freeze(commands);known={commands,points,key:exactKey(commands)};
 // Shallow frozen containers do not establish immutable physical paths.
 if(Object.isFrozen(input)&&input.every(Object.isFrozen))immutableCommands.set(input,known);
 immutableCommands.set(commands,known);return known;
}
function estimate(value){let bytes=0;const seen=new WeakSet(),pending=[value];while(pending.length){const v=pending.pop();if(v&&typeof v==='object'){if(seen.has(v))continue;seen.add(v);bytes+=128;if(Array.isArray(v)){bytes+=v.length*16;for(const x of v)pending.push(x);}else for(const [k,x] of Object.entries(v)){bytes+=128+k.length*2;pending.push(x);}}else bytes+=typeof v==='string'?64+v.length*2:16;}return bytes;}
const data=new DataView(new ArrayBuffer(8));
function dyad(x){
 need(Number.isFinite(x),'OUTLINE_CACHE_NONFINITE');data.setFloat64(0,x);
 const hi=data.getUint32(0),lo=data.getUint32(4),e=(hi>>>20)&2047;
 return {n:((BigInt(hi&1048575)<<32n)|BigInt(lo)|(e?1n<<52n:0n))*(hi>>>31?-1n:1n),e:e?e-1075:-1074};
}
function differenceIs(a,b,c){
 if(a===b&&c===0)return true;
 if(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&Number.isSafeInteger(c))return a-b===c;
 const x=dyad(a),y=dyad(b),z=dyad(c),e=Math.min(x.e,y.e,z.e);return (x.n<<BigInt(x.e-e))-(y.n<<BigInt(y.e-e))===(z.n<<BigInt(z.e-e));}

/** Exact translation equivalence, never rounded/quantized phase equality.
 * A quarter CSS pixel is an integer AA-sample translation at DPR 1, 2 AND 3.
 * Subtraction must be exact over the original binary64 inputs. Failure does
 * not round a phase into another cache entry: it uses the complete matrix.
 */
export function samplePhase(matrix, cssStep=0.25){
 need(Array.isArray(matrix)&&matrix.length===6&&matrix.every(Number.isFinite),'OUTLINE_CACHE_MATRIX');
 const shifts=matrix.slice(4).map(x=>Math.floor(x/cssStep)*cssStep),phase=matrix.slice(4).map((x,i)=>x-shifts[i]);
 if(!shifts.every(Number.isFinite)||!phase.every((x,i)=>differenceIs(matrix[i+4],shifts[i],x)))return {matrix:[...matrix],shift:[0,0],normalized:false};
 return {matrix:[...matrix.slice(0,4),...phase],shift:shifts,normalized:true};
}

/** Identity is a collision-free full physical-content key, not a glyph ID or
 * supplied digest. The caller's sealed resource closure additionally binds the
 * actual font program/metrics bytes. Current commands and metrics are copied
 * before admission. A changed revision, program, metrics, or outline cannot
 * hit a previous entry even if its public glyph ID is unchanged.
 */
export function snapshotOutline(input){
 need(input&&Array.isArray(input.commands)&&input.commands.length>0&&input.commands.length<=8192,'OUTLINE_CACHE_COMMANDS');
 const physicalCommands=commandSnapshot(input.commands),commands=physicalCommands.commands;
 const p=input.provenance;
 need(typeof p?.engineIdentity==='string'&&p.engineIdentity.length>0&&typeof p.resourceIdentity==='string'&&p.resourceIdentity.length>0&&typeof p.source==='string','NATIVE_ACCURACY_PROVENANCE');
 need((input.clips===undefined||(Array.isArray(input.clips)&&input.clips.length===0))&&(input.fillRule===undefined||input.fillRule==='nonzero'),'NATIVE_ACCURACY_CLIP_OR_FILL_PROFILE');
 const color=[...(input.color??[0,0,0,1])];need(['[0,0,0,1]','[1,0,0,0.5]'].includes(JSON.stringify(color)),'NATIVE_ACCURACY_COLOR_PROFILE');
 need(Array.isArray(input.matrix)&&input.matrix.length===6&&input.matrix.every(Number.isFinite),'OUTLINE_CACHE_MATRIX');
 const provenance=copy(p),physical=input.physicalIdentity??null;
 const header=[p.engineIdentity,p.resourceIdentity,p.fontProgramSha256??null,p.fontMetricsSha256??null,p.fontRevision??null];
 if(!sameOrdered(header,physicalCommands.identityHeader)||!sameOrdered(physical,physicalCommands.identityPhysical)){
  // Both mutable metrics and source revision are checked against owned copies.
  const owned=copy(physical),identity=[...header,owned];
  physicalCommands.shapeKey=exactKey([physicalCommands.key,...identity]);
  physicalCommands.identityHeader=copy(header);physicalCommands.identityPhysical=owned;
  physicalCommands.geometryKey=null;physicalCommands.atlasKey=null;
 }
 const shapeKey=physicalCommands.shapeKey;
 return {commands,matrix:[...input.matrix],color,provenance,physicalIdentity:copy(physical),shapeKey};
}

// An upper bound for the cubic's distance to the chord AT THE SAME PARAMETER.
// Unlike distance to the infinite chord line, this catches collinear overshoot
// and reversals. No inverse transform or fitted reference outline is used.
function bound(p){
 const a=p[0],d=p[3];let result=0;
 for(let k=0;k<2;k++)result+=Math.max(Math.abs(p[1][k]-(2*a[k]+d[k])/3),Math.abs(p[2][k]-(a[k]+2*d[k])/3));
 // Conservative arithmetic envelope for finite bounded source coordinates.
 const magnitude=Math.max(1,...p.flat().map(Math.abs));return result+128*Number.EPSILON*magnitude;
}
const midpoint=(a,b)=>a.map((v,k)=>v/2+b[k]/2);
function split(p){const [a,b,c,d]=p,ab=midpoint(a,b),bc=midpoint(b,c),cd=midpoint(c,d),abc=midpoint(ab,bc),bcd=midpoint(bc,cd),m=midpoint(abc,bcd);return [[a,ab,abc,m],[m,bcd,cd,d]];}

/** Physical-space contour certificate, reusable within a conservative device
 * scale tier. This certificate ALONE does not authorize a draw or an AA PASS.
 * Exact device-space winding/sample certification below remains compulsory.
 */
export function certifyOutlineGeometry(commands,{scaleBound=1,toleranceDevice=.04,maxSegments=65536,maxDepth=24}={}){
 need(Number.isFinite(scaleBound)&&scaleBound>0&&Number.isFinite(toleranceDevice)&&toleranceDevice>0&&toleranceDevice<=.1&&Number.isSafeInteger(maxSegments)&&maxSegments>0&&Number.isInteger(maxDepth)&&maxDepth>=0&&maxDepth<=40,'OUTLINE_CACHE_GEOMETRY_CONFIG');
 const rings=[],segments=[];let ring,current,origin,maxError=0,nodes=0;
 function curve(p,depth,rounding=0){
  need(++nodes<=maxSegments*2,'OUTLINE_CACHE_GEOMETRY_WORK');
  const error=(bound(p)+rounding)*scaleBound;
  if(error<=toleranceDevice){need(segments.length<maxSegments,'OUTLINE_CACHE_SEGMENTS');segments.push({controls:p.map(q=>[...q]),errorDevice:error});maxError=Math.max(maxError,error);ring.push([...p[3]]);return;}
  need(depth<maxDepth,'OUTLINE_CACHE_GEOMETRY_DEPTH');
  const next=rounding+32*Number.EPSILON*Math.max(1,...p.flat().map(Math.abs));
  for(const q of split(p))curve(q,depth+1,next);
 }
 for(const c of commands){
  need(Array.isArray(c)&&c.slice(1).every(v=>Number.isFinite(v)&&Math.abs(v)<=65536),'OUTLINE_CACHE_GEOMETRY_RANGE');
  if(c[0]==='M'){need(!ring&&c.length===3,'NATIVE_SAMPLE_PATH');current=c.slice(1);origin=current;ring=[[...current]];}
  else if(c[0]==='L'){need(ring&&c.length===3,'NATIVE_SAMPLE_PATH');current=c.slice(1);ring.push([...current]);}
  else if(c[0]==='C'){need(ring&&c.length===7,'NATIVE_SAMPLE_PATH');const end=c.slice(5);curve([current,c.slice(1,3),c.slice(3,5),end],0);current=end;}
  else if(c[0]==='Z'){need(ring&&c.length===1,'NATIVE_SAMPLE_PATH');rings.push(ring);ring=null;current=origin;}
  else need(false,'NATIVE_SAMPLE_OPERATOR');
 }
 need(!ring&&rings.length>0,'NATIVE_SAMPLE_UNCLOSED_OR_LIMIT');
 return freeze({rings,segments,nodes,scaleBound,maxErrorDevice:maxError,toleranceDevice,AAQualification:'NONE; exact device sample proof required',algorithm:'same-parameter-control-hull/L1/roundoff-envelope-v1'});
}

export function deviceScaleBound(matrix,pixelRatio){
 need(matrix?.length===6&&matrix.every(Number.isFinite)&&Number.isFinite(pixelRatio)&&pixelRatio>0,'OUTLINE_CACHE_MATRIX');
 // Frobenius norm bounds every affine orientation including shears and
 // near-singular maps. No division by determinant or minimum singular value.
 const v=Math.hypot(...matrix.slice(0,4))*pixelRatio*(1+32*Number.EPSILON);
 need(Number.isFinite(v)&&v>0,'OUTLINE_CACHE_DEGENERATE');return 2**Math.ceil(Math.log2(v));
}

/** Per-owner LRU. Unique geometry/proof work and resident bytes have separate
 * budgets from O(N) instance validation. All current-view sample data includes
 * exact linear map, exact phase, DPR, and algorithm/depth identities.
 * Public entries are frozen and the internal maps never escape the owner.
 */
export function createCertifiedOutlineCache({maxEntries=4096,maxBytes=134217728,maxNewProofs=4096,maxNewNodes=2000000,maxNewPixels=1048576,maxGeometryNodes=2000000,maxTriangles=131072,maxDepth=48,toleranceDevice=.04}={}){
 for(const n of [maxEntries,maxBytes,maxNewProofs,maxNewNodes,maxNewPixels,maxGeometryNodes,maxTriangles])need(Number.isSafeInteger(n)&&n>0,'OUTLINE_CACHE_LIMIT');
 need(Number.isInteger(maxDepth)&&maxDepth>=0&&maxDepth<=64,'NATIVE_SAMPLE_LIMIT');
 const geometry=new Map(),samples=new Map(),atlases=new Map(),poses=new Map(),pinned=new Set();let bytes=0,closed=false,clock=0,stats={},integerPose=null;
 function reset(){stats={instances:0,geometryBuilds:0,sampleBuilds:0,meshBuilds:0,queryNodes:0,poseSkips:0,hits:0,newNodes:0,newPixels:0,newGeometryNodes:0};}
 reset();
 function live(){need(!closed,'OUTLINE_CACHE_CLOSED');}
 function insert(map,key,value,size,{optional=false}={}){
  if(optional&&size>maxBytes)return;
  need(size<=maxBytes,'OUTLINE_CACHE_BYTES');
  while(geometry.size+samples.size+atlases.size+poses.size>=maxEntries||bytes+size>maxBytes){
   let victim;for(const m of [geometry,samples,atlases,poses])for(const [k,v] of m)if(!pinned.has(v.value)&&(!victim||v.used<victim.value.used))victim={m,k,value:v};
   if(optional&&!victim)return;
   need(victim,'OUTLINE_CACHE_BYTES');victim.m.delete(victim.k);bytes-=victim.value.bytes;if(victim.m===samples)for(const [k,v] of poses)if(v.value.template===victim.value.value){poses.delete(k);bytes-=v.bytes;}
  }
  map.set(key,{value,bytes:size,used:++clock});bytes+=size;pinned.add(value);return value;
 }
 function hit(map,key){const v=map.get(key);if(v){v.used=++clock;stats.hits++;pinned.add(v.value);return v.value;}}
 function outlineResult(s,template,translation,contour){
  return freeze({template,translation,color:s.color,provenance:s.provenance,commands:s.commands,matrix:s.matrix,shapeKey:s.shapeKey,contour});
 }
 // Placement memo. A repeated glyph (same deep-frozen physical commands, font
 // identity, material, exact linear map, device ratio and EXACT sample phase)
 // reuses the certificate it already obtained from the full path below. Every
 // comparison is exact; any difference falls through to the full path, so a
 // hit returns precisely what the full path would return for this input.
 let placements=new WeakMap();
 const identityFields=['engineIdentity','resourceIdentity','fontProgramSha256','fontMetricsSha256','fontRevision'];
 function samePhysical(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const keys=Object.keys(a);if(keys.length!==Object.keys(b).length)return false;
  for(const key of keys){const x=a[key],y=b[key];if(x!==y&&!(typeof x==='object'&&sameOrdered(x,y)))return false;}
  return true;
 }
 // Entries are bucketed by the exact sample phase, the one field that differs
 // between placements of a glyph, so a lookup compares one or two candidates.
 const phaseOf=(x,step)=>{const shift=Math.floor(x/step)*step;return [shift,x-shift];};
 function remembered(input,pixelRatio,requireContour){
  const buckets=placements.get(input.commands);if(!buckets)return;
  const m=input.matrix,p=input.provenance,color=input.color;
  if(!Array.isArray(m)||m.length!==6||!Number.isFinite(m[4])||!Number.isFinite(m[5])||!p||typeof p.source!=='string'||(input.clips!==undefined&&!(Array.isArray(input.clips)&&input.clips.length===0))||(input.fillRule!==undefined&&input.fillRule!=='nonzero'))return;
  const step=Number.isInteger(pixelRatio)?0.25:1,[sx,px]=phaseOf(m[4],step),[sy,py]=phaseOf(m[5],step);
  const list=buckets.get(px+'/'+py);if(!list)return;
  next:for(const e of list){
   if(e.pixelRatio!==pixelRatio||e.requireContour!==requireContour||e.step!==step||!Object.is(px,e.phase[0])||!Object.is(py,e.phase[1]))continue;
   for(let i=0;i<4;i++)if(!Object.is(m[i],e.linear[i]))continue next;
   for(let i=0;i<5;i++)if((p[identityFields[i]]??null)!==e.header[i])continue next;
   if(color){if(color.length!==4)continue;for(let i=0;i<4;i++)if(color[i]!==e.color[i])continue next;}
   else if(!e.defaultColor)continue;
   if(!samePhysical(input.physicalIdentity??null,e.physical))continue;
   const translation=[sx-e.pad[0],sy-e.pad[1]];
   if(!Number.isFinite(sx)||!Number.isFinite(sy)||!differenceIs(m[4],sx,px)||!differenceIs(m[5],sy,py)
     ||!differenceIs(m[4],translation[0],e.canonical[0])||!differenceIs(m[5],translation[1],e.canonical[1]))continue;
   stats.instances++;stats.hits+=3;pinned.add(e.template);if(e.contour)pinned.add(e.contour);
   return freeze({template:e.template,translation,color:e.color,provenance:copy(p),commands:e.commands,matrix:[...m],shapeKey:e.shapeKey,contour:e.contour});
  }
 }
 function remember(input,s,pixelRatio,requireContour,phase,pad,canonical,template,contour,step){
  if(!immutableCommands.has(input.commands))return;
  let buckets=placements.get(input.commands);if(!buckets){buckets=new Map();placements.set(input.commands,buckets);}
  const key=phase.matrix[4]+'/'+phase.matrix[5];let list=buckets.get(key);
  if(!list){if(buckets.size>=512)buckets.delete(buckets.keys().next().value);list=[];buckets.set(key,list);}
  if(list.length>=4)list.shift();
  const p=input.provenance;
  list.push({pixelRatio,requireContour,linear:s.matrix.slice(0,4),header:identityFields.map(k=>p[k]??null),color:s.color,defaultColor:JSON.stringify(s.color)==='[0,0,0,1]',
   physical:s.physicalIdentity,phase:phase.matrix.slice(4),pad:[...pad],canonical:canonical.slice(4),step,template,contour,commands:s.commands,shapeKey:s.shapeKey});
 }
 function get(input,{pixelRatio=1,requireContour=true}={}){
  live();
  const known=input&&Array.isArray(input.commands)?remembered(input,pixelRatio,requireContour):undefined;
  if(known)return known;
  const s=snapshotOutline(input);
  // Each request still validates the current physical source and material.
  stats.instances++;
  const integerTranslation=Number.isSafeInteger(s.matrix[4])&&Number.isSafeInteger(s.matrix[5]);
  if(requireContour&&Number.isInteger(pixelRatio)&&integerTranslation&&integerPose?.shapeKey===s.shapeKey&&integerPose.pixelRatio===pixelRatio
    &&integerPose.linear.every((v,i)=>Object.is(v,s.matrix[i]))){
   const {canonical,template,contour}=integerPose;
   const translation=canonical.map((v,i)=>s.matrix[i+4]-v);
   if(translation.every(Number.isSafeInteger)){
    stats.hits+=3;
    pinned.add(template);pinned.add(contour);
    return outlineResult(s,template,translation,contour);
   }
  }
  integerPose=null;
  const scaleBound=deviceScaleBound(s.matrix,pixelRatio);
  const keyCache=commandSnapshot(s.commands);
  if(!keyCache.geometryKey||!Object.is(keyCache.bound,scaleBound)||!Object.is(keyCache.tolerance,toleranceDevice)){
   keyCache.geometryKey=s.shapeKey+exactKey([scaleBound,toleranceDevice,'outline-cache/1']);keyCache.bound=scaleBound;keyCache.tolerance=toleranceDevice;
  }
  const gKey=keyCache.geometryKey;let contour=requireContour ? hit(geometry,gKey) : null;
  if(requireContour && !contour){
   const remaining=maxGeometryNodes-stats.newGeometryNodes;need(remaining>0,'OUTLINE_CACHE_GEOMETRY_WORK');
   contour=certifyOutlineGeometry(s.commands,{scaleBound,toleranceDevice,maxSegments:Math.max(1,Math.floor(remaining/2))});
   stats.newGeometryNodes+=contour.nodes;need(stats.newGeometryNodes<=maxGeometryNodes,'OUTLINE_CACHE_GEOMETRY_WORK');stats.geometryBuilds++;
   insert(geometry,gKey,contour,estimate(contour)+gKey.length*2+256);geometry.get(gKey).identity=++clock;
  }
  // An integer CSS displacement preserves the AA sample grid whenever
  // four times the physical scale is integral, including common 1.25 DPR.
  const sampleScale=4*pixelRatio;
  let fullPose=!Number.isSafeInteger(sampleScale);
  const phaseStep=Number.isInteger(pixelRatio)?0.25:1;
  let phase=fullPose ? {matrix:[...s.matrix],shift:[0,0],normalized:false} : samplePhase(s.matrix,phaseStep);
  const {points}=commandSnapshot(s.commands);
  const coordinates=m=>points.map(p=>[m[0]*p[0]+m[2]*p[1]+m[4],m[1]*p[0]+m[3]*p[1]+m[5]]);
  let coords=coordinates(phase.matrix),pad=fullPose ? [0,0] : [0,1].map(k=>2-Math.floor(Math.min(...coords.map(p=>p[k]))));
  let canonical=fullPose ? [...s.matrix] : [...phase.matrix.slice(0,4),phase.matrix[4]+pad[0],phase.matrix[5]+pad[1]];
  if(!fullPose && !canonical.slice(4).every((v,i)=>differenceIs(v,pad[i],phase.matrix[i+4]))){
   // A known numeric limit of translation reuse: adding an integer pad may
   // lose low terms of the exact binary64 phase. Certify the ORIGINAL pose
   // instead. Its entire positive hull is still compulsory; no rounded pose,
   // missing sample proof, or clipped local template is accepted.
   phase={matrix:[...s.matrix],shift:[0,0],normalized:false};coords=coordinates(s.matrix);pad=[0,0];canonical=[...s.matrix];fullPose=true;
  }
  const coordinateExponent=canonical.slice(4).some(v=>dyad(v).e < -64)?-1074:-64;
  if(!keyCache.atlasKey||keyCache.ratio!==pixelRatio||keyCache.depth!==maxDepth||keyCache.exp!==coordinateExponent||!keyCache.linear.every((v,i)=>Object.is(v,phase.matrix[i]))){
   keyCache.linear=phase.matrix.slice(0,4);keyCache.ratio=pixelRatio;keyCache.depth=maxDepth;keyCache.exp=coordinateExponent;
   keyCache.atlasKey=s.shapeKey+exactKey([keyCache.linear,pixelRatio,maxDepth,coordinateExponent,'exact-source-decision-DAG/1']);
  }
  const atlasKey=keyCache.atlasKey;
  let atlas=hit(atlases,atlasKey);
  if(!atlas){
   need(stats.sampleBuilds<maxNewProofs,'OUTLINE_CACHE_NEW_PROOF_BUDGET');
   let entry;
   atlas=createNativeSampleAtlas(s.commands,phase.matrix.slice(0,4),{pixelRatio,maxDepth,coordinateExponent,maxNodes:Number.MAX_SAFE_INTEGER,
    onNode(){need(++stats.newNodes<=maxNewNodes,'NATIVE_SAMPLE_NODE_BUDGET');},
    onQuery(){stats.queryNodes++;},
    reserveOptional(size){
     if(!Number.isSafeInteger(size)||size<0||size>maxBytes-bytes)return false;
     entry.bytes+=size;bytes+=size;return true;
    },
    onAllocate(size){
     // The mutable proof tree never escapes this owner. Account conservative
     // retained bounds/children/BigInts BEFORE allocation, under the same LRU.
     while(bytes+size>maxBytes){let victim;for(const m of [geometry,samples,atlases,poses])for(const [k,v] of m)if(!pinned.has(v.value)&&(!victim||v.used<victim.value.used))victim={m,k,value:v};need(victim,'OUTLINE_CACHE_BYTES');victim.m.delete(victim.k);bytes-=victim.value.bytes;if(victim.m===samples)for(const [k,v] of poses)if(v.value.template===victim.value.value){poses.delete(k);bytes-=v.bytes;}}
     entry.bytes+=size;bytes+=size;
    }});
   insert(atlases,atlasKey,atlas,8192+s.commands.length*4096+atlasKey.length*2);entry=atlases.get(atlasKey);atlas.cacheId=++clock;stats.sampleBuilds++;
  }
  need(canonical.slice(4).every((v,i)=>differenceIs(v,pad[i],phase.matrix[i+4])),'OUTLINE_CACHE_TRANSLATION_EXACTNESS');
  const extent=[0,1].map(k=>Math.max(1,Math.ceil(Math.max(...coords.map(p=>p[k]))+pad[k])+2));
  // Every request certifies its actual phase against the source atlas. Only
  // resulting identical AA sample cells share resident draw geometry.
  const poseKey=exactKey([atlas.cacheId,phase.matrix,pixelRatio,maxDepth,fullPose]);
  const pose=poses.get(poseKey);let template=pose?.value.template;
  if(pose){pose.used=++clock;stats.hits++;pinned.add(template);}
  else{
   // A full-pose certificate may cross zero; certify every source cell before viewport clipping.
   const mesh=certifiedNativeAtlasMesh(atlas,s.commands,canonical,{width:extent[0],height:extent[1],clip:false,pixelRatio,maxPixels:maxNewPixels-stats.newPixels,maxTriangles,materializeTriangles:false,packedCells:true});
   const [x0,y0,x1,y1]=mesh.bounds;
   stats.newPixels+=(x1-x0)*(y1-y0);
   const {cells}=mesh;
   const key=JSON.stringify([gKey,pixelRatio,cells,'exact-AA16-cells/1']);template=hit(samples,key);
   if(!template){
    stats.meshBuilds++;
    const value={triangleCount:mesh.triangleCount,cells,pad,canonical,pixelRatio,bounds:mesh.bounds,stats:mesh.stats,proof:'exact original cubic/nonzero/AA16',fullPose};
    // Retain exact integer sample runs, not duplicated nested point arrays.
    // Expansion is an observational copy used once at GPU upload. Mutating it
    // cannot change the frozen source/run authority or another owner's cells.
    Object.defineProperty(value,'rows',{enumerable:false,get(){const rows=[];for(let i=0;i<cells.length;){const iy=cells[i++],n=cells[i++],runs=[];for(let j=0;j<n;j++)runs.push([cells[i++],cells[i++]]);rows.push({iy,runs});}return rows;}});
    Object.defineProperty(value,'triangles',{enumerable:false,get(){const out=[],step=4*pixelRatio;for(let i=0;i<cells.length;){const iy=cells[i++],n=cells[i++];for(let j=0;j<n;j++){const a=cells[i++],b=cells[i++],p=[a/step,iy/step],q=[b/step,iy/step],r=[b/step,(iy+1)/step],t=[a/step,(iy+1)/step];out.push([p,q,r],[p,r,t]);}}return out;}});
    template=freeze(value);
    insert(samples,key,template,estimate(template)+key.length*2+256);
   }
   const value={template};if(!insert(poses,poseKey,value,512+poseKey.length*2,{optional:true}))stats.poseSkips++;pinned.delete(value);
  }
  const translation=phase.shift.map((v,k)=>v-pad[k]);
  need(translation.every((v,k)=>differenceIs(s.matrix[k+4],v,canonical[k+4])),'OUTLINE_CACHE_TRANSLATION_EXACTNESS');
  pinned.delete(atlas); // Draws own immutable sample cells, not the mutable proof accelerator.
  // One consecutive integer-phase placement can reuse the exact certificate.
  if(requireContour&&integerTranslation&&!fullPose&&canonical.slice(4).every(Number.isSafeInteger)){
   integerPose={shapeKey:s.shapeKey,pixelRatio,linear:s.matrix.slice(0,4),canonical:canonical.slice(4),template,contour};
  }
  if(!fullPose&&phase.normalized)remember(input,s,pixelRatio,requireContour,phase,pad,canonical,template,contour,phaseStep);
  return outlineResult(s,template,translation,contour);
 }
 return Object.freeze({get,
  // Synchronous consumers may release ONLY after copying/submitting the exact
  // cells and dropping all template/contour references. Source snapshots have
  // their separate scene-owned byte bound. This never resets work counters.
  release(entry){live();pinned.delete(entry.template);pinned.delete(entry.contour);},
  begin(){live();reset();pinned.clear();integerPose=null;},statistics(){return {...stats,pinnedEntries:pinned.size,entries:geometry.size+samples.size+atlases.size+poses.size,bytes,atlasBytes:[...atlases.values()].reduce((n,v)=>n+v.bytes,0),sampleBytes:[...samples.values()].reduce((n,v)=>n+v.bytes,0),poseBytes:[...poses.values()].reduce((n,v)=>n+v.bytes,0),maxEntries,maxBytes,maxNewProofs,maxNewNodes,maxNewPixels};},clear(){live();integerPose=null;placements=new WeakMap();geometry.clear();samples.clear();atlases.clear();poses.clear();pinned.clear();bytes=0;},close(){integerPose=null;placements=new WeakMap();geometry.clear();samples.clear();atlases.clear();poses.clear();pinned.clear();bytes=0;closed=true;}});
}
