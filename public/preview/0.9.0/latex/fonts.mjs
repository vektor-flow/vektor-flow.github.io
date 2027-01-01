// Outlines of the Type 1 fonts that the PDF writer embeds.
const latin=new TextDecoder('latin1');
const decrypt=(d,key,skip)=>{const o=new Uint8Array(d.length);for(let i=0;i<d.length;i++){o[i]=d[i]^key>>8;key=(d[i]+key)*52845+22719&65535}return o.subarray(skip)};
// Adobe StandardEncoding, needed by accented letters (seac) and default fonts.
const STANDARD=(()=>{
  const e=[],put=(at,names)=>names.split(' ').forEach((n,i)=>{if(n!=='-')e[at+i]=n});
  put(32,'space exclam quotedbl numbersign dollar percent ampersand quoteright parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright asciicircum underscore quoteleft a b c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright asciitilde');
  put(161,'exclamdown cent sterling fraction yen florin section currency quotesingle quotedblleft guillemotleft guilsinglleft guilsinglright fi fl - endash dagger daggerdbl periodcentered - paragraph bullet quotesinglbase quotedblbase quotedblright guillemotright ellipsis perthousand - questiondown - grave acute circumflex tilde macron breve dotaccent dieresis - ring cedilla - hungarumlaut ogonek caron emdash');
  put(225,'AE - ordfeminine - - - - Lslash Oslash OE ordmasculine - - - - - ae - - - dotlessi - - lslash oslash oe germandbls');
  return e;
})();

export class Type1{
  constructor(pfb){
    const seg=[];for(let i=0;pfb[i]===128&&pfb[i+1]!==3;){const n=pfb[i+2]|pfb[i+3]<<8|pfb[i+4]<<16|pfb[i+5]<<24;seg.push(pfb.subarray(i+6,i+6+n));i+=6+n}
    const head=latin.decode(seg[0]),priv=decrypt(seg[1],55665,4),text=latin.decode(priv);
    this.matrix=(/\/FontMatrix\s*\[([^\]]*)\]/.exec(head)?.[1]??'.001 0 0 .001 0 0').trim().split(/\s+/).map(Number);
    this.encoding=/\/Encoding\s+StandardEncoding/.test(head)?STANDARD:[];
    for(const m of head.matchAll(/dup\s+(\d+)\s*\/(\S+)\s+put/g))this.encoding[m[1]]=m[2];
    const iv=+(/\/lenIV\s+(\d+)/.exec(text)?.[1]??4),code=(at,n)=>decrypt(priv.subarray(at,at+n),4330,iv);
    this.subrs=[];this.chars=new Map();
    const split=text.indexOf('/CharStrings');
    for(let r=/dup\s+(\d+)\s+(\d+)\s+(?:RD|-\||\S+) /g,m;(m=r.exec(text))&&m.index<split;r.lastIndex=m.index+m[0].length+ +m[2])this.subrs[m[1]]=code(m.index+m[0].length,+m[2]);
    const r=/\/(\S+)\s+(\d+)\s+(?:RD|-\||\S+) /g;r.lastIndex=split+12;
    // The first match is the dictionary size, without a binary body.
    for(let m;m=r.exec(text);r.lastIndex=m.index+m[0].length+ +m[2]){if(!/^\/\S+\s+\d+\s+(RD|-\||\S+) $/.test(m[0])||/ dict $/.test(m[0]))continue;this.chars.set(m[1],code(m.index+m[0].length,+m[2]))}
  }
  // Path [op, ...numbers] in em units. Ops: M, L, C, Z.
  glyph(name){
    const path=[],[a,b,c,d]=this.matrix;let x=0,y=0,flex=null,open=false,ps=[];const stack=[];
    const at=(x,y)=>[a*x+c*y,b*x+d*y];
    const move=(dx,dy)=>{x+=dx;y+=dy;if(flex)flex.push([x,y]);else{if(open)path.push(['Z']);open=true;path.push(['M',...at(x,y)])}};
    const line=(dx,dy)=>{x+=dx;y+=dy;path.push(['L',...at(x,y)])};
    const curve=(p,q,r,s,t,u)=>{const x1=x+p,y1=y+q,x2=x1+r,y2=y1+s;x=x2+t;y=y2+u;path.push(['C',...at(x1,y1),...at(x2,y2),...at(x,y)])};
    const run=code=>{
      for(let i=0;i<code.length;){
        const v=code[i++];
        if(v>=32){
          if(v<=246)stack.push(v-139);else if(v<=250)stack.push((v-247)*256+code[i++]+108);else if(v<=254)stack.push(-(v-251)*256-code[i++]-108);
          else{stack.push(code[i]<<24|code[i+1]<<16|code[i+2]<<8|code[i+3]);i+=4}
          continue;
        }
        const s=stack;
        switch(v===12?100+code[i++]:v){
          case 13:x=s[0];y=0;s.length=0;break;
          case 107:x=s[0];y=s[1];s.length=0;break;
          case 21:move(s.at(-2),s.at(-1));s.length=0;break;
          case 22:move(s.at(-1),0);s.length=0;break;
          case 4:move(0,s.at(-1));s.length=0;break;
          case 5:line(s[0],s[1]);s.length=0;break;
          case 6:line(s[0],0);s.length=0;break;
          case 7:line(0,s[0]);s.length=0;break;
          case 8:curve(...s);s.length=0;break;
          case 30:curve(0,s[0],s[1],s[2],s[3],0);s.length=0;break;
          case 31:curve(s[0],0,s[1],s[2],0,s[3]);s.length=0;break;
          case 9:if(open)path.push(['Z']);open=false;s.length=0;break;
          case 10:{const k=s.pop();if(this.subrs[k]&&run(this.subrs[k]))return true;break}
          case 11:return false;
          case 14:return true;
          case 112:{const q=s.pop(),p=s.pop();s.push(p/q);break}
          case 116:{
            const k=s.pop(),n=s.pop(),args=s.splice(s.length-n,n);
            if(k===1)flex=[];
            else if(k===0&&flex){
              // Seven moves: a reference point and six curve points.
              const f=flex;flex=null;
              for(const j of [1,4])path.push(['C',...at(...f[j]),...at(...f[j+1]),...at(...f[j+2])]);
              ps=[args[2],args[1]];
            }else if(k===3)ps=[3];else if(k!==2)ps=args.reverse();
            break}
          case 117:s.push(ps.length?ps.pop():0);break;
          case 133:x=s[0];y=s[1];s.length=0;break;
          case 106:{
            const [asb,adx,ady,base,accent]=s;s.length=0;
            const one=this.glyph(STANDARD[base]),two=this.glyph(STANDARD[accent]);
            const shift=at(adx,ady);
            path.push(...one,...two.map(([op,...n])=>[op,...n.map((v,i)=>v+shift[i%2])]));return true}
          default:s.length=0;
        }
      }
      return false;
    };
    const code=this.chars.get(name);if(!code)return path;
    run(code);if(open)path.push(['Z']);return path;
  }
}

