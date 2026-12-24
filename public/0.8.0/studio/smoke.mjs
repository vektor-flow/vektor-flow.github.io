import {Reservoir} from './material.mjs';

const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const count=128;

// Advect material coordinates in a smooth divergence-free vortex field.
// The particles only deposit mass. The displayed quantity is optical depth.
export function density(grid,width,height,parcels,t,time){
  grid.fill(0);
  for(const {id,exit,entry,inlet} of parcels){
    const from=exit?.point(width,height),to=entry?.point(width,height);
    const u=exit&&entry?1-Math.abs(2*t-1):exit?t:entry?1-t:1;
    const spread=ease(u);
    const anchor=exit&&entry?(t<.5?from:to):from??to;
    const mass=spread*(inlet?ease(t):1);
    if(!mass)continue;
    const cx=width*(.72+.07*Math.sin(time*.33+id*.53));
    const cy=height*(.18+.04*Math.cos(time*.55+id*.63));
    for(let i=0;i<count;i++){
      const radius=Math.sqrt((i+.5)/count);
      const phase=i*2.39996323+id+time*(1-radius*radius);
      let x=cx+radius*Math.cos(phase)*width*.15;
      let y=cy+radius*Math.sin(phase)*height*.09;
      x+=width*.035*Math.sin(y*.19+time*.6);
      y+=height*.035*Math.sin(x*.15-time*.8);
      if(anchor){
        x=mix(anchor[0],x,spread);
        y=mix(anchor[1],y,spread);
      }
      const l=Math.floor(x),k=Math.floor(y);
      if(l<0||l>=width-1||k<0||k>=height-1)continue;
      const j=k*width+l,dx=x-l,dy=y-k;
      grid[j]+=mass*(1-dx)*(1-dy);
      grid[j+1]+=mass*dx*(1-dy);
      grid[j+width]+=mass*(1-dx)*dy;
      grid[j+width+1]+=mass*dx*dy;
    }
  }
}

export function createSmoke(container){
  const pool=new Reservoir();
  let active,t=0,last=0,frame,canvas,ctx,grid,temp,image;
  function draw(now){
    const parcels=active?.parcels??pool.free.map(id=>({id}));
    container.dataset.gas=pool.free.length;
    container.dataset.transfers=parcels.filter(p=>p.entry||p.exit).length;
    if(!parcels.length){
      if(canvas)canvas.hidden=true;
      return;
    }
    frame=requestAnimationFrame(draw);
    if(now-last<33)return;
    last=now;
    if(!canvas){
      canvas=document.createElement('canvas');
      canvas.dataset.material='gas';
      canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:10';
      container.append(canvas);ctx=canvas.getContext('2d');
    }
    canvas.hidden=false;
    const w=Math.max(2,Math.ceil(container.clientWidth/4)),h=Math.max(2,Math.ceil(container.clientHeight/4));
    if(!grid||canvas.width!==w||canvas.height!==h){
      canvas.width=w;canvas.height=h;
      image=ctx.createImageData(w,h);
      grid=new Float32Array(w*h);temp=new Float32Array(w*h);
    }
    density(grid,w,h,parcels,t,now*.001);
    resolveDensity(grid,temp,image,w,h);
    ctx.putImageData(image,0,0);
  }
  function wake(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
  return {
    begin(events){active=pool.plan(events);t=0;wake()},
    sample(value){t=value},
    end(accept){if(accept)active?.commit();active=null;wake()},
    dispose(){cancelAnimationFrame(frame);canvas?.remove()}
  };
}

export function resolveDensity(grid,temp,image,w,h){
  for(let pass=0;pass<6;pass++){
    for(let j=w+1;j<grid.length-w-1;j++)
      temp[j]=(grid[j-1]+grid[j]*2+grid[j+1])*.25;
    for(let j=w+1;j<grid.length-w-1;j++)
      grid[j]=(temp[j-w]+temp[j]*2+temp[j+w])*.25;
  }
  for(let i=0;i<grid.length;i++){
    const j=i*4;
    image.data[j]=183;image.data[j+1]=215;image.data[j+2]=232;
    image.data[j+3]=255*(1-Math.exp(-grid[i]));
  }
}
