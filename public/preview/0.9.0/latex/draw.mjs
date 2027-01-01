// Draw pages on the GPU. Each pixel gets the exact area its curves cover, so
// letters stay sharp and smooth at every zoom without textures.
const CODE=/* wgsl */`
struct View{m:vec4f,t:vec2f,size:vec2f,page:vec2f,pad:vec2f}
struct Mark{m:vec4f,t:vec2f,color:u32,shape:u32,clip:u32,node:u32,pad:vec2u}
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var<storage,read> words:array<f32>;
@group(0) @binding(2) var<storage,read> marks:array<Mark>;
struct Out{@builtin(position) at:vec4f,@location(0) p:vec2f,@location(1) q:vec2f,
 @location(2) @interpolate(flat) color:vec4f,@location(3) @interpolate(flat) box:vec2f,
 @location(4) @interpolate(flat) shape:u32,@location(5) @interpolate(flat) clip:u32}
fn inverse(m:vec4f)->vec4f{return vec4f(m.w,-m.y,-m.z,m.x)/(m.x*m.w-m.y*m.z);}
fn apply(m:vec4f,p:vec2f)->vec2f{return vec2f(m.x*p.x+m.z*p.y,m.y*p.x+m.w*p.y);}
fn join(a:vec4f,b:vec4f)->vec4f{return vec4f(apply(b,a.xy),apply(b,a.zw));}
// One pixel in shape units, as an upright box of the same area.
fn pixel(i:vec4f)->vec2f{
 let b=vec2f(abs(i.x)+abs(i.z),abs(i.y)+abs(i.w));
 return b*sqrt(abs(i.x*i.w-i.y*i.z)/(b.x*b.y));}
fn bits(i:u32)->u32{return bitcast<u32>(words[i]);}
@vertex fn vs(@builtin(vertex_index) v:u32,@builtin(instance_index) n:u32)->Out{
 let k=marks[n];let m=join(k.m,view.m);let box=pixel(inverse(m));
 let lo=vec2f(words[k.shape],words[k.shape+1])-box;let hi=vec2f(words[k.shape+2],words[k.shape+3])+box;
 let p=mix(lo,hi,vec2f(f32(v&1),f32(v>>1)));let q=apply(k.m,p)+k.t;let s=apply(view.m,q)+view.t;
 return Out(vec4f(s.x/view.size.x*2-1,1-s.y/view.size.y*2,0,1),p,q,unpack4x8unorm(k.color),box,k.shape,k.clip);}
// Where a rising or falling piece passes v.
fn crossing(a:f32,b:f32,c:f32,v:f32)->f32{
 let B=2*(b-a);let A=a-2*b+c;let C=a-v;
 let r=sqrt(max(B*B-4*A*C,0));let d=B+select(-r,r,c>=a);
 return select(clamp(-2*C/d,0,1),0,abs(d)<1e-20);}
// Signed area to the right of a piece inside the box.
fn piece(a:vec2f,b:vec2f,c:vec2f,lo:vec2f,hi:vec2f)->f32{
 let y0=clamp(a.y,lo.y,hi.y);let y1=clamp(c.y,lo.y,hi.y);
 if(y0==y1){return 0;}
 if(max(a.x,c.x)<=lo.x){return (y1-y0)*(hi.x-lo.x);}
 let t0=select(crossing(a.y,b.y,c.y,y0),0,y0==a.y);let t1=select(crossing(a.y,b.y,c.y,y1),1,y1==c.y);
 let l=clamp(select(crossing(a.x,b.x,c.x,lo.x),select(1.,0.,c.x>a.x),min(a.x,c.x)>=lo.x),t0,t1);
 let r=clamp(select(crossing(a.x,b.x,c.x,hi.x),select(0.,1.,c.x>a.x),max(a.x,c.x)<=hi.x),t0,t1);
 let A=a-2*b+c;let B=2*(b-a);
 let yl=(A.y*l+B.y)*l+a.y;
 // Left of the box: full width. Inside: a cubic, exact with two samples.
 let full=select(y1-yl,yl-y0,c.x>a.x)*(hi.x-lo.x);
 let t=min(l,r);let d=(max(l,r)-t)*.5;let mid=t+d;var s=0.;
 for(var i=0;i<2;i++){let u=mid+d*select(-.5773502692,.5773502692,i==1);
  s+=(hi.x-((A.x*u+B.x)*u+a.x))*(2*A.y*u+B.y);}
 return full+s*d;}
fn coverage(shape:u32,p:vec2f,box:vec2f)->f32{
 let lo=p-box*.5;let hi=p+box*.5;
 let y0=words[shape+1];let y1=words[shape+3];let first=bits(shape+4);let n=bits(shape+5);
 if(hi.y<=y0||lo.y>=y1||hi.x<=words[shape]||lo.x>=words[shape+2]){return 0;}
 let h=(y1-y0)/f32(n);let b0=u32(clamp((lo.y-y0)/h,0,f32(n-1)));let b1=u32(clamp((hi.y-y0)/h,0,f32(n-1)));
 var s=0.;
 for(var b=b0;b<=b1;b++){
  let l=vec2f(lo.x,select(max(lo.y,y0+f32(b)*h),lo.y,b==b0));let u=vec2f(hi.x,select(min(hi.y,y0+f32(b+1)*h),hi.y,b==b1));
  let at=bits(first+2*b);let count=bits(first+2*b+1);
  for(var i=0u;i<count;i++){let k=at+6*i;
   let a=vec2f(words[k],words[k+1]);let c=vec2f(words[k+4],words[k+5]);
   if(min(a.x,c.x)>=hi.x){break;}
   s+=piece(a,vec2f(words[k+2],words[k+3]),c,l,u);}}
 s=abs(s)/(box.x*box.y);
 if(bits(shape+6)==0){return min(s,1);}
 return 1-abs(s-2*floor(s*.5)-1);}
@fragment fn fs(i:Out)->@location(0) vec4f{
 var a=coverage(i.shape,i.p,i.box)*i.color.a;var c=i.clip;
 while(c!=0&&a>0){
  let m=vec4f(words[c],words[c+1],words[c+2],words[c+3]);let s=bits(c+6);
  if(s==0xffffffffu){return vec4f(0);}
  a*=coverage(s,apply(m,i.q)+vec2f(words[c+4],words[c+5]),pixel(join(inverse(view.m),m)));c=bits(c+7);}
 return vec4f(i.color.rgb*a,a);}
struct Sheet{@builtin(position) at:vec4f}
@vertex fn sheet(@builtin(vertex_index) v:u32)->Sheet{
 let s=apply(view.m,view.page*vec2f(f32(v&1),f32(v>>1)))+view.t;
 return Sheet(vec4f(s.x/view.size.x*2-1,1-s.y/view.size.y*2,0,1));}
@fragment fn white()->@location(0) vec4f{return vec4f(1);}
`;
const GAP=12,MARK=48;