// find(name) returns the bytes of an installed TeX file, or nothing.
export class Fonts{
  constructor(find){this.find=find;this.map=null;this.files=new Map();this.faces=new Map();this.missing=new Set()}
  face(name){
    let f=this.faces.get(name);if(f!==undefined)return f;
    if(!this.map){this.map=new Map();for(const l of latin.decode(this.find('pdftex.map')??new Uint8Array).split('\n')){const i=l.indexOf(' ');if(i>0&&l[0]!=='%')this.map.set(l.slice(0,i),l)}}
    const row=this.map.get(name)??`${name} ${name} <${name}.pfb`,file=/<([^\s<]+\.pfb)/.exec(row)?.[1]??name+'.pfb',enc=/<\[?([^\s<]+\.enc)/.exec(row)?.[1];
    let t=this.files.get(file);
    if(!t){const d=this.find(file);if(d)this.files.set(file,t=new Type1(d))}
    if(!t){this.missing.add(name);this.faces.set(name,null);return null}
    let names=t.encoding;
    if(enc){const d=latin.decode(this.find(enc)).replace(/%.*/g,'');names=d.slice(d.indexOf('[')+1,d.indexOf(']')).trim().split(/\s*\/|\s+/).filter(Boolean)}
    f={font:t,names,slant:+(/(-?[\d.]+)\s+SlantFont/.exec(row)?.[1]??0),extend:+(/(-?[\d.]+)\s+ExtendFont/.exec(row)?.[1]??1)};
    this.faces.set(name,f);return f;
  }
  path(name,code){
    const f=this.face(name);if(!f)return null;
    const p=f.font.glyph(f.names[code]);
    if(!f.slant&&f.extend===1)return p;
    return p.map(([op,...n])=>{for(let i=0;i<n.length;i+=2)n[i]=n[i]*f.extend+f.slant*n[i+1];return [op,...n]});
  }
}
