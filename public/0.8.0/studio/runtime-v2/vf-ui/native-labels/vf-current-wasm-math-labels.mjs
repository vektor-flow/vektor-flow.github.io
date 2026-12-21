import {motionTypography} from '../../../glyphs.mjs';
import {nativeOutlineCommands} from './vf-plot-pdf-commands.mjs';
import {loadCurrentWasmLabelProducer} from './vf-current-wasm-producer.mjs?sha256=b4d736d5d3189515e51e2de16f3940797a858c7d28e1a499d7ed081b9bbe4542';
import {createCurrentNativeTypography,LIVE_NATIVE_FORMULA_LIMIT} from './vf-current-native-provider.mjs?sha256=4f16481e4198d21480360197a1536b5fcca0140d302e853018eec6eef814d162';
import {installCurrentNativeLabels} from './vf-native-label-layer.mjs?sha256=3d6312523187ce07f986c1af75047d8c8faf57d9c1a5f8f96b0ca396e7150400';
import {createTiledNativeLabelRenderer} from './vf-native-tiled-label-renderer.mjs?sha256=fc35c3ecafa0449453e5a9f71319c63cef34e764636cb1bcf6e410025932c4d0';
const tickFragments={"0":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/0","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"0","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"1":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/1","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"1","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"2":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/2","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"2","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"3":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/3","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"3","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"4":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/4","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"4","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"5":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/5","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"5","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"6":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/6","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"6","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"7":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/7","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"7","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"8":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/8","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"8","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"9":{"width":4.9813399750934,"height":6.4203636363636365,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/9","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"9","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},".":{"width":2.7674122042341223,"height":1.0515965130759652,"depth":0,"items":[{"kind":"glyph","color":null,"key":"text/.","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":".","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":2.7674122042341223}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"-":{"width":7.748742216687424,"height":5.811536737235368,"depth":0.8302166874221669,"items":[{"kind":"glyph","color":null,"key":"text/-","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"-","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":7.748742216687424}],"diagnostics":[],"atoms":1,"complete":true,"nextEquationNumber":1,"equationReferences":{}}};

// Diagnostic only. The producer's general formula path remains the reference.
function composeNumericTick(source){
  let width=0,height=0,depth=0;
  const items=Array.from(source,(character,index)=>{
    const {items:[glyph],width:advance,height:top,depth:bottom}=tickFragments[character];
    const item={...glyph,
      texOrigin:{...glyph.texOrigin,node:index+1,start:index,end:index+1},
      texEmission:{...glyph.texEmission,command:2*index,parserSource:source},
      x:glyph.x+width,flowX:glyph.flowX+width};
    width+=advance; height=Math.max(height,top); depth=Math.max(depth,bottom);
    return item;
  });
  return {width,height,depth,items,diagnostics:[],atoms:source.length,complete:true,nextEquationNumber:1,equationReferences:{}};
}
// Scientific tick labels `M \cdot 10^{E}` share everything after the mantissa.
// The engine typesets `1 \cdot 10^{E}` once per exponent; another mantissa is
// the same glyph-advance run used for plain numeric ticks, and the engine's
// remaining items move right by the difference in mantissa width. Anything
// that does not have exactly this shape still goes to the engine.
const exponentTemplates=new Map();
async function composeExponentTick(source,engine){
  const match=/^(-?\d+(?:\.\d+)?) \\cdot 10\^\{(-?\d+)\}$/.exec(source);
  if(!match||match[1]==='1')return null;
  for(const character of match[1])if(tickFragments[character]?.items.length!==1)return null;
  const exponent=match[2];
  let pending=exponentTemplates.get(exponent);
  if(!pending){
    pending=engine('1 \\cdot 10^{'+exponent+'}').catch(()=>null);
    exponentTemplates.set(exponent,pending);
    if(exponentTemplates.size>64)exponentTemplates.delete(exponentTemplates.keys().next().value);
  }
  const template=await pending,one=tickFragments['1'],lead=template?.items?.[0];
  if(!template){exponentTemplates.delete(exponent);return null;}
  if(template.complete!==true||template.diagnostics?.length||!lead||lead.kind!=='glyph'||lead.key!==one.items[0].key||
     lead.x!==one.items[0].x||lead.y!==one.items[0].y||(lead.sx??1)!==1||(lead.sy??1)!==1||
     template.items.slice(1).some(item=>!(item.x>=one.width)))return null;
  const head=composeNumericTick(match[1]),delta=head.width-one.width;
  const tail=template.items.slice(1).map(item=>({...item,x:item.x+delta,
    ...(item.flowX===undefined?{}:{flowX:item.flowX+delta}),
    ...(item.texEmission?{texEmission:{...item.texEmission,parserSource:source}}:{})}));
  return {...template,width:template.width+delta,height:Math.max(template.height,head.height),depth:Math.max(template.depth,head.depth),
    items:[...head.items,...tail],atoms:(template.atoms??1)-1+head.atoms};
}
const coordinateTemplates=[{"width":19.648637608966375,"height":14.445942714819425,"depth":9.464622665006228,"items":[{"kind":"glyph","color":null,"key":"text/@ext:18","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":15,"kind":"matrix"},"texEmission":{"schema":"native-document-math-emission/1","command":8,"parserSource":"\\begin{pmatrix}1\\\\2\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":-14.047457036114569,"flowX":0,"flowWidth":19.648637608966375},{"kind":"glyph","color":null,"key":"text/1","texOrigin":{"schema":"native-tex-node/1","node":5,"start":15,"end":16,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"\\begin{pmatrix}1\\\\2\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":7.333648816936488,"y":-6.077210460772104,"flowX":0,"flowWidth":19.648637608966375},{"kind":"glyph","color":null,"key":"text/2","texOrigin":{"schema":"native-tex-node/1","node":8,"start":18,"end":19,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":3,"parserSource":"\\begin{pmatrix}1\\\\2\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":7.333648816936488,"y":5.877957658779579,"flowX":0,"flowWidth":19.648637608966375},{"kind":"glyph","color":null,"key":"text/@ext:19","texOrigin":{"schema":"native-tex-node/1","node":1,"start":19,"end":32,"kind":"matrix"},"texEmission":{"schema":"native-document-math-emission/1","command":10,"parserSource":"\\begin{pmatrix}1\\\\2\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":12.314988792029888,"y":-14.047457036114569,"flowX":0,"flowWidth":19.648637608966375}],"diagnostics":[],"atoms":3,"complete":true,"nextEquationNumber":1,"equationReferences":{}},{"width":22.416000000000004,"height":20.423581569115818,"depth":15.442261519302619,"items":[{"kind":"glyph","color":null,"key":"text/@ext:48","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":15,"kind":"matrix"},"texEmission":{"schema":"native-document-math-emission/1","command":12,"parserSource":"\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":-20.02509589041096,"flowX":0,"flowWidth":22.416000000000004},{"kind":"glyph","color":null,"key":"text/@ext:64","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":15,"kind":"matrix"},"texEmission":{"schema":"native-document-math-emission/1","command":13,"parserSource":"\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":-2.092174346201741,"flowX":0,"flowWidth":22.416000000000004},{"kind":"glyph","color":null,"key":"text/1","texOrigin":{"schema":"native-tex-node/1","node":5,"start":15,"end":16,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":8.717330012453301,"y":-12.054794520547944,"flowX":0,"flowWidth":22.416000000000004},{"kind":"glyph","color":null,"key":"text/2","texOrigin":{"schema":"native-tex-node/1","node":8,"start":18,"end":19,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":3,"parserSource":"\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":8.717330012453301,"y":-0.09962640099626086,"flowX":0,"flowWidth":22.416000000000004},{"kind":"glyph","color":null,"key":"text/3","texOrigin":{"schema":"native-tex-node/1","node":11,"start":21,"end":22,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":6,"parserSource":"\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":8.717330012453301,"y":11.855541718555422,"flowX":0,"flowWidth":22.416000000000004},{"kind":"glyph","color":null,"key":"text/@ext:49","texOrigin":{"schema":"native-tex-node/1","node":1,"start":22,"end":35,"kind":"matrix"},"texEmission":{"schema":"native-document-math-emission/1","command":15,"parserSource":"\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":13.698669987546701,"y":-20.02509589041096,"flowX":0,"flowWidth":22.416000000000004},{"kind":"glyph","color":null,"key":"text/@ext:65","texOrigin":{"schema":"native-tex-node/1","node":1,"start":22,"end":35,"kind":"matrix"},"texEmission":{"schema":"native-document-math-emission/1","command":16,"parserSource":"\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":13.698669987546701,"y":-2.092174346201741,"flowX":0,"flowWidth":22.416000000000004}],"diagnostics":[],"atoms":4,"complete":true,"nextEquationNumber":1,"equationReferences":{}}];
const exactExponentRows={"-3.1113\\times 10^{-7}":{"width":68.25804825653798,"height":8.109620432168432,"depth":0.8302166874221669,"items":[{"kind":"glyph","color":null,"key":"text/-","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":7.748742216687424},{"kind":"glyph","color":null,"key":"text/3","texOrigin":{"schema":"native-tex-node/1","node":2,"start":1,"end":2,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":2,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":7.748742216687424,"y":0,"flowX":7.748742216687424,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/.","texOrigin":{"schema":"native-tex-node/1","node":3,"start":2,"end":3,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":4,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":12.730082191780824,"y":0,"flowX":12.730082191780824,"flowWidth":2.7674122042341223},{"kind":"glyph","color":null,"key":"text/1","texOrigin":{"schema":"native-tex-node/1","node":4,"start":3,"end":4,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":6,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":15.497494396014947,"y":0,"flowX":15.497494396014947,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/1","texOrigin":{"schema":"native-tex-node/1","node":5,"start":4,"end":5,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":8,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":20.47883437110835,"y":0,"flowX":20.47883437110835,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/1","texOrigin":{"schema":"native-tex-node/1","node":6,"start":5,"end":6,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":10,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":25.460174346201747,"y":0,"flowX":25.460174346201747,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/3","texOrigin":{"schema":"native-tex-node/1","node":7,"start":6,"end":7,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":12,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":30.441514321295145,"y":0,"flowX":30.441514321295145,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/\\times","texOrigin":{"schema":"native-tex-node/1","node":8,"start":7,"end":13,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":14,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":37.63672026774595,"y":0,"flowX":37.63672026774595,"flowWidth":7.748742216687424},{"kind":"glyph","color":null,"key":"text/1","texOrigin":{"schema":"native-tex-node/1","node":9,"start":14,"end":15,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":16,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":47.59932845579078,"y":0,"flowX":47.59932845579078,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/0","texOrigin":{"schema":"native-tex-node/1","node":10,"start":15,"end":16,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":24,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":52.58066843088418,"y":0,"flowX":52.58066843088418,"flowWidth":15.6773798256538},{"kind":"glyph","color":null,"key":"script/-","texOrigin":{"schema":"native-tex-node/1","node":12,"start":18,"end":19,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":18,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":57.56200840597758,"y":-3.6153638941858657,"flowX":52.58066843088418,"flowWidth":15.6773798256538},{"kind":"glyph","color":null,"key":"script/7","texOrigin":{"schema":"native-tex-node/1","node":13,"start":19,"end":20,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":20,"parserSource":"-3.1113\\times 10^{-7}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":63.78867839352428,"y":-3.6153638941858657,"flowX":52.58066843088418,"flowWidth":15.6773798256538}],"diagnostics":[],"atoms":12,"complete":true,"nextEquationNumber":1,"equationReferences":{}},"9.99\\times 10^{120}":{"width":52.262431818181824,"height":8.109620432168432,"depth":0.8302166874221669,"items":[{"kind":"glyph","color":null,"key":"text/9","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/.","texOrigin":{"schema":"native-tex-node/1","node":2,"start":1,"end":2,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":2,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":4.9813399750934,"y":0,"flowX":4.9813399750934,"flowWidth":2.7674122042341223},{"kind":"glyph","color":null,"key":"text/9","texOrigin":{"schema":"native-tex-node/1","node":3,"start":2,"end":3,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":4,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":7.748752179327522,"y":0,"flowX":7.748752179327522,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/9","texOrigin":{"schema":"native-tex-node/1","node":4,"start":3,"end":4,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":6,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":12.730092154420923,"y":0,"flowX":12.730092154420923,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/\\times","texOrigin":{"schema":"native-tex-node/1","node":5,"start":4,"end":10,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":8,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":19.925298100871732,"y":0,"flowX":19.925298100871732,"flowWidth":7.748742216687424},{"kind":"glyph","color":null,"key":"text/1","texOrigin":{"schema":"native-tex-node/1","node":6,"start":11,"end":12,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":10,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":29.887906288916565,"y":0,"flowX":29.887906288916565,"flowWidth":4.9813399750934},{"kind":"glyph","color":null,"key":"text/0","texOrigin":{"schema":"native-tex-node/1","node":7,"start":12,"end":13,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":21,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":34.869246264009966,"y":0,"flowX":34.869246264009966,"flowWidth":17.393185554171854},{"kind":"glyph","color":null,"key":"script/1","texOrigin":{"schema":"native-tex-node/1","node":9,"start":15,"end":16,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":12,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":39.850586239103365,"y":-3.6153638941858657,"flowX":34.869246264009966,"flowWidth":17.393185554171854},{"kind":"glyph","color":null,"key":"script/2","texOrigin":{"schema":"native-tex-node/1","node":10,"start":16,"end":17,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":14,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":43.821824097135746,"y":-3.6153638941858657,"flowX":34.869246264009966,"flowWidth":17.393185554171854},{"kind":"glyph","color":null,"key":"script/0","texOrigin":{"schema":"native-tex-node/1","node":11,"start":17,"end":18,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":16,"parserSource":"9.99\\times 10^{120}","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":47.79306195516812,"y":-3.6153638941858657,"flowX":34.869246264009966,"flowWidth":17.393185554171854}],"diagnostics":[],"atoms":10,"complete":true,"nextEquationNumber":1,"equationReferences":{}}};

// Loopback geometry diagnostic. Unmatched math still uses the installed producer.
// Geometry for the fixed-size numeric readout. The templates and glyph metrics
// come from the pinned native font. The assembled result is derived geometry.
function composeNativeCoordinateBox(source, fragments, templates) {
  if (typeof source !== 'string' || source.length > 128) return null;
  const match = /^\\begin\{pmatrix\}(.+)\\end\{pmatrix\}$/.exec(source);
  if (!match) return null;
  const values = match[1].split(String.raw`\\`);
  if (values.length < 2 || values.length > 3 ||
      values.some(value => value.length > 32 || !/^(?:\\phantom\{-?0*\})?-?\d+(?:\.\d+)?$/.test(value))) return null;
  const template = templates[values.length - 2];
  if (!template) return null;

  const rows = [];
  for (const value of values) {
    let width = 0;
    const items = [];
    for (const token of value.match(/\\phantom\{[-0]*\}|[0-9.-]/g)) {
      if (token.startsWith('\\')) {
        for (const character of token.slice(9, -1)) width += fragments[character].width;
        continue;
      }
      const fragment = fragments[token];
      if (!fragment || fragment.items.length !== 1) return null;
      const {key, x, y, sx, sy} = fragment.items[0];
      items.push({kind: 'glyph', key, x: x + width, y, sx, sy});
      width += fragment.width;
    }
    rows.push({width, items});
  }

  const templateRows = template.items.filter(item => item.texOrigin.kind !== 'matrix');
  const delimiterCount = (template.items.length - templateRows.length) / 2;
  if (templateRows.length !== rows.length || !Number.isInteger(delimiterCount) || delimiterCount < 1) return null;
  const contentWidth = Math.max(...rows.map(row => row.width));
  const delta = contentWidth - fragments['1'].width;
  const copyGlyph = ({key, x, y, sx, sy}, dx = 0) => ({kind: 'glyph', key, x: x + dx, y, sx, sy});
  const items = template.items.slice(0, delimiterCount).map(item => copyGlyph(item));
  for (const [index, row] of rows.entries()) {
    const placement = templateRows[index];
    const offset = placement.x + (contentWidth - row.width) / 2;
    for (const item of row.items) items.push({...item, x: offset + item.x, y: placement.y + item.y});
  }
  for (const item of template.items.slice(-delimiterCount)) items.push(copyGlyph(item, delta));
  return {width: template.width + delta, height: template.height, depth: template.depth, items,
    complete: true, diagnostics: []};
}
// Readouts on scientific-notation plots: rows are `M\times 10^{E}` or plain
// numbers. The engine typesets one row `1\times 10^{E}` per exponent and one
// matrix frame per row pattern; both are reused for every later value. Another
// mantissa is the glyph-advance run used for numeric ticks, rows are centred in
// the widest row as the engine does, and the closing delimiter moves with the
// content width. A template that does not have exactly the expected structure
// returns null, and the source goes to the engine as before.
const scientificRows=new Map(),scientificFrames=new Map();
const near=(a,b)=>Math.abs(a-b)<1e-9;
function templateOnce(cache,key,make){
  let pending=cache.get(key);
  if(!pending){
    pending=make().catch(()=>null);
    cache.set(key,pending);
    if(cache.size>64)cache.delete(cache.keys().next().value);
    pending.then(value=>{if(!value&&cache.get(key)===pending)cache.delete(key);});
  }
  return pending;
}
const scientificRow=(exponent,engine,fragments)=>templateOnce(scientificRows,exponent,async()=>{
  const box=await engine(String.raw`1\times 10^{`+exponent+'}'),one=fragments['1'],lead=box?.items?.[0];
  if(!box||box.complete!==true||box.diagnostics?.length||!lead||lead.key!==one.items[0].key||
     lead.x!==one.items[0].x||lead.y!==one.items[0].y||(lead.sx??1)!==1||(lead.sy??1)!==1||
     box.items.some((item,index)=>item.kind!=='glyph'||index>0&&!(item.x>=one.width)))return null;
  return box;
});
const scientificFrame=(pattern,engine,fragments)=>templateOnce(scientificFrames,pattern,async()=>{
  const row=await scientificRow('1',engine,fragments),one=fragments['1'];
  if(!row)return null;
  const box=await engine(String.raw`\begin{pmatrix}`+Array.from(pattern,kind=>kind==='s'?String.raw`1\times 10^{1}`:'1').join(String.raw`\\`)+String.raw`\end{pmatrix}`);
  if(!box||box.complete!==true||box.diagnostics?.length||box.items.some(item=>item.kind!=='glyph'))return null;
  const delimiters=box.items.filter(item=>item.texOrigin?.kind==='matrix').length/2;
  const shapes=Array.from(pattern,kind=>kind==='s'?{items:row.items,width:row.width}:{items:one.items,width:one.width});
  if(!Number.isInteger(delimiters)||delimiters<1||
     box.items.length!==2*delimiters+shapes.reduce((count,shape)=>count+shape.items.length,0)||
     box.items.slice(0,delimiters).concat(box.items.slice(-delimiters)).some(item=>item.texOrigin?.kind!=='matrix'))return null;
  const widest=Math.max(...shapes.map(shape=>shape.width)),baselines=[];
  let index=delimiters,left;
  for(const shape of shapes){
    const lead=box.items[index],dx=lead.x-shape.items[0].x,dy=lead.y-shape.items[0].y;
    for(const [offset,expected] of shape.items.entries()){
      const item=box.items[index+offset];
      if(item.key!==expected.key||!near(item.x,expected.x+dx)||!near(item.y,expected.y+dy)||
         (item.sx??1)!==(expected.sx??1)||(item.sy??1)!==(expected.sy??1))return null;
    }
    const edge=dx-(widest-shape.width)/2;
    if(left!==undefined&&!near(left,edge))return null;
    left??=edge; baselines.push(dy); index+=shape.items.length;
  }
  return {box,delimiters,left,widest,baselines};
});
export async function composeScientificCoordinateBox(source,engine,fragments=tickFragments){
  if(typeof source!=='string'||source.length>160)return null;
  const match=/^\\begin\{pmatrix\}(.+)\\end\{pmatrix\}$/.exec(source);
  if(!match)return null;
  const values=match[1].split(String.raw`\\`).map(value=>/^(-?\d+(?:\.\d+)?)(?:\\times 10\^\{(-?\d+)\})?$/.exec(value));
  if(values.length<2||values.length>3||values.some(value=>!value)||values.every(value=>value[2]===undefined))return null;
  const one=fragments['1'],glyph=({key,x,y,sx,sy},dx,dy)=>({kind:'glyph',key,x:x+dx,y:y+dy,sx,sy});
  const [frame,...tails]=await Promise.all([
    scientificFrame(values.map(value=>value[2]===undefined?'n':'s').join(''),engine,fragments),
    ...values.map(value=>value[2]===undefined?undefined:scientificRow(value[2],engine,fragments))]);
  if(!frame||tails.some(tail=>tail===null))return null;
  const rows=[];
  for(const [index,[,mantissa]] of values.entries()){
    let width=0;
    const items=[];
    for(const character of mantissa){
      const fragment=fragments[character];
      if(!fragment||fragment.items.length!==1)return null;
      items.push(glyph(fragment.items[0],width,0));
      width+=fragment.width;
    }
    const tail=tails[index];
    if(tail){
      for(const item of tail.items.slice(1))items.push(glyph(item,width-one.width,0));
      width+=tail.width-one.width;
    }
    rows.push({width,items});
  }
  const contentWidth=Math.max(...rows.map(row=>row.width)),delta=contentWidth-frame.widest;
  const items=frame.box.items.slice(0,frame.delimiters).map(item=>glyph(item,0,0));
  for(const [index,row] of rows.entries()){
    const offset=frame.left+(contentWidth-row.width)/2;
    for(const item of row.items)items.push(glyph(item,offset,frame.baselines[index]));
  }
  for(const item of frame.box.items.slice(-frame.delimiters))items.push(glyph(item,delta,0));
  return {width:frame.box.width+delta,height:frame.box.height,depth:frame.box.depth,items,complete:true,diagnostics:[]};
}
// The live readout writes one shared scientific suffix after the matrix.
const sharedCoordinateSuffixes = new Map();
export async function composeSharedCoordinateBox(source,engine,fragments=tickFragments,templates=coordinateTemplates){
  if(typeof source!=='string'||source.length>256)return null;
  const match=/^(\\begin\{pmatrix\}(.+)\\end\{pmatrix\})(\\cdot 10\^\{(-?\d+)\})$/.exec(source);
  if(!match)return null;
  const body=composeNativeCoordinateBox(match[1],fragments,templates);
  if(!body)return null;
  const count=match[2].split(String.raw`\\`).length;
  const probe=String.raw`\begin{pmatrix}`+Array(count).fill('1').join(String.raw`\\`)+String.raw`\end{pmatrix}`;
  const tail=await templateOnce(sharedCoordinateSuffixes,count+':'+match[4],async()=>{
    const [bare,full]=await Promise.all([engine(probe),engine(probe+match[3])]);
    if(!bare?.complete||!full?.complete||bare.diagnostics?.length||full.diagnostics?.length||
       full.items.length<=bare.items.length||full.items.some(item=>item.kind!=='glyph'))return null;
    const unchanged=bare.items.every((item,i)=>{
      const other=full.items[i];
      return item.key===other.key&&near(item.x,other.x)&&near(item.y,other.y)&&
        (item.sx??1)===(other.sx??1)&&(item.sy??1)===(other.sy??1);
    });
    if(!unchanged)return null;
    return {bare,full,items:full.items.slice(bare.items.length)};
  });
  if(!tail)return null;
  const delta=body.width-tail.bare.width;
  return {...body,width:tail.full.width+delta,height:Math.max(body.height,tail.full.height),
    depth:Math.max(body.depth,tail.full.depth),items:body.items.concat(tail.items.map(({key,x,y,sx,sy})=>
      ({kind:'glyph',key,x:x+delta,y,sx,sy})))};
}
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
/** Normal UI installation. Immutable installed code is reusable; each new math
 * source still enters the genuine current VKF parser/layout engine. No seed boxes.
 * Called lazily from an actual evaluated standalone-math text, never prewarmed.
 */
export async function installCurrentWasmMathLabels({VfDisplay=globalThis.VfDisplay,
 producerURL=new URL('../../../../runtime/vf-ui/artifacts/current-labels/producer.json',import.meta.url),
 mappingURL=new URL('../../../../runtime/vf-ui/artifacts/current-labels/native-mapping/bundle.json',import.meta.url),fetch:fetcher=globalThis.fetch,prepare=false}={}){
 const started=performance.now(),results=[];let producer,typography,uninstall;
 async function json(url,pin){const r=await fetcher(url,{cache:'no-store'});if(!r.ok)throw Error('CURRENT_MATH_RESOURCE_FETCH');const bytes=await r.arrayBuffer();if(pin&&await digest(bytes)!==pin)throw Error('CURRENT_MATH_RESOURCE_CHANGED');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
 try{
  const [descriptor,bundle]=await Promise.all([json(producerURL),json(mappingURL)]);
  if(descriptor.identity.catalogSha256!==bundle.identity.catalogSha256||descriptor.identity.resourceClosureSha256!==bundle.identity.resourceClosureSha256)throw Error('CURRENT_MATH_RESOURCE_CLOSURE');
  const files=Object.fromEntries(Object.entries(descriptor.files).map(([k,v])=>[k,{...v,url:new URL(v.url,producerURL).href}]));
  const preparedLayoutIdentity={"compilerSha256":"03d6b2f014709e4a01ace7bfbb5651e2bebf81a4168e5389d2a5d3d64c56f960","programSha256":"096a0260496a573e05588361a99b99741bca16b0e6b5240d87bd2bd4eb97309f","compilerSourceBinding":"da110a26af2ed48222b3276b9f22839c5476d8a34a63a8bb1b3332b3ed6594ad","entrySourceSha256":"2c5ddded9cc1c670b97ff0c3190c5cd8777eb3c6cad0e6d2204b9d2fc45aef67","catalogSha256":"eeddf061d04e34b23fea33cc6ac1fe971ac657497b1164ea8ff864d3c5923f4a","resourceClosureSha256":"e6d24276d35a3d8fd1c87ab5f288e581e91ee4c5f1ac2a2a8c76914b395ce669","sourceClosureSha256":"aeb5c14dab45a113615377ea3fa5f8120ab3767699f2dce4b1b3aa688d086173","wasmSha256":"096a0260496a573e05588361a99b99741bca16b0e6b5240d87bd2bd4eb97309f","manifestSha256":"7dd783d4693f552a49533d86f8a8b09a9d569c55a56a7d915abbf163b7fd440e","target":"wasm"};
  const exact=(Object.keys(descriptor.identity).length===Object.keys(preparedLayoutIdentity).length &&
    Object.entries(preparedLayoutIdentity).every(([k,v])=>descriptor.identity[k]===v));
  const boxes=exact ? {"x (room widths)":{"kind":"fresh-current-vkf-label-output","source":"x (room widths)","box":{"width":66.64554919053549,"height":7.471980074719801,"depth":2.4906600249066004,"items":[{"kind":"glyph","color":null,"key":"text/x","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":5.6939178082191795},{"kind":"glyph","color":null,"key":"text/(","texOrigin":{"schema":"native-tex-node/1","node":2,"start":2,"end":3,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":2,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":5.6939178082191795,"y":0,"flowX":5.6939178082191795,"flowWidth":3.874371108343712},{"kind":"glyph","color":null,"key":"text/r","texOrigin":{"schema":"native-tex-node/1","node":3,"start":3,"end":4,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":4,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":9.568288916562892,"y":0,"flowX":9.568288916562892,"flowWidth":4.77147696139477},{"kind":"glyph","color":null,"key":"text/o","texOrigin":{"schema":"native-tex-node/1","node":4,"start":4,"end":5,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":6,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":14.339765877957662,"y":0,"flowX":14.339765877957662,"flowWidth":4.829120797011208},{"kind":"glyph","color":null,"key":"text/o","texOrigin":{"schema":"native-tex-node/1","node":5,"start":5,"end":6,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":8,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":19.16888667496887,"y":0,"flowX":19.16888667496887,"flowWidth":4.829120797011208},{"kind":"glyph","color":null,"key":"text/m","texOrigin":{"schema":"native-tex-node/1","node":6,"start":6,"end":7,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":10,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":23.998007471980078,"y":0,"flowX":23.998007471980078,"flowWidth":8.747337484433375},{"kind":"glyph","color":null,"key":"text/w","texOrigin":{"schema":"native-tex-node/1","node":7,"start":8,"end":9,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":12,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":32.745344956413454,"y":0,"flowX":32.745344956413454,"flowWidth":7.400498132004983},{"kind":"glyph","color":null,"key":"text/i","texOrigin":{"schema":"native-tex-node/1","node":8,"start":9,"end":10,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":14,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":40.14584308841844,"y":0,"flowX":40.14584308841844,"flowWidth":3.4322590286425902},{"kind":"glyph","color":null,"key":"text/d","texOrigin":{"schema":"native-tex-node/1","node":9,"start":10,"end":11,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":16,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":43.57810211706103,"y":0,"flowX":43.57810211706103,"flowWidth":5.185414694894147},{"kind":"glyph","color":null,"key":"text/t","texOrigin":{"schema":"native-tex-node/1","node":10,"start":11,"end":12,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":18,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":48.76351681195518,"y":0,"flowX":48.76351681195518,"flowWidth":3.597618929016189},{"kind":"glyph","color":null,"key":"text/h","texOrigin":{"schema":"native-tex-node/1","node":11,"start":12,"end":13,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":20,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":52.36113574097136,"y":0,"flowX":52.36113574097136,"flowWidth":5.740054794520549},{"kind":"glyph","color":null,"key":"text/s","texOrigin":{"schema":"native-tex-node/1","node":12,"start":13,"end":14,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":22,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":58.10119053549191,"y":0,"flowX":58.10119053549191,"flowWidth":4.6699875466998755},{"kind":"glyph","color":null,"key":"text/)","texOrigin":{"schema":"native-tex-node/1","node":13,"start":14,"end":15,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":24,"parserSource":"x (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":62.77117808219178,"y":0,"flowX":62.77117808219178,"flowWidth":3.874371108343712}],"diagnostics":[],"atoms":13,"complete":true,"nextEquationNumber":1,"equationReferences":{}}},"y (room widths)":{"kind":"fresh-current-vkf-label-output","source":"y (room widths)","box":{"width":66.19357409713574,"height":7.471980074719801,"depth":2.4906600249066004,"items":[{"kind":"glyph","color":null,"key":"text/y","texOrigin":{"schema":"native-tex-node/1","node":1,"start":0,"end":1,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":0,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":0,"y":0,"flowX":0,"flowWidth":5.2419427148194275},{"kind":"glyph","color":null,"key":"text/(","texOrigin":{"schema":"native-tex-node/1","node":2,"start":2,"end":3,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":2,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":5.2419427148194275,"y":0,"flowX":5.2419427148194275,"flowWidth":3.874371108343712},{"kind":"glyph","color":null,"key":"text/r","texOrigin":{"schema":"native-tex-node/1","node":3,"start":3,"end":4,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":4,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":9.11631382316314,"y":0,"flowX":9.11631382316314,"flowWidth":4.77147696139477},{"kind":"glyph","color":null,"key":"text/o","texOrigin":{"schema":"native-tex-node/1","node":4,"start":4,"end":5,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":6,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":13.88779078455791,"y":0,"flowX":13.88779078455791,"flowWidth":4.829120797011208},{"kind":"glyph","color":null,"key":"text/o","texOrigin":{"schema":"native-tex-node/1","node":5,"start":5,"end":6,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":8,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":18.716911581569118,"y":0,"flowX":18.716911581569118,"flowWidth":4.829120797011208},{"kind":"glyph","color":null,"key":"text/m","texOrigin":{"schema":"native-tex-node/1","node":6,"start":6,"end":7,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":10,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":23.546032378580325,"y":0,"flowX":23.546032378580325,"flowWidth":8.747337484433375},{"kind":"glyph","color":null,"key":"text/w","texOrigin":{"schema":"native-tex-node/1","node":7,"start":8,"end":9,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":12,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":32.2933698630137,"y":0,"flowX":32.2933698630137,"flowWidth":7.400498132004983},{"kind":"glyph","color":null,"key":"text/i","texOrigin":{"schema":"native-tex-node/1","node":8,"start":9,"end":10,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":14,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":39.693867995018685,"y":0,"flowX":39.693867995018685,"flowWidth":3.4322590286425902},{"kind":"glyph","color":null,"key":"text/d","texOrigin":{"schema":"native-tex-node/1","node":9,"start":10,"end":11,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":16,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":43.126127023661276,"y":0,"flowX":43.126127023661276,"flowWidth":5.185414694894147},{"kind":"glyph","color":null,"key":"text/t","texOrigin":{"schema":"native-tex-node/1","node":10,"start":11,"end":12,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":18,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":48.311541718555425,"y":0,"flowX":48.311541718555425,"flowWidth":3.597618929016189},{"kind":"glyph","color":null,"key":"text/h","texOrigin":{"schema":"native-tex-node/1","node":11,"start":12,"end":13,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":20,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":51.90916064757161,"y":0,"flowX":51.90916064757161,"flowWidth":5.740054794520549},{"kind":"glyph","color":null,"key":"text/s","texOrigin":{"schema":"native-tex-node/1","node":12,"start":13,"end":14,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":22,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":57.64921544209216,"y":0,"flowX":57.64921544209216,"flowWidth":4.6699875466998755},{"kind":"glyph","color":null,"key":"text/)","texOrigin":{"schema":"native-tex-node/1","node":13,"start":14,"end":15,"kind":"glyph"},"texEmission":{"schema":"native-document-math-emission/1","command":24,"parserSource":"y (room widths)","offsetUnit":"utf8","sourceRole":"post-frontend-parser-input","originalSourceQualified":false,"originAvailable":true},"x":62.31920298879203,"y":0,"flowX":62.31920298879203,"flowWidth":3.874371108343712}],"diagnostics":[],"atoms":13,"complete":true,"nextEquationNumber":1,"equationReferences":{}}}} : {};
  const [vectors,binding]=await Promise.all(['vectors','binding'].map(k=>json(new URL(bundle.files[k].url,mappingURL),bundle.files[k].sha256)));
  const abort=new AbortController();let loading;
  const acquire=()=>loading??=loadCurrentWasmLabelProducer({...descriptor,files,fetch:fetcher,signal:abort.signal})
    .then(value=>{
      if(abort.signal.aborted){value.close();throw abort.signal.reason;}
      producer=value;
      return value;
    },error=>{
      if(!abort.signal.aborted)loading=undefined;
      throw error;
    });
  typography=createCurrentNativeTypography({boxes,vectors,binding,identity:descriptor.identity,typeset:async(run,pins)=>{const at=performance.now();
  const engine=async source=>{
    const answer=await (await acquire()).typeset({...run,source},pins);
    return JSON.stringify(answer?.identity)===JSON.stringify(pins) && answer.source===source ? answer.box : null;
  };
  const composed=descriptor.files.wasm.sha256==='096a0260496a573e05588361a99b99741bca16b0e6b5240d87bd2bd4eb97309f'
    && descriptor.identity.catalogSha256==='eeddf061d04e34b23fea33cc6ac1fe971ac657497b1164ea8ff864d3c5923f4a'
    ? (/^-?\d+(\.\d+)?$/.test(run.source) ? composeNumericTick(run.source) : composeNativeCoordinateBox(run.source,tickFragments,coordinateTemplates)
        ?? await composeSharedCoordinateBox(run.source,engine) ?? await composeExponentTick(run.source,engine) ?? await composeScientificCoordinateBox(run.source,engine)) : null;
  const result=composed ? {source:run.source,identity:descriptor.identity,box:composed} : await (await acquire()).typeset(run,pins);if(globalThis.panTrace){
  (globalThis.vkfOrbitLayouts??=[]).push({source:run.source,start:at-panTrace.start,ms:performance.now()-at});
}if(results.length>=LIVE_NATIVE_FORMULA_LIMIT)results.shift();results.push({source:run.source,box:result.box,roundtripMs:performance.now()-at,timing:result.timing});return result;}});
  if(prepare) await acquire();
  typography=motionTypography(typography);
  uninstall=installCurrentNativeLabels({VfDisplay,typography,rendererFactory:createTiledNativeLabelRenderer});
  let closing;
  // Keep the native outlines for a small working set of moving ticks.
  const paths = new Map();
  function tickPath(source) {
    const cached = paths.get(source);
    if (!cached || cached.path) return cached;
    const {items,width,height,depth}=cached.box;
    const path=new Path2D();
    for (const item of items) {
      if (item.kind==='rule') path.rect(item.x,item.y,item.width,item.height);
      else {
        const glyph=typography.vectors.paths[typography.vectors.keys[item.key]];
        const commands=nativeOutlineCommands(glyph.operators);
        path.addPath(new Path2D(commands.map(c=>c.join(' ')).join(' ')),
          new DOMMatrix([item.sx??1,0,0,item.sy??1,item.x,item.y]));
      }
    }
    const result={path,width,height,depth};
    paths.set(source,result);
    return result;
  }
  return Object.freeze({tickPath,identity:descriptor.identity,setupMs:performance.now()-started,results,statistics:()=>typography.stats(),async measureMathSource(source,outline=false){
    if (outline && paths.has(source)) return tickPath(source);
    const lease=await typography.prepare({kind:'math',source});
    if (!paths.has(source) && (outline || (!source.includes('pmatrix') && lease.box.items.length<=64))) {
      if (paths.size>=256) paths.delete(paths.keys().next().value);
      paths.set(source,{box:lease.box});
    }
    try{return outline ? tickPath(source) : {width:lease.box.width,height:lease.box.height,depth:lease.box.depth};}finally{lease.release();}
  },close(){return closing??=(async()=>{await uninstall();await VfDisplay.joinNativeLabelCleanup();typography.close();abort.abort();producer?.close();results.length=0;})();}});
 }catch(error){await uninstall?.();typography?.close();producer?.close();throw error;}
}
