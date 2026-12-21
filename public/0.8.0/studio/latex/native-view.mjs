import {createAdaptiveNativeLabelBatches} from '../runtime-v2/vf-ui/native-labels/vf-adaptive-native-labels.mjs';
import {createSharedAreaRenderer} from '../runtime-v2/vf-ui/native-labels/vf-shared-area-renderer.mjs';
import {nativePlotTextSource} from '../runtime-v2/vf-ui/native-labels/vf-native-plot-text.mjs';
import {heights} from './transport.mjs';

// Retain the physical font programs, VKF placements and provenance. The
// sampled rings are used for registration only, never for final coverage.
export async function nativeViews(states,shapes,labels){
  const canvas=document.createElement('canvas');
  const gpu=createSharedAreaRenderer(canvas,{pixelRatio:()=>1,samplesPerAxis:4,nativeAccuracy:'required'});
  await gpu.initialize();
  async function prepare({tex,section,shape=shapes[tex],label=labels[tex]}){
    const {box,provenance,vectors}=label;
    const typography={vectors,...provenance,prepare:async run=>({run,box,prepared:{provenance},release(){}})};
    const xy=shape.rings.flat(),xs=xy.map(p=>p[0]),ys=xy.map(p=>p[1]);
    const l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...ys),t=Math.max(...ys);
    const scale=Math.min(980/(r-l),heights[section===4?2:section]/(t-b));
    const spec={kind:'math',source:nativePlotTextSource('$$'+tex+'$$'),id:'ink',
      scale:scale*10000,anchor:[-(l+r)*scale/2,-(b+t)*scale/2]};
    return createAdaptiveNativeLabelBatches({typography,specs:[spec],coordinates:{worldToScreen:p=>p}});
  }
  const batches=await Promise.all(states.map(prepare));
  function render(index,w,h){
    const batch=typeof index==='object'?index.batch:batches[index];
    if(canvas.width!==w||canvas.height!==h)gpu.resize(w,h);
    const scale=Math.min(w/1150,h/450);
    gpu.setNativeScene(batch,[scale,0,0,-scale,w/2,h/2]);
    return canvas;
  }
  render.prepare=prepare;
  return render;
}
