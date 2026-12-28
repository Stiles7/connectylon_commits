const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = p => fs.readFileSync(path.join(__dirname,'..',p),'utf8');

test('contagens de clientes globais, coerentes e independentes da pesquisa', () => {
  const ctx = {window:{}};
  vm.runInNewContext(read('frontend/assets/equipment-data.js'),ctx);
  const eq = ctx.window.connectYlonEquipment;
  const data = {clientesTotal:55, clientes:54, clientesTextuais:52, clientesSemDados:2, clientesInativos:1};
  assert.equal(eq.validSummary(data),true);
  assert.equal(eq.validSummary({...data,clientesTotal:50}),false);
  assert.equal(eq.validSummary({}),false);
  assert.equal(eq.filterLabel('all',data,''),'Todos (55)');
  assert.equal(eq.filterLabel('complete',data,''),'Com dados (52)');
  assert.equal(eq.filterLabel('errors',data,''),'Sem dados (2)');
  assert.equal(eq.filterLabel('inactive',data,''),'Inativos (1)');
  assert.equal(eq.filterLabel('complete',data,'Clínica'),'Com dados');
  assert.equal(eq.filterLabel('all',null,''),'Todos');
});

test('botões removidos e filtro enviado à API antes da paginação', () => {
  for (const [page,js,filter] of [['cliente','clients-page','currentStatusFilter'],['gerencia','manage-clients','clientFilter']]) {
    assert.doesNotMatch(read('frontend/pages/'+page+'.html'),/check-quality|Verificar dados carregados/);
    const code = read('frontend/assets/'+js+'.js');
    assert.doesNotMatch(code,/check-quality|hydratePage\(/);
    assert.ok(code.includes('filtro: '+filter));
  }
  const code = read('frontend/assets/clients-page.js');
  assert.doesNotMatch(code.split('function renderClients()')[1].split('const clientPager')[0],/summary-(complete|errors|total|inactive)/);
});

test('auditoria preserva totais após rolagem, filtro, atualização e falha', async () => {
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) elements.set(selector,{
      textContent:'—',value:selector==='#audit-period'?'all':selector==='#audit-search'?'':'all',
      options:[{value:'all'}],listeners:{}, addEventListener(type,fn){this.listeners[type]=fn;},
      querySelector:element,showModal(){},close(){}
    });
    return elements.get(selector);
  }
  let mount, requestCount=0, summary = {total:137,consultas:130,alteracoes:7,acessos:2};
  let pendingResolve, fail=false, pending=false;
  const window = {
    connectYlonAuth:{requireRole:()=>({perfil:'GERENCIA'})},
    connectYlonApi:{get:async route=>{
      assert.equal(route,'/auditoria/resumo'); requestCount++;
      if (fail) throw Error('offline');
      if (pending) return new Promise(resolve=>{pendingResolve=resolve;});
      return summary;
    }},
    connectYlonUi:{escapeHtml:String,formatDate:String,setMessage(){},errorMessage:String},
    connectYlonScroll:{mergeById:(a,b)=>a.concat(b),mount(options){mount=options;return{reset(){options.onReset();return Promise.resolve();}}}}
  };
  const ctx={window,document:{querySelector:element}};
  vm.runInNewContext(read('frontend/assets/audit-display.js'),ctx);
  vm.runInNewContext(read('frontend/assets/audit-page.js'),ctx);
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  await settle();
  const total=()=>element('#audit-total').textContent;
  assert.equal(total(),'137');
  assert.equal(element('#audit-accesses').textContent,'2');
  const event={id:1,acao:'CONSULTA_CLIENTE',usuario_nome:'Gerência',usuario_perfil:'GERENCIA',registro_tipo:'CLIENTE',registro_nome:'Cliente A',registro_codigo:'00001',ocorrido_em:new Date().toISOString()};
  mount.onPage([event]);
  assert.equal(total(),'137');
  assert.match(element('#audit-body').innerHTML,/Cliente A<div class="audit-meta">Código 00001/);
  assert.doesNotMatch(element('#audit-body').innerHTML,/Gerência<div class="audit-meta">Gerência/);
  element('#audit-filters').listeners.submit({preventDefault(){}});
  assert.equal(total(),'137');
  assert.equal(requestCount,1);
  pending=true;
  element('#audit-refresh').listeners.click();
  assert.equal(total(),'137');
  pendingResolve({...summary,total:138,consultas:131});
  await settle();
  assert.equal(total(),'138');
  pending=false; fail=true;
  element('#audit-refresh').listeners.click();
  await settle();
  assert.equal(total(),'138');
  assert.match(element('#audit-summary-message').textContent,/última consulta/);
});