export class PageView{
  static async create(canvas){
    let adapter;for(let i=0;i<5&&!adapter;i++){adapter=await navigator.gpu?.requestAdapter();if(!adapter)await new Promise(r=>setTimeout(r,200))}
    if(!adapter)throw new Error('This browser has no WebGPU adapter');
    const big=Math.min(adapter.limits.maxStorageBufferBindingSize,1<<30);
    return new PageView(canvas,await adapter.requestDevice({requiredLimits:{maxStorageBufferBindingSize:big,maxBufferSize:big}}),adapter.info);
  }
  constructor(canvas,device,info){
    Object.assign(this,{canvas,device,info,pages:[],zoom:1,x:0,y:0,angle:0});
    this.context=canvas.getContext('webgpu');const format=this.format=navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({device,format,alphaMode:'opaque',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_DST});
    const module=device.createShaderModule({code:CODE}),V=GPUShaderStage.VERTEX,F=GPUShaderStage.FRAGMENT;
    this.layout=device.createBindGroupLayout({entries:[
      {binding:0,visibility:V|F,buffer:{type:'uniform',hasDynamicOffset:true}},
      {binding:1,visibility:V|F,buffer:{type:'read-only-storage'}},{binding:2,visibility:V,buffer:{type:'read-only-storage'}}]});
    const layout=device.createPipelineLayout({bindGroupLayouts:[this.layout]}),primitive={topology:'triangle-strip'};
    const over={srcFactor:'one',dstFactor:'one-minus-src-alpha'};
    this.ink=device.createRenderPipeline({layout,primitive,vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format,blend:{color:over,alpha:over}}]}});
    this.paper=device.createRenderPipeline({layout,primitive,vertex:{module,entryPoint:'sheet'},fragment:{module,entryPoint:'white',targets:[{format}]}});
    this.uniforms=device.createBuffer({size:256*64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    this.words(new Float32Array(8),0,1<<20);
  }
  buffer(size){return this.device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC})}
  // New shapes are only ever added, so send just the new words.
  words(data,at,total=at+data.length){
    if(!this.shapes||total*4>this.shapes.size){
      const old=this.shapes;this.shapes=this.buffer(Math.max(total*4,(old?.size??0)*2));
      if(old){const e=this.device.createCommandEncoder();e.copyBufferToBuffer(old,0,this.shapes,0,old.size);this.device.queue.submit([e.finish()])}
      for(const p of this.pages)if(p)p.group=null;
    }
    if(data.length)this.device.queue.writeBuffer(this.shapes,at*4,data);
  }
  // box is the changed part in page points. Without it the whole view is drawn.
  page(i,{w,h,data,box}){
    const p=this.pages[i]??={};
    if(box&&p.w===w&&p.h===h){const c=this.changed??=[];c.push([i,...box])}else this.still=null;
p.w=w;p.h=h;p.count=data.length*4/MARK;
    if(!p.marks||p.marks.size<data.byteLength){p.marks?.destroy();p.marks=this.buffer(Math.max(MARK,Math.ceil(data.byteLength*1.25/MARK)*MARK));p.group=null}
    if(data.length)this.device.queue.writeBuffer(p.marks,0,data);
  }
  trim(n){if(n<this.pages.length)this.still=null;for(const p of this.pages.splice(n))p?.marks?.destroy()}
  // Pages lie in one column. x and y are the page point at the top left.
  top(n){let y=0;for(let i=0;i<n;i++)y+=(this.pages[i]?.h??0)+GAP;return y}
  // Keep the middle of the window over the pages.
  limit(){
    const w=Math.max(0,...this.pages.map(p=>p?.w??0)),h=this.top(this.pages.length),c=Math.cos(this.angle)/this.zoom/2,s=Math.sin(this.angle)/this.zoom/2;
    const W=this.canvas.clientWidth,H=this.canvas.clientHeight,mx=W*c+H*s,my=H*c-W*s,in_=(v,m)=>Math.min(m,Math.max(0,v));
    this.x=in_(this.x+mx,w)-mx;this.y=in_(this.y+my,h)-my;
  }
  // The pixels of the same drawing, made without the screen, or of the kept
  // picture that the screen shows.
  async pixels(kept=false){
    const {width,height}=this.canvas,{device,format}=this,row=Math.ceil(width/64)*256;
    const target=kept?this.kept:device.createTexture({size:[width,height],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
    const read=device.createBuffer({size:row*height,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    if(!kept)this.render(target);const e=device.createCommandEncoder();e.copyTextureToBuffer({texture:target},{buffer:read,bytesPerRow:row},[width,height]);device.queue.submit([e.finish()]);
    await read.mapAsync(GPUMapMode.READ);const from=new Uint8Array(read.getMappedRange()),out=new Uint8ClampedArray(width*height*4);
    for(let y=0;y<height;y++)out.set(from.subarray(y*row,y*row+width*4),y*width*4);
    if(format[0]==='b')for(let i=0;i<out.length;i+=4){const b=out[i];out[i]=out[i+2];out[i+2]=b}
    read.destroy();if(!kept)target.destroy();return new ImageData(out,width,height);
  }
  // Keep the last picture. When only part of a page changed, draw just that.
  render(target){
    const {device,canvas,format}=this;if(target)return this.paint(target);
    const now=[canvas.width,canvas.height,canvas.clientWidth,this.zoom,this.x,this.y,this.angle].join(),all=this.still!==now,parts=this.changed;this.changed=null;
    if(!this.kept||this.kept.width!==canvas.width||this.kept.height!==canvas.height){this.kept?.destroy();this.kept=device.createTexture({size:[canvas.width,canvas.height],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC})}
    if(all)this.paint(this.kept);else if(parts)this.paint(this.kept,parts);
    this.still=now;
    const e=device.createCommandEncoder();e.copyTextureToTexture({texture:this.kept},{texture:this.context.getCurrentTexture()},[canvas.width,canvas.height]);device.queue.submit([e.finish()]);
  }
  paint(target,parts){
    const {device,canvas}=this,ratio=canvas.width/(canvas.clientWidth||canvas.width),z=this.zoom*ratio,c=Math.cos(this.angle)*z,s=Math.sin(this.angle)*z;
    const e=device.createCommandEncoder(),pass=e.beginRenderPass({colorAttachments:[{view:target.createView(),loadOp:parts?'load':'clear',storeOp:'store',clearValue:{r:.9,g:.9,b:.91,a:1}}]});
    let top=0,slot=0,n=-1;
    for(const p of this.pages){
      n++;if(!p)continue;const y=top+p.h;top=y+GAP;
      // Page points go up, the screen goes down.
      const m=[c,s,s,-c],t=[-this.x*c-(y-this.y)*s,-this.x*s+(y-this.y)*c];
      const ys=[],xs=[];for(const [u,v] of [[0,0],[p.w,0],[0,p.h],[p.w,p.h]]){xs.push(m[0]*u+m[2]*v+t[0]);ys.push(m[1]*u+m[3]*v+t[1])}
      if(Math.max(...xs)<0||Math.min(...xs)>canvas.width||Math.max(...ys)<0||Math.min(...ys)>canvas.height||slot===64)continue;
      if(parts){
        const X=[],Y=[];for(const [i,a,b,A,B] of parts)if(i===n)for(const u of [a,A])for(const v of [b,B]){X.push(m[0]*u+m[2]*v+t[0]);Y.push(m[1]*u+m[3]*v+t[1])}
        const x=Math.max(0,Math.floor(Math.min(...X))-2),y=Math.max(0,Math.floor(Math.min(...Y))-2),w=Math.min(canvas.width,Math.ceil(Math.max(...X))+2)-x,h=Math.min(canvas.height,Math.ceil(Math.max(...Y))+2)-y;
        if(!(w>0&&h>0))continue;pass.setScissorRect(x,y,w,h);
      }
      device.queue.writeBuffer(this.uniforms,256*slot,new Float32Array([...m,...t,canvas.width,canvas.height,p.w,p.h,0,0]));
      p.group??=device.createBindGroup({layout:this.layout,entries:[{binding:0,resource:{buffer:this.uniforms,size:64}},{binding:1,resource:{buffer:this.shapes}},{binding:2,resource:{buffer:p.marks}}]});
      pass.setBindGroup(0,p.group,[256*slot++]);pass.setPipeline(this.paper);pass.draw(4);
      if(p.count){pass.setPipeline(this.ink);pass.draw(4,p.count)}
    }
    pass.end();device.queue.submit([e.finish()]);
  }
}
