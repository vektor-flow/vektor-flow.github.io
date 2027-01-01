// Live LaTeX: one running engine that rewinds to just before an edit.
import {host} from './host.mjs';
const PAGE=4096,enc=new TextEncoder(),dec=new TextDecoder();
const MATH=enc.encode('{\\setbox0\\hbox{$ $}}');
// Main loop steps between two looks at the clock.
const FUEL=5000;
Error.stackTraceLimit=Math.min(Error.stackTraceLimit,4);
class Stop extends Error{}
const utf8=text=>enc.encode(text);

export class Live{
  // onPage(index,page) is called as soon as a page is ready.
  constructor(module,{files,tree,env,log,onPage,every=1}){
    this.onPage=onPage;this.every=every;this.budget=Infinity;this.done=true;this.files=files;
    const h=this.h=host({files,tree,log,env:{VKF_TEX_FILE:'paper.tex',...env},hooks:{touch:(a,n)=>this.dirtyRange(a,n),write:(n,d)=>this.write(n,d)}});
    h.imports['vkf.io'].file_i32=(...a)=>this.cells(a);
    const x=this.x=new WebAssembly.Instance(module,h.imports).exports;h.bind({exports:x});
    x.allocate(x.reserve.value);
    this.addr={};this.stats={};this.reset();
  }
  reset(){this.marks=[];this.versions=new Map();this.pages=[];this.open_=undefined;this.scan=null;this.base=null;this.ready=this.warm=false}
  write(name,data){
    if(name[0]!=='@')return false;
    // A first build repeats passes by itself. After an edit, show the pages at
    // once and let the caller run settle() when references moved.
    if(name==='@end'||(name==='@pass'&&this.live)){this.sweep(true);this.aux=data.slice();throw new Stop()}
    this.addr[name]=data.byteOffset-4;return true;
  }
  i32(){return this.view?.buffer===this.x.memory.buffer?this.view:this.view=new Int32Array(this.x.memory.buffer)}
  cells([ptr,length,count,path]){
    const name=dec.decode(this.h.str(path)),a=ptr>>>2;this.addr[name]=a;
    if(name==='@mark')this.mark(Number(count));
    return 1;
  }
  mark(cell){
    const m=this.i32(),c=this.addr['@mark']+cell;this.cell=c;
    if(this.resumed){this.resumed=false;if(this.tail){this.feed(m,c,this.tail);this.tail=null}return}
    const pos=m[c+2];
    if(!this.base||pos<this.base.pos||(this.marks.length&&pos<this.marks.at(-1).pos&&this.base===this.first)){
      this.reset();this.first=this.base={pos:m[c-8],src:0};m[c+1]=-1}
    // Between source lines no page is half placed.
    this.sweep(true);
    const t=performance.now(),src=pos-this.base.pos+this.base.src;
    if(this.probing!==undefined){
      if(src>=this.probing){this.probed=true;throw new Stop()}
      // Nothing is saved: the next rewind undoes the whole trial.
      this.marks.push({src,node:this.i32()[this.cell+5],list:[]});return}
    // Load the math fonts as the document starts, not in the first edit with a
    // formula. The extra text counts as zero bytes of the source.
    if(!this.warm&&src>=this.body){this.warm=true;
      const d=new Uint8Array(MATH.length+this.text.length-src);d.set(MATH);d.set(this.text.subarray(src),MATH.length);
      this.feed(m,c,{bytes:d,src:src-MATH.length});return}
    this.save(pos,src);this.saving=(this.saving??0)+performance.now()-t;
    // The state is saved, so a long run can stop here and let new text in.
    if(this.live&&performance.now()-this.started>this.budget){this.done=false;throw new Stop()}
  }
  // Let the engine read other text from here on.
  feed(m,c,{bytes:d,src}){const at=this.addr['@raw']+m[c+3];m.set(d,at);this.base={pos:m[c+3],src};m[c+1]=d.length;this.dirtyRange(at*4,d.length*4)}
  dirtyRange(a,n){if(!this.x)return;const t=new Uint8Array(this.x.memory.buffer,this.x.table.value);for(let p=a>>>12;p<=(a+n-1)>>>12;p++)t[p]=1}
  dirty(){
    // The engine and the host set one byte for each written memory page.
    const n=Math.min(262144,this.x.memory.buffer.byteLength/PAGE),t=new Uint8Array(this.x.memory.buffer,this.x.table.value,n);
    const w=new Int32Array(t.buffer,t.byteOffset,n>>2),out=[];
    for(let i=0;i<w.length;i++)if(w[i]){for(let j=i*4;j<i*4+4;j++)if(t[j])out.push(j);w[i]=0}
    return out;
  }
  save(pos,src){
    const k=this.marks.length,u=new Uint8Array(this.x.memory.buffer),list=this.dirty();
    const w=k?null:this.i32();
    for(const p of list){
      // Most start-up pages are still zero. A page without a copy is zero.
      if(w){let i=p*1024;const e=i+1024;while(i<e&&!w[i])i++;if(i===e)continue}
      let v=this.versions.get(p);if(!v)this.versions.set(p,v=[]);
      v.push([k,u.slice(p*PAGE,p*PAGE+PAGE)]);
    }
    const s=this.x.save.value;
    this.marks.push({pos,src,node:this.i32()[this.cell+5],base:this.base,list,frame:u.slice(s,s+PAGE),pages:this.pages.length,open:this.open_,addr:{...this.addr},ready:this.ready,warm:this.warm,t:performance.now()});
  }
  // Go on after a stop at the time budget.
  more(){if(!this.paused)this.resumed=true;this.x.thaw.value=1;return this.run(()=>this.x.resume())}
  // Put memory back to mark k. Only pages written since then are touched.
  rewind(k){
    const u=new Uint8Array(this.x.memory.buffer),t=new Uint8Array(u.buffer,this.x.table.value),pages=this.dirty(),seen=this.seen??=new Uint8Array(262144);
    for(const p of pages)seen[p]=1;
    for(let i=this.marks.length-1;i>k;i--)for(const p of this.marks[i].list)if(!seen[p]){seen[p]=1;pages.push(p)}
    for(const p of pages){
      seen[p]=0;const v=this.versions.get(p)??[];while(v.length&&v.at(-1)[0]>k)v.pop();
      if(v.length)u.set(v.at(-1)[1],p*PAGE);else u.fill(0,p*PAGE,p*PAGE+PAGE);
    }
    const m=this.marks[k];this.marks.length=k+1;u.set(m.frame,this.x.save.value);
    this.base=m.base;this.pages.length=m.pages;this.open_=m.open;this.scan=null;this.ready=m.ready;this.warm=m.warm;this.addr={...m.addr};this.stats.restored=pages.length;
  }
  sweep(final){
    // One chain from counts[510] holds every page: a header [next, 0, w, h]
    // and then its marks. The page is done once the run is past its output.
    const m=this.i32(),c=this.addr['@counts'],g=this.addr['@mark'];if(c===undefined||g===undefined)return;
    let at=this.open_??m[c+510];if(!at)return;
    for(;;){
      let i=this.scan?.at===at?this.scan.i:at;
      while(m[g+i]&&m[g+m[g+i]+1])i=m[g+i];
      const next=m[g+i];this.open_=at;this.scan={at,i};
      if(!this.ready){
        if(!next&&(!final||i===at))return;
        this.ready=true;const p={at,w:m[g+at+2]/65536,h:m[g+at+3]/65536};this.pages.push(p);this.onPage?.(this.pages.length-1,p);
      }
      if(!next)return;
      at=next;this.ready=false;
    }
  }
  // Source offset of the line a letter was typed on. List nodes are created in
  // reading order, so the save point before a node gives its line.
  source(node){let a=0,b=this.marks.length;while(a<b){const c=a+b>>1;this.marks[c].node<=node?a=c+1:b=c}return a?this.marks[a-1].src:0}
  // Where an edit at source offset `at` shows: [page, x, y] in points from the
  // bottom left, or null. The first letter at or after the edit's line wins.
  locate(at,from=0){
    let line=0;for(const k of this.marks){if(k.src>at)break;line=k.src}
    for(let n=from;n<this.pages.length;n++)for(const g of this.glyphs(this.pages[n])[2])if(g[0]>0&&this.source(g[4])>=line)return [n,g[1]/65536,g[2]/65536];
    return null;
  }
  // Letters [font, x, y, char, source node], other marks as raw cells.
  glyphs(p){
    const m=this.i32(),g=this.addr['@mark'],out=[];
    for(let i=m[g+p.at];i&&m[g+i+1];i=m[g+i]){const k=m[g+i+1];out.push(k>0?[k,m[g+i+2],m[g+i+3],m[g+i+4],m[g+i+5]]:k===-1?[k,m[g+i+2],m[g+i+3],m[g+i+4],m[g+i+5]]:[k])}
    return [p.w,p.h,out];
  }
  run(f){
    const t=this.started=performance.now(),x=this.x;this.saving=0;this.done=true;this.paused=false;
    for(;;){
      x.fuel.value=this.live?FUEL:-1;
      try{f();throw new Error('the TeX run ended without pages')}catch(e){
        if(e instanceof Stop)break;
        // The engine can also stop inside a source line, such as a long drawing.
        if(!this.live||x.fuel.value!==0)throw e;
        if(performance.now()-t>this.budget){this.done=false;this.paused=true;break}
        x.thaw.value=1;f=()=>x.resume();
      }
    }
    this.stats.ms=performance.now()-t;this.stats.saving=this.saving;return this;
  }
  open(text){
    this.text=utf8(text);this.body=start(text);this.files.set('paper.tex',this.text);this.live=false;
    this.run(()=>this.x._start());this.prior=this.aux;this.live=true;return this;
  }
  // True when labels, contents or page references changed in the last edit.
  get stale(){return this.done&&!same(this.aux,this.prior)}
  edit(text,e){
    const a=this.text,b=e?.bytes??utf8(text);let p=e?.at??0;const n=Math.min(a.length,b.length);while(!e&&p<n&&a[p]===b[p])p++;
    let k=this.marks.length-1;while(k>0&&this.marks[k].src>p)k--;
    this.text=b;this.body=start(text);return this.from(k);
  }
  // Typeset only the edited paragraph and the page so far. onPage gets that
  // partial page, and true comes back. Call edit() next. e comes from paragraph().
  // This is for showing an edit before slow content below it is repeated.
  // It gives up after limit ms.
  trial(e,limit=40){
    this.rewind(e.k);const src=this.marks[e.k].src,b=e.bytes;
    const stop=utf8('\\ifnum\\currentgrouplevel=0 \\ifvmode\\vfil\\eject\\fi\\fi\n\\relax\n\\relax\n'),tail=new Uint8Array(e.end-src+stop.length);
    tail.set(b.subarray(src,e.end));tail.set(stop,e.end-src);
    this.probing=e.end+stop.length-14;this.probed=false;this.tail={bytes:tail,src};this.resumed=true;this.x.thaw.value=1;
    const aux=this.aux,done=this.done,budget=this.budget;this.budget=limit;
    try{this.run(()=>this.x.resume())}catch{this.probed=false}finally{this.probing=undefined;this.budget=budget;this.paused=false;this.aux=aux;this.done=done}
    return this.probed;
  }
  // The edited paragraph: first changed byte, save point, end, and the end in
  // the text before. No end when no blank line follows.
  paragraph(text){
    const a=this.text,b=utf8(text),n=Math.min(a.length,b.length);let p=0,q=0;
    while(p<n&&a[p]===b[p])p++;while(q<n-p&&a[a.length-1-q]===b[b.length-1-q])q++;
    let k=this.marks.length-1;while(k>0&&this.marks[k].src>p)k--;
    let i=b.length-q;for(;;i++){i=b.indexOf(10,i);if(i<0)return {bytes:b,at:p};let j=i+1;while(b[j]===32||b[j]===9||b[j]===13)j++;if(b[j]===10){i=j;break}}
    if(k<1)return {bytes:b,at:p};
    // The last blank line above, and the save point there.
    let s=p,f=k;while(s>0&&!(b[s-1]===10&&/^\s*$/.test(String.fromCharCode(...b.subarray(b.lastIndexOf(10,s-2)+1,s-1)))))s=b.lastIndexOf(10,s-2)+1;
    while(f>0&&this.marks[f].src>s)f--;
    return {bytes:b,at:p,k,fixed:this.marks[f].node,end:i+1,old:i+1+a.length-b.length,rest:b.length-i-1};
  }
  // Repeat the document with the new references until they stop changing.
  settle(){for(let i=0;this.stale&&i<4;i++){this.prior=this.aux;this.from(0)}return this}
  from(k){
    const t=performance.now();this.rewind(k);this.stats.rewind=performance.now()-t;this.stats.mark=k;
    if(k===0){
      // The engine's first argument is its Run record. Field 2 is the old aux file.
      const at=this.h.give(this.prior),v=this.h.view(),run=v.getUint32(this.x.save.value,true);
      v.setUint32(run+4,at,true);this.dirtyRange(run+4,4);
    }
    const src=this.marks[k].src;this.marks[k].t=performance.now();this.tail={bytes:this.text.subarray(src),src};this.resumed=true;this.x.thaw.value=1;
    return this.run(()=>this.x.resume());
  }
}
const start=text=>{const i=text.indexOf('\\begin{document}');return i<0?Infinity:utf8(text.slice(0,i+16)).length};
const same=(a,b)=>a.length===b.length&&a.every((c,i)=>c===b[i]);
