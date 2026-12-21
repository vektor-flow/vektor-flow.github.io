// Count foreground with eight neighbours and its complement with four.
// Pairing the two conventions prevents a diagonal touch from simultaneously
// connecting both phases. Every pixel participates, including singletons.
export function regions(data,w,h){
  const runs=[],rows=[];
  function root(r){
    while(r.parent){if(r.parent.parent)r.parent=r.parent.parent;r=r.parent}
    return r;
  }
  for(let y=0;y<h;y++){
    const prev=rows[y-1]??[],row=[];
    let i=0;
    for(let x=0;x<w;){
      const l=x,on=+(data[4*(y*w+x)+3]>=128);
      do{x++}while(x<w&&+(data[4*(y*w+x)+3]>=128)===on);
      const r=x-1,s={l,r,y,on,parent:null};
      while(i<prev.length&&prev[i].r<l-1)i++;
      for(let j=i;j<prev.length&&prev[j].l<=r+on;j++){
        const a=prev[j];
        if(a.on!==on||a.r<l-on)continue;
        const u=root(a),v=root(s);
        if(u!==v)v.parent=u;
      }
      runs.push(s);row.push(s);
    }
    rows.push(row);
  }
  const ink=[],holes=[];
  for(const s of runs){
    const p=root(s);
    if(!p.region){
      p.region={runs:[],l:w,r:0,b:s.y,t:s.y,area:0,outer:false};
      (s.on?ink:holes).push(p.region);
    }
    const a=s.region=p.region;
    a.runs.push(s);a.l=Math.min(a.l,s.l);a.r=Math.max(a.r,s.r);a.t=s.y;
    a.area+=s.r-s.l+1;
    if(s.l===0||s.r===w-1||s.y===0||s.y===h-1)a.outer=true;
  }
  return {ink,holes:holes.filter(a=>!a.outer),rows};
}

// The same event has the same location when the view is played backwards.
export function targets(a,b,t,hole=false){
  if(a===b)return a;
  const u=a<b?t:1-t,n=Math.abs(b-a),mid=hole?.65:.55;
  return Math.min(a,b)+Math.max(0,Math.min(n,Math.floor((u-mid)/.54*n+n/2+.50000001)));
}

function nearest(a,b,limit){
  const dx=Math.max(0,a.l-b.r,b.l-a.r),dy=Math.max(0,a.b-b.t,b.b-a.t);
  if(dx*dx+dy*dy>=limit)return;
  let best,j=0;
  for(const p of a.runs){
    while(j<b.runs.length&&b.runs[j].y<p.y&& (p.y-b.runs[j].y)**2>=limit)j++;
    for(let k=j;k<b.runs.length;k++){
      const q=b.runs[k],d=p.y-q.y;
      if(d<0&&d*d>=limit)break;
      const x=Math.max(p.l,Math.min(p.r,(q.l+q.r)>>1)),u=Math.max(q.l,Math.min(q.r,x));
      const cost=d*d+(x-u)**2;
      if(cost<limit){best={x,y:p.y,u,v:q.y,cost};limit=cost}
    }
  }
  return best;
}
// Estimate stroke thickness from native area / exposed boundary length.
// Keep a copy of the actual negative space for counters without a visible bay.
export function features(ink,holes){
  const area=Math.min(...ink.map(a=>a.area));
  const thickness=Math.min(...ink.map(a=>{
    let perimeter=0,previous=[];
    for(const s of a.runs){
      perimeter+=2+2*(s.r-s.l+1);
      while(previous.length&&previous[0].y<s.y-1)previous.shift();
      for(const row of previous)if(row.y===s.y-1)
        perimeter-=2*Math.max(0,Math.min(s.r,row.r)-Math.max(s.l,row.l)+1);
      previous.push(s);
    }
    return 2*a.area/perimeter;
  }));
  return {area,thickness,holes:holes.map(r=>({x:(r.l+r.r)/2,y:(r.b+r.t)/2,
    width:r.r-r.l+1,height:r.t-r.b+1,spans:r.runs.map(s=>[s.y-r.b,s.l-r.l,s.r-r.l])}))};
}

