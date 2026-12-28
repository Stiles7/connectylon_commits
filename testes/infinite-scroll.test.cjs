const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createPager, mergeById, mount} = require('../frontend/assets/infinite-scroll.js');

function setup(fetchPage, size=2) {
	let rows = [], states = [];
	const pager = createPager({
		size, fetchPage,
		onReset: () => { rows = []; },
		onPage: incoming => { rows = mergeById(rows, incoming); },
		onState: state => states.push(state)
	});
	return {pager, rows: () => rows, states};
}
const ids = (...values) => values.map(id => ({id}));

test('acumula registros e para ao chegar à última resposta parcial', async () => {
	const calls = [];
	const {pager, rows} = setup(async (page,size) => {calls.push([page,size]);return [ids(1,2),ids(3)][page]});
	await pager.reset(); await pager.more(); await pager.more();
	assert.deepEqual(rows(),ids(1,2,3)); assert.deepEqual(calls,[[0,2],[1,2]]);
	assert.equal(pager.state().done,true);
});
test('última página cheia exige resposta vazia; não duplica IDs', async () => {
	const {pager,rows} = setup(async page => [ids(1,2),ids(2,3),[]][page]);
	await pager.reset(); await pager.more(); await pager.more();
	assert.deepEqual(rows(),ids(1,2,3)); assert.equal(pager.state().done,true);
});
test('mantém dados enriquecidos ou editados já existentes', () => {
	const existing = [{id:1,quality:{count:2}}];
	assert.deepEqual(mergeById(existing, [{id:1}, {id:2}]), [...existing,{id:2}]);
});
test('falha de próxima página preserva registros e permite tentar a mesma página', async () => {
	const calls=[]; let fail=true;
	const {pager,rows}=setup(async page=>{calls.push(page);if(page===1 && fail){fail=false;throw Error('offline')}return page===0?ids(1,2):ids(3)});
	await pager.reset(); await pager.more();
	assert.deepEqual(rows(),ids(1,2)); assert.equal(pager.state().nextPage,1); assert.ok(pager.state().error);
	await pager.more(); assert.deepEqual(rows(),ids(1,2,3)); assert.deepEqual(calls,[0,1,1]);
});
test('ignora requisições simultâneas da rolagem',async()=>{
	let finish,calls=0;
	const {pager}=setup(()=>{calls++;return new Promise(r=>finish=r)});
	const first=pager.reset(); await pager.more(); await pager.more();
	assert.equal(calls,1); finish(ids(1)); await first;
});
test('nova busca ignora resposta antiga e reinicia página zero',async()=>{
	let finish; let first=true;
	const {pager,rows}=setup(()=>{if(first){first=false;return new Promise(r=>finish=r)}return Promise.resolve(ids(9))});
	const old=pager.reset(); await pager.reset(); finish(ids(1,2)); await old;
	assert.deepEqual(rows(),ids(9)); assert.equal(pager.state().done,true);
});
test('invalidação durante debounce cancela respostas e novas cargas',async()=>{
	let finish,calls=0;
	const {pager,rows}=setup(()=>{calls++;return new Promise(r=>finish=r)});
	const old=pager.reset(); pager.invalidate(); await pager.more(); finish(ids(1,2)); await old;
	assert.equal(calls,1);assert.deepEqual(rows(),[]);
});
test('rolagem perto do fim dispara próxima carga; fallback manual quando necessário', async()=>{
	const fake = () => ({children:[],handlers:{},classList:{add(){}},
		setAttribute(){}, append(...items){this.children.push(...items)},
		addEventListener(event,fn){this.handlers[event]=fn}});
	const wrap=fake(); Object.assign(wrap,{scrollHeight:700,clientHeight:300,scrollTop:0});
	global.document={createElement:fake};
	let calls=[];
	try {
		const pager=mount({body:{closest:()=>wrap},label:'Teste',size:2,fetchPage:async p=>{calls.push(p);return p===0?ids(1,2):p===1?ids(3,4):[]},onPage(){},onReset(){},errorMessage:e=>e.message});
		await pager.reset();
		wrap.scrollTop=50;wrap.handlers.scroll();assert.deepEqual(calls,[0]);
		wrap.scrollTop=380;wrap.handlers.scroll();await new Promise(r=>setImmediate(r));assert.deepEqual(calls,[0,1]);
		const button=wrap.children[0].children[1];button.handlers.click();await new Promise(r=>setImmediate(r));
		assert.deepEqual(calls,[0,1,2]);assert.equal(wrap.children[0].hidden,true);
	} finally {delete global.document}
});
test('todas as telas administrativas usam módulo compartilhado e nenhuma tem paginação visual',()=>{
	for(const file of ['index','pages/cliente','pages/gerencia','pages/auditoria','pages/usuario']){
		const html=fs.readFileSync('frontend/'+file+'.html','utf8');
		assert.match(html,/infinite-scroll\.js/);
		assert.doesNotMatch(html,/>\s*(Anterior|Próxima|Página 1)\s*</);
	}
	const worker=fs.readFileSync('service-worker.js','utf8');
	assert.match(worker,/infinite-scroll\.js/);
});
