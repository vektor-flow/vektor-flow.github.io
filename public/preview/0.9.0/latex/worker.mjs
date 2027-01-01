// The engine in a worker. Messages in: {text, follow, caret} and
// {find:[page,x,y]}. With a caret, closers that are still missing there are
// added for the engine only.
// Messages out: {page, w, h, data, shapes, at}, {spot}, {pages}, {line}, {error}.
import {Live} from './live.mjs';import {Fonts} from './fonts.mjs';import {Shapes} from './shapes.mjs';import {Pictures} from './picture.mjs';import {closers} from './closers.mjs';
import {host,toHex} from './host.mjs';
let capture;
const SLICE=4,port=globalThis;
let live,pictures,shapes,sent=[],below=null,next=null,timer=false,edit=null;
// A worker may wait for a file. The engine reads files while it runs.
const load=url=>{const r=new XMLHttpRequest();r.open('GET',url,false);r.responseType='arraybuffer';r.send();return r.status===200?new Uint8Array(r.response):undefined};
const lazy=read=>{const m=new Map();return {get(k){if(!m.has(k))m.set(k,read(k));return m.get(k)},set(k,v){m.set(k,v)}}};
const W=12;
// Files in one download: a length, a JSON list of [name, bytes], the bytes.
async function unpack(url){
  const d=await new Response((await fetch(url)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),n=new DataView(d).getUint32(0,true),m=new Map();
  let at=4+n;for(const [name,size] of JSON.parse(new TextDecoder().decode(new Uint8Array(d,4,n)))){m.set(name,new Uint8Array(d,at,size));at+=size}return m;
}
async function start({base,inputs,pack}){
  const [module,packed]=await Promise.all([WebAssembly.compileStreaming(fetch(base+'live.wasm')),pack?unpack(base+pack):new Map()]),get=u=>packed.get(u.slice(base.length))??load(u);
  const files=lazy(n=>get(base+'assets/'+encodeURIComponent(n))),trees=lazy(p=>get(base+'tree/'+p)),found=lazy(n=>get(base+'find/'+n));
  const tree=p=>{const d=trees.get(p);if(!d)throw new Error('missing '+p);return d};
  const env={VKF_TEX_INDEX:'texmf.idx',VKF_TEX_INPUTS:inputs.join('\n'),VKF_TEX_INPUT_BYTES:'5000000'};
  live=new Live(module,{files,tree,env,log(t){message=t},onPage:show});
  // Run the same module through PDF shipout in a fresh instance. The editor
  // stops before this point and retains its own incremental state.
  capture=text=>{
    const source=new TextEncoder().encode(text),dec=new TextDecoder();
    const inputs={get(name){
      if(name==='paper.tex')return source;
      if(/\.(pfb|enc)\.hex$/.test(name)){
        const font=found.get(name.slice(0,-4));if(font)return toHex(font);
      }
      return files.get(name);
    }};
    const asset=path=>(/\.(pfb|map|enc)$/.test(path)&&found.get(path.split('/').pop()))||tree(path);
    const h=host({files:inputs,tree:asset,env:{...env,VKF_TEX_FILE:'paper.tex'},hooks:{write:name=>name.startsWith('@')}});
    h.imports['vkf.io'].file_i32=(ptr,len,cell,path)=>{
      // No replacement tail at a live save point.
      if(dec.decode(h.str(path))==='@mark')h.view().setInt32(ptr+4*(Number(cell)+1),-1,true);
      return 1;
    };
    const x=new WebAssembly.Instance(module,h.imports);h.bind(x);
    x.exports.allocate(x.exports.reserve.value);x.exports._start();
    const parts=h.out.get('paper.pdf');
    if(!parts?.length)throw Error('No pages produced');
    return new Blob(parts,{type:'application/pdf'});
  };
  live.budget=SLICE;shapes=new Shapes();pictures=new Pictures(live,new Fonts(n=>found.get(n)),shapes);
}
let message='',fix=null,now=null;
// Marks that are equal at the start and the end of two pages. The source node
// in word 9 may change without a visible change, and so may a 500th of a point.
const equal=(a,i,b,j)=>{for(let k=6;k<9;k++)if(a.u[i*W+k]!==b.u[j*W+k])return false;for(let k=0;k<6;k++)if(Math.abs(a.f[i*W+k]-b.f[j*W+k])>.002)return false;return true};
const both=f=>({f,u:new Uint32Array(f.buffer)});
function common(a,b,start=0){
  const x=both(a),y=both(b),n=a.length/W,m=b.length/W,e=Math.min(n,m);let p=start,q=0;
  while(p<e&&equal(x,p,y,p))p++;while(q<e-p&&equal(x,n-1-q,y,m-1-q))q++;return [p,q,n,m];
}
// The upright box [x0,y0,x1,y1] in page points around marks a to b.
function around(data,a,b,o){
  const u=new Uint32Array(data.buffer),f=shapes.f;
  for(let i=a*W;i<b*W;i+=W){const s=u[i+7];
    for(const x of [f[s],f[s+2]])for(const y of [f[s+1],f[s+3]]){const X=data[i]*x+data[i+2]*y+data[i+4],Y=data[i+1]*x+data[i+3]*y+data[i+5];
      o[0]=Math.min(o[0],X);o[1]=Math.min(o[1],Y);o[2]=Math.max(o[2],X);o[3]=Math.max(o[3],Y)}}
  return o;
}
function send(i,w,h,page){
  const at=shapes.sent,old=sent[i];let box=null;sent[i]=page;
  if(old){const [p,q,n,m]=common(old,page);if(p===n&&n===m)return;box=around(page,p,m-q,around(old,p,n-q,[Infinity,Infinity,-Infinity,-Infinity]))}
  const fresh=shapes.f.slice(at,shapes.used),data=page.slice();shapes.sent=shapes.used;
  port.postMessage({page:i,w,h,data,box,shapes:fresh,at,edit:edit?.id},[data.buffer,fresh.buffer]);
}
// Before slow content below an edit is typeset again, show the new paragraph
// with the rest of the old page moved along. The exact page replaces it.
function preview(e){
  // While the exact page is not done, the parts below the same paragraph stay.
  const known=below?.rest===e.rest?below:null;
  if(!known){if(!live.done)return;const k=live.marks.find(m=>m.src>=e.old);if(!k)return;e.node=k.node;e.over=k.src-e.old}
  // A slow paragraph, such as one with its own drawing, is typeset only once.
  if(!known){const t=live.marks.findLast(m=>m.src<e.old);if(t.t-live.marks[e.k].t>40)return}
  let part=null;live.onPage=(i,p)=>{part=[i,p]};
  const ok=live.trial(e);live.onPage=show;if(!ok||!part){below=null;return}
  const [n,p]=part,now=pictures.page(p),old=known?known.page:sent[n];below=null;
  if(!old||known&&known.n!==n)return;
  const N=now.data,U=new Uint32Array(N.buffer),O=new Uint32Array(old.buffer),count=N.length/W;
  let cut,end,y;
  const last=(u,to)=>{let i=to-1;while(i>=0&&!u[i*W+9])i--;return i};
  if(known)({cut,end,y}=known);
  else{
    // The page number and footnotes are the same last marks on both pages.
    end=O.length/W-common(old,N)[1];
    let first=0;while(first<end&&O[first*W+9]<e.node)first++;
    cut=first;
  }
  const foot=O.length/W-end,stop=count-foot,z=last(U,stop);if(z<0)return;
  for(let i=0;i<foot;i++)if(!equal(both(old),end+i,both(N),stop+i))return;
  if(!known){
    // Rules after the last letter belong to the paragraph as well.
    // The save point may lie a few letters into the next paragraph. The last
    // letters of the edited one tell where it really ends.
    const first=cut;let a=last(O,first);const ends=a=>{for(let i=z,n=0;n<3&&i>=0&&a>=0;n++,i=last(U,i),a=last(O,a))if(O[a*W+7]!==U[i*W+7])return false;return true};
    for(let b=a,n=0;n<=e.over&&b>=0;n++,b=last(O,b))if(ends(b)){a=b;break}
    if(a<0||e.over&&!ends(a))return;
    y=old[a*W+5];cut=a===last(O,first)&&first===end?end:Math.min(end,a+stop-z);
  }
  // The old page may be stretched to its full height. Keep all marks above the
  // paragraph as they are and line the new paragraph up with them.
  let top=0,from=0,up=0;
  for(let i=z;i>=0;i--){const v=U[i*W+9];if(!v||v>=e.fixed)continue;let j=cut-1;while(j>=0&&O[j*W+9]!==v)j--;if(j<0)return;up=old[j*W+5]-N[i*W+5];top=j+1;from=i+1;break}
  let dy=N[z*W+5]+up-y;if(Math.abs(dy)<6)dy=0;
  const moved=(d,a,b,dy)=>{const f=d.slice(a*W,b*W);if(dy){const u=new Uint32Array(f.buffer);for(let i=0;i<f.length;i+=W){f[i+5]+=dy;u[i+8]=shapes.moved(u[i+8],dy)}}return f};
  const parts=[moved(old,0,top,0),moved(N,from,stop,up),moved(old,cut,end,dy),moved(N,stop,count,0)],page=new Float32Array(parts.reduce((n,p)=>n+p.length,0));
  let at=0;for(const p of parts){page.set(p,at);at+=p.length}
  send(n,now.w,now.h,page);spot(n);
  below={rest:e.rest,n,page:old,cut,end,y};
}
function show(i,p){
  const d=pictures.page(p);send(i,d.w,d.h,d.data);
  spot(i);
}
function spot(i){
  if(edit?.follow&&live.live&&i>=edit.from){const s=live.locate(edit.offset,i);if(s&&s[0]===i){port.postMessage({spot:s,edit:edit.id});edit.follow=false}}
}
function step(){
  timer=false;
  try{
    if(next!==null){
      const {follow,id,caret,drop}=now=next;let {text}=now;next=null;message='';
      fix=caret===undefined?null:closers(text,caret,drop);if(fix)text=fix.text;
      if(!live.live){edit={id};live.open(text)}
      else{const e=live.paragraph(text);edit={id,follow,offset:e.at,from:0};if(e.end)preview(e);message='';live.edit(text,e)}
    }else if(!live.done)live.more();
    else if(live.stale&&edit.again!==4){edit.again=(edit.again??0)+1;live.prior=live.aux;live.from(0)}
    else return;
    if(live.done){below=null;sent.length=live.pages.length;port.postMessage({pages:live.pages.length,edit:edit.id,settled:!live.stale,unsupported:[...pictures.unsupported],missing:[...pictures.fonts.missing],memory:live.x.memory.buffer.byteLength})}
    wake();
  }catch(e){
    // A command that is still being typed waits until TeX knows it.
    if(fix&&!now.drop&&closers(now.text,now.caret,true).text!==fix.text){next??={...now,drop:true};return wake()}
    port.postMessage({error:message||String(e.stack??e),edit:edit?.id})}
}
const channel=new MessageChannel();channel.port1.onmessage=step;
const wake=()=>{if(!timer){timer=true;channel.port2.postMessage(0)}};
port.onmessage=async({data})=>{
  if(data.base){await start(data);port.postMessage({ready:true})}
  if(data.capture!==undefined){
    try{
      const text=now?.text===data.capture&&fix?fix.text:data.capture;
      port.postMessage({pdf:capture(text)});
    }
    catch(e){port.postMessage({pdfError:String(e.message||e)})}
    return;
  }
  if(data.text!==undefined){next=data;wake()}
  if(data.find&&live.pages[data.find[0]]){
    // Source offset of the letter nearest to a point on a page.
    const [n,x,y]=data.find;let best=Infinity,node=0;
    for(const g of live.glyphs(live.pages[n])[2])if(g[0]>0){const d=Math.hypot(g[1]/65781.76-x,4*(g[2]/65781.76-y));if(d<best){best=d;node=g[4]}}
    let line=new TextDecoder().decode(live.text.subarray(0,live.source(node))).length;if(fix&&line>fix.at)line=Math.max(fix.at,line-fix.added);
    port.postMessage({line,find:data.find,ticket:data.ticket});
  }
};
