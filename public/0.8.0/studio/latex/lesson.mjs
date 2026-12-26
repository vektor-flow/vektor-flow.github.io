// Explanatory text follows the same eased position as the native VKF view.
const slides=[
  ['Read each wave','B completes two cycles for each cycle of A. Each has its own zero line.',
    'A = 1.5 sin θ','B = 0.65 cos 2θ','θ = 2x − φ'],
  ['Align the origins','Move both zero lines together. Read both heights at the same x.',
    'θ = 2x − φ','S = A + B'],
  ['Add the heights','Take the crest of the first wave. The second pulls it down.',
    'θ = π/2  →  A = 1.5','B = 0.65 cos π = −0.65','S = 1.5 − 0.65 = 0.85'],
  ['Freeze the phase','At φ = 0, both waves depend on x alone.',
    'A = 1.5 sin 2x','B = 0.65 cos 4x','S(x) = A + B'],
  ['Find a maximum','Use cos 4x = 1 − 2 sin² 2x. Set u = sin 2x and complete the square.',
    'S = 0.65 + 1.5u − 1.3u²','S ≈ 1.083 − 1.3(u − 0.577)²','Sₘₐₓ ≈ 1.083'],
  ['Open the third axis','At z = 0 the original graph runs along the middle of the sheet.',
    'y = S(x) cos(1.4z)','z = 0  →  y = S(x)'],
  ['Compare two cuts','One section bends up. The perpendicular section bends down.',
    'u = x/3,   v = z/2.4','y = 1.65(u² − v²)','u = ±v  →  y = 0'],
  ['Follow a ring','All points at the same radius have the same height.',
    'r² = x² + z²','y = 1.85 cos(4r) / (1 + 0.38r²)'],
  ['Flatten the surface','The square rounds into a disk. Every boundary point lands on the rim.',
    'x² + y² = 2.7²(u² + v² − u²v²)','u = 1  →  x² + y² = 7.29'],
  ['Recover depth','Each point inside the disk has a front and a back.',
    'x² + y² + z² = 7.29','z = ±√(7.29 − x² − y²)'],
  ['Open a hole','The poles spread into a shared inner circle.',
    'R = 1.83,   r = 0.78','Inner radius = R − r = 1.05','Outer radius = R + r = 2.61'],
  ['Count the folds','One turn contains five oscillations. Each peak is 72° from the next.',
    'R = 1.85 + 0.34 cos(5θ)','360° / 5 = 72°'],
  ['Close the shell','The opening narrows until the inner circle becomes a point.',
    'R = 2.7','Area = 4πR² = 29.16π'],
  ['Project the shell','Looking straight down the depth axis leaves the circular silhouette.',
    'A = πR² = 7.29π','4A = 29.16π'],
  ['Narrow the neck','The waist closes with a horizontal tangent before the drops separate.',
    'p = c(2 − c)','1 − p = (1 − c)²','Neck factor = (1 − c)⁴'],
  ['Round to sharp','Follow the same boundary samples from each circle to a diamond.',
    'Circle     y = ±√(1 − x²)','Diamond     y = ±(1 − |x|)'],
  ['Share an edge','The outline and fill use the same inner ring of vertices.',
    'Inner radius = r','Outer radius = 1.067r'],
  ['Separate ink and edge','On the right the edge gives way to a solid face.',
    'Face opacity = t','Edge opacity = 1 − t'],
  ['Move the seeds','The drops shrink and travel to the start of two lines.',
    'r = 1 − 0.875t','t = 1  →  r = 0.125'],
  ['Write in sequence','The upper row starts first. Each seed shrinks as it deposits ink.',
    'First row starts at t = 0','Second row starts at t = 0.41'],
  ['Release the ink','A traveling front lifts the letters into a cloud.',
    'Density = ρ','Opacity = 1 − exp(−ρ)'],
  ['Collect the cloud','The same moving samples converge on a new pair of baselines.',
    'y₁ = 0.92,   y₂ = −0.92','Separation = 1.84'],
  ['Reverse the front','The second wave now travels from right to left.',
    's ↦ 1 − s','0.25 ↦ 0.75'],
  ['Build each letter','As ink gathers, the letters grow from rounded shapes.',
    'Scale = √coverage','√0.25 = 0.5'],
  ['Resolve the phrase','At full coverage the original letter outlines return.',
    'Coverage = 1','Scale = 1']
];

export function lesson(container){
  const cards=slides.map(([title,text,...lines],i)=>{
    const card=document.createElement('article');
    const add=(tag,value)=>{
      const el=document.createElement(tag);
      el.textContent=value;
      card.append(el);
    };
    add('small',i<5?'01   /   WAVES':i<14?'02   /   SPACE':i<19?'03   /   FORM':'04   /   INK');
    add('h2',title);
    add('p',text);
    for(const line of lines)add('div',line);
    card.hidden=true;
    container.append(card);
    return card;
  });
  let active=[],position;
  return (i,u)=>{
    if(position===i+u)return;
    position=i+u;
    for(const card of active)card.hidden=true;
    active=cards.slice(i,i+2);
    active.forEach((card,j)=>{
      const opacity=j?u:1-u;
      card.hidden=!opacity;
      card.setAttribute('aria-hidden',opacity<.5||opacity===.5&&!j);
      card.style.opacity=Math.min(1,opacity*1.6);
      card.style.transform='translateY('+((j-u)*100)+'%)';
    });
  };
}
