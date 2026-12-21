import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir,cpus,release} from 'node:os';
import {createHash} from 'node:crypto';
import {createSymbolicKernel} from '../runtime/vf-ui/vf-symbolic-kernel-runtime.mjs';
import * as peers from './peers.mjs';
const workloads=[
 ['scalar-control','scalar',20000,21.017288693559877],
 ['fixed-vector','vector',75000,10.099567298080487],
 ['record-value','record',75000,-2.0473715203632542e23],
 ['spectral-norm','spectral',100,1.2742199912349306]
];
const hash=data=>createHash('sha256').update(data).digest('hex');
const read=name=>readFileSync(name);
const binding=read('../runtime/playground/canonical/binding.txt').toString().trim();
const tmp=mkdtempSync(join(tmpdir(),'vkf-bench-'));
const run=(bin,args=[],input)=>execFileSync(bin,args,{input,maxBuffer:64*1024*1024,timeout:60000});
const artifact={},commands={};
const flags=['-std=c++20','-O3','-ffp-contract=off'];
try {
 for(const target of process.argv.slice(2).length?process.argv.slice(2):['wasm','linux']){
  const name='vkf-0.8.0-'+target+(target==='wasm'?'':'-x86_64')+'.zip';
  const zip='../downloads/'+name;
  const dir=join(tmp,target);
  run('unzip',['-q',zip,'-d',dir]);
  const bin=join(dir,target==='wasm'?'compiler.wasm':'vkf');
  artifact[target]={name,archive:hash(read(zip)),compiler:hash(read(bin))};
  const command=target==='wasm'?[process.execPath,[join(dir,'vkf.mjs')]]:[bin,[]];
  const [cmd,args]=commands[target]=command;
  assert.equal(String(run(cmd,[...args,'--version'])).trim(),'VKF 0.8.0');
  assert.equal(String(run(cmd,[...args,'--source-binding'])).trim(),binding);
 }
 run('g++',[...flags,'peers.cpp','-o',join(tmp,'peers')]);
 const lines=bytes=>String(bytes).trim().split('\n').map(s=>JSON.parse(s));
 const cpp=lines(run(join(tmp,'peers'))),python=lines(run('python3',['peers.py']));
 const results=[];
 for(const [index,[name,op,n,expected]] of workloads.entries()){
  const source=read('programs/'+name+'.vkf');
  const row={name,n,expected,sha256:hash(source),compile:{},execution:{},modules:{}};
  const check=value=>assert.ok(Number.isFinite(value)&&Math.abs(value-expected)<=Math.max(1,Math.abs(expected))*1e-11,name+' differs: '+value);
  for(const [lang,pairs] of Object.entries({cpp,python})){
    assert.equal(pairs.length,48);
    const group=pairs.slice(12*index,12*index+12);
    group.forEach(([value])=>check(value));
    row.execution[lang]=group.slice(3).map(([,ms])=>ms);
  }
  const timed=fn=>{
    const samples=[];
    for(let i=-3;i<9;i++){
      const before=performance.now(),value=fn(),elapsed=performance.now()-before;
      check(value);
      if(i>=0)samples.push(elapsed);
    }
    return samples;
  };
  row.execution.js=timed(()=>peers[op](n));
  for(const [target,[cmd,args]] of Object.entries(commands)){
    const samples=[];
    let kernel;
    for(let i=-1;i<7;i++){
      const start=performance.now(),raw=run(cmd,args,source),ms=performance.now()-start;
      const response=JSON.parse(raw);
      if(!response.ok)throw Error(name+' '+response.error);
      assert.equal(response.source_binding,binding);
      const bytes=Buffer.from(response.wasm_hex,'hex');
      const digest=hash(bytes);
      if(kernel)assert.equal(row.modules[target],digest);
      else {
        row.modules[target]=digest;
        kernel=createSymbolicKernel({instance:new WebAssembly.Instance(new WebAssembly.Module(bytes)),manifest:response.manifest});
      }
      if(i>=0)samples.push(ms);
    }
    row.compile[target]=samples;
    row.execution[target]=timed(()=>{
      const output=kernel.invokeValue('$vkf_main',[]);
      return Number(Array.isArray(output)&&output.length===1?output[0]:output);
    });
  }
  console.error(name,row.modules);
  results.push(row);
 }
 const host={cpu:cpus()[0].model,linux:release(),node:process.version,python:String(run('python3',['--version'])).trim(),cpp:String(run('g++',['--version'])).split('\n')[0],flags};
 console.log(JSON.stringify({version:'0.8.0',binding,artifact,host,results},null,2));
}finally{rmSync(tmp,{recursive:true,force:true})}
