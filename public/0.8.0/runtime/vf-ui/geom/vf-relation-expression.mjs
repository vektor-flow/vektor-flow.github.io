// A deliberately small subset of scalar VKF. Only fixed operators and generated
// register numbers reach GLSL. Unrecognized syntax keeps the compiled field.
// Read the compiler's residual AST. Only known operations, mapped axes and
// finite literals can become shader inputs, never executable author text.
export function residualSource({residual,axes}) {
  const ops={PLUS:'+',MINUS:'-',STAR:'*',SLASH:'/',CARET:'^'};
  function emit(node){
    if(node.kind==='number_literal' && Number.isFinite(node.value))return String(node.value);
    if(node.kind==='identifier'){
      const id=axes[node.name]??node.name;
      if(['x','y','z','t','pi'].includes(id))return id;
    }
    if(node.kind==='binary_op' && Object.hasOwn(ops,node.op))
      return `(${emit(node.left)}${ops[node.op]}${emit(node.right)})`;
    if(node.kind==='unary_op' && ['PLUS','MINUS'].includes(node.op))
      return `(${ops[node.op]}${emit(node.operand)})`;
    if(node.kind==='call' && node.args.length===1 && ['sin','cos','exp','sqrt','abs','log'].includes(node.callee.name))
      return `${node.callee.name}(${emit(node.args[0])})`;
    throw new Error('Unsupported implicit plot operation '+(node.op??node.name??node.callee?.name??node.kind));
  }
  return emit(residual);
}

