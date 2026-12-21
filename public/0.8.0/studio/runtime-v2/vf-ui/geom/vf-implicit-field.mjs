import {relationExpression,residualSource} from './vf-relation-expression.mjs?sha256=037c834c4beca7b8fd22d0d762b986698bb22abaeae18b462aa7757482879cfc';

// Reconstruct the compiler's regular residual grid, not its contour segments.
// Five neighboring samples reproduce quartics, including a lemniscate's crossing.
const fragment = `#version 300 es
precision highp float;
uniform highp sampler2D field;
uniform vec4 grid;
uniform vec4 ink;
uniform float width;
uniform bool filled;
out vec4 pixel;
void main(){
  vec2 p = grid.xy + gl_FragCoord.xy * grid.zw;
  ivec2 last = textureSize(field,0) - 1;
  ivec2 base = clamp(ivec2(floor(p + 0.5)) - 2, ivec2(0), last - 4);
  vec2 v = p - vec2(base + 2);
  vec2 v2 = v*v;
  vec2 w[5];
  w[0] = (v2-1.0)*v*(v-2.0)/24.0;
  w[1] = (4.0-v2)*v*(v-1.0)/6.0;
  w[2] = (v2-1.0)*(v2-4.0)/4.0;
  w[3] = (4.0-v2)*v*(v+1.0)/6.0;
  w[4] = (v2-1.0)*v*(v+2.0)/24.0;
  float f = 0.0;
  for(int j=0;j<5;j++){
    float row = 0.0;
    for(int i=0;i<5;i++) row += w[i].x*texelFetch(field,base+ivec2(i,j),0).r;
    f += w[j].y*row;
  }
  float d = f / max(length(vec2(dFdx(f),dFdy(f))),1e-20);
  float coverage = clamp(0.5 + width*0.5 - abs(d),0.0,1.0);
  if(filled && d<0.0) coverage = max(coverage,0.2);
  if(any(lessThan(p,vec2(0))) || any(greaterThan(p,vec2(last)))) coverage=0.0;
  float alpha = ink.a*coverage;
  pixel = vec4(ink.rgb*alpha,alpha);
}`;

