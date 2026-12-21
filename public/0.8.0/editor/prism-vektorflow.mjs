export const VKF_PRISM_VERSION = '0.7.5-3';

// Conservative presentation analysis. This is not a compiler/type checker: an
// unresolved name is neutral, and only a known vector may acquire index colors.
// Tokens retain every source byte; the compiler and clipboard use the textarea.
const names = /^[A-Za-z_][A-Za-z0-9_]*/;
const structuralFunctions = new Set(['sum','mean','variance','std','range','ptp','count','min','max','percentile','median','iqr','mode','zscore','normalize','covariance','correlation','reduce','chain','deriv','integ']);
const knownElementwise=new Set(['sin','cos','exp','sqrt','abs','ln','log','clamp','sign']);
const builtins = new Set(['bit','chr','dig','int','num','str','type','any']);

// Periodic U/V/W retain the color of the corresponding open direction.
function dimensionToken(value) {
  return {kind:'dimension-index',value,alias:`vkf-index-${(value.toLowerCase().charCodeAt(0)-97)%8}`};
}

function lex(source) {
  const result = [];
  let offset = 0;
  while (offset < source.length) {
    const rest = source.slice(offset);
    const rule = [
      ['comment', /^(?:##(?:[\s\S]*?##|[\s\S]*)|#(?!#)[^\n]*)/],
      ['string', /^(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\\n])*')/],
      ['number', /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/],
      ['identifier', names],
      ['operator', /^(?:@::|:::|::|>>|==|~=|!=|!\?|<=|>=|=>|->|\/\/|\.\.\.|\.\.|><|\/\\|\\\/|@:|@>|@\||@!|[=<>+\-*/^%&~:$?.|!])/],
      ['punctuation', /^[;,()[\]{}]/],
      ['plain', /^\s+/],
    ].map(([kind, pattern]) => [kind, pattern.exec(rest)?.[0]]).find(([, value]) => value);
    const [kind, value] = rule ?? ['plain', rest[0]];
    result.push({kind, value, start:offset, end:offset + value.length});
    offset += value.length;
  }
  return result;
}

export function semanticVkfTokens(source) {
  const raw = lex(source);
  // Array literal rank is structural and can span several source lines.
  const arrays = new Map(), openArrays = [];
  for (const token of raw) {
    if (token.value === '[') openArrays.push({start:token.start,rank:1});
    if (token.value === ']' && openArrays.length) {
      const completed = openArrays.pop();
      arrays.set(completed.start,{rank:completed.rank,end:token.end});
      const parent = openArrays.at(-1);
      if (parent) parent.rank = Math.max(parent.rank,completed.rank+1);
    }
  }
  // Mask strings/comments without changing positions or line boundaries.
  const masked = raw.map(t => ['comment','string'].includes(t.kind) ? t.value.replace(/[^\n]/g,' ') : t.value).join('');
  const scopes = [{indent:-1, symbols:new Map(), parentBinding:null, vector:false, rank:0, axes:new Set()}];
  const annotations = new Map();
  const resolve = name => {
    for (let i=scopes.length-1;i>=0;i--) if (scopes[i].symbols.has(name)) return scopes[i].symbols.get(name);
    return null;
  };
  const close = () => {
    const scope=scopes.pop();
    if (scope.parentBinding) {
      scope.parentBinding.vector=scope.vector;
      scope.parentBinding.rank=scope.rank;
      scope.parentBinding.axes=scope.axes;
    }
  };
  let offset=0;
  for (const line of masked.split('\n')) {
    const indent=/^\s*/.exec(line)[0].replace(/\t/g,'    ').length;
    if (!line.trim()) { offset+=line.length+1; continue; }
    while (scopes.length>1 && indent<=scopes.at(-1).indent) close();
    const current=scopes.at(-1);
    if (/^\s*:\s*\.math\s*$/.test(line)) current.openMath=true;
    const tokens=raw.filter(t=>t.start>=offset && t.start<offset+line.length);
    const code=tokens.filter(t=>!['plain','comment','string'].includes(t.kind));
    // Function header: match balanced parentheses so nested defaults do not
    // turn a definition into a call. All declaration/parameter labels neutral.
    let definitionEnd=-1, functionName=null, params=[];
    if (code[0]?.kind==='identifier' && code[1]?.value==='(') {
      let depth=0;
      for(let i=1;i<code.length;i++) {
        if(code[i].value==='(')depth++;
        if(code[i].value===')' && --depth===0){
          let j=i+1;
          if(code[j]?.value==='->')while(j<code.length && code[j].value!==':')j++;
          if(code[j]?.value===':'){definitionEnd=code[j].end;functionName=code[0].value;params=code.slice(2,i).filter((t,k,a)=>t.kind==='identifier' && (k===0||a[k-1].value===','));}
          break;
        }
      }
    }
    let binding=null;
    if (!functionName && code[0]?.kind==='identifier' && code[1]?.value===':') binding=code[0];
    // A typed binding is a declaration as well.
    if (!binding && code[0]?.kind==='identifier' && code[1]?.kind==='identifier' && code[2]?.value===':') binding=code[1];
    const introduced=new Map(params.map(t=>[t.value,{vector:false, callable:false}]));
    let vector=false, rank=0, bracketDepth=0;
    const axes=new Set();
    const rhs=functionName ? code.filter(t=>t.start>=definitionEnd)
      : binding ? code.slice(code.indexOf(binding)+2) : code;
    const rhsText=rhs.map(t=>t.value).join('');
    if (rhs[0]?.value==='[') rank=arrays.get(rhs[0].start)?.rank ?? 0;
    // A vector argument does not make a scalar consumer's result a vector.
    // Unknown calls are conservative too; do not manufacture type knowledge.
    const scalarConsumer=/^(?:(?:[A-Za-z_]\w*)\.)?(?:min|max|ptp|sum|mean|count|variance|std|median|percentile|iqr|mode|covariance|correlation)\(/.test(rhsText)
      || /\.length\(\)$/.test(rhsText)
      || /^[A-Za-z_]\w*\.\([^:.,()]+(?:,[^:.,()]+)*\)$/.test(rhsText);
    const calls=rhs.filter((t,i)=>t.kind==='identifier' && rhs[i+1]?.value==='(');
    const uncertainCall=calls.some(t=>{
      const at=rhs.indexOf(t),qualified=rhs[at-1]?.value==='.';
      const module=qualified?resolve(rhs[at-2]?.value)?.module:null;
      const receiverKnown=!qualified || module==='math' || module==='stat' || module==='symbolic';
      const base=t.value.replace(/_[a-z]{1,3}$/,'');
      return t.value!=='length' && !(receiverKnown && (knownElementwise.has(t.value) || structuralFunctions.has(base)));
    });
    for(let i=0;i<code.length;i++) {
      const t=code[i];
      if(t.value==='[' && code[i-1]?.kind!=='identifier'){vector=true;bracketDepth++;rank=Math.max(rank,bracketDepth);}
      if(t.value===']')bracketDepth=Math.max(0,bracketDepth-1);
      if(t.kind!=='identifier')continue;
      const next=code[i+1], prev=code[i-1];
      if(t.end<=definitionEnd || t===binding || next?.value===':') { annotations.set(t.start,[{kind:'definition',value:t.value}]); continue; }
      // A free imaginary i uses the same numeric-literal token as 1.
      // Whole identifiers, member labels and declared names keep their context;
      // structural suffixes such as _i/_ij are split only below.
      if(t.value==='i' && prev?.value!=='.' && !introduced.has('i') && !resolve('i')) {
        annotations.set(t.start,[{kind:'number',value:t.value}]);
        continue;
      }
      const symbol=introduced.get(t.value)??resolve(t.value);
      // A full legitimate underscore name wins over any potential selector.
      if(symbol){
        vector ||= symbol.vector;
        rank=Math.max(rank,symbol.rank??0);
        for(const axis of symbol.axes??[])axes.add(axis);
        annotations.set(t.start,[{kind:next?.value==='('?'function':'variable',value:t.value}]);
        continue;
      }
      if (prev?.value===')' && prev.end===t.start && /^_[a-zUVW]{1,4}$/.test(t.value)) {
        let start=i-2, depth=1;
        for (;start>=0;start--) {
          if (code[start].value===')') depth++;
          if (code[start].value==='(' && --depth===0) break;
        }
        const fn=code[start-1];
        const call=fn?.kind==='identifier';
        const resultRank=call && !knownElementwise.has(fn.value) ? resolve(fn.value)?.result?.rank
          : Math.max(0,...code.slice(start+1,i-1).map(a=>resolve(a.value)?.rank??0));
        if (start>=0 && resultRank>=t.value.length-1) {
          const indices=[...t.value.slice(1)];
          for(const axis of indices)axes.add(axis);
          annotations.set(t.start,[{kind:'operator',value:'_'},...indices.map(dimensionToken)]);
          continue;
        }
      }
      let structural=null;
      for(let at=t.value.lastIndexOf('_');at>0;at=t.value.lastIndexOf('_',at-1)) {
        const base=t.value.slice(0,at), suffix=t.value.slice(at+1);
        if(!/^[a-zUVW]{1,4}$/.test(suffix))continue;
        const target=introduced.get(base)??resolve(base);
        const qualified=prev?.value==='.';
        const module=qualified?resolve(code[i-2]?.value)?.module:null;
        const familyKnown=target?.callable || (structuralFunctions.has(base) && (!qualified || module==='stat' || module==='symbolic'));
        const callable=next?.value==='(' && familyKnown;
        // Inspect only this call's balanced arguments, not later expressions.
        let end=i+2,depth=1;
        for(;end<code.length;end++){
          if(code[end].value==='(')depth++;
          if(code[end].value===')' && --depth===0)break;
        }
        const argumentRank=Math.max(0,...code.slice(i+2,end).map(a=>resolve(a.value)?.rank??0));
        const vectorArgument=callable && argumentRank>=suffix.length;
        if((!qualified && target?.vector && suffix.length <= target.rank) || vectorArgument){structural={base,suffix,callable,target};break;}
      }
      if(structural){
        vector=true;
        rank=Math.max(rank,structural.target?.rank??1);
        for(const axis of structural.suffix)axes.add(axis);
        annotations.set(t.start,[{kind:structural.callable?'function':'variable',value:structural.base},{kind:'operator',value:'_'},...[...structural.suffix].map(dimensionToken)]);
      } else if(t.value==='true'||t.value==='false') annotations.set(t.start,[{kind:'boolean',value:t.value}]);
      else if(builtins.has(t.value)) annotations.set(t.start,[{kind:'builtin',value:t.value}]);
      // Qualified member calls have a known receiver; property labels above
      // are neutral, and unresolved ordinary identifiers remain neutral.
      else if(next?.value==='(' && (prev?.value==='.' ? resolve(code[i-2]?.value)
        : knownElementwise.has(t.value) && scopes.some(scope=>scope.openMath))) {
        annotations.set(t.start,[{kind:'function',value:t.value}]);
      }
      else annotations.set(t.start,[{kind:'plain',value:t.value}]);
    }
    if(scalarConsumer || uncertainCall){vector=false;rank=0;axes.clear();}
    // A map collects one result per input. The output list adds a dimension
    // to the returned row, even when both input and row are rank one.
    const map=rhs.findIndex(t=>t.value==='>>');
    const row=arrays.get(rhs[map+1]?.start);
    if(map>0 && row && row.end===rhs.at(-1).end &&
       (rhs[0].value==='[' || resolve(rhs[0].value)?.vector)){
      rank=1+row.rank;
      vector=true;
    }
    // A literal of local calls adds one dimension to their common result.
    // Skip each call's arguments so they cannot contribute extra dimensions.
    if(rhs[0]?.value==='[' && rhs.at(-1)?.value===']' && calls.length){
      let j=1, itemRank;
      while(j<rhs.length-1){
        const result=resolve(rhs[j].value)?.result;
        if(!result || rhs[j+1]?.value!=='(' || (itemRank!==undefined && itemRank!==result.rank))break;
        itemRank=result.rank;
        j+=2;
        for(let depth=1;j<rhs.length && depth;j++){
          if(rhs[j].value==='(') depth++;
          if(rhs[j].value===')') depth--;
        }
        if(rhs[j]?.value!==',')break;
        j++;
      }
      if(j===rhs.length-1 && itemRank!==undefined){rank=itemRank+1;vector=true;}
    }
    rank=Math.max(rank,axes.size);
    const reduction=/^(?:[A-Za-z_]\w*\.)?(?:min|max|ptp|sum|mean|count|variance|std|median|percentile|iqr|mode)_([a-z]{1,3})\(/.exec(rhsText);
    if(reduction){
      const argumentRanks=rhs.filter(t=>t.kind==='identifier').map(t=>resolve(t.value)?.rank??0);
      rank=Math.max(0,...argumentRanks)-reduction[1].length;
      rank=Math.max(0,rank);vector=rank>0;
      for(const axis of reduction[1])axes.delete(axis);
    }
    // A call can return a matrix even when every argument is scalar. Keep
    // the return shape separate from the function name and its parameters.
    const result = functionName ? {vector,rank,axes} : null;
    if(functionName) current.symbols.set(functionName,{callable:true,vector:false,result});
    if(binding){
      const callee = rhs[1]?.value==='(' && resolve(rhs[0].value)?.result;
      if(callee && rhs.at(-1)?.value===')') {
        let depth=0;
        const end=rhs.findIndex((t,i)=>{
          if(t.value==='(') depth++;
          return i>0 && t.value===')' && --depth===0;
        });
        if(end===rhs.length-1) {
          vector=callee.vector;
          rank=callee.rank;
          axes.clear();
          for(const axis of callee.axes)axes.add(axis);
        }
      }
      const entry={vector,module:rhs[0]?.value==='.'?rhs[1]?.value:null,rank:vector?Math.max(1,rank):0,axes,callable:Boolean(resolve(rhs[0]?.value)?.callable && rhs[1]?.value==='[')};
      current.symbols.set(binding.value,entry);
      if(/:\s*$/.test(line))scopes.push({indent,symbols:new Map(),parentBinding:entry,bindingName:binding.value,vector:false,rank:0,axes:new Set()});
    } else {current.vector=vector;current.rank=rank;current.axes=axes;}
    if(!functionName && !binding && /(?:\?>|\?\?>|\?|>>|=>)\s*$/.test(line)) scopes.push({indent,symbols:new Map(),parentBinding:null,vector:false,rank:0,axes:new Set()});
    if(functionName && !line.slice(definitionEnd-offset).trim())scopes.push({indent,symbols:introduced,parentBinding:result,vector:false,rank:0,axes:new Set()});
    // Parameters are visible in a one-line body without escaping its scope.
    offset+=line.length+1;
  }
  while(scopes.length>1)close();
  return raw.flatMap(t=>{
    if (t.kind==='string' && t.value.startsWith('"') && !t.value.startsWith('"""')) {
      return t.value.split(/(\\[^\n])/).filter(Boolean).map(value=>({
        kind:value.startsWith('\\') ? 'escape' : 'string',value,
      }));
    }
    return annotations.get(t.start)??[{kind:t.kind==='identifier'?'plain':t.kind,value:t.value}];
  });
}

// Preserve Prism as the shared renderer; contextual tokens never rewrite source.
export const TEXTMATE_GRAMMAR_SHA256 = 'b1aa632c44ec6132a36cf045a1adc79152bb5b7c6261e49d5c115bb62137fd89';
const registered = new WeakSet();
export function registerVektorFlowPrism(Prism) {
  if (!Prism?.languages) throw new TypeError('Prism.languages is required.');
  Prism.languages.vkf = Prism.languages.vektorflow = {plain: /[\s\S]+/};
  if (!registered.has(Prism)) {
    Prism.hooks.add('after-tokenize', env => {
      if (env.language !== 'vkf' && env.language !== 'vektorflow') return;
      env.tokens = semanticVkfTokens(env.code).map(t => t.kind === 'plain'
        ? t.value : new Prism.Token(t.kind, t.value, t.alias, t.value));
    });
    registered.add(Prism);
  }
  return Prism.languages.vkf;
}
