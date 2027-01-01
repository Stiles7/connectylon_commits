const CACHE_NAME = 'connect-ylon-shell-v42-opening-transition';
const APP_SHELL = [
	'./frontend/',
	'./frontend/index.html',
	'./frontend/pages/tecnico.html',
	'./frontend/pages/login.html',
	'./frontend/pages/cliente.html',
	'./frontend/pages/dados-cliente.html',
	'./frontend/pages/gerencia.html',
	'./frontend/pages/auditoria.html',
	'./frontend/pages/usuario.html',
	'./manifest.webmanifest',
	'./frontend/assets/api-config.js',
	'./frontend/assets/api.js',
	'./frontend/assets/auth.js',
	'./frontend/assets/ui.js',
	'./frontend/assets/text-record.js',
	'./frontend/assets/text-client-page.js',
	'./frontend/assets/css/text-record.css',
	'./frontend/assets/infinite-scroll.js',
	'./frontend/assets/equipment-data.js',
	'./frontend/assets/css/base.css',
	'./frontend/assets/css/dashboard.css',
	'./frontend/assets/css/clients.css',
	'./frontend/assets/css/manage-clients.css',
	'./frontend/assets/css/audit.css',
	'./frontend/assets/css/users.css',
	'./frontend/assets/css/login.css',
	'./frontend/assets/css/referencia-visual.css',
	'./frontend/assets/css/startup.css',
	'./frontend/assets/startup.js',
	'./frontend/assets/technician-app.css',
	'./frontend/assets/technician-app.js',
	'./frontend/assets/offline-vault.js',
	'./frontend/assets/pwa.js',
	'./frontend/assets/sidebar.js',
	'./frontend/assets/row-selection.js',
	'./frontend/assets/dialog-scroll-lock.js',
	'./frontend/assets/dashboard-page.js',
	'./frontend/assets/manage-clients.js',
	'./frontend/assets/login.js',
	'./frontend/assets/clients-page.js',
	'./frontend/assets/audit-display.js',
	'./frontend/assets/audit-page.js',
	'./frontend/assets/users-page.js',
	'./frontend/assets/img/connect-ylon-app-icon.svg',
	'./frontend/assets/img/connect-ylon-icon.svg',
	'./frontend/assets/img/connect-ylon-loading.svg',
	'./frontend/assets/img/connect-ylon-opening.svg',
	'./frontend/assets/img/connect-ylon-night-192.png',
	'./frontend/assets/img/connect-ylon-night-512.png',
	'./frontend/assets/img/connect-ylon-stacked-dark.svg',
	'./frontend/assets/img/connect-ylon-stacked-light.svg',
	'./frontend/assets/img/camera-security.png',
	'./frontend/assets/img/alarm-shield-lock.png',
	'./frontend/assets/img/connect-ylon-icon-dark.svg',
	'./frontend/assets/img/icon-pesquisar.svg',
	'./frontend/assets/img/connect-ylon-horizontal-mono-white.svg',
	'./frontend/assets/img/connect-ylon-horizontal-dark.svg',
	'./frontend/assets/img/connect-ylon-horizontal-light.svg',
	'./frontend/assets/img/connect-ylon-horizontal-mono-navy.svg'
];

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(CACHE_NAME)
			.then((cache) => cache.addAll(APP_SHELL))
			.then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys()
			.then((cacheNames) => Promise.all(
				cacheNames
					.filter((cacheName) => cacheName.startsWith('connect-ylon-shell-') && cacheName !== CACHE_NAME)
					.map((cacheName) => caches.delete(cacheName))
			))
			.then(() => self.clients.claim())
	);
});

const SHELL_PATHS = new Set(APP_SHELL.map(path => new URL(path, self.location.href).pathname));
self.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url);
	if (event.request.method !== 'GET' || url.origin !== self.location.origin
		|| !SHELL_PATHS.has(url.pathname)) return;
	event.respondWith(caches.open(CACHE_NAME).then(cache =>
		cache.match(event.request, { ignoreSearch: true }).then(response => response || fetch(event.request))
	));
});

// Entrega de chave temporária para um único recarregamento da mesma sessão de aba.
// Nenhuma chave ou dado de cliente é gravado pelo worker.
const reloadGrants = new Map();
const RELOAD_WINDOW = 15000;
const TECH_PATH = new URL('./frontend/pages/tecnico.html', self.location.href).pathname;
function removeGrant(token) {
    const grant=reloadGrants.get(token);
    if(grant) {clearTimeout(grant.timer);reloadGrants.delete(token);}
}
function pruneGrants(now) {
    for(const [token,grant] of reloadGrants) if(grant.expiresAt<=now)removeGrant(token);
}
self.addEventListener('message', event=>{
    const msg=event.data, source=event.source;
    if(!msg || source?.type!=='window' || !source.id || !source.url) return;
    const url=new URL(source.url);
    if(url.origin!==self.location.origin || url.pathname!==TECH_PATH ||
        typeof msg.token!=='string' || !/^[a-f0-9-]{36}$/i.test(msg.token)) return;
    const now=Date.now();pruneGrants(now);
    if(msg.type==='CY_RELOAD_REVOKE') {removeGrant(msg.token);return;}
    if(msg.type==='CY_RELOAD_OFFER') {
        const key=msg.key;
        if(!key || key.extractable!==false || key.type!=='secret' || key.algorithm?.name!=='AES-GCM' ||
            key.algorithm?.length!==256 || !key.usages?.includes('encrypt') || !key.usages?.includes('decrypt') ||
            typeof msg.version!=='string' || !Number.isFinite(msg.expiresAt) || msg.expiresAt<=now ||
            !Number.isFinite(msg.idleUntil) || msg.idleUntil<=now) return;
        for(const [token,grant] of reloadGrants) if(grant.clientId===source.id)removeGrant(token);
        if(reloadGrants.size>=16)removeGrant(reloadGrants.keys().next().value);
        removeGrant(msg.token);
        const idleUntil=Math.min(msg.idleUntil,now+300000);
        const expiresAt=Math.min(msg.expiresAt,idleUntil,now+RELOAD_WINDOW);
        const timer=setTimeout(()=>removeGrant(msg.token),expiresAt-now);
        reloadGrants.set(msg.token,{key,version:msg.version,expiresAt,idleUntil,clientId:source.id,timer});
        return;
    }
    if(msg.type==='CY_RELOAD_TAKE' && event.ports?.[0]) {
        const grant=reloadGrants.get(msg.token);
        // A concessão só é retirada uma vez; o prazo não se renova.
        removeGrant(msg.token);
        event.ports[0].postMessage(grant ? {key:grant.key,version:grant.version,expiresAt:grant.expiresAt,idleUntil:grant.idleUntil}:null);
    }
});
