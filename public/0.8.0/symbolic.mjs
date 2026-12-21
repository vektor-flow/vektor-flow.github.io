export function preparePlot(source) {
  const plain=source.replace(/#[^\n]*/g,'').trim();
  const match=/^([\s\S]*?)(\w+):\s*\.ui\.viewport\s+\2\.plot\(([\s\S]*)\)$/.exec(plain);
  if (!match) return {source};
  const [,prelude]=match;
  const vars=[...prelude.matchAll(/^\s*(\w+):\s*(?:\w+\.)?([ZR])\s*$/gm)];
  if (vars.length && vars.every(m=>m[2]==='Z')) return {source,integer:true};
  return {source};
}

// Scalar equations retain their compiler clock. No artificial time axis is needed.
export function prepareMesh(mesh,{integer}) {
  if (integer && !mesh.mode3d && mesh.axis_ticks) {
    for (const axis of ['x','y']) {
      const cfg=mesh.axis_ticks;
      const margin=(cfg[axis+'_max']-cfg[axis+'_min'])*(axis==='x'?0.06:0.14);
      cfg[axis+'_min']-=margin;
      cfg[axis+'_max']+=margin;
    }
  }
  if(mesh.plot_equation && !mesh.mode3d && mesh._layer_time)
    mesh._layer_time={...mesh._layer_time,channels:[]};
}
