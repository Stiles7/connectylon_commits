(() => {
	const SESSION_KEY = 'connectylon.session.v1';
	const NOTICE_KEY = 'connectylon.notice';
	let refreshPromise = null;
    let generation=0;

	function readSession() {
		const raw = window.sessionStorage.getItem(SESSION_KEY);
		if (!raw) return null;

		try {
			const session = JSON.parse(raw);
			if (typeof session.accessToken !== 'string'
				|| typeof session.refreshToken !== 'string'
				|| !['GERENCIA', 'TECNICO'].includes(session.perfil)) {
				window.sessionStorage.removeItem(SESSION_KEY);
				return null;
			}
			return session;
		} catch {
			window.sessionStorage.removeItem(SESSION_KEY);
			return null;
		}
	}

	function saveSession(response) {
		if (!response
			|| typeof response.accessToken !== 'string'
			|| typeof response.refreshToken !== 'string'
			|| !['GERENCIA', 'TECNICO'].includes(response.perfil)
			|| !Number.isFinite(response.expiresIn)) {
			throw new Error('A resposta de autenticação não corresponde ao contrato esperado.');
		}

		const session = {
			accessToken: response.accessToken,
			refreshToken: response.refreshToken,
			perfil: response.perfil,
			expiresAt: Date.now() + response.expiresIn * 1000
		};
		window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
		return session;
	}

    // Apenas a página técnica pode reativar a sessão decifrada pelo cofre local.
    function restoreTechnicianSession(session) {
        if(!isTechnicianPage() || session?.perfil!=='TECNICO' || typeof session.accessToken!=='string' ||
           typeof session.refreshToken!=='string' || !Number.isFinite(session.expiresAt)) return false;
        if(readSession()) return false;
        window.sessionStorage.setItem(SESSION_KEY, JSON.stringify({accessToken:session.accessToken,refreshToken:session.refreshToken,
            perfil:'TECNICO',expiresAt:session.expiresAt}));
        return true;
    }
    function forgetTechnicianSession() {
        if(isTechnicianPage() && readSession()?.perfil==='TECNICO') {generation++;window.sessionStorage.removeItem(SESSION_KEY);}
    }

	function appUrl(relativePath) {
		const base = window.location.pathname.includes('/pages/') ? '../' : './';
		return new URL(`${base}${relativePath}`, window.location.href).href;
	}

	function isTechnicianPage() {
		return window.location.pathname.endsWith('/tecnico.html');
	}

	function expireSession() {
        generation++;
		window.sessionStorage.removeItem(SESSION_KEY);
		window.sessionStorage.setItem(NOTICE_KEY, 'Sua sessão expirou. Entre novamente.');
		if (isTechnicianPage()) {
			window.location.assign(appUrl('pages/tecnico.html#login'));
			return;
		}
		window.location.assign(appUrl('pages/login.html'));
	}

	async function login(credentials) {
		const response = await window.connectYlonApi.post('/auth/login', credentials, {
			auth: false,
			retryUnauthorized: false
		});
		return saveSession(response);
	}

	async function refreshForRequest(accessTokenUsed) {
		if (refreshPromise) return refreshPromise;

		const current = readSession();
        const g=generation;
		if (!current) return false;
		if (accessTokenUsed && current.accessToken !== accessTokenUsed) return true;

		refreshPromise = window.connectYlonApi.post('/auth/refresh', {
			refresh: current.refreshToken
		}, {
			auth: false,
			retryUnauthorized: false
		}).then((response) => {
			if(g!==generation)return false;
            saveSession(response);
			return true;
		}).catch((error) => {
			if (error instanceof window.connectYlonApi.ApiError
				&& (error.status === 400 || error.status === 401)) {
				window.sessionStorage.removeItem(SESSION_KEY);
			}
			throw error;
		}).finally(() => {
			refreshPromise = null;
		});

		return refreshPromise;
	}

	async function logout() {
        generation++;
		let logoutError = null;
		try {
			if (readSession()) {
				await window.connectYlonApi.post('/auth/logout', null);
			}
		} catch (error) {
			if (!(error instanceof window.connectYlonApi.ApiError) || error.status !== 401) {
				logoutError = error;
			}
		} finally {
			window.sessionStorage.removeItem(SESSION_KEY);
		}
		if (logoutError) throw logoutError;
	}

	function takeNotice() {
		const notice = window.sessionStorage.getItem(NOTICE_KEY);
		window.sessionStorage.removeItem(NOTICE_KEY);
		return notice;
	}

	function requireRole(allowedRoles) {
		const session = readSession();
		if (!session) {
			if (!isTechnicianPage()) {
				window.location.assign(appUrl('pages/login.html'));
			}
			return null;
		}
		if (allowedRoles.includes(session.perfil)) return session;

		window.sessionStorage.setItem(NOTICE_KEY, 'Seu perfil não tem acesso a esta página.');
		window.location.assign(session.perfil === 'TECNICO'
			? appUrl('pages/tecnico.html')
			: appUrl('index.html'));
		return null;
	}

	window.connectYlonAuth = Object.freeze({
		getSession: readSession,
        restoreTechnicianSession,
        forgetTechnicianSession,
		login,
		logout,
		refreshForRequest,
		expireSession,
		requireRole,
		takeNotice
	});
})();
