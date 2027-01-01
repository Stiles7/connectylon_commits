const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../frontend/assets/technician-app.js'),'utf8');
// DOM/energia/sessão simulados para exercitar o inicializador e eventos reais do script.
function fixture({online=true,logged=true,method='phrase',resume=false,resumeError=false}={}) {
    const els=new Map(), events={}, docEvents={}, timers=new Map();
    let now=Date.now(), nextTimer=0, opened=false, prepared=0, locked=0, sync=0;
    class Clock extends Date { constructor(...a){super(...(a.length?a:[now]));}static now(){return now;} }
    function el(id) {
        if(!els.has(id)) {
            const classes=new Set();
            els.set(id,{id,hidden:true,dataset:{},classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),toggle:(c,v)=>v?classes.add(c):classes.delete(c),contains:c=>classes.has(c)},
              addEventListener(){},replaceChildren(){},closest(){return null;},value:'',textContent:''});
        }
        return els.get(id);
    }
    const screens=['login','home','vault','results','client'].map(name=>{const e=el('screen-'+name);e.dataset.screen=name;e.hidden=name!=='login';return e;});
    const session={perfil:'TECNICO'};
    const auth={getSession:()=>logged?session:null,takeNotice:()=>'',forgetTechnicianSession:()=>{logged=false;}};
    const document={body:el('body'),hidden:false,getElementById:el,querySelector:id=>el(id.replace(/^#/,'')),querySelectorAll:id=>id==='[data-screen]'?screens:[],addEventListener:(n,fn)=>docEvents[n]=fn};
    const navigator={onLine:online};
    const info=()=>opened?{method,count:1,pending:0,state:'valid',revision:7,syncedAt:now}:null;
    const vault={supported:()=>true,deviceCanAttempt:()=>true,deviceSupported:async()=>false,method:async()=>method,
        info, resumeReload:async()=>{if(resumeError)throw Error('no handoff');opened=resume;return resume?{...info(),idleUntil:now+300000}:null;},
        lock:()=>{opened=false;locked++;},sync:async()=>{sync++;},rememberSession:async()=>{},prepareReload:()=>{prepared++;return true;},restoredSession:()=>null};
    const location={hash:'#inicio'};
    const schedule=(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,at:now+ms});return id;};
    const cancel=id=>timers.delete(id);
    const window={connectYlonAuth:auth,connectYlonApi:{ApiError:class extends Error{},get:async()=>({revisao:7})},
        connectYlonUi:{setMessage:(e,m)=>{e.textContent=m;e.hidden=!m;},formatDate:()=>'',errorMessage:e=>e.message},connectYlonOffline:vault,connectYlonEquipment:{},
        location,history:{replaceState:(_,__,hash)=>location.hash=hash,pushState:(_,__,hash)=>location.hash=hash},addEventListener:(n,fn)=>events[n]=fn,
        setInterval:fn=>{events.interval=fn;},setTimeout:schedule,clearTimeout:cancel};
    vm.runInNewContext(source,{window,document,navigator,Date:Clock,clearTimeout:cancel,setTimeout:schedule});
    return {el,document,navigator,events,docEvents,active:()=>screens.find(e=>!e.hidden)?.dataset.screen,
        opened:()=>opened,prepared:()=>prepared,locked:()=>locked,sync:()=>sync,
        settle:()=>new Promise(r=>setImmediate(r)),advance:ms=>{now+=ms;for(const [id,t] of timers)if(t.at<=now){timers.delete(id);t.fn();}}};
}
test('reload online com sessão e cofre fechado não pede frase-senha automaticamente',async()=>{
 const f=fixture();await f.settle();assert.equal(f.active(),'home');assert.equal(f.opened(),false);assert.equal(f.el('tech-offline-enable').textContent,'Desbloquear cópia offline');
 assert.match(f.el('tech-home-feedback').textContent,/cópia offline está bloqueada/);
});
test('reload offline com concessão válida restaura tela e dados sem login',async()=>{
 const f=fixture({online:false,logged:false,resume:true});await f.settle();assert.equal(f.active(),'home');assert.equal(f.opened(),true);assert.match(f.el('tech-offline-info').textContent,/1 cliente/);
});
test('offline sem concessão mostra desbloqueio; online com sessão recuperada sincroniza',async()=>{
 const f=fixture({online:false,logged:false});await f.settle();assert.equal(f.active(),'login');assert.equal(f.el('tech-offline-login').hidden,false);
 const online=fixture({resume:true});await online.settle();assert.equal(online.active(),'home');assert.equal(online.sync(),1);
});
test('troca breve de tela oculta dados e mantém sessão, troca longa bloqueia',async()=>{
 const f=fixture({online:false,logged:false,resume:true});await f.settle();
 f.document.hidden=true;f.docEvents.visibilitychange();assert.equal(f.document.body.classList.contains('tech-private-hidden'),true);
 f.advance(3000);f.document.hidden=false;f.docEvents.visibilitychange();assert.equal(f.opened(),true);assert.equal(f.document.body.classList.contains('tech-private-hidden'),false);
 f.document.hidden=true;f.docEvents.visibilitychange();f.advance(10001);assert.equal(f.opened(),false);assert.equal(f.active(),'login');
});
test('pagehide entrega uma chave temporária e bloqueia a memória da página antiga; bfcache não entrega',async()=>{
 const f=fixture({online:false,logged:false,resume:true});await f.settle();f.events.pagehide({persisted:false});assert.equal(f.prepared(),1);assert.equal(f.opened(),false);
 const b=fixture({online:false,logged:false,resume:true});await b.settle();b.events.pagehide({persisted:true});assert.equal(b.prepared(),0);assert.equal(b.opened(),false);
});
