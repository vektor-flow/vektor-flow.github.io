import {createAdaptiveNativeLabelBatches} from '../runtime-v2/vf-ui/native-labels/vf-adaptive-native-labels.mjs';
import {createSharedAreaRenderer} from '../runtime-v2/vf-ui/native-labels/vf-shared-area-renderer.mjs';
import {nativePlotTextSource} from '../runtime-v2/vf-ui/native-labels/vf-native-plot-text.mjs';
import {packFields} from './text-fields.mjs';
import {nativeInk} from '../glyphs.mjs';
import {sample} from './transport.mjs';

// Pack the physical outlines into separate strips. Only integer pixel
// translations are allowed so each glyph keeps its native subpixel phase.
function atlas(batch,glyphRings,camera){
  const outlines=batch.nativeSourceOutlines(camera);
  const strips=new Float32Array(outlines.length*3);
  let width=0;
  for(const [i,outline] of outlines.entries()){
    let min=Infinity,max=-Infinity;
    for(const ring of glyphRings[i])for(const [x] of ring){
      const u=camera[4]+camera[0]*x/10000;
      min=Math.min(min,u);max=Math.max(max,u);
    }
    if(min>max)continue;
    const left=Math.floor(min)-1,span=Math.ceil(max)+1-left;
    strips.set([width,left,span],3*i);
    outline.matrix[4]+=width-left;
    width+=span;
  }
  return {...batch,width,strips,nativeSourceOutlines:()=>outlines};
}

// Equal-area samples from the typeset ink, including disconnected parts.
// Recover the original baseline coordinates from nativeInk's 1/10000 pt units.
function glyphCoordinates(glyphRings,width,count){
  const data=new Float32Array(glyphRings.length*count*2);
  glyphRings.forEach((rings,id)=>{
    if(!rings.length)return;
    const {points,center,scale}=sample({rings},100,count);
    for(let i=0;i<points.length;i+=2){
      const offset=2*id*count+i;
      data[offset]=(points[i]/scale+center[0])/(10000*width);
      data[offset+1]=(points[i+1]/scale+center[1])/100000;
    }
  });
  return data;
}