const analyticFragment = expression => `#version 300 es
precision highp float;
uniform vec4 grid;
uniform vec4 ink;
uniform float width;
uniform bool filled;
uniform vec4 face;
uniform vec4 vertex;
uniform vec4 limits;
uniform vec4 closed;
out vec4 pixel;
${expression}

// Integral of a half-plane over the square pixel, projected on its normal.
float area(float d, vec2 normal){
  vec2 n=abs(normal);
  float a=max(n.x,n.y), b=min(n.x,n.y);
  float t=clamp(0.5*(a+b)+d,0.0,a+b);
  if (b<0.0001) return clamp(0.5+d,0.0,1.0);
  if (t<b) return t*t/(2.0*a*b);
  if (t<a) return (t-0.5*b)/a;
  float s=a+b-t;
  return 1.0-s*s/(2.0*a*b);
}
void main(){
  vec2 stepSize=grid.zw;
  vec2 p=(gl_FragCoord.xy-grid.xy)*stepSize;
  float f=residual(p);
  vec2 g=vec2(dFdx(f),dFdy(f));
  float halfWidth=0.5*width;
  float coverage=0.0;
  float interior=filled && f<0.0 ? 1.0 : 0.0;
  float distanceToCurve=f/max(length(g),1e-30);
  // Only fragments near the contour need subpixel normals and curvature.
  if (abs(f)<=(halfWidth+3.0)*length(g)) {
    vec2 dx=vec2(stepSize.x,0.0), dy=vec2(0.0,stepSize.y);
    float l=residual(p-dx), r=residual(p+dx);
    float b=residual(p-dy), t=residual(p+dy);
    g=0.5*vec2(r-l,t-b);
    float slope=length(g);
    vec2 normal=slope>0.0 ? g/slope : vec2(1.0,0.0);
    float d=f/max(slope,1e-30);
    vec2 h=vec2(l+r,b+t)-2.0*f;
    if (length(h)>0.05*slope) {
      // At a crossing the usual f / |grad f| overestimates stroke width.
      // Factor the local quadratic into its two lines and use the nearer one.
      float xy=0.25*(residual(p+dx+dy)+residual(p-dx-dy)
                     -residual(p+dx-dy)-residual(p-dx+dy));
      float scale=max(max(length(h),abs(xy)),1e-30);
      vec2 H=h/scale, G=g/scale;
      float m=xy/scale, F=f/scale, det=H.x*H.y-m*m;
      float saddle=F*det-0.5*(dot(H.yx,G*G)-2.0*m*G.x*G.y);
      if (det<0.0 && abs(saddle)<0.05*abs(det)) {
        float sum=dot(G,G)-F*(H.x+H.y);
        float product=F*length(vec2(H.x-H.y,2.0*m));
        float nearSlope=sqrt(max(0.0,0.5*(sum+sqrt(max(0.0,sum*sum-product*product)))));
        d=F/max(nearSlope,1e-30);
      }
    }
    float inside=area(-halfWidth-d,normal);
    coverage=area(halfWidth-d,normal)-inside;
    interior=filled ? inside : 0.0;
    distanceToCurve=d;
  }
  vec4 gap=vec4(gl_FragCoord.xy-limits.xy,limits.zw-gl_FragCoord.xy);
  vec2 nearest=min(gap.xy,gap.zw);
  float inset=min(nearest.x,nearest.y);
  float mask=clamp(inset+0.5,0.0,1.0);
  vec4 rim=closed*clamp(vec4(halfWidth+0.5)-abs(gap),0.0,1.0);
  float edge=max(max(rim.x,rim.y),max(rim.z,rim.w));
  coverage=max(coverage*mask,filled && f<=0.0 ? edge : 0.0);
  vec4 paint=face*(interior*mask);
  paint.rgb*=face.a;
  float a=coverage*ink.a;
  pixel=vec4(ink.rgb*a,a)+paint*(1.0-a);
  // A finite domain meets the contour at endpoints. Intersections of
  // two domain boundaries are also vertices when inside a filled region.
  float radius=3.5*width;
  if(vertex.a>0.0 && abs(inset)<radius+1.0 && abs(distanceToCurve)<radius+2.0){
    // Project the pixel onto the domain line and solve along its tangent.
    // Using two signed distances as coordinates stretches oblique crossings.
    int axis=nearest.x<=nearest.y ? 0 : 1;
    int side=gap[axis]<gap[axis+2] ? axis : axis+2;
    vec2 shift=vec2(0);
    shift[axis]=limits[side]-gl_FragCoord[axis];
    vec2 along=axis==0 ? vec2(0,1) : vec2(1,0);
    vec2 tangent=along*stepSize;
    for(int j=0;j<7;j++){
      vec2 q=p+shift*stepSize;
      float df=residual(q+0.5*tangent)-residual(q-0.5*tangent);
      if(abs(df)<1e-25)break;
      shift-=along*(residual(q)/df);
      if(length(shift)>radius+2.0)break;
    }
    vec2 hit=p+shift*stepSize;
    float slope=abs(residual(hit+0.5*tangent)-residual(hit-0.5*tangent));
    if(abs(residual(hit))<0.25*max(slope,1e-24)){
      float r=length(shift);
      float point=vertex.a*clamp(radius+0.5-r,0.0,1.0);
      if(closed[side]==0.0)point*=clamp(r-radius+1.8,0.0,1.0);
      pixel=vec4(vertex.rgb*point,point)+pixel*(1.0-point);
    }
  }
  if(filled && f<=0.0 && length(nearest)<radius+0.5){
    float point=vertex.a*clamp(radius+0.5-length(nearest),0.0,1.0);
    pixel=vec4(vertex.rgb*point,point)+pixel*(1.0-point);
  }
}`;

let glContext;
function makeRenderer(glsl) {
  const gl = glContext ??= new OffscreenCanvas(1,1).getContext('webgl2',{antialias:false,depth:false});
  if (!gl) return null;
  const canvas=gl.canvas;
  const program = gl.createProgram();
  function attach(type,source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER,`#version 300 es
  void main(){
    gl_Position=vec4(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0,0.0,1.0);
  }`);
  attach(gl.FRAGMENT_SHADER,glsl ? analyticFragment(glsl) : fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    const message=gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    if (!glsl) throw Error(message);
    console.warn('Using sampled contour after shader link failure',message);
    return null;
  }
  const texture=glsl?null:gl.createTexture();
  if (texture) gl.bindTexture(gl.TEXTURE_2D,texture);
  if (texture) for (const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D,key,gl.NEAREST);
  const uniform = name => gl.getUniformLocation(program,name);
  const coefficients=uniform('c[0]');
  const grid=uniform('grid'), ink=uniform('ink'), width=uniform('width'), filled=uniform('filled');
  const face=uniform('face'), vertex=uniform('vertex'), limits=uniform('limits'), closed=uniform('closed');
  return (ctx,view,color,stroke,fill,side,data,domain,w,h,mesh)=>{

    const W=ctx.canvas.width,H=ctx.canvas.height;
    if (canvas.width!==W || canvas.height!==H) {canvas.width=W;canvas.height=H;}
    gl.viewport(0,0,W,H);
    gl.useProgram(program);
    if (glsl) {
      const {vx0,vx1,vy0,vy1}=view;
      gl.uniform4f(grid,W/2,H/2,(vx1-vx0)/W,(vy1-vy0)/H);
      gl.uniform1fv(coefficients,data);
      const bounds=mesh.plot_equation?.bounds;
      const ends=[bounds?.x?.lower,bounds?.y?.lower,bounds?.x?.upper,bounds?.y?.upper];
      const pixels=ends.map((bound,i)=>{
        if(!bound)return i<2 ? -1e20 : 1e20;
        return i%2 ? (bound[0]-vy0)*H/(vy1-vy0) : (bound[0]-vx0)*W/(vx1-vx0);
      });
      gl.uniform4fv(limits,pixels);
      gl.uniform4fv(closed,ends.map(b=>Number(b?.[1]??false)));
      gl.uniform4fv(face,mesh.face_color??[color[0],color[1],color[2],0.2*color[3]]);
      gl.uniform4fv(vertex,mesh.vertex_color??[0,0,0,0]);
    } else {
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,side,side,0,gl.RED,gl.FLOAT,data);
      const [x0,y0,x1,y1]=domain;
      const dx=(side-1)/(x1-x0), dy=(side-1)/(y1-y0);
      gl.uniform4f(grid,(view.vx0-x0)*dx,(view.vy0-y0)*dy,(view.vx1-view.vx0)*dx/W,(view.vy1-view.vy0)*dy/H);
    }
    gl.uniform4fv(ink,color);
    gl.uniform1f(width,stroke*W/w);
    gl.uniform1i(filled,fill);
    gl.drawArrays(gl.TRIANGLES,0,3);
    ctx.drawImage(canvas,0,0,w,h);
  };
}

