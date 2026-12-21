// Incompressible Boussinesq smoke on a uniform grid. Velocity is in cells/s.
// See Fedkiw, Stam and Jensen, Visual Simulation of Smoke (SIGGRAPH 2001).
// Density is deposited by the moving ink samples. Temperature travels with
// the grid velocity. Ambient air starts at rest, at zero excess temperature.
export function fluid(gl,program,vertex){
  const width=288,height=112;
  function grid(){
    const texture=gl.createTexture(),buffer=gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,width,height,0,gl.RGBA,gl.HALF_FLOAT,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
      throw Error('Smoke requires floating-point WebGL render targets');
    return {texture,buffer};
  }
  const derivatives=grid();
  let state=grid(),temp=grid();
  let pressure=grid(),scratch=grid();
  function pass(body){
    const p=program(vertex,`
      uniform highp sampler2D a,b,c;
      uniform vec2 extent;
      uniform float dt;
      out vec4 result;
      const vec2 size=vec2(${width}.,${height}.);
      const vec2 dx=vec2(1./size.x,0.),dy=vec2(0.,1./size.y);
      void main(){
        vec2 uv=gl_FragCoord.xy/size;
        vec4 m=texture(a,uv);
        vec4 l=texture(a,uv-dx),r=texture(a,uv+dx);
        vec4 d=texture(a,uv-dy),u=texture(a,uv+dy);
        ${body}
      }`);
    gl.useProgram(p);
    for(const [i,name] of ['a','b','c'].entries())gl.uniform1i(gl.getUniformLocation(p,name),4+i);
    const step=gl.getUniformLocation(p,'dt'),scale=gl.getUniformLocation(p,'extent');
    return (out,a,b,c,dt,x,y)=>{
      gl.bindFramebuffer(gl.FRAMEBUFFER,out.buffer);
      gl.useProgram(p);
      if(step)gl.uniform1f(step,dt);
      if(scale)gl.uniform2f(scale,x,y);
      const fields=[a,b,c];
      for(let i=0;i<3;i++){
        gl.activeTexture(gl.TEXTURE4+i);
        gl.bindTexture(gl.TEXTURE_2D,fields[i]?.texture??null);
      }
      gl.drawArrays(gl.TRIANGLES,0,3);
    };
  }
  const advance=pass(`
    // Midpoint semi-Lagrangian advection with a small viscous term.
    vec2 v=texture(a,uv-.5*dt*m.xy/size).xy;
    vec4 carried=texture(a,uv-dt*v/size);
    vec4 laplace=l+r+d+u-4.*m;
    vec2 at=.5+(uv-.5)*extent;
    float density=clamp(texture(b,at).g,0.,2.);
    // The local density gradient perturbs heat transfer at each boundary.
    float heat=carried.z+dt*(.24*laplace.z+2.6*density*(1.-carried.z)-.52*carried.z);
    vec2 velocity=carried.xy+dt*(.075*laplace.xy-.23*carried.xy);
    velocity.y+=dt*(64.*heat-13.*density);
    result=vec4(velocity,clamp(heat,0.,1.),density);
  `);
  const curl=pass(`
    result=vec4(.5*((r.y-l.y)-(u.x-d.x)),0.,0.,1.);
  `);
  const confine=pass(`
    vec2 gradient=.5*vec2(abs(r.x)-abs(l.x),abs(u.x)-abs(d.x));
    vec4 flow=texture(b,uv);
    flow.xy+=dt*2.7*m.x*vec2(gradient.y,-gradient.x)/(length(gradient)+1e-5);
    flow.xy*=min(1.,44./max(.001,length(flow.xy)));
    if(gl_FragCoord.x>=size.x-1.)flow.x=0.;
    if(gl_FragCoord.y>=size.y-1.)flow.y=0.;
    result=flow;
  `);
  const divergence=pass(`
    result=vec4(m.x-(gl_FragCoord.x<1.?0.:l.x)+m.y-(gl_FragCoord.y<1.?0.:d.y),0.,0.,1.);
  `);
  // Solve the Poisson equation for the pressure impulse with Neumann
  // boundaries. Backward divergence and forward gradient share a stencil.
  const jacobi=pass(`
    result=vec4(.25*(l.x+r.x+d.x+u.x-texture(b,uv).x),0.,0.,1.);
  `);
  const project=pass(`
    vec4 flow=texture(b,uv);
    flow.xy-=vec2(r.x-m.x,u.x-m.x);
    result=flow;
  `);
  return {
    reset(){
      gl.clearColor(0,0,0,0);
      for(const field of [state,pressure]){
        gl.bindFramebuffer(gl.FRAMEBUFFER,field.buffer);gl.clear(gl.COLOR_BUFFER_BIT);
      }
    },
    bind(){
      gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,state.texture);
      gl.activeTexture(gl.TEXTURE0);
    },
    step(ink,dt,w,h,scale){
      gl.viewport(0,0,width,height);
      advance(temp,state,{texture:ink},null,dt,4*width*scale/w,4*height*scale/h);
      curl(derivatives,temp);
      confine(state,derivatives,temp,null,dt);
      divergence(derivatives,state);
      for(let i=0;i<22;i++){
        jacobi(scratch,pressure,derivatives);
        [pressure,scratch]=[scratch,pressure];
      }
      project(temp,pressure,state);
      [state,temp]=[temp,state];
      gl.viewport(0,0,w,h);gl.activeTexture(gl.TEXTURE0);
    }
  };
}
