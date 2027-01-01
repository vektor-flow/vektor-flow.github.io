// Collect the live LaTeX example for the 0.9 preview:
// node scripts/latex-090.mjs COMPILER BUILD_LIVE RELEASE public/preview/0.9.0/latex
// The papers decide which files go into the first download. Other packages and
// fonts are separate files that load when a paper first uses them.
import {readFileSync,writeFileSync,readdirSync,existsSync,mkdirSync,rmSync,copyFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';import {execFileSync} from 'node:child_process';import {dirname} from 'node:path';import {pathToFileURL} from 'node:url';
const [compiler,build,release,out]=process.argv.slice(2),src=compiler+'/compiler/tex/live/',A=release+'/assets/';
const roots=['','/var/lib/texmf/','/usr/share/texlive/texmf-dist/','/usr/share/texmf/'];
const disk=p=>{
  if(p.startsWith('assets/'))return existsSync(A+p.slice(7))?readFileSync(A+p.slice(7)):null;
  if(p.startsWith('tree/')){const n=p.slice(5);for(const q of [n,n.slice(1),n.slice(2)])for(const r of roots)if(q&&(r||q[0]==='/')&&existsSync(r+q))try{return readFileSync(r+q)}catch{}return null}
  const n=p.slice(5);if(existsSync(A+n+'.hex'))return Buffer.from(readFileSync(A+n+'.hex','latin1').trim(),'hex');
  try{return readFileSync(execFileSync('kpsewhich',[n],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim())}catch{return null}
};
const used=new Map();
globalThis.XMLHttpRequest=class{open(m,u){this.u=decodeURIComponent(u.slice(2))}send(){const d=disk(this.u);this.status=d?200:404;if(d){used.set(this.u,d);this.response=new Uint8Array(d).buffer}}};
globalThis.fetch=async()=>new Response(readFileSync(build+'/live.wasm'),{headers:{'content-type':'application/wasm'}});
let on=()=>{};globalThis.postMessage=m=>on(m);
await import(pathToFileURL(src+'worker.mjs'));
const inputs=readdirSync(A).map(f=>f.replace(/\.hex$/,''));
await new Promise(r=>{on=m=>m.ready&&r();globalThis.onmessage({data:{base:'x/',inputs}})});
const typeset=text=>new Promise(r=>{on=m=>{if(m.error||m.settled)r(m)};globalThis.onmessage({data:{text}})});
const {resolve}=await import('node:path');const papers=readdirSync(out).filter(f=>f.endsWith('.tex'));
for(const f of papers){const r=await typeset(readFileSync(out+'/'+f,'utf8'));if(r.error||r.missing.length||r.unsupported.length)throw Error(f+': '+JSON.stringify(r));console.log(f,r.pages,'pages')}
{const {long}=await import(pathToFileURL(resolve(out,'long.mjs'))),r=await typeset(long());if(r.error||r.missing.length||r.unsupported.length)throw Error('long paper: '+JSON.stringify(r));console.log('long paper',r.pages,'pages')}
for(const d of ['tree','find','assets'])rmSync(out+'/'+d,{recursive:true,force:true});
const first=[...used],names=Buffer.from(JSON.stringify(first.map(([n,d])=>[n,d.length]))),size=Buffer.alloc(4);size.writeUInt32LE(names.length);
writeFileSync(out+'/start.pack',gzipSync(Buffer.concat([size,names,...first.map(f=>f[1])]),{level:9}));
// Each of these must work by itself before its files are published.
const extra=[['amssymb','$\\mathbb{R}\\mathfrak{g}\\leqslant$'],['amsthm','\\newtheorem{thm}{Theorem}\\begin{thm}x\\end{thm}\\begin{proof}y\\end{proof}'],['mathtools','$a\\coloneqq b$'],['bm','$\\bm{x}$'],['array',''],['booktabs','\\begin{tabular}{c}\\toprule a\\\\\\bottomrule\\end{tabular}'],['longtable',''],['multirow',''],['xcolor','\\textcolor{red}{a}'],['geometry',''],['graphicx','\\rotatebox{20}{a}'],['enumitem','\\begin{itemize}\\item a\\end{itemize}'],['fancyhdr','\\pagestyle{fancy}a'],['caption',''],['subcaption',''],['float',''],['hyperref','\\href{https://vektorflow.org}{a}'],['url','\\url{https://vektorflow.org}'],['cleveref',''],['natbib',''],['cite',''],['multicol','\\begin{multicols}{2}a\\end{multicols}'],['setspace',''],['parskip',''],['titlesec',''],['siunitx','\\SI{3}{\\metre}'],['physics','$\\dv{x}$'],['cancel','$\\cancel{x}$'],['listings','\\begin{lstlisting}\na\n\\end{lstlisting}'],['algorithm',''],['algpseudocode',''],['pgfplots','\\begin{tikzpicture}\\begin{axis}\\addplot{x^2};\\end{axis}\\end{tikzpicture}'],
 ...['arrows.meta','calc','positioning','patterns','shapes.geometric','shapes.misc','decorations.pathmorphing','decorations.markings','decorations.pathreplacing','intersections','angles','quotes','fit','backgrounds','matrix','trees','automata','mindmap','fadings','shadows'].map(n=>['tikz','\\tikz\\draw (0,0)--(1,1);',n])];
const good=[];
for(const [name,body,library] of extra){
  const before=new Map(used),r=await typeset(`\\documentclass{article}\n\\usepackage{${name}}\n${library?`\\usetikzlibrary{${library}}\n`:''}\\begin{document}\nText \\emph{a} \\textbf{b} \\texttt{c} \\textsc{d} \\textsf{e}.\n\n${body}\n\n{\\small a $x$ \\footnotesize a $x$ \\large a $x$ \\Large a $x$ \\LARGE a $x$ \\huge a $x$}\n\\end{document}\n`);
  if(r.error||r.missing?.length){console.log('left out:',library??name,String(r.error??'font '+r.missing).slice(0,160));used.clear();for(const [k,v] of before)used.set(k,v)}else good.push(library??name);
}
const have=new Set(first.map(f=>f[0]));let bytes=0;
for(const [n,d] of used)if(!have.has(n)){mkdirSync(dirname(out+'/'+n),{recursive:true});writeFileSync(out+'/'+n,d);bytes+=d.length}
for(const f of ['live.mjs','worker.mjs','host.mjs','fonts.mjs','shapes.mjs','picture.mjs','draw.mjs','pan.mjs','closers.mjs'])copyFileSync(src+f,out+'/'+f);
copyFileSync(build+'/live.wasm',out+'/live.wasm');
writeFileSync(out+'/files.json',JSON.stringify({inputs,packages:good},null,1)+'\n');
console.log('first download',first.length,'files; later',used.size-have.size,'files',bytes,'bytes');process.exit(0);