function coalesce(data,w,h,ink,scale,minimum){
  let pair;
  for(let i=1;i<ink.length;i++)for(let j=0;j<i;j++){
    const p=nearest(ink[i],ink[j],pair?.cost??Infinity);
    if(p)pair=p;
  }
  contact(data,w,h,pair,scale,minimum);
}

// Fit both sides of the contact to the material behind each lip. The
// flanks curve over the entire gap, with no constant-radius line segment.
function contact(data,w,h,pair,scale,minimum=0){
  const {x,y,u,v,cost}=pair,len=Math.sqrt(cost);
  const a=4*(y*w+x),b=4*(v*w+u),dx=(u-x)/len,dy=(v-y)/len;
  const reach=Math.ceil(Math.max(3,minimum,Math.min(24*scale,9*scale+len*.5)));
  function extent(px,py,sign,direction){
    let best=0;
    for(let depth=0;depth<=reach;depth+=Math.max(1,reach/6)){
      let r=0;
      for(let j=0;j<=reach;j++){
        const i=Math.round(px-dy*sign*j),k=Math.round(py+dx*sign*j);
        if(i<0||k<0||i>=w||k>=h||data[4*(k*w+i)+3]<128)break;
        r=j;
      }
      best=Math.max(best,Math.min(r-depth*.28,depth>0?best+1:reach));
      if(!depth&&r<3)break;
      const step=Math.max(1,reach/6);
      px+=step*dx*direction;py+=step*dy*direction;
    }
    return Math.max(best,minimum*.65,Math.min(reach,2*scale+.32*len),1.5);
  }
  const left=[extent(x,y,-1,-1),extent(x,y,1,-1)];
  const right=[extent(u,v,-1,1),extent(u,v,1,1)];
  for(let j=Math.max(0,Math.floor(Math.min(y,v)-reach-1));j<=Math.min(h-1,Math.max(y,v)+reach+1);j++)
    for(let i=Math.max(0,Math.floor(Math.min(x,u)-reach-1));i<=Math.min(w-1,Math.max(x,u)+reach+1);i++){
      const z=(i-x)*dx+(j-y)*dy,t=Math.max(0,Math.min(1,z/len));
      const d=(j-y)*dx-(i-x)*dy,side=Number(d>0);
      const lip=left[side]*(1-t)+right[side]*t;
      const waist=Math.max(minimum*.5,lip*(.64+.36*(2*t-1)**2));
      const distance=Math.hypot(2*Math.max(-z,z-len,0),d);
      const alpha=Math.round(255*Math.min(1,waist+.5-distance)),k=4*(j*w+i);
      if(alpha<=data[k+3])continue;
      for(let c=0;c<3;c++)data[k+c]=Math.round(data[a+c]*(1-t)+data[b+c]*t);
      data[k+3]=alpha;
    }
  // One short curvature-flow step at the joining lips. Only smooth the
  // contact tile, keeping existing glyph corners outside it untouched.
  const radius=Math.min(6,Math.round(minimum*.27));
  if(radius<2)return;
  const l=Math.max(radius,Math.min(x,u)-reach),r=Math.min(w-radius-1,Math.max(x,u)+reach);
  const low=Math.max(radius,Math.min(y,v)-reach),high=Math.min(h-radius-1,Math.max(y,v)+reach);
  if(l>r||low>high)return;
  const stride=r-l+1,rows=new Float32Array(stride*(high-low+1+2*radius));
  for(let j=low-radius;j<=high+radius;j++){
    let sum=0;
    for(let i=l-radius;i<l+radius;i++)sum+=data[4*(j*w+i)+3];
    for(let i=l;i<=r;i++){
      sum+=data[4*(j*w+i+radius)+3];
      rows[(j-low+radius)*stride+i-l]=sum;
      sum-=data[4*(j*w+i-radius)+3];
    }
  }
  for(let j=low;j<=high;j++)for(let i=l;i<=r;i++){
    const k=4*(j*w+i),weight=Math.min(1,Math.min(i-l,r-i,j-low,high-j)/radius);
    let sum=0;
    for(let m=0;m<=2*radius;m++)sum+=rows[(j-low+m)*stride+i-l];
    const coverage=Math.max(0,Math.min(255,127.5+(sum/(2*radius+1)**2-127.5)*radius));
    if(coverage>0&&!data[k+3])for(let c=0;c<3;c++)data[k+c]=data[a+c];
    data[k+3]=Math.round(data[k+3]*(1-weight)+coverage*weight);
  }
}

