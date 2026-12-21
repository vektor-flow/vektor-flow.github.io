import {curvePlot} from './curve-plot.mjs';
import {curvatureStats} from './curvature.mjs';
export { progress, symmetricEdge } from "./path-clock.mjs";
const groups = [
  [
    "Geometry",
    [
      [1, 2],
      [2, 3],
      [3, 4],
      [23, 24],
      [24, 25],
      [5, 6],
      [20, 21],
      [21, 22],
    ],
  ],
  [
    "LaTeX",
    [
      [9, 10],
      [26, 27],
      [28, 29],
      [30, 31],
      [32, 33],
      [34, 35],
      [35, 36],
      [37, 38],
      [39, 40],
      [17, 18],
      [18, 19],
    ],
  ],
  [
    "Graphs",
    [
      [41, 42],
      [42, 43],
      [43, 44],
      [44, 45],
      [45, 46],
      [46, 47],
      [47, 48],
      [11, 14],
      [12, 13],
    ],
  ],
];
export function gallery(views, load, followEdge) {
  const bar = document.querySelector("#gallery"),
    select = bar.querySelector("select");
  select.replaceChildren();
  const pairs = [];
  const simple=!!(views[0].profile||views[0].mixed);
  const toggle=document.createElement("a");
  toggle.textContent=simple?"Full gallery":"Contact studies";
  toggle.href=simple?"?from=1&to=2":"?studies=1&from=1&to=2";
  toggle.style.cssText="color:#67dacf;font-size:13px;white-space:nowrap";
  bar.querySelectorAll("a").forEach(a=>a.remove());
  const switcher=toggle.cloneNode();
  switcher.textContent=views[0].mixed?"Contact studies":"Mixed scenes";
  switcher.href=views[0].mixed?"?studies=1&from=1&to=2":"?studies=mixed&from=1&to=2";
  bar.append(toggle,switcher);
  const list=simple?[[views[0].mixed?"Mixed":"Contact",views.map((_,i)=>[i+1,(i+1)%views.length+1])]]:groups;
  for (const [label, edges] of list) {
    const group = document.createElement("optgroup");
    group.label = label;
    for (const [a, b] of edges) {
      if (!views[a - 1] || !views[b - 1]) continue;
      pairs.push([a - 1, b - 1]);
      group.append(
        new Option(
          pairs.length +
            " · " +
            label.split(" ")[0] +
            " / " +
            views[a - 1].view_name +
            " → " +
            views[b - 1].view_name,
          pairs.length - 1,
        ),
      );
    }
    select.append(group);
  }
  bar.hidden = !pairs.length;
  // Keep the 28 authored examples intact. When successive examples do
  // not share an endpoint, traverse the gap as a reversible edge too.
  const path = [];
  for (const [i, pair] of pairs.entries()) {
    path.push(pair);
    const next = pairs[(i + 1) % pairs.length];
    if (pair[1] !== next[0]) path.push([pair[1], next[0]]);
  }
  let current = -1;
  select.onchange = () => load(...pairs[+select.value], 1);
  for (const button of bar.querySelectorAll("button"))
    button.onclick = () => {
      const delta = Number(button.dataset.step);
      if (followEdge(delta) || !path.length) return;
      const i = (current + delta + path.length) % path.length;
      load(...path[i], delta);
    };
  return (from, to) => {
    current = path.findIndex(([a,b]) => a === from && b === to);
    const i = pairs.indexOf(path[current]);
    select.querySelector("option[data-connection]")?.remove();
    if (i < 0) {
      const option = new Option(views[from].view_name+" → "+views[to].view_name, "connection");
      option.dataset.connection = "";
      option.disabled = true;
      select.append(option);
      option.selected = true;
    } else select.selectedIndex = i;
    const url = new URL(location.href);
    if(views[0].mixed)url.searchParams.set("studies","mixed");
    url.searchParams.set("from", from + 1);
    url.searchParams.set("to", to + 1);
    history.replaceState(null, "", url);
  };
}
export const ease = (q) => (q < 0.5 ? 2 * q * q : 1 - 2 * (1 - q) ** 2);

