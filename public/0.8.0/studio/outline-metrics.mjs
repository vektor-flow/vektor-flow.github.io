import {measures} from './local.mjs';

// Proper intersections only. A shared vertex or tangent contact is not a crossing.
function crossings(a,b){
  const turn=([x,y],p,q)=>(p[0]-x)*(q[1]-y)-(p[1]-y)*(q[0]-x);
  let count=0;
  for(let i=1;i<a.length;i++){
    const p=a[i-1],q=a[i];
    for(let j=a===b?i+2:1;j<b.length;j++){
      const u=b[j-1],v=b[j];
      if(Math.max(p[0],q[0])<Math.min(u[0],v[0])||Math.min(p[0],q[0])>Math.max(u[0],v[0]))continue;
      if(turn(p,q,u)*turn(p,q,v)<0&&turn(u,v,p)*turn(u,v,q)<0)count++;
    }
  }
  return count;
}

export function outlineMetrics(lines,split=false){
  const result={};
  for(const [name,points] of lines){
    const first=points[0],last=points.at(-1);
    const gap=Math.hypot(first[0]-last[0],first[1]-last[1]);
    const [area,length]=measures(points);
    const stats={'self crossings':crossings(points,points),'closure gap':gap};
    if(gap<1e-6||split){
      stats.area=Math.abs(area);
      stats.perimeter=length-gap;
      if(!split)stats.circularity=length?4*Math.PI*Math.abs(area)/(length*length):0;
    }else stats.length=length-gap;
    let angle=0;
    for(let i=1;i<points.length-(gap>=1e-6?1:0);i++){
      const a=points[i-1],b=points[i],c=points[i+1]??points[1];
      const x=b[0]-a[0],y=b[1]-a[1],u=c[0]-b[0],v=c[1]-b[1];
      if((x||y)&&(u||v))angle=Math.max(angle,Math.abs(Math.atan2(x*v-y*u,x*u+y*v)));
    }
    stats['sharpest turn °']=angle*180/Math.PI;
    for(const k of [0,1]){
      const coords=points.map(p=>p[k]),lo=Math.min(...coords),hi=Math.max(...coords);
      stats[k?'center y':'center x']=(lo+hi)/2;
      stats[k?'height':'width']=hi-lo;
    }
    result[name]=stats;
  }
  for(let i=0;i<lines.length;i++)for(let j=0;j<i;j++){
    const [a,p]=lines[j],[b,q]=lines[i];
    result[a+' × '+b]={'crossings':crossings(p,q),'center distance':Math.hypot(
      ...['center x','center y'].map(k=>result[a][k]-result[b][k]))};
  }
  return result;
}
