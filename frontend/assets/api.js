(() => {
	class ApiError extends Error {
		constructor(status) {
			super('A solicitação à API não foi concluída.');
			this.name = 'ApiError';
			this.status = status;
		}
	}

	const baseUrl = window.connectYlonApiConfig.baseUrl;

	async function request(path, options = {}) {
		const method = options.method || 'GET';
		const authenticated = options.auth !== false;
		const retryUnauthorized = options.retryUnauthorized !== false;
		const headers = new Headers(options.headers || {});
		const body = options.body;
		const isFormData = body instanceof FormData;
		const auth = window.connectYlonAuth;
		const session = authenticated && auth ? auth.getSession() : null;

		if (authenticated && session) {
			headers.set('Authorization', `Bearer ${session.accessToken}`);
		}
		if (body !== undefined && body !== null && !isFormData && !headers.has('Content-Type')) {
			headers.set('Content-Type', 'application/json');
		}

		let response;
		try {
			response = await fetch(`${baseUrl}${path}`, {
				method,
				headers,
				body: body === undefined || body === null
					? undefined
					: isFormData || typeof body === 'string' ? body : JSON.stringify(body),
				cache: 'no-store',
				credentials: 'omit'
			});
		} catch {
			throw new ApiError(0);
		}

		if (response.status === 401 && authenticated && retryUnauthorized && auth) {
			try {
				const renewed = await auth.refreshForRequest(session && session.accessToken);
				if (renewed) {
					return request(path, { ...options, retryUnauthorized: false });
				}
			} catch (error) {
				if (!(error instanceof ApiError)) {
					throw error;
				}
				if (error.status !== 400 && error.status !== 401) {
					throw error;
				}
			}
			auth.expireSession();
			throw new ApiError(401);
		}

		if (!response.ok) {
			throw new ApiError(response.status);
		}
		if (response.status === 204) {
			return null;
		}
		if (response.headers.get('Content-Type')?.includes('application/json')) {
			return response.json();
		}
		return null;
	}

	window.connectYlonApi = Object.freeze({
		request,
		get(path, options = {}) {
			return request(path, { ...options, method: 'GET' });
		},
		post(path, body, options = {}) {
			return request(path, { ...options, method: 'POST', body });
		},
		patch(path, body, options = {}) {
			return request(path, { ...options, method: 'PATCH', body });
		},
		delete(path, options = {}) {
			return request(path, { ...options, method: 'DELETE' });
		},
		upload(path, formData, options = {}) {
			return request(path, { ...options, method: 'POST', body: formData });
		},
		ApiError
	});
})();
