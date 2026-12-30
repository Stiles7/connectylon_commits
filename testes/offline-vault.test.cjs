const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {webcrypto} = require('node:crypto');
const source = fs.readFileSync('frontend/assets/offline-vault.js','utf8');
// Simplified in-memory IndexedDB adapter; the actual crypto is Node WebCrypto.
function fixture() {
 let record, now=Date.now(), prf=true, uv=true, cancel=false;
 class Clock extends Date { constructor(...a){super(...(a.length?a:[now]));} static now(){return now;} }
 const db={createObjectStore(){},transaction(){
  let aborted=false;
  const tx={abort(){aborted=true;queueMicrotask(()=>tx.onabort?.());},objectStore(){return {
   get(){const req={};queueMicrotask(()=>{req.result=structuredClone(record);req.onsuccess?.();if(!aborted)queueMicrotask(()=>tx.oncomplete?.());});return req;},
   put(value){record=structuredClone(value);},delete(){record=undefined;}
  };}};return tx;
 }};
 const indexedDB={open(){const req={result:db};queueMicrotask(()=>req.onsuccess?.());return req;}};
 const credentialId=webcrypto.getRandomValues(new Uint8Array(32)), secret=webcrypto.getRandomValues(new Uint8Array(32));
 const PublicKeyCredential={isUserVerifyingPlatformAuthenticatorAvailable:async()=>true};
 const navigator={credentials:{
  create:async opts=>{assert.equal(opts.publicKey.authenticatorSelection.userVerification,'required');if(cancel)throw Error('cancelado');
    return {rawId:credentialId.buffer,authenticatorAttachment:'platform',getClientExtensionResults:()=>({prf:{enabled:prf}})}},
  get:async opts=>{assert.equal(opts.publicKey.userVerification,'required');if(cancel)throw Error('cancelado');
    const flags=new Uint8Array(37);flags[32]=uv?4:0;
    return {rawId:credentialId.buffer,authenticatorAttachment:'platform',response:{authenticatorData:flags.buffer},
     getClientExtensionResults:()=>({prf:{results:prf?{first:secret.slice().buffer}:{}}})}}
 }};
 const ctx=vm.createContext({PublicKeyCredential,navigator,window:{},isSecureContext:true,crypto:webcrypto,indexedDB,TextEncoder,TextDecoder,Date:Clock,Uint8Array,structuredClone});
 vm.runInContext(source,ctx);
 const snapshot={perfil:'TECNICO',usuarioId:5,empresaId:1,revisao:7,atualizadoEm:new Date(now).toISOString(),
  clientes:[{id:10,nome:'Clínica Ipê',codigo:'00010',ativo:true,dadosTecnicos:'SEGREDO-FICTICIO-123'},{id:11,nome:'Inativo',codigo:'11',ativo:false}],
  equipamentos:[{id:1,cliente_id:10,dados:{senha:'FICTICIA'}}]};
 const sent=[];let fail=false;
 const api={get:async path=>({...snapshot}),post:async(path,body)=>{
  sent.push({path,body:structuredClone(body)});
  if(path.includes('consultas-offline')){if(fail)throw Error('network');return {recebidos:body.eventos.length};}
 }};
 return {vault:ctx.window.connectYlonOffline,api,snapshot,sent,record:()=>record,advance:ms=>now+=ms,fail:v=>fail=v,prf:v=>prf=v,uv:v=>uv=v,cancel:v=>cancel=v};
}
const pass='frase-offline-ficticia';
test('cifra dados, bloqueia, desbloqueia, pesquisa sem acentos e registra consulta antes de exibir',async()=>{
 const f=fixture(),v=f.vault;
 await v.setup(pass,f.api);
 assert.equal(v.info().count,1);
 assert.equal(v.search('CLINICA').length,1);
 assert.equal(v.search('00010')[0].id,10);
 assert.equal(v.search('inativo').length,0);
 const raw=f.record();
 assert.equal(Object.keys(raw).sort().join(','),'ciphertext,iv,salt,version');
 assert.equal(Buffer.from(raw.ciphertext).includes(Buffer.from('SEGREDO-FICTICIO-123')),false);
 assert.equal(raw.iv.length,12);
 const c=await v.consult(10);assert.equal(c.dadosTecnicos,'SEGREDO-FICTICIO-123');
 assert.equal(c.equipamentos.length,1);
 assert.equal(v.info().pending,1);
 assert.notDeepEqual(f.record().iv,raw.iv);
 v.lock();assert.throws(()=>v.search('clinica'));
 await assert.rejects(v.open('senha-errada'),/incorreta/);
 await v.open(pass);assert.equal(v.info().pending,1);
});
test('preserva fila em falha, reenvia mesmos IDs, e limpa após confirmação',async()=>{
 const f=fixture(),v=f.vault;
 await v.setup(pass,f.api);await v.consult(10);f.fail(true);
 await assert.rejects(v.sync(f.api));assert.equal(v.info().pending,1);
 f.fail(false);await v.sync(f.api);assert.equal(v.info().pending,0);
 const posted=f.sent.filter(x=>x.path.includes('consultas-offline'));
 assert.equal(posted.length,2);assert.equal(posted[0].body.eventos[0].eventoId,posted[1].body.eventos[0].eventoId);
});
test('avisa em 3 dias, bloqueia em 7 e não envia eventos de uma conta para outra',async()=>{
 const f=fixture(),v=f.vault;await v.setup(pass,f.api);await v.consult(10);
 f.advance(3*86400000);assert.equal(v.info().state,'warning');
 f.advance(4*86400000);assert.equal(v.info().state,'expired');assert.throws(()=>v.search('clinica'));
 f.snapshot.usuarioId=6;await assert.rejects(v.sync(f.api),/outra conta/);
 assert.equal(v.info().pending,1);assert.equal(f.sent.filter(x=>x.path.includes('consultas-offline')).length,0);
 f.snapshot.usuarioId=5;await v.sync(f.api);assert.equal(v.info().state,'valid');
});
test('bloqueio persistido exige nova sincronização online',async()=>{
 const f=fixture(),v=f.vault;await v.setup(pass,f.api);await v.block();v.lock();await v.open(pass);
 assert.equal(v.info().state,'expired');assert.throws(()=>v.search('clinica'));
 await v.sync(f.api);assert.equal(v.info().state,'valid');
});