// Choose a sparse cross section separating substantial lobes. Never cut
// a free-standing small fragment off a tip to meet a body budget.
function split(data,w,ink,scale,protectedAreas,minimum){
  let best;
  for(const a of ink){
    const locked=protectedAreas.some(p=>a.l>=p.x-p.w&&a.r<=p.x+p.w&&a.b>=p.y-p.h&&a.t<=p.y+p.h);
    const columns=new Int32Array(a.r-a.l+2),rows=new Int32Array(a.t-a.b+1);
    for(const s of a.runs){
      columns[s.l-a.l]++;columns[s.r-a.l+1]--;rows[s.y-a.b]+=s.r-s.l+1;
    }
    for(let i=1;i<columns.length;i++)columns[i]+=columns[i-1];
    for(const hist of [columns,rows]){
      let left=0;
      for(let i=0;i<hist.length;i++){
        const n=hist[i],right=a.area-left-n;
        const balance=Math.min(left,right);
        if(n&&balance>=Math.max(3,Math.min(minimum,.38*a.area),.12*a.area)){
          const score=(n+.5)/balance**.7*(hist===rows?1.5:1)*(locked?1e6:1);
          if(!best||score<best.score)best={score,a,vertical:hist===columns,k:i+(hist===columns?a.l:a.b)};
        }
        left+=n;
      }
    }
  }
  if(!best)throw Error('Insufficient resolved material to split');
  const {a,vertical,k}=best;
  // Round each lobe near the opening using the distance to the ends
  // of its local cross section. A global straight slit leaves flat faces.
  const length=vertical?a.t-a.b+1:a.r-a.l+1;
  const cuts=new Float32Array(length);
  for(const s of a.runs){
    if(vertical){if(s.l<=k&&k<=s.r)cuts[s.y-a.b]=1}
    else if(s.y===k)cuts.fill(1,s.l-a.l,s.r-a.l+1);
  }
  for(let i=0;i<length;){
    if(!cuts[i]){i++;continue}
    const start=i;
    while(i<length&&cuts[i])i++;
    const half=(i-start)/2;
    for(let j=start;j<i;j++){
      const side=(j-start+.5)/half-1;
      cuts[j]=1+Math.min(half*.78,12*scale)*(1-Math.sqrt(1-side*side));
    }
  }
  for(const s of a.runs)for(let x=s.l;x<=s.r;x++){
    const radius=cuts[vertical?s.y-a.b:x-a.l];
    if(!radius)continue;
    const d=Math.abs((vertical?x:s.y)-k),i=4*(s.y*w+x)+3;
    data[i]=Math.min(data[i],Math.round(255*Math.max(0,d-radius+.5)));
  }
}

// A self-opening must lead into the exterior, never another counter.
// Search on both axes to avoid slitting through a long side of a stroke.
function contactCost(x,y,distance,hint){
  if(!hint)return distance;
  const d2=(x-hint.x)**2+(y-hint.y)**2;
  return distance*(1-.65*hint.confidence/(1+d2/hint.radius**2));
}

