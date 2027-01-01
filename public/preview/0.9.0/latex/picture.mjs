// Turn placed page marks into GPU instances. This follows the same graphics
// state as the PDF writer, so the screen and the PDF show the same marks.
import {contours,stroke} from './shapes.mjs';
const BP=65781.76,dec=new TextDecoder('latin1'),WORDS=12;
const mul=([a,b,c,d,e,f],[A,B,C,D,E,F])=>[a*A+b*C,a*B+b*D,c*A+d*C,c*B+d*D,e*A+f*C+E,e*B+f*D+F];
const pack=([r,g,b],a)=>(Math.round(r*255)|Math.round(g*255)<<8|Math.round(b*255)<<16|Math.round(a*255)<<24)>>>0;
const clamp=v=>Math.min(1,Math.max(0,v));
const SPACE=/[\s]+/;

export class Pictures{
  constructor(live,fonts,shapes){this.live=live;this.fonts=fonts;this.shapes=shapes;this.unsupported=new Set();}
  str(p){const u=new Uint8Array(this.live.x.memory.buffer),n=new DataView(u.buffer).getUint32(p,true);return u.subarray(p+4,p+4+n)}
  // Instance: [matrix a b c d e f, color, shape, clip, source node, 0, 0].
  page(p){
    const l=this.live,m=l.i32(),g=l.addr['@mark'],F=l.addr['@fonts'],pool=this.str(l.addr['@pool']);
    // The newest commands wait in a second buffer until it is full.
    const text=this.str(l.addr['@text']),rest=this.str(l.addr['@chunk']),T=text.length,command=(a,b)=>dec.decode(a<T?text.subarray(a,b):rest.subarray(a-T,b-T));
    this.buf??=new Float32Array(WORDS*4096);this.n=0;this.figures=[];
    const S=this.shapes,box=S.get('box',()=>contours([['M',0,0],['L',1,0],['L',1,1],['L',0,1],['Z']],1));
    const fresh=(m=[1,0,0,1,0,0])=>({m,fill:[0,0,0],line:[0,0,0],w:1,cap:0,join:0,miter:10,dash:null,ca:1,CA:1,clip:0});
    let s=fresh(),stack=[],path=[],point=[0,0],clipping=null;
    const put=(shape,matrix,color,alpha,node=0)=>{
      if(shape<0)return;
      if((this.n+1)*WORDS>this.buf.length){const b=new Float32Array(this.buf.length*2);b.set(this.buf);this.buf=b}
      const o=this.n++*WORDS,u=new Uint32Array(this.buf.buffer);this.buf.set(matrix,o);u[o+6]=pack(color,alpha);u[o+7]=shape;u[o+8]=s.clip;u[o+9]=node;u[o+10]=u[o+11]=0;
    };
    // Path coordinates stay as written, so a moved drawing keeps its shapes.
    const paint=(fill,line,even)=>{
      if(path.length){
        const key=path.join(' '),scale=Math.sqrt(Math.abs(s.m[0]*s.m[3]-s.m[1]*s.m[2]))||1,tol=.002/scale;
        if(clipping!==null){
          const shape=S.get('f'+clipping+key,()=>contours(path,tol),clipping);
          s.clip=S.clip('c'+shape+' '+s.m+' '+s.clip,shape,s.m,s.clip);
        }
        if(fill)put(S.get('f'+even+key,()=>contours(path,tol),even),s.m,s.fill,s.ca);
        if(line){const w={width:s.w,cap:s.cap,join:s.join,miter:s.miter,dash:s.dash};put(S.get('s'+JSON.stringify(w)+key,()=>stroke(contours(path,tol),w)),s.m,s.line,s.CA)}
      }
      path=[];clipping=null;
    };
    const draw=code=>{
      const a=[];
      for(const t of code.replace(/\[([^\]]*)\]/g,(_,v)=>'['+v.trim().replace(SPACE,',').replace(/\s+/g,',')+']').split(SPACE)){
        if(!t)continue;
        if(/^[-+.\d]/.test(t)){a.push(+t);continue}if(t[0]==='/'||t[0]==='['){a.push(t);continue}
        const n=a.length;
        switch(t){
          case 'q':stack.push({...s});break;case 'Q':s=stack.pop()??s;break;
          case 'cm':s.m=mul(a,s.m);break;
          case 'm':path.push(['M',...a]);point=a.slice();break;case 'l':path.push(['L',...a]);point=a.slice();break;
          case 'c':path.push(['C',...a]);point=a.slice(4);break;
          case 'v':path.push(['C',...point,...a]);point=a.slice(2);break;
          case 'y':path.push(['C',...a,a[2],a[3]]);point=a.slice(2);break;
          case 'h':path.push(['Z']);break;
          case 're':{const [x,y,w,h]=a;path.push(['M',x,y],['L',x+w,y],['L',x+w,y+h],['L',x,y+h],['Z']);break}
          case 'W':clipping=false;break;case 'W*':clipping=true;break;
          case 'n':paint();break;
          case 'f':case 'F':paint(true,false,false);break;case 'f*':paint(true,false,true);break;
          case 'S':paint(false,true);break;case 's':path.push(['Z']);paint(false,true);break;
          case 'B':paint(true,true,false);break;case 'B*':paint(true,true,true);break;
          case 'b':path.push(['Z']);paint(true,true,false);break;case 'b*':path.push(['Z']);paint(true,true,true);break;
          case 'w':s.w=a[0];break;case 'J':s.cap=a[0];break;case 'j':s.join=a[0];break;case 'M':s.miter=a[0];break;
          case 'd':{const v=a[0].slice(1,-1).split(',').filter(Boolean).map(Number);s.dash=v.length?{pattern:v,phase:a[1]}:null;break}
          case 'g':s.fill=[a[0],a[0],a[0]].map(clamp);break;case 'G':s.line=[a[0],a[0],a[0]].map(clamp);break;
          case 'rg':s.fill=a.map(clamp);break;case 'RG':s.line=a.map(clamp);break;
          case 'k':case 'K':s[t==='k'?'fill':'line']=a.slice(0,3).map(v=>clamp((1-v)*(1-a[3])));break;
          case 'gs':{const v=/^\/pgf@(ca|CA)([\d.]+)$/.exec(a[0]);if(v)s[v[1]]=+v[2];else this.unsupported.add('gs '+a[0]);break}
          case 'i':case 'ri':break;
          default:this.unsupported.add(t);
        }
        if(n)a.length=0;
      }
    };
    const size=new Map(),glyphs=new Map();
    const marks=first=>{
      let ox=0,oy=0,inside=false;
      for(let i=first;i&&m[g+i+1];i=m[g+i]){
        const k=m[g+i+1],x=m[g+i+2],y=m[g+i+3];
        const at=(x,y)=>{s.m=mul([1,0,0,1,(x-ox)/BP,(y-oy)/BP],s.m);ox=x;oy=y};
        if(k>0){
          if(!inside){at(0,0);inside=true}
          const code=m[g+i+4]&255,wide=(m[g+i+4]>>8)||1000,key=k*256+code;
          let id=glyphs.get(key);
          if(id===undefined){
            const name=dec.decode(pool.subarray(m[F+k+1],m[F+k+2]));
            id=S.get('g'+name+' '+code,()=>contours(this.fonts.path(name,code)??[],2e-5));glyphs.set(key,id);
          }
          if(id<0)continue;
          let z=size.get(k);if(!z)size.set(k,z=m[F+k+3]/BP);
          const [a,b,c,d,e,f]=s.m,X=(x-ox)/BP,Y=(y-oy)/BP,h=z*wide/1000;
          put(id,[a*h,b*h,c*z,d*z,a*X+c*Y+e,b*X+d*Y+f],s.fill,s.ca,m[g+i+5]);
        }else if(k===-1){
          const w=m[g+i+4],h=m[g+i+5];if(w<=0||h<=0)continue;inside=false;
          put(box,mul([w/BP,0,0,h/BP,(x-ox)/BP,(y-oy)/BP],s.m),s.fill,s.ca);
        }else if(k===-2){
          if(x===0){s.fill=[0,0,0];s.line=[0,0,0]}else{const c=m[g+x+1];draw(command(m[g+c+1],m[g+c+2]))}
        }else if(k===-3){
          const op=m[g+x],px=y,py=m[g+i+4];
          if(op!==17)inside=false;
          if(op===35){
            const f=m[g+x+3];
            stack.push({...s});
            s.m=mul([1,0,0,1,(px-ox-m[g+f+6])/BP,(py-oy-m[g+f+7])/BP],s.m);
            const code=dec.decode(pool.subarray(m[g+x+1],m[g+x+2])).split('/Im')[0];if(code)draw(code);
            if(m[g+f+8]>0)marks(m[g+f+17]);
            else{this.figures.push({image:m[g+f+1],matrix:s.m});this.unsupported.add('image')}
            s=stack.pop();continue;
          }
          // Only these move their origin to the mark first.
          if(op>23)at(px,py);
          const code=command(m[g+x+1],m[g+x+2]);
          draw(op===28?code+' 0 0 cm':op===29?'q':op===30?'Q':code);
        }
      }
    };
    marks(m[g+p.at]);
    return {w:p.w*65536/BP,h:p.h*65536/BP,data:this.buf.slice(0,this.n*WORDS),figures:this.figures};
  }
}
