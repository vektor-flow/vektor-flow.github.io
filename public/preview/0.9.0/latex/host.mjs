// In-memory host for the VKF TeX engine. No Node APIs, so a browser can use it.
const enc=new TextEncoder(),dec=new TextDecoder();
const HEX=Uint8Array.from('0123456789abcdef',c=>c.charCodeAt(0));
export const toHex=d=>{const o=new Uint8Array(d.length*2);for(let i=0;i<d.length;i++){o[2*i]=HEX[d[i]>>4];o[2*i+1]=HEX[d[i]&15]}return o};
export class Exit extends Error{}
// files: name -> bytes. tree(path) -> bytes of an installed TeX file.
export function host({files,tree,env,log=console.error,hooks={}}){
  const out=new Map(),vars=new Map(Object.entries(env).map(([k,v])=>[k,enc.encode(v)]));
  for(let i=128;i<256;i++)vars.set('VKF_BYTE_'+i,Uint8Array.of(i));
  let x,u8,dv;
  const mem=()=>{if(u8?.buffer!==x.memory.buffer){u8=new Uint8Array(x.memory.buffer);dv=new DataView(x.memory.buffer)}return u8};
  const str=p=>{p>>>=0;mem();return u8.subarray(p+4,p+4+dv.getUint32(p,true))};
  const give=d=>{const p=x.allocate(d.length)>>>0;mem().set(d,p+4);hooks.touch?.(p,d.length+4);return p};
  const io={
    read_text(p){
      const name=dec.decode(str(p));
      if(name.charCodeAt(0)===0){
        const k=name[1],path=name.slice(2);
        if(k==='h')return give(toHex(tree(path)));
        if(k==='t')return give(tree(path));
        if(k==='+'||k==='-')return give(new Uint8Array(0));
        throw new Error('pin '+JSON.stringify(name));
      }
      const d=files.get(name);if(!d)throw new Error('missing '+name);
      return give(d);
    },
    write_bytes(p,d){const n=dec.decode(str(p));if(hooks.write?.(n,str(d)))return;out.set(n,[...(out.get(n)??[]),str(d).slice()])},
    eprint(p){log(dec.decode(str(p)))},
    file_i32(){throw new Error('file_i32')},span_i32(){throw new Error('span_i32')},
  };
  const imports={'vkf.io':io,'vkf.live':hooks.live??{},
    wasi_snapshot_preview1:{fd_write(fd,v,n,r){mem();let t=0;for(let i=0;i<n;i++){const a=dv.getUint32(v+8*i,true),l=dv.getUint32(v+8*i+4,true);hooks.print?.(dec.decode(u8.subarray(a,a+l)));t+=l}dv.setUint32(r,t,true);return 0},proc_exit(c){throw new Exit(c)}},
    'vkf.system':{env(p){const d=vars.get(dec.decode(str(p))),l=d?.length??0,r=(x.allocate(12+l)>>>0)+4;mem();
      dv.setUint32(r,+(d!==undefined),true);dv.setUint32(r+4,r+8,true);dv.setUint32(r+8,l,true);if(d)u8.set(d,r+12);hooks.touch?.(r-4,16+l);return r}},
    'vkf.time':{call(op,s,f){if(op===0)return Date.now()/1e3;if(op===1)return performance.now()/1e3;
      const t=new Date().toISOString().replace(/\D/g,'').slice(0,14);return give(enc.encode(t))}}};
  return{imports,out,bind(i){x=i.exports},mem,str,give,view:()=>(mem(),dv)};
}