function open(data,w,region,rows,scale,hint,minArea){
  let wall;
  const consider=(x,y,dx,dy,length)=>{
    const score=contactCost(x+dx*(length-1)/2,y+dy*(length-1)/2,length,hint);
    if(!wall||score<wall.score)wall={x,y,dx,dy,length,score};
  };
  for(const s of region.runs){
    const row=rows[s.y],j=row.indexOf(s);
    for(const step of [-1,1]){
      const r=row[j+step];
      if(row[j+2*step]?.region.outer)consider(r.l,s.y,1,0,r.r-r.l+1);
      const next=rows[s.y+step];
      if(!next)continue;
      for(let x=s.l;x<=s.r;x++){
        let y=s.y+step;
        if(data[4*(y*w+x)+3]<128)continue;
        while(y>=0&&y<rows.length&&data[4*(y*w+x)+3]>=128)y+=step;
        const len=Math.abs(y-s.y)-1;
        if(!hint&&len>=(wall?.length??Infinity))continue;
        if(rows[y]?.find(p=>x>=p.l&&x<=p.r)?.region.outer)
          consider(x,s.y+step,0,step,len);
      }
    }
  }
  if(wall&&region.area>Math.max(14,minArea*.25,wall.length**2*.65)){
    const {x,y,dx,dy,length}=wall;
    const r=Math.min(3.5*scale,Math.sqrt(length)*.65);
    for(let i=0;i<length;i++){
      const center=4*((y+i*dy)*w+x+i*dx)+3;
      data[center]=0;
      const radius=.8+r*(.55+(.5-(i+.5)/length)**2*2);
      for(const sign of [-1,1])for(let j=1;j<=radius+.5;j++){
        const k=center+4*sign*j*(dx*w+dy);
        if(data[k]<128)break;
        data[k]=Math.min(data[k],Math.round(255*Math.max(0,j-radius+.5)));
      }
    }
  }else{
    for(const s of region.runs)for(let x=s.l;x<=s.r;x++){
      const k=4*(s.y*w+x),src=4*(s.y*w+s.l-1);
      data[k]=data[src];data[k+1]=data[src+1];data[k+2]=data[src+2];data[k+3]=255;
      // Clear the inside antialias fringe along with the void.
      for(const d of [-w,-1,1,w])if(data[k+4*d+3]>=128)data[k+4*d+3]=255;
    }
  }
}

// Estimate each lip from coverage behind the contact, not just its
// last thresholded pixel. Blend the two centres and widths across the gap.
function seal(data,start,along,across,length,reach){
  function lip(x,sign){
    let mass=0,moment=0;
    for(let i=0;i<reach;i++)for(let j=-reach;j<=reach;j++){
      const k=start+along*(x+sign*i)+across*j;
      const weight=data[4*k+3]/255*(1-Math.abs(j)/(reach+1));
      mass+=weight;moment+=weight*j;
    }
    return [moment/Math.max(1,mass),Math.max(1,mass/reach*.62)];
  }
  const [a,r]=lip(0,-1),[b,s]=lip(length,1);
  for(let i=-reach;i<=length+reach;i++){
    const t=Math.max(0,Math.min(1,i/length));
    const center=a+(b-a)*t;
    const radius=(r+(s-r)*t)*(1-.9*t*(1-t));
    const cap=Math.max(0,-i,i-length);
    for(let j=-2*reach;j<=2*reach;j++){
      const k=4*(start+along*i+across*j);
      const alpha=Math.round(255*Math.min(1,radius+.5-Math.hypot(j-center,cap)));
      if(alpha<=data[k+3])continue;
      for(let c=0;c<3;c++)data[k+c]=data[4*start+c];
      data[k+3]=alpha;
    }
  }
}

