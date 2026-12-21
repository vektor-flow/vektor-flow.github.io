// Projected quads use the same material coordinates for the eye and
// the reflected camera. Trace light at the fragment, without a shadow map.
const vertex=`#version 300 es
uniform vec2 viewport;
uniform vec3 origin, across, up;
uniform vec3 corner, du, dv;
uniform highp int mode;
out vec2 uv;
out vec3 world;
void main(){
  uv=vec2(gl_VertexID&1,gl_VertexID>>1);
  // Continue the lawn through the far field with the same world texel size.
  if(mode==9)uv=(uv-.5)*257.+.5;
  world=corner+du*uv.x+dv*uv.y;
  vec3 p=origin+across*uv.x+up*uv.y;
  gl_Position=vec4((2.*p.xy/viewport-p.z)*vec2(1,-1),0,p.z);
}`;
const fragment=`#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
in vec3 world;
out vec4 color;
uniform sampler2D material;
uniform vec4 floorBounds;
uniform vec4 base[64], shape[64], optics[64], light;
uniform int count, mirrors[32], mirrorCount, self, mode;
uniform float opacity, back;
uniform vec2 viewport;
uniform vec2 size;
uniform vec3 clipX, clipY, clipW, clipSide;
uniform bool reflected;
float side(vec2 p,vec2 u){return dot(p,vec2(u.y,-u.x));}
float pane(vec2 p,vec2 wh,float pen){
  vec2 edge=min(p,wh-p)-.055,bar=abs(p-wh*.5)-.026;
  float d=min(min(edge.x,edge.y),min(bar.x,bar.y));
  return smoothstep(-.5*pen,.5*pen,d);
}
// Schlick term with the layer's normal-incidence reflectance.
float grazing(float cosine){
  float x=clamp(1.-cosine,0.,1.);
  return x*x*x*x*x;
}
// Point light, including its virtual image. The receiver cosine uses the
// last leg direction and distance uses the entire unfolded path.
float incident(vec3 r){
  float d2=max(dot(r,r),1.e-8);
  float normal=self<0?r.z:side(r.xy,shape[self].xy);
  return abs(normal)*inversesqrt(d2)/d2;
}
float visibility(vec3 a,vec3 b,int skip,int skip2,float pixel){
  vec3 ray=b-a;
  float len=length(ray),vis=1.;
  for(int i=0;i<count;i++){
    if(i==skip||i==skip2)continue;
    vec2 u=shape[i].xy;
    float det=side(ray.xy,u);
    if(abs(det)<1.e-7)continue;
    vec3 d=base[i].xyz-a;
    float t=side(d.xy,u)/det;
    if(t<=.00001||t>=.99999)continue;
    vec3 hit=t*ray-d;
    vec2 p=vec2(dot(hit.xy,u),hit.z),wh=shape[i].zw;
    if(p.x<0.||p.x>wh.x||p.y>wh.y)continue;
    if(p.y<0.&&base[i].z>0.)continue;
    float pen=max(max(.002,pixel*(1.-t)),.09*sqrt(len*t*(1.-t)));
    if(optics[i].y>0.){
      vis*=optics[i].y*(1.-grazing(abs(det)/len))*pane(p,wh,pen);
    }else{
      int edges=int(base[i].w);
      // A shared corner only fades on the silhouette. At an interior
      // crossing both adjacent faces must cast the same solid shadow.
      if((edges&16)!=0){
        float along=dot(b.xy-base[i].xy,u);
        if(det*along<=0.)edges|=1;
        if(det*(along-wh.x)>=0.)edges|=2;
      }
      float e=min(min((edges&1)!=0?1.:p.x,(edges&2)!=0?1.:wh.x-p.x),
                  min((edges&4)!=0||base[i].z==0.?1.:p.y,(edges&8)!=0?1.:wh.y-p.y));
      vis=min(vis,1.-smoothstep(0.,pen,e));
    }
    if(vis==0.)break;
  }
  return vis;
}
float irradiance(vec3 p,float pixel){
  vec3 ray=light.xyz-p;
  float total=visibility(p,light.xyz,self,-1,pixel)*incident(ray);
  for(int k=0;k<mirrorCount;k++){
    int i=mirrors[k];
    if(i==self)continue;
    vec2 u=shape[i].xy,wh=shape[i].zw;
    float a=side(p.xy-base[i].xy,u),b=side(light.xy-base[i].xy,u);
    float rail=optics[i].z;
    if(a*b<=0.||(rail>0.&&b<=0.))continue;
    vec3 r=ray-vec3(2.*b*vec2(u.y,-u.x),0.);
    if(self>=0&&side(r.xy,shape[self].xy)*side(ray.xy,shape[self].xy)<0.)continue;
    float t=a/(a+b);
    vec3 h=p+t*r,d=h-base[i].xyz;
    vec2 hit=vec2(dot(d.xy,u),d.z),edge=min(hit,wh-hit)-rail;
    if(min(edge.x,edge.y)<=0.)continue;
    float pen=max(max(.002,pixel*(1.-t)),.09*sqrt(length(r)*t*(1.-t)));
    float cover=optics[i].y>0.?pane(hit,wh,pen):
      smoothstep(0.,pen,rail==0.&&base[i].z==0.?min(edge.x,wh.y-hit.y):min(edge.x,edge.y));
    float path=visibility(p,h,self,i,pixel);
    if(path>0.){
      float R=mix(optics[i].x,1.,grazing(abs(a+b)/length(r)));
      total+=R*cover*path*visibility(h,light.xyz,i,-1,pixel)*incident(r);
    }
  }
  return 3.*light.w*total; // exposure in scene units
}
void main(){
  vec3 screen=vec3(gl_FragCoord.xy,1);
  float pixel=min(.04,max(length(dFdx(world)),length(dFdy(world))));
  if(reflected){
    vec2 q=vec2(dot(clipX,screen),dot(clipY,screen))/dot(clipW,screen);
    if(min(q.x,q.y)<0.||max(q.x,q.y)>1.||dot(clipSide,vec3(world.xy,1))<0.)discard;
  }
  vec3 sky=mix(vec3(215,228,234),vec3(112,150,181),gl_FragCoord.y/viewport.y)/255.;
  if(mode==8)color=vec4(sky,1.);
  else if(mode==3||mode==5||mode==6||mode==7)color=texture(material,uv);
  else if(mode==1||mode==2){
    bool glass=optics[self].y>0.;
    vec2 d=min(uv,1.-uv)*size;
    if(mode==1)color=vec4(sky,glass?1.-optics[self].y:1.);
    else{
      vec2 bars=abs(uv-.5)*size;
      vec2 aa=max(.5*fwidth(uv*size),vec2(.0001));
      vec2 rail=vec2(max(.055,optics[self].z));
      vec2 frame=1.-smoothstep(rail-aa,rail+aa,d);
      if(glass)frame=max(frame,1.-smoothstep(vec2(.026)-aa,vec2(.026)+aa,bars));
      color=glass?vec4(.957,.949,.914,1):texture(material,uv);
      color.a=max(frame.x,frame.y);
    }
  }else{
    vec3 rgb=texture(material,uv).rgb;
    bool underFloor=world.z<0.&&all(lessThan(abs(world.xy-floorBounds.xy),floorBounds.zw));
    float range=mode==9?length(uv-.5):0.;
    float e=underFloor||back>0.||range>.75?0.:irradiance(world,pixel);
    float shade=max(0.,188.-305.*e),glow=min(118.,104.*e);
    rgb=rgb*(1.-(shade+glow)/255.)+(vec3(12,18,27)*shade+vec3(254,160,45)*glow)/65025.;
    if(back>0.)rgb=mix(texture(material,uv).rgb,back<.5?vec3(.102,.086,.086):vec3(.071,.09,.122),back);
    if(mode==9)rgb=mix(rgb,sky,smoothstep(.75,8.,range));
    color=vec4(rgb,1);
  }
  color.a*=opacity;
}`;