// VKF native coverage is stationary. Sample the two independent material
// fields in the original baseline frame, including on rules and scripts.
function compositor(canvas,textures,bytes){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false});
  if(!gl)throw Error('Text fields require WebGL 2');
  const program=gl.createProgram();
  function shader(type,source){
    const s=gl.createShader(type);
    gl.shaderSource(s,'#version 300 es\nprecision highp float;\n'+source);
    gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);gl.deleteShader(s);
  }
  shader(gl.VERTEX_SHADER,`
    uniform highp sampler2D strips,means;
    uniform vec2 widths;
    uniform highp int mode;
    out vec2 uv;
    flat out vec4 glyphColor;
    void main(){
      glyphColor=mode==2?texelFetch(means,ivec2(gl_InstanceID,0),0):vec4(0.);
      uv=vec2(gl_VertexID%2,gl_VertexID/2);
      vec2 p=uv;
      if(mode!=1){
        vec3 strip=texelFetch(strips,ivec2(gl_InstanceID,0),0).xyz;
        p.x=(strip.y+uv.x*strip.z)/widths.y;
        uv.x=(strip.x+uv.x*strip.z)/widths.x;
      }
      gl_Position=vec4(p*2.-1.,0.,1.);
    }`);
  shader(gl.FRAGMENT_SHADER,`
    in vec2 uv;
    uniform highp sampler2D mask,knots,positions;
    uniform highp int mode;
    flat in vec4 glyphColor;
    uniform highp sampler3D tint,opacity;
    uniform vec4 frame;
    uniform ivec2 counts;
    uniform float time;
    out vec4 paint;
    float sampleAt(float x,int row,int n){
      if(n<2)return 0.;
      int a=0,b=n-1;
      while(b-a>1){
        int mid=(a+b)/2;
        if(texelFetch(knots,ivec2(mid,row),0).r<=x)a=mid;else b=mid;
      }
      float l=texelFetch(knots,ivec2(a,row),0).r;
      float r=texelFetch(knots,ivec2(b,row),0).r;
      return (float(a)+clamp((x-l)/(r-l),0.,1.))/float(n-1);
    }
    vec3 address(vec3 p,ivec3 n){return (p*vec3(n-1)+.5)/vec3(n);}
    vec4 field(vec2 local){
      vec3 p=vec3(sampleAt(local.x,0,counts.x),sampleAt(local.y,1,counts.y),time);
      vec4 c=texture(tint,address(p,textureSize(tint,0)));
      float alpha=texture(opacity,address(p,textureSize(opacity,0))).r;
      return vec4(c.rgb,c.a*alpha);
    }
    void main(){
      if(mode==1){
        // Integrate in premultiplied space, once per glyph per frame.
        int id=int(gl_FragCoord.x),n=textureSize(positions,0).x;
        vec4 total=vec4(0.);
        for(int i=0;i<n;i++){
          vec4 c=field(texelFetch(positions,ivec2(i,id),0).xy);
          total+=vec4(c.rgb*c.a,c.a);
        }
        paint=vec4(total.rgb/max(total.a,1e-8),total.a/float(n));
        return;
      }
      vec4 ink=texture(mask,uv);
      if(ink.a==0.)discard;
      vec4 c=mode==2?glyphColor:field((gl_FragCoord.xy-frame.xy)/frame.zw);
      paint=vec4(c.rgb,c.a*ink.a);
    }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const loc=k=>gl.getUniformLocation(program,k);
  ['mask','knots','tint','opacity','positions','means','strips'].forEach((name,i)=>gl.uniform1i(loc(name),i));
  const frame=loc('frame'),counts=loc('counts'),time=loc('time');
  const image=gl.TEXTURE_2D,volume=gl.TEXTURE_3D;
  const allocated=[],target=gl.createFramebuffer();
  const mode=loc('mode'),widths=loc('widths');
  function texture(type,filter){
    const id=gl.createTexture();
    allocated.push(id);gl.bindTexture(type,id);
    gl.texParameteri(type,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(type,gl.TEXTURE_MAG_FILTER,filter);
    for(const dir of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])
      gl.texParameteri(type,dir,gl.CLAMP_TO_EDGE);
    return id;
  }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  const tables=textures.map(({channels,size,offset})=>{
    const id=texture(volume,gl.LINEAR),rgba=channels===4;
    gl.texImage3D(volume,0,rgba?gl.RGBA8:gl.R8,...size,0,rgba?gl.RGBA:gl.RED,gl.UNSIGNED_BYTE,bytes,offset);
    return id;
  });
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(10/255,14/255,20/255,1);
  function prepare({along=[],normal=[],time:clock=[0],color,alpha},glyphRings,width){
    const n=Math.max(along.length,normal.length);
    const data=new Float32Array(2*n);
    data.set(along);data.set(normal,n);
    gl.activeTexture(gl.TEXTURE0);
    const knots=texture(image,gl.NEAREST);
    gl.texImage2D(image,0,gl.R32F,n,2,0,gl.RED,gl.FLOAT,data);
    const mask=texture(image,gl.NEAREST),strips=texture(image,gl.NEAREST);
    const positions=texture(image,gl.NEAREST),means=texture(image,gl.NEAREST);
    const size=glyphRings.length;
    let bounds,baseline,atlasWidth,ready=false;
    function average(){
      gl.activeTexture(gl.TEXTURE4);gl.bindTexture(image,positions);
      if(!ready){
        const count=512;
        gl.texImage2D(image,0,gl.RG32F,count,size,0,gl.RG,gl.FLOAT,glyphCoordinates(glyphRings,width,count));
        gl.activeTexture(gl.TEXTURE5);gl.bindTexture(image,means);
        gl.texImage2D(image,0,gl.RGBA8,size,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        ready=true;
      }
      gl.activeTexture(gl.TEXTURE5);gl.bindTexture(image,knots);
      gl.bindFramebuffer(gl.FRAMEBUFFER,target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,image,means,0);
      gl.disable(gl.BLEND);
      gl.uniform1i(mode,1);gl.viewport(0,0,size,1);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      gl.enable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.bindTexture(image,means);
    }
    return {
      upload(source,rect,local,placements){
        atlasWidth=source.width;
        gl.activeTexture(gl.TEXTURE6);gl.bindTexture(image,strips);
        gl.texImage2D(image,0,gl.RGB32F,size,1,0,gl.RGB,gl.FLOAT,placements);
        bounds=rect;baseline=local;
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(image,mask);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
        gl.texImage2D(image,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
      },
      draw(seconds,perGlyph){
        let t=0;
        if(clock.length>1){
          let i=1;
          while(i<clock.length-1&&clock[i]<seconds)i++;
          const f=(seconds-clock[i-1])/(clock[i]-clock[i-1]);
          t=(i-1+Math.max(0,Math.min(1,f)))/(clock.length-1);
        }
        gl.uniform4f(frame,...baseline);gl.uniform2i(counts,along.length,normal.length);
        gl.uniform1f(time,t);
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(image,mask);
        gl.activeTexture(gl.TEXTURE1);gl.bindTexture(image,knots);
        gl.activeTexture(gl.TEXTURE2);gl.bindTexture(volume,tables[color]);
        gl.activeTexture(gl.TEXTURE3);gl.bindTexture(volume,tables[alpha]);
        gl.activeTexture(gl.TEXTURE6);gl.bindTexture(image,strips);
        if(perGlyph)average();
        else{
          gl.activeTexture(gl.TEXTURE4);gl.bindTexture(image,knots);
          gl.activeTexture(gl.TEXTURE5);gl.bindTexture(image,knots);
        }
        gl.uniform1i(mode,perGlyph?2:0);gl.uniform2f(widths,atlasWidth,bounds[2]);
        gl.viewport(...bounds);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,size);
      }
    };
  }
  return {prepare,clear(){gl.useProgram(program);gl.clear(gl.COLOR_BUFFER_BIT)},
    close(){for(const id of allocated)gl.deleteTexture(id);gl.deleteFramebuffer(target);gl.deleteProgram(program)}};

}

export async function waves(canvas,warm){
  const [program,{scene,textures},buffer]=await Promise.all([
    fetch('waves.vkf').then(r=>r.text()),fetch('waves.json').then(r=>r.json()),
    fetch('waves.bin').then(r=>r.arrayBuffer()),warm()
  ]);
  let field=compositor(canvas,textures,new Uint8Array(buffer));
  const source=document.createElement('canvas');
  const gpu=createSharedAreaRenderer(source,{pixelRatio:()=>1,samplesPerAxis:4,nativeAccuracy:'required'});
  await gpu.initialize();
  async function prepare(row,renderer){
    const tex=nativePlotTextSource(row.text);
    const {glyphRings,label:{box,provenance,vectors}}=await nativeInk(tex);
    const typography={vectors,...provenance,prepare:async run=>({run,box,prepared:{provenance},release(){}})};
    const spec={kind:'math',source:tex,id:'field',scale:1,anchor:[0,0]};
    const batch=await createAdaptiveNativeLabelBatches({typography,specs:[spec],coordinates:{worldToScreen:p=>p}});
    return {...row,box,batch,glyphRings,material:renderer.prepare(row,glyphRings,box.width)};
  }
  async function route(from,view=section.scene.views[from],renderer=field){
    const rows=[];
    for(const label of view.texts)rows.push(await prepare(label,renderer));
    return {from,rows};
  }
  let current,previous;
  function draw(path,t,perGlyph){
    // Align the canvas to both CSS and device pixels so the compositor
    // doesn't filter thin strokes a second time at fractional zoom.
    const rect=canvas.parentElement.getBoundingClientRect(),ratio=devicePixelRatio;
    if(!previous||previous.ratio!==ratio||previous.left!==rect.left||previous.top!==rect.top||
       previous.width!==rect.width||previous.height!==rect.height){
      const step=[1,2,3,4].find(n=>Number.isInteger(n*ratio))??1;
      const align=x=>Math.round(x/step)*step;
      const x=align(rect.left),y=align(rect.top),right=align(rect.right),bottom=align(rect.bottom);
      Object.assign(canvas.style,{position:'absolute',left:(x-rect.left)+'px',top:(y-rect.top)+'px',
        width:(right-x)+'px',height:(bottom-y)+'px'});
      const px=x=>Math.round(x*ratio);
      previous={...rect.toJSON(),ratio,w:px(right)-px(x),h:px(bottom)-px(y)};
    }
    const {w,h}=previous;
    if(!w||!h)return;
    if(path!==current||w!==canvas.width||h!==canvas.height){
      canvas.width=w;canvas.height=h;
      const em=Math.min(62*ratio,w*.91/Math.max(...path.rows.map(r=>r.box.width/10+2*Math.abs(r.x))),
        h*.92/Math.max(...path.rows.map(r=>2*Math.max(r.y+r.box.height/10,-r.y+r.box.depth/10))));
      const z=em/10;
      for(const {box,x,y,batch,glyphRings,material} of path.rows){
        const origin=Math.round(w/2+x*em-box.width*z/2),base=Math.round(h/2+y*em);
        const pad=Math.ceil(em*.15),top=Math.ceil(box.height*z)+pad,below=Math.ceil(box.depth*z)+pad;
        const width=Math.ceil(box.width*z)+2*pad,height=top+below;
        const camera=[z,0,0,-z,pad,top],packed=atlas(batch,glyphRings,camera);
        gpu.resize(packed.width,height);
        gpu.setNativeScene(packed,camera);
        material.upload(source,[origin-pad,base-below,width,height],[origin,base,box.width*z,em],packed.strips);
      }
      current=path;
    }
    field.clear();
    for(const row of path.rows)row.material.draw(t*section.scene.duration,perGlyph);
    canvas.dataset.wave=path.from;
  }
  const section={name:'Text waves',program,scene,states:scene.views.map(v=>v.view_name)};
  async function run(source){
    const {compile}=await import('../compile.mjs');
    const [{metadata}]=await compile(source,new URL('../../runtime/playground/canonical/',import.meta.url));
    const data=packFields(metadata.scene);
    const next=compositor(canvas,data.textures,data.bytes);
    const plans=[];
    try{
      for(const [i,view] of data.scene.views.entries())plans.push(await route(i,view,next));
    }catch(error){next.close();throw error}
    field.close();field=next;
    Object.assign(section,{program:source,scene:data.scene,states:data.scene.views.map(v=>v.view_name)});
    return plans;
  }
  return {section,route:from=>route(from),draw,run};
}
