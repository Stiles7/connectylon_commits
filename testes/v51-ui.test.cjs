const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const ctx={window:{}};
vm.runInNewContext(read('frontend/assets/audit-display.js'),ctx);
const audit=ctx.window.connectYlonAuditDisplay;
test('auditoria diferencia ator, empresa e alvo, pesquisa sem acento',()=>{
 const record={id:130,usuario_id:1,usuario_nome:'Gláucia',usuario_perfil:'GERENCIA',empresa_id:1,empresa_nome:'Visatec',alvo_id:10,registro_tipo:'CLIENTE',registro_nome:'Fazenda Nordeste',registro_codigo:'00454'};
 assert.equal(audit.user(record),'Gláucia');assert.equal(audit.role(record),'Gerência');
 assert.equal(audit.target(record),'Fazenda Nordeste');assert.equal(audit.targetMeta(record),'Código 00454');assert.equal(audit.company(record),'Visatec');
 for(const q of ['glaucia','00454','fazenda nordeste','visatec','130']) assert.ok(audit.matches(record,q));
 assert.equal(audit.matches(record,'outro'),false);
 assert.equal(audit.target({alvo_id:10,registro_tipo:'IMPORTACAO'}),'Importação #10');
 assert.equal(audit.target({alvo_id:10,registro_tipo:'USUARIO'}),'Usuário #10');
});
test('nomes ausentes têm fallback explícito',()=>{
 assert.equal(audit.user({usuario_id:1}),'Usuário #1');assert.equal(audit.target({}),'—');assert.equal(audit.company({empresa_nome:'Visatec'}),'Visatec');
});
test('filtros na mesma faixa e sem menu expandível',()=>{
 for(const [page,prefix] of [['cliente','client'],['gerencia','manage']]){
  const html=read('frontend/pages/'+page+'.html'), group=html.split('class="'+prefix+'-filters"')[1].split('</div>')[0];
  for(const item of ['all','complete','errors','active','inactive']) assert.ok(group.includes('data-'+prefix+'-filter="'+item+'"'));
  assert.match(group,/Com dados/);assert.match(group,/Sem dados/);assert.doesNotMatch(html,/Mais opções/);
 }
});
test('lista da prévia fora dos dois cards superiores e com comparação em largura total',()=>{
 const html=read('frontend/pages/gerencia.html'), top=html.split('class="manage-top"')[1].split('id="import-preview-full"')[0];
 assert.doesNotMatch(top,/id="import-preview-items"/);
 assert.match(html,/id="import-preview-full"[\s\S]*?id="import-preview-items"[\s\S]*?id="confirm-import"/);
 assert.match(read('frontend/assets/manage-clients.js'),/previewFull.hidden = !preview/);
});
test('botão de sincronização na linha do título',()=>{
 const html=read('frontend/pages/tecnico.html'), header=html.split('class="tech-update-heading"')[1].split('</div>')[0];
 assert.match(header,/id="tech-update-title"/); assert.match(header,/id="tech-sync"/);
});
test('verificação textual consulta apenas metadados e mantém estado',async()=>{
 vm.runInNewContext(read('frontend/assets/equipment-data.js'),ctx);
 const paths=[];
 const r=await ctx.window.connectYlonEquipment.hydratePage([{id:10,ativo:true,textual:false}],{get:async p=>{paths.push(p);return{equipamentos_ativos:2,textual:true}}});
 assert.deepEqual(paths,['/clientes/10/resumo']);assert.equal(r[0].textual,true);assert.equal(r[0].quality.count,2);
});
