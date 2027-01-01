// A long paper with computed tables: one section for each rod length.
export function long(count=150){
  const g=9.81,section=i=>{
    const l=i/20,T=2*Math.PI*Math.sqrt(l/g);
    const slow=a=>{const k=Math.sin(a*Math.PI/360)**2;let s=0,c=1;for(let n=0;n<60;n++){s+=c*c*k**n;c*=(2*n+1)/(2*n+2)}return s};
    return `\\section{A rod of ${l.toFixed(2)} m}\\label{rod${i}}

The rod is ${l.toFixed(2)} metres long and the weight swings in a field of
$g=9.81$ metres per second squared. Equation~\\eqref{period${i}} gives the
time of one small swing. The weight passes its lowest point twice in that
time.${i>1?` In Section~\\ref{rod${i-1}} the rod was five centimetres shorter.`:''}
\\begin{equation}\\label{period${i}}
T_0 = 2\\pi\\sqrt{\\frac{${l.toFixed(2)}}{9.81}} = ${T.toFixed(3)}\\ \\mathrm{s}
\\end{equation}
A clock with this pendulum counts ${Math.round(86400/T)} full swings in a day. Larger
swings take longer, and the table lists the exact time for some starting
angles.

\\begin{center}
\\begin{tabular}{rrr}
\\hline
Angle & Time in s & Swings in a day \\\\
\\hline
${[10,30,60,90,120].map(a=>`$${a}^\\circ$ & ${(T*slow(a)).toFixed(3)} & ${Math.round(86400/T/slow(a))} \\\\`).join('\n')}
\\hline
\\end{tabular}
\\end{center}

The speed at the lowest point after a start from $90^\\circ$ is
$v=\\sqrt{2g\\ell}=${Math.sqrt(2*g*l).toFixed(2)}$ metres per second.
`};
  return `\\documentclass{article}
\\usepackage{amsmath}
\\title{${count} pendulums}
\\author{Vektor Flow}
\\date{}
\\begin{document}
\\maketitle

Every section of this long paper treats one rod. Change any word and watch
how soon its page is drawn.

${Array.from({length:count},(_,i)=>section(i+1)).join('\n')}
\\end{document}
`;
}
