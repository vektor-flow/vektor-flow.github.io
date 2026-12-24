import {resolveDensity} from '../smoke.mjs?v=2';

// VKF carries mass and trajectories. Reconstruct one optical density field
// in plot coordinates, so replay and scrubbing use the same material.
export function plume(plot){
  const n=128,grid=new Float32Array(n*n),temp=new Float32Array(n*n);
  const canvas=document.createElement('canvas');
  canvas.dataset.material='gas';
  canvas.width=canvas.height=n;
  canvas.style.cssText='position:absolute;pointer-events:none;z-index:60';
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(n,n);
  function paint(field){
    if(!field){canvas.hidden=true;return}
    const {mesh,vertices:v,phase}=field;
    const frame=plot.querySelector('.vf-geom-canvas');
    if(!frame)return;
    const host=frame.parentElement;
    const rect=frame.getBoundingClientRect(),parent=host.getBoundingClientRect();
    const side=Math.min(rect.width,rect.height);
    if(canvas.parentElement!==host)host.append(canvas);
    canvas.hidden=false;
    canvas.style.width=canvas.style.height=side+'px';
    canvas.style.left=rect.left-parent.left+(rect.width-side)/2+'px';
    canvas.style.top=rect.top-parent.top+(rect.height-side)/2+'px';
    grid.fill(0);temp.fill(0);
    const {x_min,x_max,y_min,y_max}=mesh.axis_ticks;
    for(let i=0;i<v.length;i+=10){
      const mass=v[i+9]*8;
      if(mass<=0)continue;
      let x=n*(v[i]-x_min)/(x_max-x_min),y=n*(y_max-v[i+1])/(y_max-y_min);
      // Compose two divergence-free shears. Release them at the writing front.
      const wind=phase*(2-phase);
      x+=wind*(5*Math.sin(.18*y+phase)+2*Math.sin(.38*y));
      y+=wind*(5*Math.sin(.16*x-phase)+2*Math.cos(.42*x));
      const l=Math.floor(x),k=Math.floor(y);
      if(l<1||l>=n-2||k<1||k>=n-2)continue;
      const j=k*n+l,dx=x-l,dy=y-k;
      grid[j]+=mass*(1-dx)*(1-dy);
      grid[j+1]+=mass*dx*(1-dy);
      grid[j+n]+=mass*(1-dx)*dy;
      grid[j+n+1]+=mass*dx*dy;
    }
    resolveDensity(grid,temp,image,n,n);
    ctx.putImageData(image,0,0);
  }
  return {paint,dispose:()=>canvas.remove()};
}
