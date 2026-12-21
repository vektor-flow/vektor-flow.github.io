// Bounds on |f|, |f′| and |f″| over a finite parameter interval.
export function boundedCurve(ast, lo, hi, variable = 'x') {
  let remaining = 32;
  const bound = Math.max(Math.abs(lo), Math.abs(hi));
  function compile(node) {
    if (!node || --remaining < 0) return null;
    if (node.kind === 'number' && Number.isFinite(node.value)) {
      const value = node.value;
      return {at: () => value, min: value, max: value, d: 0, dd: 0};
    }
    if (node.kind === 'variable' && node.name === variable) {
      return {at: (x) => x, min: lo, max: hi, d: 1, dd: 0};
    }
    if (node.kind === 'call' && node.args?.length === 1
      && (node.name === 'sin' || node.name === 'cos')) {
      const a = compile(node.args[0]);
      if (!a) return null;
      const trig = Math[node.name];
      return {at: (x) => trig(a.at(x)), min: -1, max: 1, d: a.d, dd: a.d * a.d + a.dd};
    }
    if (node.kind !== 'binary') return null;
    const a = compile(node.left), b = compile(node.right);
    if (!a || !b) return null;
    const am = Math.max(Math.abs(a.min), Math.abs(a.max));
    const bm = Math.max(Math.abs(b.min), Math.abs(b.max));
    const square = node.left.kind === 'variable' && node.left.name === variable
      && (node.op === '^' && node.right.kind === 'number' && node.right.value === 2
        || node.op === '*' && node.right.kind === 'variable' && node.right.name === variable);
    if (square) return {at: (x) => x*x, min: lo <= 0 && hi >= 0 ? 0 : Math.min(lo*lo, hi*hi),
      max: bound*bound, d: 2*bound, dd: 2};
    switch (node.op) {
      case '+':
        return {at: (x) => a.at(x) + b.at(x), min: a.min + b.min, max: a.max + b.max, d: a.d + b.d, dd: a.dd + b.dd};
      case '-':
        return {at: (x) => a.at(x) - b.at(x), min: a.min - b.max, max: a.max - b.min, d: a.d + b.d, dd: a.dd + b.dd};
      case '*': {
        const products = [a.min*b.min, a.min*b.max, a.max*b.min, a.max*b.max];
        return {at: (x) => a.at(x) * b.at(x), min: Math.min(...products), max: Math.max(...products),
          d: a.d*bm + am*b.d, dd: a.dd*bm + 2*a.d*b.d + am*b.dd};
      }
      case '/': {
        const gap = b.min > 0 ? b.min : b.max < 0 ? -b.max : 0;
        if (!gap) return null;
        const max = am / gap;
        return {at: (x) => a.at(x) / b.at(x), min: -max, max,
          d: a.d/gap + am*b.d/gap**2,
          dd: a.dd/gap + (2*a.d*b.d + am*b.dd)/gap**2 + 2*am*b.d**2/gap**3};
      }
      default: return null;
    }
  }
  return compile(ast);
}
