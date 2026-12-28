const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../service-worker.js'),'utf8');
const listeners={};
const requested=[];
const cached={match:(req)=>Promise.resolve(null)};
vm.runInNewContext(code,{
 URL, Set, Promise,
 self:{location:{href:'http://localhost:5500/service-worker.js',origin:'http://localhost:5500'},addEventListener:(name,fn)=>listeners[name]=fn},
 caches:{open:()=>Promise.resolve(cached)},
 fetch: req=>{requested.push(req.url);return Promise.resolve('network');}
});
function request(url,method='GET'){
 let result;
 listeners.fetch({request:{url,method},respondWith:promise=>{result=promise;}});
 return result;
}
test('API de mesma origem não entra no cache',()=>assert.equal(request('http://localhost:5500/api/v1/clientes'),undefined));
test('API de outra origem não entra no cache',()=>assert.equal(request('http://localhost:8080/api/v1/clientes'),undefined));
test('requisição POST ignorada',()=>assert.equal(request('http://localhost:5500/frontend/index.html','POST'),undefined));
test('recurso fora da lista ignorado',()=>assert.equal(request('http://localhost:5500/secret.txt'),undefined));
test('shell estático interceptado',async()=>assert.equal(await request('http://localhost:5500/frontend/assets/equipment-data.js'),'network'));
