const CACHE_NAME = 'connect-ylon-shell-v37-device-unlock';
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
