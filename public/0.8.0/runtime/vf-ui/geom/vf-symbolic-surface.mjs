import {relationExpression,residualSource} from './vf-relation-expression.mjs?sha256=037c834c4beca7b8fd22d0d762b986698bb22abaeae18b462aa7757482879cfc';

// Generate a value and spatial gradient together, plus an interval enclosure
// of the same expression. Repeated subexpressions share one register.
function rayProgram(tree) {
  const values=[],ranges=[],seen=new Map();
  function visit(term) {
    const key=JSON.stringify(term);
    if(seen.has(key))return seen.get(key);
    let value,range;
    if(typeof term==='number' || term==='t'){
      const c=term==='t'?'quad_camera.flags.y':term.toExponential(10);
      value=`vec4f(${c},0,0,0)`; range=`vec2f(${c})`;
    }else if(typeof term==='string' && ['x','y','z'].includes(term)){
      value=`vec4f(p.${term},${['x','y','z'].map(k=>Number(k===term))})`;
      range=`vec2f(lo.${term},hi.${term})`;
    }else{
      const [op,left,right]=term;
      const a=visit(left), b=right===undefined?null:visit(right);
      switch(op){
        case '+': value=range=`${a}+${b}`; break;
        case '-': value=`${a}-${b}`; range=`${a}-${b}.yx`; break;
        case '*':
          value=`vec4f(${a}.x*${b}.x,${a}.x*${b}.yzw+${b}.x*${a}.yzw)`;
          range=a===b?`squareRange(${a})`:`productRange(${a},${b})`;
          break;
        case '/':
          value=`vec4f(${a}.x/${b}.x,(${a}.yzw-(${a}.x/${b}.x)*${b}.yzw)/${b}.x)`;
          range=`productRange(${a},reciprocalRange(${b}))`;
          break;
        case 'cos': case 'sin':
          value=`vec4f(${op}(${a}.x),${op==='sin'?'cos':'-sin'}(${a}.x)*${a}.yzw)`;
          range=`${op}((${a}.x+${a}.y)*0.5)+vec2f(-0.5,0.5)*(${a}.y-${a}.x)`;
          break;
        case 'exp':
          value=`exp(${a}.x)*vec4f(1,${a}.yzw)`; range=`exp(${a})`; break;
        case 'abs':
          value=`vec4f(abs(${a}.x),sign(${a}.x)*${a}.yzw)`; range=`sqrt(squareRange(${a}))`;break;
        case 'sqrt':
          value=`vec4f(sqrt(${a}.x),0.5*${a}.yzw/sqrt(${a}.x))`; range=`sqrt(max(${a},vec2f(0)))`; break;
        case 'log':
          value=`vec4f(log(${a}.x),${a}.yzw/${a}.x)`; range=`log(max(${a},vec2f(1e-35)))`; break;
        default: throw Error('Unsupported implicit surface operator');
      }
    }
    const name='r'+values.length;
    values.push(`let ${name}=${value};`);
    ranges.push(`let ${name}=${range};`);
    seen.set(key,name);
    return name;
  }
  const last=visit(tree);
  return `
fn fieldJet(p:vec3f)->vec4f {
  ${values.join('\n  ')}
  return ${last};
}
fn surfaceNormal(p:vec3f)->vec3f {return normalize(fieldJet(p).yzw);}
fn squareRange(a:vec2f)->vec2f {
  let s=a*a;
  return vec2f(select(min(s.x,s.y),0.0,a.x<=0 && a.y>=0),max(s.x,s.y));
}
fn productRange(a:vec2f,b:vec2f)->vec2f {
  let l=min(a.x*b,a.y*b); let h=max(a.x*b,a.y*b);
  return vec2f(min(l.x,l.y),max(h.x,h.y));
}
fn reciprocalRange(a:vec2f)->vec2f {
  return select(1.0/a.yx,vec2f(-1e30,1e30),a.x<=0 && a.y>=0);
}
fn enclosure(lo:vec3f,hi:vec3f)->vec2f {
  ${ranges.join('\n  ')}
  return ${last};
}`;
}

// Use all clock samples to frame the animation. These intersections never
// become geometry. The fragment program solves the continuous residual.
function clockExtents(grid,clock) {
  const fields=clock?.channels?.find(c=>c.name==='z')?.value;
  if(!grid || !fields)return;
  const {x,y,z}=grid;
  const stride=[y.length*z.length,z.length,1];
  const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
  const axes=[x,y,z];
  for(const field of fields){
    if(field.length!==x.length*stride[0])return;
    for(let i=0;i<field.length;i++)for(let axis=0;axis<3;axis++){
      const index=Math.floor(i/stride[axis])%axes[axis].length;
      if(index+1===axes[axis].length)continue;
      const a=field[i],b=field[i+stride[axis]];
      if(a*b>0 || a===b)continue;
      const u=a/(a-b);
      for(let j=0;j<3;j++){
        const k=Math.floor(i/stride[j])%axes[j].length;
        const p=j===axis ? (1-u)*axes[j][k]+u*axes[j][k+1] : axes[j][k];
        low[j]=Math.min(low[j],p);
        high[j]=Math.max(high[j],p);
      }
    }
  }
  if(low.every(Number.isFinite))return {low,high};
}


