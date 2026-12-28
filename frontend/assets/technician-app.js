(() => {
	const auth = window.connectYlonAuth;
	const api = window.connectYlonApi;
	const ui = window.connectYlonUi;
	const eq = window.connectYlonEquipment;
	const screens = [...document.querySelectorAll('[data-screen]')];
	const loginForm = document.querySelector('#tech-login-form');
	const companyInput = document.querySelector('#tech-company');
	const emailInput = document.querySelector('#tech-email');
	const passwordInput = document.querySelector('#tech-password');
	const loginFeedback = document.querySelector('#tech-login-feedback');
	const searchInputs = [...document.querySelectorAll('[data-search-form] input[name="query"]')];
	const recentList = document.querySelector('#tech-recent-list');
	const recentEmpty = document.querySelector('#tech-recent-empty');
	const resultsList = document.querySelector('#tech-results-list');
	const resultsTitle = document.querySelector('#tech-results-title');
	const resultsMessage = document.querySelector('#tech-results-message');
	const emptyState = document.querySelector('#tech-empty-state');
	const equipmentList = document.querySelector('#tech-equipment-list');
	const copyFeedback = document.querySelector('#tech-copy-feedback');
	const recentClients = new Map();
	let currentQuery = '';
	let currentScreen = 'login';
	let returnScreen = 'home';
	let activeClient = null;
	let searchTimer;
	let searchRequestId = 0;
	let clientRequestId = 0;
	let copyFeedbackTimer;
	let copiedRowTimer;
	let copiedRow = null;

	const fieldLabels = {
		ipInterno: 'IP interno',
		mascaraSubRede: 'Máscara de sub-rede',
		gateway: 'Gateway',
		portaServidor: 'Porta do servidor',
		portaHttp: 'Porta HTTP',
		portaRtsp: 'Porta RTSP',
		ipExterno: 'IP externo',
		portaExterna: 'Porta externa',
		usuario: 'Usuário',
		senha: 'Senha',
		codigoM: 'Código M',
		codigoI: 'Código I',
		ipLocal: 'IP local',
		servidorDns: 'Servidor DNS',
		porta: 'Porta'
	};
	const fieldsByType = {
		DVR_NVR: ['ipInterno', 'mascaraSubRede', 'gateway', 'portaServidor', 'portaHttp', 'portaRtsp', 'ipExterno', 'portaExterna', 'usuario', 'senha'],
		CENTRAL_ALARME: ['codigoM', 'codigoI', 'ipLocal', 'mascaraSubRede', 'gateway', 'servidorDns', 'porta']
	};

	function showScreen(name) {
		currentScreen = name;
		screens.forEach((screen) => {
			screen.hidden = screen.dataset.screen !== name;
		});
	}

	function clearClientDetails() {
		clientRequestId += 1;
		hideCopiedBadge();
		activeClient = null;
		equipmentList.closest(".tech-client-content")?.classList.remove("textual-client");
		equipmentList.replaceChildren();
		document.querySelector('#tech-client-name').textContent = '';
		document.querySelector('#tech-client-code').textContent = '';
		document.querySelector('#tech-client-status').textContent = '';
	}

	function navigate(route, replace = false) {
		const hash = `#${route}`;
		if (window.location.hash === hash) return;
		const method = replace ? 'replaceState' : 'pushState';
		window.history[method]({ technicianApp: true, route }, '', hash);
	}

	function showFeedback(element, message, kind = 'error') {
		ui.setMessage(element, message, kind);
	}

	function renderRecentClients() {
		const clients = [...recentClients.values()].reverse();
		recentList.replaceChildren(...clients.map(createClientRow));
		recentEmpty.hidden = clients.length > 0;
	}

	function createClientRow(client) {
		const button = document.createElement('button');
		button.className = 'tech-client-row';
		button.type = 'button';
		button.setAttribute('aria-label', `${client.nome}, código ${client.codigo}`);
		const copy = document.createElement('span');
		copy.className = 'tech-client-row-copy';
		const name = document.createElement('strong');
		name.textContent = client.nome;
		const code = document.createElement('small');
		code.textContent = `Código ${client.codigo}`;
		copy.append(name, code);
		const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		arrow.setAttribute('viewBox', '0 0 24 24');
		arrow.setAttribute('aria-hidden', 'true');
		const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		path.setAttribute('d', 'm9 5 7 7-7 7');
		arrow.append(path);
		button.append(copy, arrow);
		button.addEventListener('click', () => void openClient(client));
		return button;
	}

	function normalize(value) {
		return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
	}

	async function searchClients(query) {
		const requestId = ++searchRequestId;
		const cleanQuery = query.trim();
		resultsList.replaceChildren();
		emptyState.hidden = true;
		if (!cleanQuery) {
			resultsTitle.hidden = true;
			showFeedback(resultsMessage, 'Digite um nome ou código para pesquisar.', 'info');
			return;
		}
		resultsTitle.hidden = false;
		resultsTitle.textContent = 'Pesquisando...';
		ui.setMessage(resultsMessage, '');
		try {
			const clients = await api.get(`/clientes?q=${encodeURIComponent(cleanQuery)}&page=0&size=50`);
			if (requestId !== searchRequestId) return;
			const filtered = clients.filter((client) => normalize(client.nome).includes(normalize(cleanQuery))
				|| normalize(client.codigo).includes(normalize(cleanQuery)));
			filtered.forEach((client) => recentClients.set(client.id, client));
			resultsList.replaceChildren(...filtered.map(createClientRow));
			resultsTitle.textContent = `${filtered.length} ${filtered.length === 1 ? 'resultado' : 'resultados'}`;
			resultsTitle.hidden = filtered.length === 0;
			emptyState.hidden = filtered.length > 0;
		} catch (error) {
			if (requestId !== searchRequestId) return;
			resultsTitle.hidden = true;
			showFeedback(resultsMessage, ui.errorMessage(error));
		}
	}

	function equipmentFields(equipment) {
		const data = equipment.dados && typeof equipment.dados === 'object' ? equipment.dados : {};
		const known = fieldsByType[equipment.tipo] || [];
		const keys = [...known, ...Object.keys(data).filter((key) => !known.includes(key))];
		return keys.map((key) => {
			const value = data[key];
			const available = value !== null && value !== undefined && String(value).trim() !== '';
			return [
				eq.labels[key] || fieldLabels[key] || key,
				available ? String(value) : 'Não informado',
				key === 'senha' && available,
				available
			];
		});
	}

	function renderEquipment(equipments) {
		equipmentList.replaceChildren();
		equipments.forEach((equipment) => {
			const card = document.createElement('section');
			card.className = 'tech-equipment-card';
			const heading = document.createElement('h2');
			heading.className = 'tech-equipment-title';
			const icon = document.createElement('img');
			const isAlarm = equipment.tipo === 'CENTRAL_ALARME';
			icon.className = isAlarm ? 'icon-alarm' : 'icon-camera';
			icon.src = isAlarm ? '../assets/img/alarm-shield-lock.png' : '../assets/img/camera-security.png';
			icon.alt = '';
			const title = document.createElement('span');
			title.textContent = `${equipment.nome} · ${isAlarm ? 'Central de alarme' : 'DVR/NVR'}`;
			heading.append(icon, title);
			const fields = document.createElement('div');
			fields.className = 'tech-equipment-fields';
			const rows = equipmentFields(equipment);
			const groupStarts = new Map(); let offset = 0;
			for (const group of eq.groups[equipment.tipo] || []) { groupStarts.set(offset, group.title); offset += group.keys.length; }
			rows.forEach(([label, value, secret, available], index) => {
				if (groupStarts.has(index)) { const heading = document.createElement('h3'); heading.className = 'tech-equipment-group'; heading.textContent = groupStarts.get(index); fields.append(heading); }
				const row = document.createElement('div');
				row.className = 'tech-equipment-field';
				if (secret) row.classList.add('has-secret');
				const fieldLabel = document.createElement('span');
				fieldLabel.textContent = label;
				const fieldValue = document.createElement('strong');
				fieldValue.textContent = secret ? '••••••••' : value;
				if (!available) fieldValue.classList.add('tech-missing-value');
				const copiedBadge = document.createElement('span');
				copiedBadge.className = 'tech-copied-badge';
				copiedBadge.textContent = 'Copiado';
				copiedBadge.setAttribute('role', 'status');
				copiedBadge.setAttribute('aria-live', 'polite');
				copiedBadge.setAttribute('aria-hidden', 'true');
				if (secret) {
					const revealButton = document.createElement('button');
					revealButton.className = 'tech-secret-toggle';
					revealButton.type = 'button';
					revealButton.textContent = 'Mostrar';
					revealButton.setAttribute('aria-label', 'Mostrar senha do equipamento');
					revealButton.addEventListener('click', () => {
						const revealed = fieldValue.textContent !== value;
						fieldValue.textContent = revealed ? '••••••••' : value;
						revealButton.textContent = revealed ? 'Mostrar' : 'Ocultar';
						revealButton.setAttribute('aria-label', revealed ? 'Mostrar senha do equipamento' : 'Ocultar senha do equipamento');
					});
					row.append(fieldLabel, copiedBadge, fieldValue, revealButton);
				} else {
					row.append(fieldLabel, copiedBadge, fieldValue);
				}
				const copyButton = document.createElement('button');
				copyButton.className = 'tech-copy-button';
				copyButton.type = 'button';
				copyButton.setAttribute('aria-label', `Copiar ${label}`);
				copyButton.disabled = !available;
				copyButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>';
				copyButton.addEventListener('click', () => void copyValue(value, label, row));
				row.append(copyButton);
				fields.append(row);
			});
			card.append(heading, fields);
			equipmentList.append(card);
		});
		if (!equipments.length) {
			const empty = document.createElement('p');
			empty.className = 'tech-feedback';
			empty.textContent = 'Nenhum equipamento ativo cadastrado para este cliente.';
			equipmentList.append(empty);
		}
	}

	async function openClient(client) {
		if (!client?.id) return;
		const requestId = ++clientRequestId;
		activeClient = client;
		returnScreen = currentScreen === 'results' ? 'results' : 'home';
		recentClients.delete(client.id);
		recentClients.set(client.id, client);
		while (recentClients.size > 3) recentClients.delete(recentClients.keys().next().value);
		renderRecentClients();
		document.querySelector('#tech-client-name').textContent = client.nome;
		document.querySelector('#tech-client-code').textContent = client.codigo;
		const status = document.querySelector('#tech-client-status');
		status.textContent = 'Carregando dados...';
		status.classList.remove('is-incomplete');
		equipmentList.replaceChildren();
		showScreen('client');
		navigate('cliente');
		try {
			const detail = await api.get(`/clientes/${Number(client.id)}`);
			if (requestId !== clientRequestId) return;
			activeClient = detail;
			document.querySelector('#tech-client-name').textContent = detail.nome;
			document.querySelector('#tech-client-code').textContent = detail.codigo;
			const quality = eq.summarize(detail);
			status.textContent = quality.issue === '' ? 'Dados completos' : 'Dados incompletos';
			status.classList.toggle('is-incomplete', quality.issue !== '');
			if (typeof detail.dadosTecnicos === 'string') {
				status.textContent = 'Ativo';
				status.classList.remove('is-incomplete');
				equipmentList.closest('.tech-client-content').classList.add('textual-client');
				window.connectYlonText.render(equipmentList, detail.dadosTecnicos);
			} else {
				equipmentList.closest('.tech-client-content').classList.remove('textual-client');
				renderEquipment(detail.equipamentos || []);
			}
		} catch (error) {
			if (requestId !== clientRequestId) return;
			status.textContent = 'Não foi possível carregar';
			status.classList.add('is-incomplete');
			const message = document.createElement('p');
			message.className = 'tech-feedback';
			message.textContent = ui.errorMessage(error);
			equipmentList.replaceChildren(message);
		}
		hideCopiedBadge();
		copyFeedback.hidden = true;
	}

	function hideCopiedBadge() {
		window.clearTimeout(copiedRowTimer);
		if (!copiedRow) return;
		copiedRow.classList.remove('is-copied');
		const badge = copiedRow.querySelector('.tech-copied-badge');
		if (badge) {
			badge.classList.remove('is-visible');
			badge.setAttribute('aria-hidden', 'true');
		}
		copiedRow = null;
	}

	function showCopiedBadge(row) {
		hideCopiedBadge();
		window.clearTimeout(copyFeedbackTimer);
		copyFeedback.hidden = true;
		const badge = row.querySelector('.tech-copied-badge');
		row.classList.add('is-copied');
		badge.removeAttribute('aria-hidden');
		window.requestAnimationFrame(() => badge.classList.add('is-visible'));
		copiedRow = row;
		copiedRowTimer = window.setTimeout(hideCopiedBadge, 2500);
	}

	function showCopyError(message) {
		window.clearTimeout(copyFeedbackTimer);
		copyFeedback.textContent = message;
		copyFeedback.classList.add('is-error');
		copyFeedback.hidden = false;
		window.requestAnimationFrame(() => copyFeedback.classList.add('is-visible'));
		copyFeedbackTimer = window.setTimeout(() => {
			copyFeedback.classList.remove('is-visible');
			copyFeedback.hidden = true;
		}, 2500);
	}

	async function copyValue(value, label, row) {
		if (!value) {
			showCopyError(`${label} não informado.`);
			return;
		}
		if (!navigator.clipboard?.writeText) {
			showCopyError('Cópia indisponível neste navegador.');
			return;
		}
		try {
			await navigator.clipboard.writeText(value);
			showCopiedBadge(row);
		} catch {
			showCopyError('Não foi possível copiar. Verifique a permissão do navegador.');
		}
	}

	async function loadRevision() {
		try {
			const status = await api.get('/sync/status');
			document.querySelector('#tech-revision').textContent = `Revisão atual: ${status.revisao}`;
			document.querySelector('#tech-sync-time').textContent = ui.formatDate(status.atualizadoEm, true);
			showFeedback(document.querySelector('#tech-home-feedback'), 'Revisão consultada. Os dados de clientes são carregados sob demanda.', 'info');
		} catch (error) {
			showFeedback(document.querySelector('#tech-home-feedback'), ui.errorMessage(error));
		}
	}

	function updateConnectionStatus() {
		const state = document.querySelector('#tech-online-state');
		document.querySelector('#tech-online-label').textContent = navigator.onLine ? 'Online' : 'Sem conexão';
		state.classList.toggle('is-offline', !navigator.onLine);
	}

	async function logout() {
		searchRequestId += 1;
		window.clearTimeout(searchTimer);
		const button = document.querySelector('#tech-logout');
		ui.setBusy(button, true, 'Saindo...');
		try {
			await auth.logout();
		} catch {
			showFeedback(loginFeedback, 'Não foi possível confirmar o encerramento no servidor. A sessão local foi removida.');
		} finally {
			recentClients.clear();
			clearClientDetails();
			currentQuery = '';
			searchInputs.forEach((input) => { input.value = ''; });
			equipmentList.replaceChildren();
			recentList.replaceChildren();
			resultsList.replaceChildren();
			recentEmpty.hidden = false;
			passwordInput.value = '';
			emailInput.value = '';
			companyInput.value = '';
			copyFeedback.textContent = '';
			copyFeedback.hidden = true;
			copyFeedback.classList.remove('is-visible', 'is-error');
			ui.setBusy(button, false);
			navigate('login', true);
			showScreen('login');
		}
	}

	loginForm.addEventListener('submit', async (event) => {
		event.preventDefault();
		ui.setMessage(loginFeedback, '');
		const company = companyInput.value.replace(/\D/g, '');
		if (company.length !== 14 || !emailInput.validity.valid || !passwordInput.value) {
			showFeedback(loginFeedback, 'Informe um CNPJ com 14 dígitos, um e-mail válido e sua senha.');
			return;
		}
		const button = loginForm.querySelector('[type="submit"]');
		ui.setBusy(button, true, 'Entrando...');
		try {
			const session = await auth.login({
				empresa: company,
				email: emailInput.value.trim(),
				senha: passwordInput.value
			});
			passwordInput.value = '';
			if (session.perfil !== 'TECNICO') {
				window.location.assign('../index.html');
				return;
			}
			showScreen('home');
			navigate('inicio', true);
			void loadRevision();
		} catch (error) {
			showFeedback(loginFeedback, ui.errorMessage(error));
		} finally {
			ui.setBusy(button, false);
		}
	});

	companyInput.addEventListener('input', () => {
		const formatted = ui.formatCnpj(companyInput.value);
		if (companyInput.value !== formatted) companyInput.value = formatted;
	});
	document.querySelector('#tech-password-toggle').addEventListener('click', () => {
		const show = passwordInput.type === 'password';
		passwordInput.type = show ? 'text' : 'password';
		document.querySelector('#tech-password-toggle').setAttribute('aria-pressed', String(show));
		document.querySelector('#tech-password-toggle').setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
	});
	document.querySelector('#tech-logout').addEventListener('click', () => void logout());
	document.querySelector('#tech-sync').addEventListener('click', () => void loadRevision());

	document.querySelectorAll('[data-search-form]').forEach((form) => {
		form.addEventListener('submit', (event) => {
			event.preventDefault();
			currentQuery = form.elements.query.value;
			searchInputs.forEach((input) => { input.value = currentQuery; });
			showScreen('results');
			navigate('pesquisa');
			void searchClients(currentQuery);
		});
		form.elements.query.addEventListener('input', () => {
			currentQuery = form.elements.query.value;
			searchInputs.forEach((input) => {
				if (input !== form.elements.query) input.value = currentQuery;
			});
			if (currentScreen !== 'results') {
				showScreen('results');
				navigate('pesquisa');
				const resultInput = searchInputs[1];
				resultInput.focus();
				if (resultInput.type !== 'number') resultInput.setSelectionRange(currentQuery.length, currentQuery.length);
			}
			window.clearTimeout(searchTimer);
			searchTimer = window.setTimeout(() => void searchClients(currentQuery), 250);
		});
	});

	document.querySelectorAll('[data-back]').forEach((button) => {
		button.addEventListener('click', () => {
			if (window.history.state?.technicianApp) {
				window.history.back();
				return;
			}
			if (currentScreen === 'client' && returnScreen === 'results') {
				showScreen('results');
				navigate('pesquisa');
				return;
			}
			showScreen('home');
			navigate('inicio');
		});
	});

	window.addEventListener('popstate', () => {
		if (auth.getSession()?.perfil !== 'TECNICO') { clearClientDetails(); showScreen('login'); return; }
		const route = window.location.hash;
		if (route.startsWith('#inicio')) {
			clearClientDetails();
			showScreen('home');
		} else if (route.startsWith('#pesquisa')) {
			clearClientDetails();
			showScreen('results');
			void searchClients(currentQuery);
		} else if (route.startsWith('#cliente') && activeClient) {
			showScreen('client');
		} else {
			clearClientDetails();
			showScreen(auth.getSession()?.perfil === 'TECNICO' ? 'home' : 'login');
		}
	});
	window.addEventListener('online', updateConnectionStatus);
	window.addEventListener('offline', updateConnectionStatus);

	const currentSession = auth.getSession();
	const notice = auth.takeNotice();
	if (notice) showFeedback(loginFeedback, notice);
	if (currentSession?.perfil === 'GERENCIA') {
		window.location.replace('../index.html');
		return;
	}
	if (currentSession?.perfil === 'TECNICO') {
		showScreen('home');
		void loadRevision();
	}
	renderRecentClients();
	updateConnectionStatus();
	if (window.location.hash === '#login' && currentSession) navigate('inicio', true);
})();