export function relationExpression(source,spatial=false) {
  if (typeof source !== 'string' || source.length>2048) return null;
  const tokens=source.match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z_]\w*|<=|>=|\S/g);
  if (!tokens || tokens.length>128) return null;
  const nodes=[], lines=[], jets=[];
  let cursor=0;
  const reject=()=>{throw new SyntaxError('Unsupported scalar expression');};
  // Each register is represented by its value at the viewport center (CPU
  // double) and the difference from that value at this fragment (GPU float).
  function node(value,delta='0.0',jet) {
    if (nodes.length>=96) reject();
    const i=nodes.push(value)-1;
    if (delta!=='0.0') lines.push(`float d${i}=${delta};`);
    jets.push(jet);
    return {i,tree:delta==='p.x'?'x':delta==='p.y'?'y':value([],0,0,0),j:'j'+i,c:`c[${i}]`,d:delta==='0.0'?delta:`d${i}`};
  }
  // Keep the parsed operations available for interval and period analysis.
  function binary(op,a,b) {
    const result=arithmetic(op,a,b);
    result.tree=[op,a.tree,b.tree];
    return result;
  }
  function arithmetic(op,a,b) {
    const varying=a.d!=='0.0'||b.d!=='0.0';
    if (op==='+') return node(v=>v[a.i]+v[b.i],varying?`${a.d}+${b.d}`:undefined,`${a.j} + ${b.j}`);
    if (op==='-') return node(v=>v[a.i]-v[b.i],varying?`${a.d}-${b.d}`:undefined,`${a.j} - ${b.j}`);
    if (op==='*') return node(v=>v[a.i]*v[b.i],varying?
      `${a.c}*${b.d}+(${b.c}+${b.d})*${a.d}`:undefined,
      `vec3f(${a.j}.x*${b.j}.x, ${a.j}.x*${b.j}.yz + ${b.j}.x*${a.j}.yz)`);
    if (spatial && op==='/' && b.d!=='0.0') return node(v=>v[a.i]/v[b.i],`(${b.c}==0.0 ? (${a.c}+${a.d}) : ${a.d}-c[${nodes.length}]*${b.d})/(${b.c}+${b.d})`);
    if (op==='/' && b.d==='0.0') return node(v=>v[a.i]/v[b.i],varying?`${a.d}/${b.c}`:undefined,`${a.j} / ${b.j}.x`);
    reject();
  }
  function power(a,n) {
    if (!Number.isInteger(n) || n<0 || n>16) reject();
    if (n===0) return node(()=>1);
    if (n===1) return a;
    const half=power(a,Math.floor(n/2));
    const square=binary('*',half,half);
    return n%2 ? binary('*',square,a) : square;
  }
  function group() {
    const a=expr(0);
    if (tokens[cursor++]!==')') reject();
    return a;
  }
  function expr(min) {
    const token=tokens[cursor++];
    let a;
    if (token==='x') a=node((v,x)=>x,'p.x','vec3f(p.x,1,0)');
    else if (token==='y') a=node((v,x,y)=>y,'p.y','vec3f(p.y,0,1)');
    else if (spatial && token==='z') { a=node((v,x,y,t,z)=>z); a.tree='z'; }
    else if (token==='t') { a=node((v,x,y,t)=>t); a.tree='t'; }
    else if (token==='pi') a=node(()=>Math.PI);
    else if (token==='+') a=expr(3);
    else if (Number.isFinite(Number(token))) a=node(()=>Number(token));
    else if (token==='(') a=group();
    else if (token==='-') a=binary('-',node(()=>0),expr(3));
    else if(spatial && ['abs','sqrt','log'].includes(token) && tokens[cursor++]==='('){
      const arg=group();
      a=node(v=>Math[token](v[arg.i]),`${token}(${arg.c}+${arg.d})-c[${nodes.length}]`);
      a.tree=[token,arg.tree];
    }
    else if(token==='exp' && tokens[cursor++]==='('){
      const arg=group();
      a=node(v=>Math.exp(v[arg.i]),arg.d==='0.0'?undefined:
        `${arg.c}*(exp(${arg.d})-1.0)`,
        `exp(${arg.j}.x)*vec3f(1,${arg.j}.yz)`);
      a.tree=['exp',arg.tree];
    }
    else if ((token==='sin'||token==='cos') && tokens[cursor++]==='(') {
      const arg=group(), sin=token==='sin';
      // Trig difference identities avoid subtracting almost equal values.
      a=node(v=>Math[token](v[arg.i]),arg.d==='0.0'?undefined:
        `${sin?'2.0*cos':'-2.0*sin'}(${arg.c}+0.5*${arg.d})*sin(0.5*${arg.d})`,
        `vec3f(${token}(${arg.j}.x), ${sin?'cos':'-sin'}(${arg.j}.x)*${arg.j}.yz)`);
      a.tree=[token,arg.tree];
    } else reject();
    const precedence={'+':1,'-':1,'*':2,'/':2,'^':3};
    while (precedence[tokens[cursor]]>=min) {
      const op=tokens[cursor++];
      if (op==='^') {
        a=power(a,Number(tokens[cursor++]));
        if (tokens[cursor]==='^') reject();
      } else a=binary(op,a,expr(precedence[op]+1));
    }
    return a;
  }
  try {
    const left=expr(0), op=tokens[cursor++], right=expr(0);
    if (cursor!==tokens.length || !['=','<','>','<=','>='].includes(op)) return null;
    const f=op.startsWith('>')?binary('-',right,left):binary('-',left,right);
    const values=new Float64Array(nodes.length);
    const uniforms=new Float32Array(nodes.length);
    function evaluate(x,y,t,z=0) {
      for (let i=0;i<nodes.length;i++) values[i]=nodes[i](values,x,y,t,z);
      return values[f.i];
    }
    return {
      membership:op==='='?'equality':op.length===2?'inclusive':'strict',
      evaluate,tree:left.tree,residual:f.tree,
      // Dual numbers carry (height, dh/dx, dh/dy) through the same AST.
      heightShader() {
        evaluate(0,0,0);
        const body=jets.map((jet,i)=>`let j${i}=${jet ?? `vec3f(${Number(values[i]).toExponential(15)},0,0)`};`);
        return `fn heightJet(p:vec2f)->vec3f {\n${body.join('\n')}\nreturn ${f.j};\n}`;
      },
      center(x,y,t) {
        // A pole or invalid root at the reference point must not poison
        // every fragment. Its delta then carries the full local value.
        for(let i=0;i<nodes.length;i++){
          const base=nodes[i](values,x,y,t,0);
          values[i]=Number.isFinite(base)?base:0;
        }
        uniforms.set(values);
        return uniforms;
      },
      glsl:`uniform float c[${nodes.length}];
float residual(vec2 p){
  ${lines.join('\n  ')}
  return ${f.c}+${f.d};
}`
    };
  } catch(error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}
