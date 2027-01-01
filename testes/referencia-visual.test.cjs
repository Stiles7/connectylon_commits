const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
test('pesquisa do dashboard usa contrato de query da página Clientes',()=>{
 const html=read('frontend/index.html');
 assert.match(html,/action="pages\/cliente\.html" method="get"/);
 assert.match(html,/name="q" type="search"/);
 assert.match(read('frontend/assets/clients-page.js'),/URLSearchParams\(window.location.search\)\.get\('q'\)/);
});
test('filtros adicionais continuam dentro do elemento com delegação de cliques',()=>{
 for(const [page,script,selector] of [['cliente','clients-page','client-controls'],['gerencia','manage-clients','manage-clients-panel']]){
 const html=read('frontend/pages/'+page+'.html');
 assert.doesNotMatch(html,/class="extra-client-tools"/);
 assert.ok(html.indexOf('class="'+selector+'"')<html.indexOf('filter="active"'));
 assert.match(read('frontend/assets/'+script+'.js'),new RegExp("querySelector\\('\\."+selector+"'\\)\\.addEventListener\\('click'"));
 }
});
test('nova folha está vinculada nas seis páginas web e no app shell',()=>{
 for(const f of ['index','pages/cliente','pages/gerencia','pages/auditoria','pages/usuario','pages/login']) assert.match(read('frontend/'+f+'.html'),/assets\/css\/referencia-visual\.css/);
 assert.match(read('service-worker.js'),/v40-connection-loading/);
 assert.match(read('service-worker.js'),/assets\/css\/referencia-visual\.css/);
});
test('painel do usuário mantém senha vazia e status no PATCH existente',()=>{
 const html=read('frontend/pages/usuario.html'),js=read('frontend/assets/users-page.js');
 assert.match(html,/id="user-password"[^>]*type="password"/);
 assert.match(html,/id="user-active"/);
 assert.match(js,/querySelector\('#user-password'\)\.value = ''/);
 assert.match(js,/changes\.ativo = desiredStatus/);
 assert.match(js,/if \(password\.trim\(\)\) changes\.senha = password/);
});

test('abertura usa somente o símbolo original animado e mantém recurso offline',()=>{
 const html=read('frontend/pages/tecnico.html');
 const startup=html.split('data-screen="loading"')[1].split('</section>')[0];
 assert.match(startup,/connect-ylon-loading\.svg/);
 assert.match(startup,/class="tech-startup-status" role="status"/);
 assert.doesNotMatch(startup,/tech-startup-spinner|connect-ylon-stacked-light/);
 const css=read('frontend/assets/technician-app.css');
 assert.match(css,/\.tech-startup-status\s*\{[^}]*clip-path:\s*inset\(50%\)/);
 const original=read('frontend/assets/img/connect-ylon-icon.svg');
 const animation=read('frontend/assets/img/connect-ylon-loading.svg');
 const paths=s=>s.match(/<path[^>]*stroke="#(?:1E6BF0|FFC61A)"[^>]*\/>/g);
 assert.equal(paths(original).length,2);
 assert.deepEqual(paths(animation),paths(original));
 assert.match(animation,/class="connect-blue"/);
 assert.match(animation,/class="connect-yellow"/);
 assert.match(animation,/@media \(prefers-reduced-motion: reduce\)/);
 assert.match(read('service-worker.js'),/assets\/img\/connect-ylon-loading\.svg/);
});