// The compiler packet remains authoritative. Check the scalar interpretation
// against the native samples before replacing grid reconstruction.
export function verifiedExpression(mesh) {
  const {expression,domain,side,samples}=mesh.relation_field;
  const fn=relationExpression(expression);
  if (!fn || fn.membership!==mesh.relation_membership) return null;
  const times=mesh._layer_time?.coordinates ?? [0];
  if (times.length!==samples.length) return null;
  for (let k=0;k<samples.length;k++) {
    for(let i=0;i<side;i++) for(let j=0;j<side;j++){
      const x=domain[0]+(domain[2]-domain[0])*i/(side-1);
      const y=domain[1]+(domain[3]-domain[1])*j/(side-1);
      const expected=samples[k][i*side+j];
      const f=fn.evaluate(x,y,times[k]);
      if (!Number.isFinite(expected) || !Number.isFinite(f) || Math.abs(f-expected)>1e-8*(1+Math.abs(expected))) return null;
    }
  }
  return fn;
}

// Different numeric coefficients can share a program. Bound the cache while
// editing and leave programs still in use by mounted plots alive.
const programs=new Map();
function rendererFor(glsl) {
  if (programs.has(glsl)) return programs.get(glsl);
  const draw=makeRenderer(glsl);
  if (draw) {
    if (programs.size>=8) programs.delete(programs.keys().next().value);
    programs.set(glsl,draw);
  }
  return draw;
}
export function implicitField(mesh) {
  const field=mesh.relation_field;
  const spec=mesh.plot_equation;
  if ((!field && !spec) || typeof OffscreenCanvas==='undefined') return null;
  const {side,domain,samples}=field??{};
  if (!spec && !(side>=5 && samples.length && samples.every(s=>s.length===side*side))) return null;
  const expression=spec ? relationExpression(residualSource(spec)+' = 0',true) : verifiedExpression(mesh);
  const direct=expression && rendererFor(expression.glsl);
  if (direct) {
    const times=mesh._layer_time?.coordinates ?? [0];
    const filled=mesh.relation_membership!=='equality';
    return (ctx,view,color,stroke,w,h,phase=0)=>{
      phase=Math.min(times.length-1,Math.max(0,phase));
      const i=Math.floor(phase), a=phase-i;
      const time=times[i]+a*((times[i+1]??times[i])-times[i]);
      const center=expression.center((view.vx0+view.vx1)/2,(view.vy0+view.vy1)/2,time);
      direct(ctx,view,mesh.edge_color??color,Math.min(stroke,1),filled,side,center,domain,w,h,mesh);
    };
  }
  if(spec)throw Error('Implicit plot cannot be evaluated in the fragment shader');
  const render=rendererFor(null);
  if (!render) return null;
  const values = new Float32Array(side*side);
  let previous;
  return (ctx,view,color,stroke,w,h,time)=>{
    const phase=Math.min(samples.length-1,Math.max(0,time));
    if (phase!==previous) {
      // Four-point interpolation in compiler time. Transpose x-major storage for GL.
      const k=Math.max(0,Math.min(samples.length-4,Math.floor(phase)-1));
      const t=phase-k;
      const a=-(t-1)*(t-2)*(t-3)/6, b=t*(t-2)*(t-3)/2;
      const c=-t*(t-1)*(t-3)/2, d=t*(t-1)*(t-2)/6;
      for(let x=0;x<side;x++) for(let y=0;y<side;y++) {
        const i=x*side+y;
        values[y*side+x]=samples.length===1 ? samples[0][i] :
          a*samples[k][i]+b*samples[k+1][i]+c*samples[k+2][i]+d*samples[k+3][i];
      }
      previous=phase;
    }
    render(ctx,view,color,stroke,mesh.relation_membership!=='equality',side,values,domain,w,h);
  };
}
