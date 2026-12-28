const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const code=name=>fs.readFileSync(path.join(__dirname,'../frontend/assets',name),'utf8');
function setup(){
 const storage=new Map(), calls=[], redirects=[];
 const window={sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},location:{href:'http://localhost:5500/frontend/pages/login.html',pathname:'/frontend/pages/login.html',assign:u=>redirects.push(u)}};
 const tokens=(perfil='GERENCIA')=>({accessToken:'token-ficticio',refreshToken:'refresh-ficticio',perfil,expiresIn:900});
 const context=vm.createContext({window,URL,Headers,FormData,Response,Date, Number,fetch:async(url,opts)=>{
  calls.push({url,opts});
  if(url.endsWith('/auth/login')) return Response.json(tokens(JSON.parse(opts.body).email.startsWith('tech')?'TECNICO':'GERENCIA'));
  if(url.endsWith('/auth/logout'))return new Response(null,{status:204});
  return Response.json([]);
 }});
 for(const file of ['api-config.js','api.js','auth.js'])vm.runInContext(code(file),context);
 return {auth:window.connectYlonAuth, api:window.connectYlonApi, storage,calls,redirects};
}
test('login envia CNPJ e não grava senha na sessão',async()=>{
 const {auth,storage,calls}=setup();await auth.login({empresa:'00000000000000',email:'gestor@example.invalid',senha:'ficticia'});
 assert.equal(JSON.parse(calls[0].opts.body).empresa,'00000000000000');
 assert.equal(JSON.stringify([...storage.values()]).includes('ficticia'),false);
 assert.equal(auth.getSession().perfil,'GERENCIA');
});
test('GET autorizado e sem cache',async()=>{
 const {auth,api,calls}=setup();await auth.login({empresa:'00000000000000',email:'gestor@example.invalid',senha:'ficticia'});await api.get('/clientes');
 assert.equal(calls[1].opts.headers.get('Authorization'),'Bearer token-ficticio');assert.equal(calls[1].opts.cache,'no-store');
});
test('perfil técnico não acessa página administrativa',async()=>{
 const {auth,redirects}=setup();await auth.login({empresa:'00000000000000',email:'tech@example.invalid',senha:'ficticia'});
 assert.equal(auth.requireRole(['GERENCIA']),null);assert.match(redirects[0],/tecnico.html$/);
});
test('logout limpa sessão',async()=>{
 const {auth}=setup();await auth.login({empresa:'00000000000000',email:'gestor@example.invalid',senha:'ficticia'});await auth.logout();assert.equal(auth.getSession(),null);
});