import { temporal } from "./temporal.mjs";
import { embedding } from "./embedding.mjs";
import {pixelDisplay} from './radial.mjs';
import {ready as gpuReady} from './appearance.mjs';
import { inkMoments } from "./ink-moments.mjs";
// Derive velocities from actual neighboring timestamps, including after
// a reverse or scrub. No derivative crosses a missing segment.
function objectSeries(points,mode,duration){
  const rows=points.map(p=>({q:p.q,id:p.id,data:{}}));
  if(!points.length)return rows;
  for(const key of Object.keys(points[0].objects)){
    const pos=points.map(p=>p.objects[key]);
    if(pos.some(v=>!v||!v.every(Number.isFinite)))continue;
    const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    const arc=[0],speed=[],vel=[];
    for(let i=1;i<pos.length;i++){
      const dt=(points[i].q-points[i-1].q)*duration;
      const length=dist(pos[i],pos[i-1]);
      arc.push(arc[i-1]+length);
      if(dt<=0||dt>duration*.16)continue;
      speed[i]=length/dt;
      vel[i]=pos[i].map((x,k)=>(x-pos[i-1][k])/dt);
    }
    const total=arc.at(-1);
    if(total<1e-5)continue;
    for(let i=0;i<rows.length;i++){
      if(mode==='Travel')rows[i].data[key]=arc[i]/total;
      if(mode==='Speed'&&vel[i])rows[i].data[key]=speed[i]*duration/total;
      if(mode==='Acceleration'&&vel[i]&&vel[i-1])
        rows[i].data[key]=dist(vel[i],vel[i-1])*2*duration/(total*(points[i].q-points[i-2].q));
    }
  }
  return rows;
}