// A still-open counter appears as a bay of the exterior. Search for
// facing surfaces of the same body across a local minimum of gap width.
// Accept a weld only if it creates one enclosed region and keeps ownership.
function weld(data,w,h,state,scale,hint,minimum,anchors){
  const maxGap=Math.max(4,Math.ceil(25*scale)),candidates=[];
  // Keep the entire mouth, including diagonal contacts where a
  // one-pixel step in a lip changes which row is the narrowest.
  const ends=new Int32Array(w);
  for(const body of state.ink){
    let last;
    ends.fill(-1,body.l,body.r+1);
    for(const s of body.runs){
      if(last?.y===s.y&&s.l-last.r<=maxGap)
        candidates.push({body,x:last.r,y:s.y,u:s.l,v:s.y,cost:(s.l-last.r)**2});
      last=s;
      for(let x=s.l;x<=s.r;x++){
        const y=ends[x];
        if(y>=0&&s.y>y+1&&s.y-y<=maxGap)
          candidates.push({body,x,y,u:x,v:s.y,cost:(s.y-y)**2});
        ends[x]=s.y;
      }
    }
  }
  // The two lips can be disconnected in a cropped tile even though
  // they are part of the same loop. Validate the entire enclosing body.
  const missing=anchors.filter(p=>!state.holes.some(a=>p.x>=a.l&&p.x<=a.r&&p.y>=a.b&&p.y<=a.t));
  for(const p of candidates){
    const x=(p.x+p.u)/2,y=(p.y+p.v)/2;
    const d=contactCost(x,y,Math.sqrt(p.cost),hint);
    p.priority=missing.length?d+Math.min(...missing.map(a=>Math.hypot((x-a.x)/a.width,(y-a.y)/a.height)*Math.max(a.width,a.height))):d;
  }
  for(const pair of candidates.sort((a,b)=>a.priority-b.priority).slice(0,32)){
    const reach=Math.max(2,Math.round(minimum)),pad=2*reach+1,a=pair.body;
    if(pair.x<pad||pair.y<pad||pair.u+pad>=w||pair.v+pad>=h)continue;
    const l=Math.max(0,Math.min(a.l-1,pair.x-pad)),b=Math.max(0,Math.min(a.b-1,pair.y-pad));
    const width=Math.min(w,Math.max(a.r+2,pair.u+pad+1))-l;
    const height=Math.min(h,Math.max(a.t+2,pair.v+pad+1))-b;
    const trial=new Uint8Array(width*height*4);
    for(let j=0;j<height;j++){
      const i=4*((j+b)*w+l);
      trial.set(data.subarray(i,i+width*4),4*j*width);
    }
    const before=regions(trial,width,height);
    const start=pair.x-l+(pair.y-b)*width;
    const step=pair.x===pair.u?width:1;
    seal(trial,start,step,step===1?width:1,Math.sqrt(pair.cost),reach);
    const after=regions(trial,width,height);
    if(after.ink.length!==before.ink.length||after.holes.length!==before.holes.length+1)continue;
    if(missing.length){
      const hole=after.holes.find(a=>!before.holes.some(q=>q.l===a.l&&q.b===a.b&&q.r===a.r&&q.t===a.t));
      if(!hole||!missing.some(p=>hole.area>=.17*p.width*p.height&&
        Math.abs((hole.l+hole.r)/2+l-p.x)<p.width&&Math.abs((hole.t+hole.b)/2+b-p.y)<p.height))continue;
    }
    for(let j=0;j<height;j++)
      data.set(trial.subarray(j*width*4,(j+1)*width*4),4*((j+b)*w+l));
    return true;
  }
  return false;
}

// Find the largest fully interior square using a one-row distance transform.
// The enclosing ring is retained, so carving its core cannot split a body.
function restoreCounter(data,w,ink,anchors){
  let best;
  for(const a of ink){
    if(a.r-a.l<2||a.t-a.b<2)continue;
    const prev=new Uint16Array(a.r-a.l+3),next=prev.slice();
    let top=prev,row=next,y=-1;
    for(const s of a.runs){
      if(s.y!==y){[top,row]=[row,top];row.fill(0);y=s.y}
      for(let x=s.l;x<=s.r;x++){
        const i=x-a.l+1,n=row[i]=1+Math.min(top[i-1],top[i],row[i-1]);
        if(n<3)continue;
        const u=x-(n-1)*.5,v=y-(n-1)*.5;
        for(const p of anchors){
          const d=(p.x-u)**2+(p.y-v)**2;
          const score=n/(1+d/900);
          if(!best||score>best.score)best={score,n,u,v,p};
        }
      }
    }
  }
  if(!best)throw Error('Insufficient resolved interior for a counter');
  const {n,u,v,p}=best;
  const scale=Math.min(1,(n-2)/Math.max(p.width,p.height));
  for(const [row,l,r] of p.spans){
    const y=Math.round(v+(row-(p.height-1)/2)*scale);
    const start=Math.round(u+(l-(p.width-1)/2)*scale),end=Math.round(u+(r-(p.width-1)/2)*scale);
    for(let x=start;x<=end;x++)data[4*(y*w+x)+3]=0;
  }
}

