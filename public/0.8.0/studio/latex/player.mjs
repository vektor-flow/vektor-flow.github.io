import {nativeViews} from './native-view.mjs';
import {renderer} from './ink-gpu.mjs';
const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas'),nav=document.querySelector('nav');
const range=$('time'),play=$('play'),message=$('message');
function fail(error){
  message.hidden=false;message.textContent=error.message;console.error(error);
}
const ease=t=>t<=.5?2*t*t:1-2*(1-t)**2;
async function start(){
  const query=new URLSearchParams(location.search);
  const offset=Number(query.get('step'));
  const part=Number(query.get('part'));
  const graphics=part===6,wave=part===7,studyMode=graphics||wave;
  // The compiler installs VKF widget listeners on document. The study
  // controls are local HTML and have no compiled event program.
  if(studyMode)for(const node of document.querySelectorAll('#deck,#program,#wave-color'))
    for(const type of ['click','input'])node.addEventListener(type,e=>e.stopPropagation());
  let prepared;
  if(wave){
    document.body.classList.add('waves');
    document.title='Text waves · Vektor Flow';
    document.querySelector('.brand span').textContent='Text waves';
    $('timing').value='linear';
    message.textContent='Typesetting labels…';
  }
  if(graphics){
    document.body.classList.add('graphics');
    document.title='2D Graphics · Vektor Flow';
    document.querySelector('.brand span').textContent='2D Graphics';
    message.textContent='Preparing VKF views…';
    $('plot').hidden=false;
  }
  const [{sections:ink,smoke,shapes,solver},study]=await Promise.all([
    fetch('ink.json').then(r=>r.json()),
    wave?import('./waves.mjs?v=flat2').then(m=>m.waves(canvas,warm)):
    graphics?import('./graphics.mjs').then(m=>m.graphics($('plot'),offset,fail)):fetch('native.json').then(r=>r.json())
  ]);
  ink.push(smoke);
  const sections=studyMode?[study.section]:ink;
  const requested=studyMode?0:Math.max(0,part-1);
  const states=sections.flatMap(({scene},section)=>{
    if((!wave&&scene.transition!=='morph')||!(scene.duration>0))throw Error('Missing VKF morph transition');
    return scene.views.map(({texts},i)=>({tex:texts.length?texts[0].text.slice(2,-2):null,i,section}));
  });
  const native=studyMode?null:await nativeViews(states,shapes,study);
  const surface=graphics?$('plot'):canvas;
  const draw=studyMode?study.draw:renderer(canvas,native);
  let last=states.length-1;
  const worker=studyMode?null:new Worker('planner.mjs',{type:'module'});
  worker?.postMessage({states,shapes});
  const pending=new Map(),cache=new Map();
  let serial=0;
  if(worker)worker.onerror=fail;
  if(worker)worker.onmessage=({data:{id,path,error}})=>{
    const task=pending.get(id);pending.delete(id);
    if(error)task.reject(Error(error));else task.resolve(path);
  };
  function request(params){
    return new Promise((resolve,reject)=>{
      const id=++serial;
      pending.set(id,{resolve,reject});
      worker.postMessage({id,...params});
    });
  }
  function route(from,to){
    const key=from+'/'+to;
    if(cache.has(key))return cache.get(key);
    const task=studyMode?study.route(from,to):request({from,to}).then(path=>Object.assign(path,{from,to}));
    if(cache.size>=6)cache.delete(cache.keys().next().value);
    cache.set(key,task);
    return task;
  }
  const first=section=>states.findIndex(s=>s.section===section);
  const valid=Number.isInteger(offset)&&offset>0&&offset<sections[requested]?.states.length;
  const initial=Math.max(0,first(requested))+(valid?offset:0);
  let thermal=!studyMode&&query.get("heat")==="1",continuous=true,edge,q=0,playing=true,direction=1,trace=false,busy=false,previous=0,hold=0,version=0;
  function label({i,section,tex}){
    if(studyMode)return study.section.states[i];
    if(section===0)return tex;
    if(section===2||section===4)return tex.slice(8,-1).replace('\\ ',' ');
    if(i%2===0)return (section===1?'Polynomial ':'Integral ')+(1+i/2);
    return section===1?'Factors '+(1+(i-1)/2):tex;
  }
  function button(text,action){
    const el=document.createElement('button');el.textContent=text;el.onclick=action;return el;
  }
  const tabs=ink.map((s,i)=>button(s.name,()=>{
    if(studyMode)location.assign('?part='+(i+1));else select(first(i));
  }));
  nav.append(...tabs);
  nav.prepend(button('Embeddings',()=>location.assign('embeddings.html')));
  const graphicTab=button('2D Graphics',()=>{
    if(graphics)select(0);else window.open('?part=6','_blank','noopener');
  });
  if(!studyMode)graphicTab.title='Open 2D Graphics in another tab';
  const waveTab=button('Text waves',()=>{
    if(wave)select(0);else window.open('?part=7','_blank','noopener');
  });
  tabs.at(-1).before(graphicTab,waveTab);
  waveTab.setAttribute('aria-current',wave);
  graphicTab.setAttribute('aria-current',graphics);
  const dialog=document.querySelector('dialog');
  dialog.querySelector('pre').textContent=solver.source;
  $('results').textContent='VKF output   '+solver.answers.join('   ·   ');
  $('solver').onclick=()=>{pause();dialog.showModal()};
  $('close').onclick=()=>dialog.close();
  function controls(){
    $('icon').setAttribute('d',playing?'M6 4h4v16H6zM14 4h4v16h-4z':'M6 4v16l13-8z');
    play.setAttribute('aria-label',playing?'Pause':'Play');
  }
  function chapters(section){
    const name=sections[section].name;
    if($('steps').dataset.section===name)return;
    $('steps').dataset.section=name;
    tabs.forEach((el,i)=>el.setAttribute('aria-current',!studyMode&&i===section));
    const offset=first(section);
    $('steps').replaceChildren(...sections[section].states.map((s,i)=>button(label(states[offset+i]),()=>select(offset+i))));
    $('solver').hidden=section!==3;
  }
  const inputs=[$('from'),$('to')],feedback=$('feedback');
  let timer;
  const recent=new Map();
  function preview(input,key){
    const img=input.nextElementSibling;
    img.src=native(key,276,108).toDataURL();img.hidden=false;
  }
  // Load only VKF's label producer. Installing the full retained scene
  // here would give its document handlers ownership of the editor keys.
  async function prepareLabels(){
    const [{installCurrentWasmMathLabels},{installInlineLabelResources}]=await Promise.all([
      import('../runtime-v2/vf-ui/native-labels/vf-current-wasm-math-labels.mjs'),
      import('../runtime-v2/inline-label-resources.mjs')
    ]);
    return installCurrentWasmMathLabels({
      VfDisplay:{setNativeLabelRendererFactory(){}},prepare:true,fetch:await installInlineLabelResources()
    });
  }
  function warm(){
    return prepared??=prepareLabels().catch(error=>{prepared=null;throw error});
  }
  async function typeset(tex){
    if(recent.has(tex))return recent.get(tex);
    if(!tex||tex.split('{').length!==tex.split('}').length)throw Error('Incomplete TeX');
    let shape=Object.hasOwn(shapes,tex)?shapes[tex]:null,label;
    if(!shape){
      await warm();
      ({shape,label}=await (await import('../glyphs.mjs')).nativeInk(tex));
    }
    if(shape.glyphs>64)throw Error('Use up to 64 typeset symbols per label');
    const section=shape.glyphs===1?0:3;
    const batch=await native.prepare({tex,section,shape,label});
    const result={tex,shape,section,batch};
    if(recent.size>=8)recent.delete(recent.keys().next().value);
    recent.set(tex,result);
    return result;
  }
  async function edit(token){
    const tex=inputs.map(el=>el.value.trim().replace(/^\$\$(.*)\$\$$|^\$(.*)\$$/,'$1$2').trim());
    try{
      const empty=!tex[1];
      const carry=edge.path.from.tex===tex[0]&&
        (edge.path.mode==='Evaporate'&&q>0||edge.path.mode==='Condense'&&q<1);
      const views=await Promise.all(tex.map(async(text,i)=>{
        if(i===1&&empty)return typeset(tex[0]);
        const view=await typeset(text);
        if(version===token)preview(inputs[i],view);
        return view;
      }));
      if(version!==token)return;
      feedback.textContent='Planning…';
      const custom=views.map(({tex,section,shape})=>({tex,section,shape}));
      const smoke=empty?'Evaporate':carry?'Condense':states[edge.from].section===4?'Smoke':null;
      const path=await request({custom,smoke});
      if(version!==token)return;
      [path.from,path.to]=views;
      edge={from:edge.from,to:edge.to,path,custom:true};
      q=0;continuous=false;feedback.textContent='';
      paint();run(1);
    }catch(error){
      if(version===token)feedback.textContent=error.message.startsWith('Use up')?error.message:
        'Check the TeX in both fields. The previous pair is still available.';
    }
  }
  for(const input of inputs){
    input.onpointerenter=()=>warm().catch(()=>{});
    input.onfocus=()=>{pause();warm().catch(()=>{})};
    input.oninput=()=>{
      if(!edge)return;
      busy=false;pause();clearTimeout(timer);
      input.nextElementSibling.hidden=true;
      canvas.style.visibility='';message.hidden=true;
      feedback.textContent='Typesetting…';
      const token=++version;
      timer=setTimeout(()=>edit(token),75);
    };
    input.onkeydown=e=>{
      if(e.key==='Enter'){clearTimeout(timer);edit(++version)}
    };
  }
  function paint(){
    if(!edge||busy)return;
    const {from,to,path}=edge;
    const t=$('timing').value==='linear'?q:ease(q);
    if(wave)draw(path,t,$('wave-color').value==='glyph');
    else draw(path,t,trace,thermal);
    surface.dataset.duration=sections[states[from].section].scene.duration;
    if(!studyMode){
      $('mode').textContent=path.mode;
      canvas.dataset.mode=path.mode;
    }
    range.value=q;range.style.setProperty('--progress',q*100+'%');
    $('clock').textContent=Math.round(100*q)+'%';
    if(edge.custom){
      $('source').hidden=$('solver').hidden=true;
      if($('steps').dataset.section!=='custom')$('steps').replaceChildren(...['From','To'].map((text,i)=>{
        const el=button(text,()=>{pause();q=i;paint()});
        return el;
      }));
      $('steps').dataset.section='custom';
      [...$('steps').children].forEach((el,i)=>el.setAttribute('aria-current',q===i));
      canvas.dataset.edge='custom';canvas.dataset.progress=String(q);
      canvas.dataset.samples=String(path.routes.length/4);
      const caption=path.mode==='Evaporate'?path.from.tex+' → smoke':
        path.mode==='Condense'?'Smoke → '+path.to.tex:path.from.tex+' → '+path.to.tex;
      $('pair').textContent=caption;surface.setAttribute('aria-label',caption);
      return;
    }
    const current=states[q===1?to:from];
    chapters(current.section);
    [...$('steps').children].forEach((el,i)=>{
      el.setAttribute('aria-current',i===current.i);
      el.dataset.end=String(q<1&&states[to].section===current.section&&i===states[to].i);
    });
    surface.dataset.edge=from+'-'+to;surface.dataset.progress=String(q);
    if(!studyMode)canvas.dataset.samples=String(path.routes.length/4);
    if(wave){
      $('pair').textContent=label(current)+' · '+study.section.scene.duration+' s';
      surface.setAttribute('aria-label',path.rows.map(r=>r.text).join(' '));
      return;
    }
    const changing=states[to].section!==states[from].section;
    const exercise=current.section===1||current.section===3;
    const caption=changing?'Next · '+sections[states[to].section].name:
      exercise&&states[to].i%2===0?'Next · '+label(states[to]):label(states[from])+' → '+label(states[to]);
    $('pair').textContent=caption;surface.setAttribute('aria-label',caption);
  }
  function pause(){playing=false;controls()}
  function run(dir,delay=0){
    playing=true;direction=dir;hold=delay;previous=performance.now();controls();
  }
  function select(index){
    if(wave){
      load(index,index).catch(fail);continuous=true;run(1);return;
    }
    const end=states[index].i===sections[states[index].section].states.length-1;
    load(end?index-1:index,end?index:index+1,end?1:0).catch(fail);
    continuous=true;
    if(end)pause();else run(1,850);
  }
  async function load(from,to,at=0){
    busy=true;const token=++version;
    clearTimeout(timer);feedback.textContent='';$('source').hidden=false;
    if(!studyMode)for(const [i,index] of [from,to].entries()){
      inputs[i].value=states[index].tex;
      preview(inputs[i],index);
    }
    const current=states[at===1?to:from];
    chapters(current.section);
    const url=new URL(location.href);
    url.searchParams.set('part',studyMode?part:current.section+1);
    url.searchParams.set('step',current.i);
    history.replaceState(null,'',url);
    const delay=setTimeout(()=>{
      if(token!==version||edge)return;
      message.hidden=false;canvas.style.visibility='hidden';
    },120);
    const path=await route(from,to);
    clearTimeout(delay);
    if(token!==version)return;
    edge={from,to,path};q=at;
    canvas.style.visibility='';message.hidden=true;busy=false;previous=performance.now();paint();
    if(to<last)route(wave?to+1:to,to+1).catch(fail);
  }
  function step(dir,automate=false){
    if(!edge||busy)return;
    if(edge.custom){
      continuous=false;
      if(dir===1&&q===1||dir===-1&&q===0)dir=-dir;
      run(dir);return;
    }
    if(wave){
      select((edge.from+dir+states.length)%states.length);
      continuous=automate;return;
    }
    continuous=automate;
    if(dir===1&&q===1){
      if(edge.to===last)return select(0);
      load(edge.to,edge.to+1).catch(fail);
    }else if(dir===-1&&q===0){
      if(!edge.from)return pause();
      load(edge.from-1,edge.from,1).catch(fail);
    }
    run(dir);
  }
  play.onclick=()=>{
    if(playing)return pause();
    if(wave){if(q===1)q=0;continuous=true;run(1);return}
    step(q===0||q===1?1:direction,true);
  };
  for(const [id,delta] of Object.entries(sections[0].scene.navigation))
    $(id).onclick=()=>{if(edge)step(delta)};
  $('timing').onchange=paint;
  if(wave){
    const color=$('wave-color');
    color.hidden=false;
    if(query.get('color')==='glyph')color.value='glyph';
    color.onchange=()=>{
      const url=new URL(location.href);
      url.searchParams.set('color',color.value);
      history.replaceState(null,'',url);
      paint();
    };
    const dialog=$('program'),editor=$('wave-editor'),input=editor.querySelector('textarea');
    const original=study.section.program,submit=$('run-wave'),reset=$('reset-wave');
    dialog.querySelector('pre').hidden=true;editor.hidden=false;input.value=original;
    reset.onclick=()=>{input.value=original;$('diagnostic').textContent=''};
    dialog.oncancel=e=>{if(submit.disabled)e.preventDefault()};
    submit.onclick=async()=>{
      submit.disabled=reset.disabled=input.readOnly=$('dismiss').disabled=true;
      submit.textContent='Compiling…';$('diagnostic').textContent='';
      try{
        const plans=await study.run(input.value);
        cache.clear();
        states.length=0;
        plans.forEach((plan,i)=>{
          cache.set(i+'/'+i,Promise.resolve(plan));states.push({i,section:0});
        });
        last=states.length-1;
        delete $('steps').dataset.section;
        dialog.close();select(Math.min(edge.from,last));
      }catch(error){$('diagnostic').textContent=error.message}
      finally{
        submit.disabled=reset.disabled=input.readOnly=$('dismiss').disabled=false;
        submit.textContent='Run VKF';
      }
    };
  }
  $('source').onclick=()=>{
    if(!edge)return;
    pause();
    if(!wave)$('program').querySelector('pre').textContent=sections[states[q===1?edge.to:edge.from].section].program;
    $('program').showModal();
  };
  $('dismiss').onclick=()=>$('program').close();
  function modes(){
    $('trace').setAttribute('aria-pressed',trace);$('origin').hidden=!trace;
    $('heat').setAttribute('aria-pressed',thermal);$('scale').hidden=!thermal;
    paint();
  }
  $('trace').onclick=()=>{trace=!trace;thermal=false;modes()};
  $('heat').onclick=()=>{thermal=!thermal;trace=false;modes()};
  modes();
  range.oninput=()=>{if(!edge||busy)return;pause();q=Number(range.value);paint()};
  document.onkeydown=e=>{
    if(inputs.includes(e.target)||dialog.open||$('program').open||e.target.tagName==='SELECT')return;
    if(e.target===range&&e.key.startsWith('Arrow'))return;
    if(e.code==='Space'){e.preventDefault();play.click()}
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}
  };
  new ResizeObserver(paint).observe(wave?surface.parentElement:surface);
  function frame(now){
    const dt=Math.max(0,Math.min(70,now-previous))*Number($('speed').value);
    previous=now;
    if(playing&&!busy&&edge){
      if(hold>0)hold-=dt;
      else if(q===(direction===1?1:0)){
        if(!continuous||trace||direction<0&&edge.from===0||!wave&&direction>0&&edge.to===last)pause();
        else step(direction,true);
      }else{
        const section=states[edge.from].section;
        const duration=sections[section].scene.duration*1000;
        q=Math.min(1,Math.max(0,q+direction*dt/duration));paint();
        if(q===(direction===1?1:0)){
          if(!continuous||trace)pause();
          else hold=section===0?480:950;
        }
      }
    }
    if(!playing&&edge?.path.gas&&(q>0&&q<1||q===1&&edge.path.mode==='Evaporate'||q===0&&edge.path.mode==='Condense'))draw(edge.path,$('timing').value==='linear'?q:ease(q),trace,thermal);
    requestAnimationFrame(frame);
  }
  select(initial);requestAnimationFrame(frame);
}
start().catch(fail);