export async function tracker(seek, signal, restoreInk, duration) {
  const panel = document.querySelector("#properties"),
    container = document.querySelector("#plot");
  panel.querySelector(".tools").hidden = true;
  // HTML inspector controls are local, not retained VKF widgets.
  for (const event of ["click", "input", "change"])
    panel.addEventListener(event, (e) => e.stopPropagation(), { signal });
  panel.querySelector(".tracePane").innerHTML = `
 <div class="summary"><strong>2D measurements</strong><select id="layer" aria-label="Measurement layer"><option>Drawing</option><option>Formula</option></select></div>
 <div class="summary"><span id="basis"></span><label><input id="raw" type="checkbox"> Raw</label><button id="csv">CSV ↓</button><button id="all">Show all</button></div>
 <div id="curves" aria-label="Property curves and quadratic ease"></div>
 <div class="summary"><span id="goal">– – Quadratic ease</span><select id="objectMode" aria-label="Object measurement" hidden><option>Travel</option><option>Speed</option><option>Acceleration</option></select><output id="samples">Preparing…</output></div>
 <div id="sets"><button data-set="Motion">Motion</button><button data-set="Shape">Shape</button><button data-set="Ink">Ink</button><button data-set="Objects">Objects</button><button data-set="All">All</button></div><div id="metrics"></div>`;
  panel.querySelector("details").innerHTML =
    `<summary>Measurement guide</summary>Objects shows each moving glyph in its label frame and mesh centers in world space. Travel is cumulative distance divided by observed path length. Speed and acceleration are per normalized time and path length. The dashed goal is quadratic travel or its derivative. Results settle after a full pass. For pixel fields, world area and length sum the occupied regions, and position follows their area-weighted center. Other views use the first VKF mesh. Min width is the smallest supporting-line width across bodies, sampled every two degrees. Neck width is a local minimum of occupied cross-section width in the study scan direction. A dash means no neck. Curvature RMS and peak curvature measure turning per world unit over 1/64 of each closed boundary. Curvature Δ/s is absolute change in RMS per second between consecutive time samples. These measurements include topology events. Boundary bending sums squared turning angles divided by local edge length along mesh contours, excluding strip seams. Ink uses thresholded pixels, four-connected components and pixel-edge perimeter. Holes count enclosed background. Euler χ = objects − holes. Symmetry is reflected or rotated ink overlap around the centroid. Angular velocity uses the principal axis and is omitted for near-isotropic samples. Scrubbing can interrupt derivatives. The plot maps A to 0 and B to 1, including decreases. Equal endpoints stay at 0.5. Values outside the display range are clipped. Readouts and CSV retain actual measurements. A missing endpoint leaves the measurement unplotted. A × v uses the enclosed area for a closed mesh and ink coverage for a raster. It is not physical momentum unless density is constant. Motion uses a local quadratic fit in seconds. Raw shows original GPU samples and adjacent-frame derivatives. Counts stay discrete. Click a value to isolate it.`;
  const graph = panel.querySelector("#curves"),
    metrics = panel.querySelector("#metrics"),
    layer = panel.querySelector("#layer");
  const fit = await temporal(signal, duration),
    raw = panel.querySelector("#raw");
  let category = "All";
  const display=await pixelDisplay(container,(await gpuReady()).device,signal);
  const vertices = await embedding(signal),
    ink = await inkMoments(signal);
  let fillDevice, fillInk;
  const anchors=[];
  let replay;
  let epoch = 0,
    seq = 0,
    current = 0,
    selected = "",
    latest = 0,
    history = new Map(),
    values = {};
  const objectMode=panel.querySelector("#objectMode");
  objectMode.onchange=()=>{selected="";paint()};
  const drawCurves=await curvePlot(graph,signal);
  // Each quantity owns a stable VKF stroke across examples.
  const slots=new Map(),objectSlots=new Map();
  function paint() {
    const lines=[];
    const objects=category==="Objects",mode=objectMode.value;
    objectMode.hidden=!objects;
    const basis=panel.querySelector("#basis");
    const caption=objects?"Material paths":layer.selectedIndex===1?"Formula ink · GPU":container.dataset.renderer==="pixels"?"Pixel fields · GPU":"Mesh 1 + projected ink · GPU";
    if(basis.textContent!==caption)basis.textContent=caption;
    const goal=panel.querySelector("#goal");
    const goalText=objects&&mode!=="Travel"?"– – Target":"– – Quadratic ease · A = B at 0.5";
    if(goal.textContent!==goalText)goal.textContent=goalText;
    let points = replay?.points.slice()??[];
    if(objects)points=objectSeries(points,mode,duration);
    else if(raw.checked)for(let i=0;i<points.length;i++)points[i]={...points[i],data:points[i].raw};
    const latestPoint = points.find((p) => p.id === latest);
    if (latestPoint) values = latestPoint.data;
    const mesh = points.some((p) => "Position x" in p.data);
    const filled = points.some((p) => "Area u²" in p.data);
    const isMotion = (k) =>
      /speed|velocity|accel|angular|rotation|position|× v/i.test(k);
    const isPixel = (k) => /px|Angular/.test(k);
    function include(k) {
      if (objects || category === "All") return true;
      if (category === "Shape")
        return /area|length|perimeter|curvature|width|bending|objects|holes|euler|mirror|half turn/i.test(
          k,
        );
      if (category === "Ink")
        return isPixel(k) || /Red|Blue|Green|Mirror|Half turn/.test(k);
      if (!filled && k.startsWith("A ×")) return isPixel(k);
      return isMotion(k) && (mesh ? !isPixel(k) : isPixel(k));
    }
    for (const button of panel.querySelectorAll("#sets button")){
      const state=String(category===button.dataset.set);
      if(button.getAttribute("aria-pressed")!==state)button.setAttribute("aria-pressed",state);
    }
    const keys = [...new Set(points.flatMap((p) => Object.keys(p.data)))]
      .filter(include)
      .sort(
        (a, b) =>
          Number(b.startsWith("A ×")) - Number(a.startsWith("A ×")) ||
          (objects?Number(a.split(" ")[1])-Number(b.split(" ")[1]):a.localeCompare(b)),
      );
    const ceiling=objects?Math.max(mode==="Speed"?2:mode==="Acceleration"?4:1,...points.map(p=>Math.max(0,...Object.values(p.data)))):1;
    const ends = (anchors[0]&&anchors[1]) || (history.has(0) && history.has(100));
    panel.querySelector("#samples").textContent =
      points.length + " frames · " + (ends ? "Endpoint scale" : "Measuring endpoints");
    if (
      metrics.children.length !== keys.length ||
      keys.some((k, i) => metrics.children[i]?.dataset.key !== k)
    ) {
      metrics.replaceChildren(
        ...keys.map((k) => {
          const button = document.createElement("button");
          button.dataset.key = k;
          button.append(
            document.createElement("span"),
            document.createElement("b"),
          );
          button.firstChild.textContent = k;
          button.onclick = () => {
            selected = selected === k ? "" : k;
            paint();
          };
          return button;
        }),
      );
    }
    for (const [i, key] of keys.entries()) {
      const button = metrics.children[i],
        active = !selected || selected === key;

      const title=key+" · "+(objects?mode:raw.checked?"Raw measurement":"Local estimate");
      if(button.title!==title)button.title=title;
      button.style.opacity = active ? 1 : 0.45;
      const display=key in values?String(Number(values[key].toPrecision(4))):"—";
      if(button.lastChild.textContent!==display)button.lastChild.textContent=display;
      if (!active) continue;
      const samples = points.filter((p) => key in p.data),
        a = samples.map((p) => p.data[key]);
      const endpoint=q=>anchors[q]?.[key]??history.get(q*100)?.[raw.checked?"raw":"data"]?.[key];
      const lo=objects?0:endpoint(0),hi=objects?ceiling:endpoint(1);
      const known=Number.isFinite(lo)&&Number.isFinite(hi);
      // Float32 reductions can differ by a few ulps for identical
      // centroids. Never use that roundoff as the full height of a plot.
      const tolerance=/^(Objects|Holes|Euler χ)$/.test(key)?0:16*2**-23*Math.max(1,Math.abs(hi),Math.abs(lo));
      const constant=known&&Math.abs(hi-lo)<=tolerance;
      button.dataset.scale=objects?"object":!known?"unavailable":constant?"constant":"progress";
      button.title=title+(known?" · A "+lo.toPrecision(4)+" · B "+hi.toPrecision(4):" · no endpoint pair");
      if(!known){button.style.opacity=.5;continue}
      const line=[];
      const progress=n=>constant ? .5 : (n-lo)/(hi-lo);
      samples.forEach((p,j)=>{
        if(j&&/Objects|Holes|Euler/.test(key))line.push([p.q,progress(a[j-1])]);
        line.push([p.q,progress(a[j])]);
      });
      const palette=objects?objectSlots:slots;
      if(!palette.has(key))palette.set(key,palette.size);
      const slot=palette.get(key);
      button.dataset.stroke=slot;
      lines[slot]=line;
    }
    graph.dataset.traces=String(lines.filter(Boolean).length);
    if(replay)replay.lines=lines;
    return drawCurves(lines,current);
  }
  const observer = new ResizeObserver(()=>{if(replay)paint()});
  observer.observe(graph);
  signal.addEventListener("abort", () => observer.disconnect());
  graph.onpointerdown = graph.onpointermove = (e) => {
    if (e.type === "pointerdown" || e.buttons)
      seek(drawCurves.timeAt(e.clientX));
  };
  panel.querySelector("#all").onclick = () => {
    selected = "";
    paint();
  };
  panel.querySelector("#csv").onclick = () => {
    const points = [...history.values()].sort((a, b) => a.q - b.q);
    if(category==="Objects"){
      const series=["Travel","Speed","Acceleration"].map(mode=>objectSeries(points,mode,duration));
      const names=Object.keys(points[0]?.objects??{});
      const rows=[["time_s","quadratic_target",...names.flatMap(k=>["x","y","travel","speed","acceleration"].map(v=>k+" "+v))],
        ...points.map((p,i)=>[p.q*duration,ease(p.q),...names.flatMap(k=>[...(p.objects[k]??["",""]),...series.map(s=>s[i].data[k])])])];
      download(rows);
      return;
    }
    const keys = [
      ...new Set(
        points.flatMap((p) => [...Object.keys(p.raw), ...Object.keys(p.data)]),
      ),
    ];
    const csv = [
      [
        "time_s",
        "quadratic_target",
        ...keys.map((k) => "raw " + k),
        ...keys.map((k) => "fit " + k),
      ],
      ...points.map((p) => [
        p.q * duration,
        ease(p.q),
        ...keys.map((k) => p.raw[k]),
        ...keys.map((k) => p.data[k]),
      ]),
    ];
    download(csv);
  };
  function download(csv){
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([csv.map((r) => r.join(",")).join("\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    a.download =
      "vkf-transition-" +
      (document.querySelector("#gallery select").selectedIndex + 1) +
      ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  raw.onchange = () => {
    selected = "";
    paint();
  };
  for (const button of panel.querySelectorAll("#sets button"))
    button.onclick = () => {
      selected = "";
      category = button.dataset.set;
      paint();
    };
  function reset() {
    epoch++;
    anchors.length=0;replay=undefined;
    selected = "";
    history.clear();
    delete metrics.dataset.sample;
    values = {};
    current = 0;
    const group = document.querySelector("#gallery option:checked")
      ?.parentElement.label;
    layer.selectedIndex = group === "LaTeX" ? 1 : 0;
    graph.dataset.traces="0";
  }
  function record(q,t,frame){
    display(frame);
    container.dataset.renderer=frame.fields?'pixels':'vkf';
    if(!replay)return;
    const points=replay.points;
    const point=points[Math.round(q*(points.length-1))];
    if(replay.last!==point)for(const button of metrics.children){
      const value=point.data[button.dataset.key];
      button.lastChild.textContent=Number.isFinite(value)?String(Number(value.toPrecision(4))):"—";
    }
    replay.last=point;
    metrics.dataset.sample=String(q);
    return drawCurves(replay.lines,current);
  }
  async function measure(q,frame){
    if(frame.fields)display(frame);
    const ticket = epoch,
      id = ++seq;
    const formula = layer.selectedIndex === 1;
    const renderer = formula || frame.division || frame.probe
      ? (frame.restoreInk??restoreInk)(formula) : null;
    const canvases = [...(frame.probe??container).querySelectorAll("canvas")].filter(
      (c) =>
        c.clientWidth &&
        c.clientHeight &&
        c.width &&
        c.height &&
        !c.closest(".vf-plot-title") &&
        !c.dataset.material,
    );
    const canvas = canvases
      .filter((c) =>
        formula
          ? c.hasAttribute("data-vf-native-label-state")
          : c.matches(".vf-geom-canvas"),
      )
      .sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const fill =
      !formula && renderer?._debugGetFrameTextureRef?.();
    if (fill && fillDevice !== renderer._device) {
      fillDevice = renderer._device;
      fillInk = await inkMoments(signal, renderer);
    }
    const measure = fill ? fillInk : ink;
    const [pixels, world] = await Promise.all([
      measure((!formula&&frame.pixelTexture)||fill||canvas, frame.scene.background, q * duration, ticket),
      frame.fields ? Object.fromEntries(frame.fields.flatMap((f,i)=>
        Object.entries({area:f.metrics[0],'path length':f.metrics[1],'position x':f.x,'position y':f.y})
          .map(([k,v])=>['Embedding '+(i+1)+'.'+k,v]))) : vertices(frame, q * duration, ticket),
    ]);
    if (signal.aborted || ticket !== epoch) return;
    const data = pixels["Ink area px²"] > 0 ? { ...pixels } : {};
    function products(unit, area, speed, vx, vy) {
      if (area > 0 && Number.isFinite(speed)) {
        data["A × speed " + unit + "³/s"] = area * speed;
        data["A × vx " + unit + "³/s"] = area * vx;
        data["A × vy " + unit + "³/s"] = area * vy;
      }
    }
    products(
      "px",
      data["Ink area px²"],
      data["Speed px/s"],
      data["Vx px/s"],
      data["Vy px/s"],
    );
    if (!formula) {
      const names = {
        area: "Area u²",
        "boundary bending": "Boundary bending",
        "axis angle rad": "Angle rad",
        "path length": "Length u",
        "position x": "Position x",
        "position y": "Position y",
        speed: "Speed u/s",
        "angular velocity rad/s": "Rotation rad/s",
        acceleration: "Accel u/s²",
        "velocity x": "Velocity x",
        "velocity y": "Velocity y",
      };
      for (const [k, name] of Object.entries(names)) {
        const value = world["Embedding 1." + k];
        if (Number.isFinite(value)) data[name] = value;
      }
    }
    if(!formula&&frame.scene.mixed){
      // Track the closed portraits as well as the first open function.
      let n=0,region=0;
      frame.scene.meshes.forEach((mesh,i)=>{
        if(mesh.quad_indices){
          region++;
          for(const k of ["area","path length"]){
            const value=world["Embedding "+(i+1)+"."+k];
            if(Number.isFinite(value))data["Region "+region+" "+k]=value;
          }
          return;
        }
        if(mesh.topology!=="line-list"||mesh.indices.length!==mesh.vertices.length/5)return;
        n++;
        for(const k of ["path length","boundary bending","mean x","mean y"]){
          const value=world["Embedding "+(i+1)+"."+k];
          if(Number.isFinite(value))data["Loop "+n+" "+k]=value;
        }
      });
    }
    if(!formula&&frame.fields){
      Object.assign(data,curvatureStats(frame.fields));
      const total=frame.fields.reduce((sum,f)=>sum+f.metrics[0],0);
      data["Area u²"]=total;
      data["Length u"]=frame.fields.reduce((sum,f)=>sum+f.metrics[1],0);
      for(const k of ["x","y"])data["Position "+k]=frame.fields.reduce((sum,f)=>sum+f.metrics[0]*f[k],0)/total;
    }
    products(
      "u",
      data["Area u²"],
      data["Speed u/s"],
      data["Velocity x"],
      data["Velocity y"],
    );
    if(q===0||q===1){
      // Adjacent-frame velocities depend on direction and frame spacing.
      // Their endpoint values come from the symmetric fit below.
      anchors[q]??=Object.fromEntries(Object.entries(data).filter(([key])=>
        !/speed|velocity|accel|angular|rotation|× v|^V[xy] |Δ\/s/i.test(key)));
    }
    const objects={};
    frame.objects?.forEach((p,i)=>{objects["Glyph "+(i+1)]=p});
    if(!formula)frame.scene.meshes.forEach((m,i)=>{
      const prefix="Embedding "+(i+1)+".position ";
      objects["Mesh "+(i+1)]=[world[prefix+"x"],world[prefix+"y"]];
    });
    history.set(Math.round(100*q),{id,q,raw:data,data:{},objects});
    if(q!==1)return;
    const points=[...history.values()];
    // Use timeline neighbors, even when scrubbing backward. Never apply
    // the local plot fit to curvature or hide a peak behind endpoint scaling.
    if(frame.fields)for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dt=(b.q-a.q)*duration;
      const change=Math.abs(b.raw["Curvature RMS"]-a.raw["Curvature RMS"])/dt;
      if(Number.isFinite(change))b.raw["Curvature Δ/s"]=change;
    }
    const fitted=await fit(points,0,points.length);
    if(ticket!==epoch||signal.aborted)return;
    for(const [i,row] of fitted.entries())points[i].data=row;
    latest=points[current===1?points.length-1:0].id;
    replay={points};
    await paint();
  }
  return {
    async prime(q,frame){
      frame.calibration=true;
      try{await measure(q,frame)}
      finally{frame.pixelTexture?.texture.destroy()}
    },
    record,
    reset,
    position(q) {
      current = q;
    },
  };
}

// Read all endpoint moments in one dispatch. Keep planning history separate
// from the live velocity estimator, including when a plan is reversed.
export async function materialPaths(arena, pairs, makePath) {
  const controller = new AbortController();
  try {
    const meshes = pairs.flat();
    const reduce = await embedding(controller.signal);
    const values = await reduce(
      { scene: { meshes }, arena, division: true }, 0, 0,
    );
    const moments = meshes.map((_, i) => {
      const prefix = 'Embedding ' + (i + 1) + '.';
      return { x: values[prefix+'position x'], area: values[prefix+'area'] };
    });
    const inputs = meshes.map(({vertices:v}) =>
      new Float32Array(arena.buffer,arena.byteOffset+v.byte_offset,v.length));
    const candidates = [];
    for(const power of [1.25,1.5,1.75,2])for(const span of [.08,.18,1/3]){
      const paths = pairs.map((_,i) => {
        const k=2*i;
        return makePath(inputs[k],inputs[k+1],moments[k],moments[k+1],power,span);
      });
      if(paths.every(Boolean)) candidates.push(paths);
    }
    if(!candidates.length)return;
    // Compare both sides together. A single GPU reduction for all candidate
    // profiles keeps every search and synchronization out of live playback.
    const count=25, size=inputs[0].length+inputs[2].length;
    const batch=new Float32Array(size*count*candidates.length), probes=[];
    let cursor=0;
    for(const paths of candidates)for(let j=0;j<count;j++){
      const u=j/(count-1);
      paths.forEach((sample,i)=>{
        const length=inputs[2*i].length;
        sample(inputs[2*i][0]===0?u:1-u,batch.subarray(cursor,cursor+length));
        probes.push({vertices:{length,byte_offset:cursor*4}});
        cursor+=length;
      });
    }
    const result=await reduce({scene:{meshes:probes},arena:batch,division:true},0,1);
    const losses=candidates.map((_,i)=>{
      let loss=0;
      for(let side=0;side<2;side++){
        let last,previous;
        for(let j=0;j<count;j++){
          const prefix='Embedding '+(2*(i*count+j)+side+1)+'.';
          const k=result[prefix+'boundary bending']*Math.sqrt(result[prefix+'area']);
          if(!Number.isFinite(k))throw Error('Missing material moments');
          if(j)loss+=(k-last)**2;
          if(j>1)loss+=(k-2*last+previous)**2;
          previous=last;last=k;
        }
      }
      return loss;
    });
    return candidates[losses.indexOf(Math.min(...losses))];
  } finally {
    controller.abort();
  }
}