function implicitSurface(mesh) {
  const spec=mesh.plot_equation;
  const source=spec ? residualSource(spec)+' = 0' : mesh.symbolicPlot;
  const program=relationExpression(source,true);
  if(!program)throw Error('Implicit surface requires a supported scalar expression');
  // Older packets carry no expression. Validate their scalar interpretation
  // against the regular volume before using the live shader.
  const time=mesh._layer_time;
  if(!spec && time){
    const fields=time.channels.find(c=>c.name==='z')?.value;
    if(!fields || fields.length!==time.coordinates.length)return;
    const side=Math.round(Math.cbrt(fields[0].length));
    if(side<2 || side**3!==fields[0].length)return;
    const axis=i=>i*8/(side-1)-4;
    for(let k=0;k<fields.length;k++)for(let i=0;i<fields[k].length;i++){
      const expected=program.evaluate(axis(Math.floor(i/side/side)),axis(Math.floor(i/side)%side),time.coordinates[k],axis(i%side));
      if(!(Math.abs(fields[k][i]-expected)<1e-5*(1+Math.abs(expected))))return;
    }
  }
  const limit=(which,missing)=>['x','y','z'].map(axis=>spec?.bounds[axis]?.[which]?.[0]??missing);
  return {equation:rayProgram(program.residual),extents:clockExtents(spec?.grid,time),value:time?.coordinates[0]??0,
    evaluate:program.evaluate,low:limit('lower',-1e30),high:limit('upper',1e30),
    face:mesh.face_color,edge:mesh.edge_color};
}

export function symbolicSurface(mesh,arena) {
  const expression=mesh?.symbolicPlot;
  if (!mesh?.mode3d || mesh.topology!=='triangle-list') return;
  if (mesh.relation_membership && (mesh.plot_equation || expression)) return implicitSurface(mesh);
  if (!expression || !mesh.vertices?.length) return;
  const explicit=expression.match(/^z\s*:\s*([^,]+)/);
  const graph=explicit ? [null,'x','y',explicit[1]] : expression.match(/^p\s*:\s*\[\s*(\w+)\s*,\s*(\w+)\s*,\s*([^\]]+)\]/);
  if (graph && mesh.plot_surface_edges && !mesh._layer_time) {
    const [,u,v,z]=graph;
    if(u===v || /\bt\b/.test(z))return;
    const compile=source=>relationExpression(source.replace(/\b\w+\b/g,n=>n===u?'x':n===v?'y':n)+' = 0');
    const fn=compile(z);
    const colorSource=expression.match(/,\s*c\s*:\s*([^,]+)/)?.[1];
    const color=colorSource && compile(colorSource);
    const palette=mesh.scalar_color;
    if(colorSource && (!color || !palette || palette.scale!=='linear' || palette.mode!=='clamp'))return;
    if(!fn)return;
    const data=new Float32Array(arena.buffer,arena.byteOffset+mesh.vertices.byte_offset,mesh.vertices.length);
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(let i=0;i<data.length;i+=10){
      const x=data[i],y=data[i+1],h=fn.evaluate(x,y,0);
      if(!Number.isFinite(h)||Math.abs(h-data[i+2])>2e-5*(1+Math.abs(h)))return;
      if(color && !(Math.abs(color.evaluate(x,y,0)-palette.samples[i/10])<1e-5))return;
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    if(!(x1>x0 && y1>y0))return;
    const surface={face:mesh.face_color,edge:mesh.edge_color,domain:[x0,y0,x1,y1],height:fn.heightShader(),edges:mesh.plot_surface_edges};
    if(color){
      let low=Infinity,high=-Infinity;
      for(const sample of palette.samples){low=Math.min(low,sample);high=Math.max(high,sample)}
      if(palette.limits)[low,high]=palette.limits;
      const stops=palette.stops;
      if(!(high>low) || stops.length<2 || stops.length>64 ||
         !stops.every((stop,i)=>stop.length===5 && stop.every(Number.isFinite) && (!i||stop[0]>stops[i-1][0])))return;
      const number=x=>x.toExponential(10);
      const rgba=stop=>`vec4f(${stop.slice(1).map(number).join(',')})`;
      const pieces=stops.slice(1).map((b,i)=>{
        const a=stops[i];
        return `if(c<=${number(b[0])}){return mix(${rgba(a)},${rgba(b)},(c-${number(a[0])})/${number(b[0]-a[0])});}`;
      });
      surface.color=`${color.heightShader().replace('heightJet','colorJet')}
fn surfaceColor(p:vec2f)->vec4f {
  let c=clamp((colorJet(p).x-(${number(low)}))/${number(high-low)},0.0,1.0);
  ${pieces.join('\n  ')}
  return ${rgba(stops.at(-1))};
}`;
    }
    return surface;
  }
}
