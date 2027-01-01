const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const code=read('frontend/assets/startup.js');
const SEEN='connectylon.startup.admin.seen';
function fixture({area='admin',navigation='navigate',seen=false,role='GERENCIA',reduced=false,hidden=false,pathname='/frontend/index.html',storageError=false}={}) {
    const dataset={},theme={dataset:area==='tech'?{cyRestingTheme:'#3D86FF'}:{},content:area==='tech'?'#0B1533':'#3D86FF'};
    const store=new Map(seen?[[SEEN,'1']]:[]),timers=new Map(),events={},overlayEvents={};
    const state={role,redirects:0,layouts:0};let id=0;
    const overlay={getBoundingClientRect(){state.layouts++;},addEventListener:(type,fn)=>overlayEvents[type]=fn};
    const document={documentElement:{dataset},currentScript:{dataset:{startupArea:area}},hidden,
        querySelector:()=>theme,getElementById:()=>overlay,addEventListener:(type,fn)=>events[type]=fn};
    const window={performance:{getEntriesByType:()=>[{type:navigation}]},location:{pathname},
        sessionStorage:{getItem:k=>{if(storageError)throw Error('blocked');return store.get(k);},setItem:(k,v)=>{if(storageError)throw Error('blocked');store.set(k,v);}},
        connectYlonAuth:{getSession:()=>state.role?{perfil:state.role}:null,requireRole:()=>{state.redirects++;}},
        matchMedia:()=>({matches:reduced}),setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms});return id;},clearTimeout:num=>timers.delete(num)};
    vm.runInNewContext(code,{document,window,Promise});
    return {dataset,theme,store,state,api:window.connectYlonStartup,timers,events,overlay,
        settle:()=>new Promise(r=>setImmediate(r)),
        transitionEnd:(target=overlay,propertyName='opacity')=>overlayEvents.transitionend?.({target,propertyName}),
        fire:ms=>{for(const [i,t] of [...timers])if(t.ms===ms){timers.delete(i);t.fn();}}};
}
test('primeira abertura técnica noturna, reload original, nenhuma espera artificial antes da saída',()=>{
    const cold=fixture({area:'tech',role:null});assert.equal(cold.dataset.cyStartup,'first');assert.equal(cold.theme.content,'#0B1533');
    cold.api.finish();assert.equal(cold.dataset.cyExiting,'1');assert.equal(cold.theme.content,'#3D86FF');assert.equal(cold.state.layouts,1);
    cold.transitionEnd({},'opacity');assert.equal(cold.dataset.cyStartup,'first');
    cold.transitionEnd();assert.equal(cold.dataset.cyStartup,undefined);
    const reload=fixture({area:'tech',navigation:'reload',role:null});assert.equal(reload.dataset.cyStartup,'reload');assert.equal(reload.theme.content,'#3D86FF');
    reload.api.finish();reload.fire(820);assert.equal(reload.dataset.cyStartup,undefined);
});
test('gerência: primeira abertura, navegação comum sem splash, F5 sempre com correntes',async()=>{
    const f=fixture();assert.equal(f.dataset.cyStartup,'first');
    let done;const pending=new Promise(r=>done=r);
    f.api.waitFor([pending]);f.events.DOMContentLoaded();await f.settle();assert.equal(f.dataset.cyExiting,undefined);
    done();await f.settle();assert.equal(f.dataset.cyExiting,'1');assert.equal(f.store.get(SEEN),'1');
    const nav=fixture({seen:true});assert.equal(nav.dataset.cyStartup,undefined);
    nav.api.waitFor([Promise.resolve()]);await nav.settle();assert.equal(nav.dataset.cyExiting,undefined);assert.equal(nav.timers.size,0);
    const reload=fixture({seen:true,navigation:'reload'});assert.equal(reload.dataset.cyStartup,'reload');
    reload.api.waitFor([Promise.resolve()]);await reload.settle();assert.equal(reload.dataset.cyExiting,'1');
});
test('gerência mantém abertura até as consultas iniciais concluírem, inclusive em erro',async()=>{
    const f=fixture({navigation:'reload'});let reject;const a=new Promise((_,r)=>reject=r);
    f.api.waitFor([a,Promise.resolve()]);await f.settle();assert.equal(f.dataset.cyExiting,undefined);
    reject(Error('network'));await f.settle();assert.equal(f.dataset.cyExiting,'1');assert.equal(f.timers.size,1);
});
test('gerência não revela interface sem perfil permitido, nem quando sessão expira durante consulta',async()=>{
    for(const role of [null,'TECNICO']) {
        const f=fixture({role});f.events.DOMContentLoaded();assert.equal(f.state.redirects,1);
        f.api.waitFor([Promise.resolve()]);await f.settle();f.fire(12000);
        assert.equal(f.dataset.cyExiting,undefined);assert.equal(f.store.has(SEEN),false);
    }
    const f=fixture();let resolve;f.api.waitFor([new Promise(r=>resolve=r)]);f.state.role=null;resolve();await f.settle();
    assert.equal(f.dataset.cyExiting,undefined);
    const shared=fixture({role:'TECNICO',pathname:'/frontend/pages/cliente.html'});shared.api.waitFor([]);await shared.settle();assert.equal(shared.dataset.cyExiting,'1');
});
test('movimento reduzido e aba oculta terminam sem animação',()=>{
    for(const opts of [{reduced:true},{hidden:true}]) {
        const f=fixture({area:'tech',...opts});f.api.finish();assert.equal(f.dataset.cyStartup,undefined);assert.equal(f.timers.size,0);
    }
});
test('falha de armazenamento visual não impede abertura e timeout de painel não muda autorização',()=>{
    const f=fixture({storageError:true});f.api.waitFor([new Promise(()=>{})]);f.fire(12000);assert.equal(f.dataset.cyExiting,'1');
    const noSession=fixture({role:null});noSession.api.waitFor([new Promise(()=>{})]);noSession.fire(12000);assert.equal(noSession.dataset.cyExiting,undefined);
});
test('sete telas usam abertura compartilhada antes do primeiro desenho, com recursos no shell offline',()=>{
    const sw=read('service-worker.js');
    for(const [f,area] of [['frontend/index.html','admin'],...['cliente','gerencia','auditoria','usuario','dados-cliente'].map(n=>['frontend/pages/'+n+'.html','admin']),['frontend/pages/tecnico.html','tech']]){
        const html=read(f);
        assert.match(html,new RegExp('startup\\.js\\?v=42" data-startup-area="'+area+'"'));
        assert.match(html,/startup\.css\?v=42/);
        assert.ok(html.indexOf('startup.js?v=42')<html.indexOf('<body'));
        assert.match(html,/id="cy-startup"/);
        assert.match(html,/connect-ylon-opening\.svg/);
        assert.match(html,/connect-ylon-loading\.svg/);
        if(area==='admin')assert.match(html,/<section id="cy-startup"[^>]*\bhidden>/);
    }
    const paths=[...sw.matchAll(/'\.\/(frontend\/[^']+|manifest\.webmanifest)'/g)].map(m=>m[1]);
    for(const file of ['frontend/assets/startup.js','frontend/assets/css/startup.css','frontend/assets/img/connect-ylon-opening.svg','frontend/assets/img/connect-ylon-loading.svg','frontend/assets/img/connect-ylon-night-192.png','frontend/assets/img/connect-ylon-night-512.png'])assert.ok(paths.includes(file),file);
    for(const file of paths)assert.ok(fs.existsSync(path.join(root,file)),file);
});
test('logo de abertura conserva geometria original e cores aprovadas; manifesto mantém identidade',()=>{
    const original=read('frontend/assets/img/connect-ylon-stacked-dark.svg');
    const opening=read('frontend/assets/img/connect-ylon-opening.svg');
    const paths=s=>[...s.matchAll(/<path[^>]*\bd="([^"]+)"/g)].map(m=>m[1]);
    const sourcePaths=paths(original),newPaths=paths(opening);
    assert.deepEqual(newPaths.slice(0,-2),sourcePaths.slice(0,-1));
    assert.equal(newPaths.slice(-2).join(''),sourcePaths.at(-1));
    assert.match(opening,/fill="#3D86FF"/);assert.match(opening,/fill="#FFC61A"/);
    const m=JSON.parse(read('manifest.webmanifest'));
    assert.equal(m.background_color,'#0B1533');assert.equal(m.theme_color,'#0B1533');
    assert.equal(m.start_url,'./frontend/pages/tecnico.html');assert.equal(m.scope,'./');assert.equal(m.name,'Connect Ylon');
    for(const n of [192,512]){
        const icon=m.icons.find(i=>i.sizes===n+'x'+n&&i.type==='image/png');assert.ok(icon);
        const bytes=fs.readFileSync(path.join(root,icon.src));assert.equal(bytes.readUInt32BE(16),n);assert.equal(bytes.readUInt32BE(20),n);
    }
});
