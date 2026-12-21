import {fluid} from './fluid.mjs';
import {regions,features} from './topology.mjs';
import {count,spread} from './transport.mjs';

// Each path is one GPU point with a fixed pair of endpoints. Accumulate
// occupancy, then extract the visible ink. No input image is composited.
export function renderer(canvas,native){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false});
  if(!gl)throw Error('This study requires WebGL 2.');
  function program(vertex,fragment,advect=false){
    const p=gl.createProgram();
    for(const [type,body] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,'#version 300 es\nprecision highp float;\n'+body);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p,shader);gl.deleteShader(shader);
    }
    if(advect)gl.transformFeedbackVaryings(p,['nextMotion'],gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const particles=program(`
    layout(location=0) in vec4 route;
    layout(location=1) in vec2 bend;
    layout(location=2) in vec2 departure;
    layout(location=3) in vec2 arrival;
    layout(location=4) in vec2 activation;
    layout(location=5) in vec4 material;
    layout(location=7) in vec3 travel;
    layout(location=6) in vec4 motion;
    out vec4 nextMotion;
    uniform vec2 flowTime;
    uniform float destination;
    uniform highp sampler2D wind;
    uniform vec2 area;
    uniform float thermal,gas,cold;
    uniform vec2 projection;
    uniform float t,diameter,drive,shaped;
    uniform vec2 sourceRange;
    out float origin,diffusion,mass;
    out vec2 offset;
    void main(){
      mass=mix(material.x*area.x,material.y*area.y,t)/mix(area.x,area.y,t);
      // Each binary event gets a monotone clock with stationary physical
      // endpoints. One-to-one material shares the master clock exactly.
      float event=material.z>0.?material.z:.5;
      float u=t*(1.-event)/mix(event,1.-event,t);
      // Keep translation on the view clock. Ease deformation in the
      // co-moving frame so thin features settle before their final travel.
      float v=smoothstep(.04,.96,u);
      if(shaped>0.)u=mix(u,smoothstep(0.,1.,v),travel.z);
      float s=u*(1.-u);
      // A closing loop needs more of the neighbourhood velocity at
      // contact. Otherwise the lips can let go before the loop settles.
      float follow=drive*mix(1.,1.32,step(.99,travel.z));
      vec2 p=mix(route.xy,route.zw,u)+follow*s*mix((1.-u)*departure-u*arrival,bend,4.*s);
      p+=travel.xy*(t-u);
      nextMotion=vec4(0.);
      if(gas>0.){
        float dt=flowTime.x;
        vec2 x=flowTime.y>0.?(flowTime.y==1.?route.xy:route.zw):motion.xy;
        // Passive tracers use a midpoint integration of projected velocity.
        vec2 size=4.*vec2(textureSize(wind,0));
        vec2 velocity=4.*texture(wind,.5+x/size).xy;
        velocity=4.*texture(wind,.5+(x+.5*dt*velocity)/size).xy;
        // A later solid acts as a sink. Couple each parcel to its own
        // assigned destination with a damped attraction during capture.
        float pull=destination*(1.-gas);
        velocity=mix(velocity,4.*(route.zw-x),pull);
        x=clamp(x+dt*velocity,-.49*size,.49*size);
        nextMotion=vec4(x,velocity);
        p=mix(mix(route.xy,route.zw,destination),x,gas);
      }
      gl_Position=vec4(p*projection,0.,1.);

      float peak=activation.y;
      float time=t<peak?t/peak:(1.-t)/(1.-peak);
      float temperature=activation.x*smoothstep(0.,.78,time);
      if(gas>0.)temperature=smoothstep(0.,.78,gas);
      // Stress is a diagnostic. Melting a hot kernel would change the
      // very boundary on which the stress is measured.
      diffusion=gas==0.&&material.w<0.?cold:1.;
      offset=(t<.5?route.xy:route.zw)-p;
      if(shaped>0.)offset=vec2(material.w<0.?1.:0.,material.w< -1.?1.:0.);
      else if(t>=.03&&t<=.97)offset=vec2(material.w<0.?1.:0.,0.);
      gl_PointSize=diameter*diffusion;
      origin=mix((route.x-sourceRange.x)/sourceRange.y,temperature,thermal);
    }`,`
    in float origin,diffusion,mass;
    in vec2 offset;
    uniform float weight,falloff;
    out vec4 density;
    void main(){
      vec2 r=gl_PointCoord*2.-1.;
      float g=exp(-falloff*dot(r,r))*weight/(diffusion*diffusion);
      density=vec4(origin,1.,offset)*(g*mass);
    }`,true);
  const fullscreen=`
    void main(){
      vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(p*2.-1.,0.,1.);
    }`;
  const surface=program(fullscreen,`
    uniform highp sampler2D ink,stopMask,otherMask;
    uniform highp sampler3D trajectory;
    uniform float pitch,reserve;
    uniform vec4 child;
    uniform vec4 boxes[48];
    uniform int pairs;
    uniform float t,shaped,aperture;
    // Signed distance to the closest half-coverage edge within the
    // optical-size correction band. Distant regions saturate together.
    float distanceToInk(highp sampler2D image,vec2 p,vec2 size,float a){
      float d=4.;
      for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++){
        vec2 shift=vec2(x,y);
        float b=texture(image,(p+shift)/size).a;
        if(abs(b-a)>.001&&(a-.5)*(b-.5)<=0.)
          d=min(d,length(shift)*abs((a-.5)/(b-a)));
      }
      return a>.5?d:-d;
    }
    uniform float lockWeight,scale,relaxation,support;
    uniform float trace,thermal,gas,threshold,radius,cohesion,stretch;
    out vec4 color;
    void main(){
      vec2 size=vec2(textureSize(ink,0)),uv=gl_FragCoord.xy/size;
      vec4 raw=texelFetch(ink,ivec2(gl_FragCoord.xy),0);
      vec2 value=raw.rg;
      // One local diffusion/rethreshold step on the bounded material
      // phase. Limit compressed ink to one layer so the pressure on a
      // neck comes from its curvature rather than stacked particles.
      float free=1.-clamp(raw.b/max(raw.g,.00001),0.,1.);
      if(lockWeight>0.&&shaped==0.)free=1.;
      float tension=relaxation*free;
      if(tension>0.&&raw.g>.0001){
        vec2 sum=vec2(0.);
        for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
          vec2 off=vec2(i,j);
          vec2 v=texture(ink,uv+off*radius/size).rg;
          sum+=v*(exp(-.5*dot(off,off))/max(1.,v.y));
        }
        value=mix(value,sum/6.168924,tension);
      }
      float u=clamp(value.x/max(value.y,0.00001),0.,1.);
      vec3 flow=mix(vec3(.20,.92,.82),vec3(.39,.66,1.),smoothstep(.0,.52,u));
      flow=mix(flow,vec3(1.,.51,.73),smoothstep(.50,1.,u));
      vec3 heat=mix(vec3(.25,.51,1.),vec3(.18,.93,.87),smoothstep(.0,.24,u));
      heat=mix(heat,vec3(1.,.87,.32),smoothstep(.24,.50,u));
      heat=mix(heat,vec3(1.,.27,.14),smoothstep(.50,.73,u));
      heat=mix(heat,vec3(1.,.85,1.),smoothstep(.78,1.,u));
      vec3 paint=mix(mix(vec3(1.),flow,trace),heat,thermal);
      if(pitch>0.){
        // Reconstruct the zero crossing of one continuous field. Texel
        // centres correspond to the actual deposit sites in the worker.
        vec3 dims=vec3(textureSize(trajectory,0));
        vec2 xy=.5+((gl_FragCoord.xy-size*.5)/(scale*pitch)+.5)/dims.xy;
        float z=(t*(dims.z-1.)+.5)/dims.z;
        float d=(texture(trajectory,vec3(xy,z)).r-.5)*17.;
        float width=clamp(.65*fwidth(d),.1,2.);
        // Below one screen pixel per cell, a translating thin stem
        // can lose a full column at half coverage. Reserve up to half
        // a pixel on its edge as it settles into its native footprint.
        vec2 local=abs((gl_FragCoord.xy-size*.5)/scale-child.xy)-child.zw;
        float reach=1.-smoothstep(4.,12.,max(local.x,local.y));
        d+=reserve*reach/(pitch*scale);
        float coverage=smoothstep(-width,width,d);
        if(lockWeight>0.){
          float native=t<.5?texelFetch(stopMask,ivec2(gl_FragCoord.xy),0).a:
                             texelFetch(otherMask,ivec2(gl_FragCoord.xy),0).a;
          float settle=1.-smoothstep(0.,.008,min(t,1.-t));
          if(reserve>0.)coverage=mix(coverage,max(coverage,native),reach*smoothstep(0.,.45,settle));
          coverage=mix(coverage,native,settle);
        }
        color=vec4(paint,coverage);
        return;
      }
      float level=mix(.47,threshold*(1.-cohesion),free);
      // A stretched film has a lower peak than a solid stroke. Adapt
      // extraction locally while keeping the exterior dropoff steep.
      if(stretch>0.&&value.y>.009&&value.y<.55&&free>.5){
        float peak=raw.y;
        for(int i=0;i<8;i++){
          vec2 off=vec2(cos(.785398*float(i)),sin(.785398*float(i)));
          peak=max(peak,texture(ink,uv+off*radius*2./size).g);
        }
        level=mix(level,clamp(.54*peak,.07,level),stretch*min(1.,cohesion*5.));
      }
      // A narrow ridge with little ink on either side cannot support
      // itself. Test occupancy before extracting the solid surface.
      // Bypass intact matches, protected tips and the native end bands.
      if(support>0.&&free>.5&&value.y>.015){
        float bulk=min(1.,raw.y);
        for(int i=0;i<8;i++){
          vec2 off=vec2(cos(.785398*float(i)),sin(.785398*float(i)));
          bulk+=min(1.,texture(ink,uv+off*support/size).g);
        }
        level=max(level,.39*(1.-smoothstep(1.7,3.8,bulk)));
      }
      // A one-pixel reconstruction band, independent of activation.
      // A moving thin ridge can cross a pixel between two samples.
      // Its spatial derivative vanishes at the peak. Keep a finite
      // reconstruction band during large splits and mergers.
      float width=clamp(fwidth(value.y)*.65,max(.002,aperture*level),level*.8);
      float alpha=smoothstep(level-width,level+width,value.y);
      if(shaped>0.)alpha*=1.-clamp(raw.a/max(raw.g,.00001),0.,1.);
      if(lockWeight>0.){
        // Backtrace the native coverage through the same velocity field.
        // At the boundary the displacement is zero and coverage is exact.
        vec2 delta=raw.ba/max(raw.g,.00001);
        vec2 sampleAt=shaped>0.?uv:uv+scale*delta/size;
        float coverage=t<.5?texture(stopMask,sampleAt).a:texture(otherMask,sampleAt).a;
        if(t==0.)coverage=texelFetch(stopMask,ivec2(gl_FragCoord.xy),0).a;
        if(t==1.)coverage=texelFetch(otherMask,ivec2(gl_FragCoord.xy),0).a;
        // An empty texel has no inverse trajectory. Sampling the
        // stationary view there used to leave a clipped second imprint.
        if(t>0.&&t<1.&&shaped==0.)coverage*=smoothstep(.0,.04,raw.g);
        alpha=mix(alpha,coverage,lockWeight);
      }
      // Translate and scale intact pieces in their own coordinates.
      // Interpolate only the residual between optical font sizes.
      if(t>0.&&t<1.)for(int i=0;i<pairs;i++){
        vec4 a=boxes[i*3],b=boxes[i*3+1],pose=mix(a,b,t);
        pose.y+=4.*t*(1.-t)*boxes[i*3+2].x;
        vec2 local=(gl_FragCoord.xy-size*.5)/scale-pose.xy;
        if(any(greaterThan(abs(local),.5*pose.zw+vec2(2./scale))))continue;
        vec2 f=local/pose.zw;
        vec2 p=size*.5+scale*(a.xy+f*a.zw),q=size*.5+scale*(b.xy+f*b.zw);
        float left=texture(stopMask,p/size).a,right=texture(otherMask,q/size).a;
        float coverage=mix(left,right,t);
        if(abs(left-right)>.15){
          float da=distanceToInk(stopMask,p,size,left);
          float db=distanceToInk(otherMask,q,size,right);
          coverage=mix(coverage,smoothstep(-.65,.65,mix(da,db,t)),4.*t*(1.-t));
        }
        // Empty parts of a matched glyph's box have no authority
        // over another stroke crossing the same pixels.
        alpha=max(alpha,coverage);
      }
      float optical=1.-exp(-value.y*1.68);
      alpha=mix(alpha,optical,smoothstep(0.,.9,gas));
      color=vec4(paint,alpha);
    }`);
  // Grayscale reconstruction. A dark pixel can stay dark if it has
  // a path to clear space, or belongs to a resolved loop. A bright
  // pixel needs a path to a stroke. Propagate both on the same grid.
  const clean=program(fullscreen,`
    uniform highp sampler2D source;
    uniform vec2 stepSize;
    uniform int pass,reach;
    out vec4 result;
    void main(){
      vec2 uv=gl_FragCoord.xy*stepSize;
      float limit=1.5*float(reach)+1.;
      if(pass==0){
        // Reuse the two neighbourhood scans for a bounded Euclidean
        // distance transform. The spare channel carries distance to ink.
        float a=texture(source,uv).a,hi=a,lo=a,dx=limit;
        for(int i=-reach;i<=reach;i++){
          float b=texture(source,uv+vec2(float(i)*stepSize.x,0.)).a;
          if(b>0.)dx=min(dx,abs(float(i))+1.-b);
          hi=max(hi,b);
          if(abs(i)<=2)lo=min(lo,b);
        }
        result=vec4(a,hi,lo,dx/limit);
      }else if(pass==1){
        vec3 p=texture(source,uv).rgb;
        float across=p.b,along=p.r,d2=limit*limit;
        for(int i=-reach;i<=reach;i++){
          vec4 b=texture(source,uv+vec2(0.,float(i)*stepSize.y));
          float dx=b.a*limit;
          d2=min(d2,dx*dx+float(i*i));
          p.g=max(p.g,b.g);
          if(abs(i)<=2)along=min(along,b.r);
        }
        p.b=max(across,along);
        // Long, narrow channels between stems remain exterior.
        vec2 wall=vec2(p.r);
        for(int k=-24;k<=24;k++){
          wall.x=max(wall.x,texture(source,uv+vec2(float(k)*stepSize.x,0.)).r);
          wall.y=max(wall.y,texture(source,uv+vec2(0.,float(k)*stepSize.y)).r);
        }
        p.g=min(p.g,min(wall.x,wall.y));
        result=vec4(p,sqrt(d2)/limit);
      }else{
        vec4 p=texture(source,uv);
        if(p.g==p.r&&p.b==p.r){result=p;return;}
        // Propagate along open runs. Include every intervening pixel
        // so a long step can never skip over a thin edge.
        for(int axis=0;axis<2;axis++)for(int sign=-1;sign<=1;sign+=2){
          vec2 dir=stepSize*float(sign)*(axis==0?vec2(1,0):vec2(0,1));
          float wall=p.r,stem=p.r;
          for(int k=1;k<=5;k++){
            vec3 b=texture(source,uv+float(k)*dir).rgb;
            p.g=min(p.g,max(wall,b.g));
            p.b=max(p.b,min(stem,b.b));
            wall=max(wall,b.r);
            stem=min(stem,b.r);
          }
        }
        result=vec4(p.r,max(p.r,p.g),min(p.r,p.b),p.a);
      }
    }`);
  const present=program(fullscreen,`
    uniform highp sampler2D frame,filtered;
    uniform float strength,limit;
    out vec4 color;
    void main(){
      vec4 f=texelFetch(frame,ivec2(gl_FragCoord.xy),0);
      if(strength>0.){
        vec4 p=texelFetch(filtered,ivec2(gl_FragCoord.xy),0);
        float opened=min(f.a,2.*p.b);
        // The reconstruction determines which cavities may close.
        // Advance the boundary instead of fading the entire interior.
        float front=smoothstep(0.,1.3,(limit+1.3)*strength-limit*p.a);
        // A thin wall may be partly covered. Do not copy its opacity
        // into the solid material behind the advancing edge.
        float fill=mix(p.g,1.,smoothstep(.5,.8,p.g)*smoothstep(0.,.1,p.g-p.r));
        f.a=mix(f.a,opened,strength)+front*(fill-p.r)*smoothstep(.15,.5,p.g);
      }
      vec3 rgb=mix(vec3(10.,14.,20.),255.*f.rgb,f.a);
      color=vec4(floor(rgb+.5)/255.,1.);
    }`);
  const target=gl.createFramebuffer(),field=gl.createTexture(),buffer=gl.createBuffer();
  const loc=(p,name)=>gl.getUniformLocation(p,name);
  const source=loc(clean,'source'),pass=loc(clean,'pass'),stepSize=loc(clean,'stepSize');
  const filtered=loc(present,'filtered'),strength=loc(present,'strength');
  const reach=loc(clean,'reach'),limit=loc(present,'limit');
  const buffers=[gl.createFramebuffer(),gl.createFramebuffer()];
  const layers=[gl.createTexture(),gl.createTexture()];
  function reconstruct(radius){
    gl.useProgram(clean);
    gl.uniform2f(stepSize,1/w,1/h);
    gl.uniform1i(reach,radius);
    for(let i=0;i<14;i++){
      gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[i%2]);
      gl.uniform1i(source,i===0?3:8+(i+1)%2);
      gl.uniform1i(pass,i);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
  }
  const u=Object.fromEntries(['shaped','drive','destination','wind','flowTime','area','cold','thermal','gas','projection','t','diameter','weight','falloff','sourceRange'].map(k=>[k,loc(particles,k)]));
  const q=Object.fromEntries(['aperture','shaped','child','reserve','trajectory','pitch','support','stretch','t','pairs','boxes','otherMask','trace','cohesion','thermal','gas','threshold','lockWeight','scale','stopMask','relaxation','radius'].map(k=>[k,loc(surface,k)]));
  gl.bindTexture(gl.TEXTURE_2D,field);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
  const angles=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,angles);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,0,0);
  const tangents=[2,3,4].map(i=>{
    const tangent=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,tangent);
    gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,2,gl.FLOAT,false,0,0);
    return tangent;
  });
  const trajectory=gl.createTexture();
  gl.activeTexture(gl.TEXTURE7);
  gl.bindTexture(gl.TEXTURE_3D,trajectory);
  for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])
    gl.texParameteri(gl.TEXTURE_3D,param,gl.CLAMP_TO_EDGE);
  for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_3D,param,gl.LINEAR);
  gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,1,1,1,0,gl.RED,gl.UNSIGNED_BYTE,null);
  gl.activeTexture(gl.TEXTURE0);
  const travel=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,travel);
  gl.vertexAttribPointer(7,3,gl.FLOAT,false,0,0);
  const budget=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,budget);
  gl.vertexAttribPointer(5,4,gl.FLOAT,false,0,0);
  gl.blendFunc(gl.ONE,gl.ONE);
  gl.disable(gl.DITHER);
  const floating=!!gl.getExtension('EXT_color_buffer_float');
  const masks=new Map(),output=gl.createFramebuffer(),frame=gl.createTexture();
  let pixels;
  function allocate(w,h){
    for(const [i,layer] of layers.entries()){
      gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[i]);
      gl.activeTexture(gl.TEXTURE8+i);
      gl.bindTexture(gl.TEXTURE_2D,layer);
      for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D,param,gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,layer,0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,output);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D,frame);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,frame,0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    pixels=new Uint8Array(4*w*h);
  }
  function mask(index){
    if(masks.has(index))return masks.get(index);
    const image=native(index,w,h);
    if(!image)return null;
    const texture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.activeTexture(gl.TEXTURE0);
    const source=image.getContext('webgl2');
    source.readPixels(0,0,w,h,source.RGBA,source.UNSIGNED_BYTE,pixels);
    const {ink,holes}=regions(pixels,w,h);
    const record={texture,thickness:features(ink,holes).thickness};
    if(masks.size>=5){
      const key=masks.keys().next().value;
      gl.deleteTexture(masks.get(key).texture);masks.delete(key);
    }
    masks.set(index,record);
    return record;
  }
  let current,lo,hi,w=0,h=0;
  let previous=0,dt=0,flow,air,cloud=0;
  function deposit(gas,t){
    if(!gas){
      delete canvas.dataset.cloud;
      gl.uniform1i(u.wind,1);
      gl.disableVertexAttribArray(6);
      gl.drawArrays(gl.POINTS,0,count);
      previous=0;
      return;
    }
    const now=performance.now();
    flow??=[gl.createBuffer(),gl.createBuffer()];
    const init=!previous;
    if(init){
      canvas.dataset.cloud=String(++cloud);
      for(const field of flow){
        gl.bindBuffer(gl.ARRAY_BUFFER,field);
        gl.bufferData(gl.ARRAY_BUFFER,count*16,gl.DYNAMIC_COPY);
      }
      previous=now-16;
    }
    dt=Math.min(.04,(now-previous)/1000);previous=now;
    air.bind();
    gl.uniform1i(u.wind,4);
    gl.uniform1f(u.destination,current.mode==='Condense'||current.mode==='Smoke'&&t>=.5?1:0);
    gl.uniform2f(u.flowTime,dt,init?(t<.5?1:2):0);
    gl.bindBuffer(gl.ARRAY_BUFFER,flow[0]);
    gl.vertexAttribPointer(6,4,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(6);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,flow[1]);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS,0,count);
    gl.endTransformFeedback();
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,null);
    flow.reverse();
  }
  const sampler=loc(present,"frame");
  return function draw(plan,t,trace,thermal){
    if(plan.strand&&t>0&&t<1){
      const {time,steps}=plan.strand;
      let k=0;
      while(k<steps-1&&time[k+1]<t)k++;
      t=(k+(t-time[k])/(time[k+1]-time[k]))/steps;
    }
    const pixelRatio=Math.max(Math.min(devicePixelRatio,2),Math.min(3.5,1150/Math.max(1,canvas.clientWidth)));
    const width=Math.max(1,Math.round(canvas.clientWidth*pixelRatio));
    const height=Math.max(1,Math.round(canvas.clientHeight*pixelRatio));
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    if(w!==width||h!==height){
      for(const tex of masks.values())gl.deleteTexture(tex.texture);masks.clear();
      canvas.width=w=width;canvas.height=h=height;
      gl.viewport(0,0,w,h);allocate(w,h);
      gl.texImage2D(gl.TEXTURE_2D,0,floating?gl.RGBA16F:gl.RGBA8,w,h,0,gl.RGBA,
        floating?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,field,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Ink framebuffer incomplete');
    }
    if(current!==plan){
      if(plan.mode!=='Condense'||!['Evaporate','Condense'].includes(current?.mode))previous=0;
      current=plan;
      if(plan.strand){
        const {w,h,steps,data}=plan.strand;
        gl.activeTexture(gl.TEXTURE7);
        gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,w,h,steps+1,0,gl.RED,gl.UNSIGNED_BYTE,data);
        gl.activeTexture(gl.TEXTURE0);
      }
      if(plan.travel){
        gl.bindBuffer(gl.ARRAY_BUFFER,travel);gl.bufferData(gl.ARRAY_BUFFER,plan.travel,gl.STATIC_DRAW);
        gl.enableVertexAttribArray(7);
      }else{
        gl.disableVertexAttribArray(7);gl.vertexAttrib3f(7,0,0,0);
      }
      if(plan.material){
        gl.bindBuffer(gl.ARRAY_BUFFER,budget);gl.bufferData(gl.ARRAY_BUFFER,plan.material,gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(5);
      }else{
        gl.disableVertexAttribArray(5);gl.vertexAttrib4f(5,1,1,0,0);
      }
      for(const [i,field] of [plan.start,plan.end,plan.heat].entries()){
        gl.bindBuffer(gl.ARRAY_BUFFER,tangents[i]);gl.bufferData(gl.ARRAY_BUFFER,field,gl.DYNAMIC_DRAW);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,angles);gl.bufferData(gl.ARRAY_BUFFER,plan.bend,gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,plan.routes,gl.DYNAMIC_DRAW);
      lo=Infinity;hi=-Infinity;
      for(let i=0;i<plan.routes.length;i+=4){lo=Math.min(lo,plan.routes[i]);hi=Math.max(hi,plan.routes[i])}
    }
    const from=mask(plan.from),to=mask(plan.to);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,(from??to).texture);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D,(to??from).texture);
    gl.activeTexture(gl.TEXTURE0);
    const scale=Math.min(w/1150,h/450);
    const minWidth=Math.min(from.thickness,to.thickness,24*scale);
    const area=plan.areas[0]*(1-t)+plan.areas[1]*t;
    const spacing=Math.sqrt(area/count)*scale;

    const deformation=plan.travel?Math.min(1,Math.max(0,(t-.04)/.92)):t;
    const v=deformation*deformation*(3-2*deformation);
    const local=plan.travel?v*v*(3-2*v):t;
    const moving=plan.similarity?0:spread(plan,local);
    const phase=plan.mode==='Evaporate'?t:plan.mode==='Condense'?1-t:
      plan.gas?Math.min(1,Math.min(t,1-t)*5):0;
    const gas=phase*phase*(3-2*phase);
    const sigma=Math.max(.85,spacing*1.35,scale*(.86+gas*2.0+Math.sqrt(moving)*(plan.material?2.45:plan.ribbon?3.05:4.15)*(1-gas)));
    const diameter=Math.ceil(6.5*sigma);
    const weight=spacing*spacing/(2*Math.PI*sigma*sigma);
    if(gas&&!previous){
      if(!floating)throw Error('Smoke needs WebGL floating-point textures');
      air??=fluid(gl,program,fullscreen);air.reset();
      gl.activeTexture(gl.TEXTURE0);gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    }
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(particles);gl.enable(gl.BLEND);
    gl.uniform1f(u.shaped,plan.travel?1:0);
    gl.uniform1f(u.drive,plan.strand?.velocity??1);
    gl.uniform1f(u.cold,Math.max(.85,spacing*1.35,scale*.86)/sigma);
    gl.uniform2fv(u.area,plan.areas);
    gl.uniform1f(u.gas,gas);
    gl.uniform1f(u.thermal,Number(thermal));
    gl.uniform2f(u.projection,2*scale/w,2*scale/h);
    gl.uniform2f(u.sourceRange,lo,hi-lo);
    gl.uniform1f(u.falloff,diameter**2/(8*sigma*sigma));
    gl.uniform1f(u.t,t);gl.uniform1f(u.diameter,diameter);gl.uniform1f(u.weight,weight);
    if(!plan.strand||trace||thermal)deposit(gas,t);
    gl.disable(gl.BLEND);
    if(gas)air.step(field,dt,w,h,scale);
    gl.bindFramebuffer(gl.FRAMEBUFFER,output);
    gl.useProgram(surface);
    gl.uniform1i(q.trajectory,7);
    const child=plan.strand?.child;
    if(child)gl.uniform4fv(q.child,child);
    const remaining=plan.mode==='Split'?1-t:t;
    const settling=Math.min(1,Math.max(0,1-remaining/.1));
    gl.uniform1f(q.reserve,child?Math.max(0,.5-scale*.38)*settling*settling:0);
    gl.uniform1f(q.pitch,plan.strand?.pitch??0);
    const proximity=Math.max(0,1-Math.min(t,1-t)/(plan.travel?.003:.03));
    gl.uniform1f(q.lockWeight,gas>=.5?0:proximity*proximity*(3-2*proximity));
    gl.uniform1i(q.stopMask,1);gl.uniform1i(q.otherMask,2);
    gl.uniform1f(q.t,t);gl.uniform1f(q.shaped,plan.travel?1:0);
    gl.uniform1f(q.aperture,Math.min(.8,(plan.events?.length??0)/15)*Math.min(1,8*Math.min(t,1-t)));
    const pairs=plan.matches??[];
    gl.uniform1i(q.pairs,pairs.length);
    if(pairs.length)gl.uniform4fv(q.boxes,pairs.flatMap(row=>[...row,0,0,0]));
    gl.uniform1f(q.scale,scale);
    gl.uniform1f(q.support,gas||plan.similarity?0:minWidth*.65*Math.min(1,moving*3));
    gl.uniform1f(q.relaxation,gas>0?0:Math.min(1,moving*5));
    const strain=Math.abs(Math.log(plan.areas[1]/plan.areas[0]));
    gl.uniform1f(q.stretch,plan.material?Math.min(1,Math.max(0,(strain-.45)*3)):0);
    gl.uniform1f(q.cohesion,plan.material?moving**.8*.43:0);
    gl.uniform1f(q.gas,gas);
    gl.uniform1f(q.thermal,Number(thermal));
    gl.uniform1f(q.trace,Number(trace));
    gl.uniform1f(q.radius,sigma*(plan.material?.75:plan.ribbon?1.12:1.52));
    gl.uniform1f(q.threshold,.47/(1+(plan.material?.15:plan.ribbon?.035:.22)*moving));
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.activeTexture(gl.TEXTURE0);
    const smooth=plan.travel&&!plan.strand?Math.min(1,Math.min(t,1-t)*9):0;
    const radius=Math.min(32,Math.max(9,Math.round(10*scale)));
    if(smooth)reconstruct(radius);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.useProgram(present);
    gl.uniform1i(sampler,3);
    gl.uniform1i(filtered,9);
    gl.uniform1f(strength,smooth);
    gl.uniform1f(limit,1.5*radius+1);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}
