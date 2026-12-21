// Feed only transient M/L/Z contours to the native VKF mask atlas.
// Coordinates are device pixels. Endpoints and unchanged glyphs continue
// through the certified native path, including all curved font outlines.
export function motionEdges(outline,dpr){
  const [a,b,c,d,e,f]=outline.matrix;
  const edges=[];
  let first,prev,x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const [op,x,y] of outline.commands){
    if(op!=='M'&&op!=='L'&&op!=='Z')return null;
    const point=op==='Z'?first:[(a*x+c*y+e)*dpr,(b*x+d*y+f)*dpr];
    if(!point||!point.every(Number.isFinite))return null;
    if(op==='M')first=point;
    else if(!prev)return null;
    else if(prev[1]!==point[1])edges.push(...prev,...point);
    x0=Math.min(x0,point[0]);y0=Math.min(y0,point[1]);
    x1=Math.max(x1,point[0]);y1=Math.max(y1,point[1]);
    prev=point;
  }
  if(!edges.length||edges.length>4096)return null;
  return {bounds:[Math.floor(x0),Math.floor(y0),Math.ceil(x1),Math.ceil(y1)],
    edges:new Uint32Array(new Float32Array(edges).buffer)};
}

// Compute four horizontal samples together per scanline. OR the resulting
// 16-bit mask with the native masks so touching ink is covered only once.
export const motionShader=`
fn movingInk(g:Placement, pixel:vec2i)->u32 {
  let xs=vec4f(f32(pixel.x))+vec4f(.125,.375,.625,.875);
  var bits=0u;
  for(var r=0u;r<4u;r++){
    let y=f32(pixel.y)+.125+.25*f32(r);
    var winding=vec4i(0);
    for(var k=g.base;k<g.base+g.a;k+=4u){
      let ay=bitcast<f32>(masks[k+1u]);let by=bitcast<f32>(masks[k+3u]);
      if((ay>y)==(by>y)){continue;}
      let ax=bitcast<f32>(masks[k]);let bx=bitcast<f32>(masks[k+2u]);
      let x=ax+(y-ay)*(bx-ax)/(by-ay);
      winding+=select(vec4i(0),vec4i(select(-1,1,by>ay)),xs<vec4f(x));
    }
    let inside=select(vec4u(0),vec4u(1,2,4,8),winding!=vec4i(0));
    bits|=(inside.x|inside.y|inside.z|inside.w)<<(r*4u);
  }
  return bits;
}
`;
