const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../frontend/assets/equipment-data.js'),'utf8'),context);
const eq = context.window.connectYlonEquipment;
const data = { ipInterno:'192.168.1.10', mascaraSubRede:'255.255.255.0', gateway:'192.168.1.1', portaServidor:8001, portaHttp:80, portaRtsp:554, ipExterno:'203.0.113.1', portaExterna:8001, usuario:'ficticio', senha:'ficticia' };
const equipment = dados => ({ ativo:true, tipo:'DVR_NVR', dados });
const summarize = dados => eq.summarize({equipamentos:[equipment(dados)]});
test('10 campos DVR e 7 central; grupos ordenados',()=>{
 assert.equal(eq.groups.DVR_NVR.flatMap(g=>g.keys).length,10);
 assert.equal(eq.groups.CENTRAL_ALARME.flatMap(g=>g.keys).length,7);
 assert.equal(eq.groups.DVR_NVR[1].keys[3],'senha');
});
test('dados completos',()=>assert.equal(summarize(data).issue,''));
test('IP inválido',()=>assert.equal(summarize({...data,ipInterno:'192.168.350.10'}).issue,'IP inválido'));
test('máscara descontínua',()=>assert.equal(summarize({...data,mascaraSubRede:'255.0.255.0'}).issue,'Máscara inválida'));
test('porta fora do limite',()=>assert.equal(summarize({...data,portaHttp:65536}).issue,'Porta inválida'));
test('senha ausente',()=>assert.equal(summarize({...data,senha:''}).issue,'Senha ausente'));
test('nenhum equipamento',()=>assert.equal(eq.summarize({equipamentos:[]}).issue,'Sem equipamentos'));
test('equipamento inativo não conta',()=>assert.equal(eq.summarize({equipamentos:[{...equipment(data),ativo:false}]}).count,0));
test('falha de consulta não é registro completo',async()=>{
 const rows=await eq.hydratePage([{id:1,ativo:true}],{get:async()=>{throw Error('mock')}});
 assert.equal(eq.matches(rows[0],'complete'),false);assert.equal(eq.matches(rows[0],'errors'),false);assert.equal(eq.status(rows[0]).label,'Não verificado');
});
test('consulta com resposta guarda contagem, nunca credenciais',async()=>{
 const rows=await eq.hydratePage([{id:1,ativo:true}],{get:async()=>({equipamentos:[equipment(data)]})});
 assert.equal(eq.matches(rows[0],'complete'),true);
 assert.equal(rows[0].quality.count,1);assert.equal(JSON.stringify(rows).includes('ficticia'),false);
});
test('filtros ativos e inativos preservados',()=>{
 assert.equal(eq.matches({ativo:false},'inactive'),true);
 assert.equal(eq.matches({ativo:false,quality:{issue:'IP inválido'}},'errors'),false);
 assert.equal(eq.matches({ativo:true,quality:{issue:'IP inválido'}},'errors'),true);
});
