// Typing should not break the page. Closers that are still missing at the
// caret are added for the engine only, so the text itself never changes.
// Returns {text, at, added}: what to typeset and where closers were put.
const TOKEN=/\\begin\s*\{([^{}]*)\}|\\end\s*\{([^{}]*)\}|\\left(?![a-zA-Z])|\\right(?![a-zA-Z])|\\[[\]()]|\\[a-zA-Z]+|\\[^]|%[^\n]*|\$\$|[${}]/g;
const CLOSE={'{':'}','$':'$','$$':'$$','\\[':'\\]','\\(':'\\)','\\left':'\\right.'};
function scan(text,stack,lost){
  let close=0;
  for(const m of text.matchAll(TOKEN)){
    const t=m[0],top=stack.at(-1);
    const shut=open=>{if(top?.open===open)stack.pop();else lost?.push(open)};
    if(m[1]!==undefined)stack.push({open:'begin '+m[1],close:`\\end{${m[1]}}`});
    else if(m[2]!==undefined)shut('begin '+m[2]);
    else if(t==='$'||t==='$$'){if(top?.open===t)stack.pop();else if(t==='$$'&&top?.open==='$')stack.pop(),stack.push({open:'$',close:'$'});else stack.push({open:t,close:CLOSE[t]})}
    else if(t==='{'||t==='\\['||t==='\\('||t==='\\left'){
      // \frac{a has a second part to come.
      const two=t==='{'&&/\\[dt]?frac\s*$/.test(text.slice(0,m.index));stack.push({open:t,close:CLOSE[t]+(two?'{}':'')})}
    else if(t==='}')shut('{');else if(t==='\\]')shut('\\[');else if(t==='\\)')shut('\\(');else if(t==='\\right')shut('\\left');
  }
  return stack;
}
export function closers(text,caret,drop=false){
  const body=text.indexOf('\\begin{document}');if(body<0||caret<body+16)return {text,at:caret,added:0};
  const gap=/\n[ \t]*\n/g;let from=body+16,to=text.length,m;gap.lastIndex=from;
  while((m=gap.exec(text))){if(m.index+m[0].length<=caret)from=m.index+m[0].length;else{to=m.index;break}gap.lastIndex=m.index+1}
  let head=text.slice(from,caret);const rest=text.slice(caret,to);
  if(/(^|[^\\])(\\\\)*%[^\n]*$/.test(head))return {text,at:caret,added:0};
  const word=/\\[a-zA-Z]*$/.exec(head)?.[0];
  // A lone backslash or a command that TeX does not know yet waits.
  let cut=word!==undefined&&!/^[a-zA-Z]/.test(rest)&&(drop||word==='\\')&&!/\\\\$/.test(head)?word.length:0;
  head=head.slice(0,head.length-cut);
  const open=scan(head,[]),after=[];scan(rest,after,after.lost=[]);
  const lost=after.lost;let add=/[\^_]\s*$/.test(head)&&/^\s*($|[$}&]|\\[\])]|\\end|\\\\)/.test(rest)?'{}':'';
  const second=/\\[dt]?frac\s*(\{[^{}]*\})?\s*$/.exec(head);if(second&&!/^\s*[{\w\\]/.test(rest))add+=second[1]?'{}':'{}{}';
  // Dollars in the rest pair up. An odd one closes the one before the caret.
  let dollar=after.some(s=>s.open==='$'),dollars=after.some(s=>s.open==='$$');
  for(const s of open.reverse()){
    if(s.open==='$'&&dollar){dollar=false;continue}if(s.open==='$$'&&dollars){dollars=false;continue}
    const i=lost.indexOf(s.open);if(i>=0){lost.splice(i,1);continue}
    if(s.open.startsWith('begin ')&&text.slice(to).includes('\\end{'+s.open.slice(6)+'}')&&!count(text.slice(to),s.open.slice(6)))continue;
    add+=s.close;
  }
  const at=caret-cut;return {text:text.slice(0,at)+add+text.slice(caret),at,added:add.length-cut};
}
// True when every \end in the text has its own \begin there.
const count=(text,name)=>{const n=s=>text.split(s+'{'+name+'}').length;return n('\\begin')>=n('\\end')};
