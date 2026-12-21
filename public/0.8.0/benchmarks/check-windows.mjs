import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {createSymbolicKernel} from '../runtime/vf-ui/vf-symbolic-kernel-runtime.mjs';
const dir=process.argv[2]??'.';
const linux=JSON.parse(read(process.argv[3]??'linux.json'));
const windows=JSON.parse(read(dir+'/windows.json'));
assert.equal(windows.binding,linux.binding);
for(const item of windows.results){
 const {name}=item;
 const ref=linux.results.find(row=>row.name===name);
 assert.equal(ref.sha256,item.sha256);
 const output=JSON.parse(read(dir+'/'+name+'.json'));
 assert.equal(output.ok,true);
 assert.equal(output.source_binding,linux.binding);
 const bytes=Buffer.from(output.wasm_hex,'hex');
 item.module=createHash('sha256').update(bytes).digest('hex');
 const instance=new WebAssembly.Instance(new WebAssembly.Module(bytes));
 const kernel=createSymbolicKernel({instance,manifest:output.manifest});
 const value=Number(kernel.invokeValue('$vkf_main',[]));
 assert.ok(Math.abs(value-ref.expected)<=Math.max(1,Math.abs(ref.expected))*1e-11,name);
 item.value=value;
}
console.log(JSON.stringify(windows,null,2));
