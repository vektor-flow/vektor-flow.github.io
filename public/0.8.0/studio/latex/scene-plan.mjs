import {embeddingPlan} from './view-embedding.mjs';

// Reuse complete vertex records, including the parent's ink. A child line
// follows an existing curve or starts collapsed on one real marker.
function branch(child,parents){
  const line=child.topology==='line-list';
  const parent=parents.find(m=>m.topology===child.topology)??parents[0];
  const n=parent.vertices.length/10,count=child.embedding_samples.length;
  function nearest(i){
    const j=10*Math.floor(child.embedding_samples[i]);
    let best=Infinity,index=0;
    for(let k=0;k<n;k++){
      const d=(parent.vertices[k*10]-child.vertices[j])**2+
        (parent.vertices[k*10+1]-child.vertices[j+1])**2;
      if(d<best){best=d;index=k}
    }
    return index;
  }
  const seed=line&&parent.topology==='point-list'?nearest(0):null;
  const samples=Array.from({length:count},(_,i)=>line?
    seed??i*(n-1)/Math.max(count-1,1):nearest(i));
  return {...child,vertices:parent.vertices,color:parent.color,
    embedding_samples:samples,vertex_size:parent.topology==='point-list'?parent.vertex_size:parent.edge_width,
    edge_width:parent.topology==='line-list'?parent.edge_width:child.edge_width};
}

export function scenePlan(a,b,events){
  function complete(view,other,out){
    const meshes=view.meshes.slice();
    for(const child of other.meshes){
      if(view.meshes.some(m=>m.embedding_key===child.embedding_key))continue;
      if(view.meshes.length)meshes.push(branch(child,view.meshes));
      else {
        const {vertices,axis_ticks:axes}=child;
        const stride=10*Math.max(1,Math.ceil(vertices.length/320));
        for(let i=0;i<vertices.length;i+=stride){
          events.push({out,point:(w,h)=>axes?
            [w*(vertices[i]-axes.x_min)/(axes.x_max-axes.x_min),
             h*(axes.y_max-vertices[i+1])/(axes.y_max-axes.y_min)]:[w/2,h/2]});
        }
      }
    }
    return {...view,meshes};
  }
  const sample=embeddingPlan(complete(a,b,false),complete(b,a,true));
  return t=>t<=0?a:t>=1?b:sample(t);
}