export function gpuSurfaces(){
  const canvas=document.createElement('canvas');
  const gl=canvas.getContext('webgl2',{alpha:false,failIfMajorPerformanceCaveat:true});
  if(!gl)return;
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  if(ext&&/llvmpipe|swiftshader|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))){
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return;
  }
  const program=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);gl.compileShader(shader);gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const u={};
  for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
    const name=gl.getActiveUniform(program,i).name.replace('[0]','');
    u[name]=gl.getUniformLocation(program,name);
  }
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);

  const textures=new Map();
  function begin(w,h,walls,light,power,floor,dirty){
    gl.uniform4f(u.floorBounds,floor.center[0],floor.center[1],floor.w/2,floor.h/2);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    gl.viewport(0,0,w,h);
    gl.uniform2f(u.viewport,w,h);
    gl.uniform1i(u.reflected,0);gl.uniform1f(u.opacity,1);
    quad([0,0,1],[w,0,0],[0,h,0],8);
    if(!dirty)return;
    gl.uniform4f(u.light,...light,power);
    const base=[],shape=[],optics=[],mirrors=[];
    for(const f of walls){
      for(let i=0;i<3;i++)base.push(f.center[i]-.5*(f.u[i]*f.w+f.v[i]*f.h));
      base.push(f.joins);shape.push(f.u[0],f.u[1],f.w,f.h);
      optics.push(f.m.reflectivity||0,f.m.transparency||0,f.rail||0,0);
      if(f.m.reflectivity>0)mirrors.push(f.index);
    }
    gl.uniform1i(u.count,walls.length);gl.uniform4fv(u.base,base);
    gl.uniform4fv(u.shape,shape);gl.uniform4fv(u.optics,optics);
    gl.uniform1i(u.mirrorCount,mirrors.length);gl.uniform1iv(u.mirrors,mirrors);
  }
  function quad(a,i,j,mode){
    gl.uniform3fv(u.origin,a);gl.uniform3fv(u.across,i);gl.uniform3fv(u.up,j);
    gl.uniform1i(u.mode,mode);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  function surface(f,origin,basis,back,frame=false,trim=0){
    gl.uniform3fv(u.corner,origin);
    gl.uniform3fv(u.du,f.u.map(x=>x*f.w));gl.uniform3fv(u.dv,f.v.map(x=>x*f.h));
    gl.uniform1i(u.self,f.index);gl.uniform2f(u.size,f.w,f.h);gl.uniform1f(u.back,f.cap ? .24 : back ? .64 : 0);
    const lawn=f.m.texture?.kind==='grass';
    if(f.base||f.wood){
      if(!textures.has(f)){
        const tex=gl.createTexture();textures.set(f,tex);gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,f.base||f.wood);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,lawn?gl.REPEAT:gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,lawn?gl.REPEAT:gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
      }else gl.bindTexture(gl.TEXTURE_2D,textures.get(f));
    }
    quad(basis.origin,basis.i,basis.j,trim||(frame?2:lawn?9:f.base?0:1));
  }
  function reflect(f,basis,sign,pane,opacity=1){
    gl.uniform1i(u.reflected,f?1:0);gl.uniform1f(u.opacity,opacity);
    if(!f){gl.disable(gl.SCISSOR_TEST);return}
    const x0=Math.floor(pane[0]),y0=Math.floor(pane[1]);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0,canvas.height-Math.ceil(pane[3]),Math.ceil(pane[2])-x0,Math.ceil(pane[3])-y0);
    const axis=(uniform,[x,y,z])=>gl.uniform3f(uniform,x,-y,y*canvas.height+z);
    axis(u.clipX,basis.inverse[0]);axis(u.clipY,basis.inverse[1]);axis(u.clipW,basis.inverse[2]);
    const [x,y]=f.normal;
    gl.uniform3f(u.clipSide,sign*x,sign*y,-sign*(x*f.center[0]+y*f.center[1]));
  }
  const bulb=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,bulb);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  function globe(light,x,y,w,h,data){
    gl.bindTexture(gl.TEXTURE_2D,bulb);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(data.buffer,data.byteOffset,data.length));
    gl.uniform3fv(u.corner,light);gl.uniform3f(u.du,0,0,0);gl.uniform3f(u.dv,0,0,0);
    quad([x,y,1],[w,0,0],[0,h,0],3);
  }
  return {canvas,begin,globe,surface,reflect,lost:()=>gl.isContextLost(),
    stop(){gl.deleteTexture(bulb);for(const t of textures.values())gl.deleteTexture(t);gl.deleteProgram(program)}};
}