function clearIsland(data,w,h,region){
  for(const s of region.runs)for(let x=s.l;x<=s.r;x++){
    for(let y=Math.max(0,s.y-1);y<=Math.min(h-1,s.y+1);y++)
      for(let i=Math.max(0,x-1);i<=Math.min(w-1,x+1);i++)data[4*(y*w+i)+3]=0;
  }
}

// A scheduled daughter must carry at least as much visible ink as the
// smallest native body. Propagate its own surface into unclaimed exterior
// pixels. An eight-neighbour exclusion stops the front at another body.
function supportDaughters(data,w,h,state,minArea){
  if(state.ink.length<2||state.ink.every(a=>a.area>=minArea))return false;
  const owner=new Int32Array(w*h),queue=[];
  for(const [id,a] of state.ink.entries())for(const s of a.runs)
    owner.fill(id+1,w*s.y+s.l,w*s.y+s.r+1);
  for(const a of state.holes)for(const s of a.runs)owner.fill(-1,w*s.y+s.l,w*s.y+s.r+1);
  const moves=[1,-1,w,-w,w+1,w-1,-w+1,-w-1];
  let changed=false;
  for(const a of state.ink){
    let need=minArea-a.area;
    if(need<=0)continue;
    queue.length=0;
    for(const s of a.runs)for(let k=w*s.y+s.l;k<=w*s.y+s.r;k++)
      if(!owner[k+1]||!owner[k-1]||!owner[k+w]||!owner[k-w])queue.push(k);
    for(let i=0;i<queue.length&&need>0;i++){
      const k=queue[i],id=owner[k];
      for(const d of moves){
        const j=k+d;
        if(owner[j]||j<w||j>=w*(h-1)||j%w===0||j%w===w-1)continue;
        if(moves.some(step=>owner[j+step]>0&&owner[j+step]!==id))continue;
        owner[j]=id;queue.push(j);
        data.set(data.subarray(4*k,4*k+3),4*j);data[4*j+3]=255;
        changed=true;
        if(--need===0)break;
      }
    }
  }
  return changed;
}

export function project(data,w,h,bodies,holes,scale,anchors=[],protectedAreas=[],hint,minArea=4,minWidth=0){
  let state=regions(data,w,h),steps=0;
  let supported=false;
  // A stray cavity in another glyph cannot take the place of a
  // resolved counter. Exchange it only if the real bay can be closed.
  if(holes&&state.holes.length===holes&&state.ink.length===bodies&&
     anchors.length===holes&&state.holes.some(a=>anchors.every(p=>
       a.area<.17*p.width*p.height&&(Math.abs((a.l+a.r)/2-p.x)>p.width||Math.abs((a.t+a.b)/2-p.y)>p.height)))&&
     weld(data,w,h,state,scale,hint,minWidth,anchors)){
    state=regions(data,w,h);steps++;
  }
  for(;;){
    if(state.ink.length===bodies&&state.holes.length===holes){
      if(supported||!supportDaughters(data,w,h,state,minArea))break;
      supported=true;state=regions(data,w,h);continue;
    }
    if(++steps>128)throw Error('Unresolved topology '+state.ink.length+'/'+state.holes.length+' → '+bodies+'/'+holes);
    if(state.ink.length>bodies){
      const size=state.ink.length-bodies;
      const extra=state.ink.slice().sort((a,b)=>a.area-b.area).slice(0,size);
      // Reject unsupported islands in the candidate field before display.
      // Resolved daughters keep their own material and event budget.
      const noise=extra.filter(a=>a.area<Math.min(minArea,Math.max(4,minWidth**2)));
      if(noise.length)for(const a of noise)clearIsland(data,w,h,a);
      else coalesce(data,w,h,state.ink,scale,minWidth);
    }
    else if(state.ink.length<bodies)split(data,w,state.ink,scale,protectedAreas,minArea);
    else if(state.holes.length>holes){
      const smallest=state.holes.reduce((a,b)=>a.area<b.area?a:b);
      open(data,w,smallest,state.rows,scale,hint,minArea);
    }else if(steps>8||!weld(data,w,h,state,scale,hint,minWidth,anchors))restoreCounter(data,w,state.ink,anchors);
    state=regions(data,w,h);
  }
  return steps!==0||supported;
}
