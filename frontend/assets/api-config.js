(() => {
	const configuredUrl = window.CONNECT_YLON_API_URL || 'http://localhost:8080/api/v1';
	let apiUrl;

	try {
		apiUrl = new URL(configuredUrl, window.location.href);
	} catch {
		throw new Error('A URL da API do Connect Ylon está inválida.');
	}

	if (!['http:', 'https:'].includes(apiUrl.protocol)
		|| apiUrl.username
		|| apiUrl.password
		|| apiUrl.search
		|| apiUrl.hash) {
		throw new Error('A URL da API do Connect Ylon deve usar HTTP ou HTTPS sem credenciais.');
	}

	window.connectYlonApiConfig = Object.freeze({
		baseUrl: apiUrl.href.replace(/\/+$/, '')
	});
})();