const session={perfil:'TECNICO',accessToken:'access-ficticio',refreshToken:'refresh-ficticio',expiresAt:Date.now()+900000};
test('WebAuthn PRF protege dados e sessão, exige verificação do usuário e permite reabrir offline',async()=>{
 const f=fixture(), v=f.vault;
 await v.setupDevice(f.api,()=>session);
 assert.equal(v.info().method,'device');
 assert.equal(await v.method(),'device');
 assert.equal(Buffer.from(f.record().ciphertext).includes(Buffer.from(session.refreshToken)),false);
 assert.equal(Object.keys(f.record()).sort().join(','),'ciphertext,iv,method,salt,version');
 v.lock();assert.equal(v.restoredSession(),null);
 await assert.rejects(v.open(pass),/dispositivo/);
 f.uv(false);await assert.rejects(v.openDevice(),/PRF/);
 f.uv(true);await v.openDevice();
 assert.equal(v.restoredSession().refreshToken,session.refreshToken);
 assert.equal((await v.consult(10)).id,10);
 v.lock();await v.openDevice();assert.equal(v.info().pending,1);
});
test('migração de frase conserva a fila; falha de PRF não sobrescreve cópia',async()=>{
 const f=fixture(),v=f.vault;
 await v.setup(pass,f.api);await v.consult(10);
 const before=f.record().version;
 f.prf(false);await assert.rejects(v.migrateDevice(f.api,()=>session),/PRF/);
 assert.equal(f.record().version,before);
 assert.equal(v.info().pending,1);
 f.prf(true);await v.migrateDevice(f.api,()=>session);
 assert.equal(v.info().pending,1);v.lock();await v.openDevice();
 assert.equal(v.info().pending,1);await v.sync(f.api,()=>session);
 assert.equal(v.info().pending,0);
});
test('nova revisão baixa clientes, credencial renovada é cifrada e saída bloqueia sessão',async()=>{
 const f=fixture(),v=f.vault;await v.setupDevice(f.api,()=>session);
 f.snapshot.revisao=8;f.snapshot.clientes.push({id:12,nome:'Cliente novo',codigo:'12',ativo:true});
 const next={...session,refreshToken:'refresh-renovado'};
 await v.sync(f.api,()=>next);assert.equal(v.info().count,2);
 v.lock();await v.openDevice();assert.equal(v.restoredSession().refreshToken,next.refreshToken);
 await v.consult(12);v.lock();await v.signOut();await v.openDevice();
 assert.equal(v.restoredSession(),null);assert.equal(v.info().pending,1);
 assert.throws(()=>v.search('novo'));await v.sync(f.api,()=>next);assert.equal(v.info().pending,0);
});
test('autenticador sem PRF não cria cofre nem armazena as credenciais',async()=>{
 const f=fixture(),v=f.vault;f.prf(false);
 await assert.rejects(v.setupDevice(f.api,()=>session),/PRF/);
 assert.equal(await v.exists(),false);assert.equal(v.restoredSession(),null);
});
