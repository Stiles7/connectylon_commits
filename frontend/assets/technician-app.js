(() => {
	const auth = window.connectYlonAuth;
	const api = window.connectYlonApi;
	const ui = window.connectYlonUi;
	const eq = window.connectYlonEquipment;
    const vault = window.connectYlonOffline;
    let onlineReady = false, mode = 'unlock', syncing = false, lastAction = Date.now(), generation = 0;
    let vaultBusy = false, deviceAvailable=false, boundSession=false, lastSyncAttempt=0;
    const IDLE_MS=300000, HIDDEN_GRACE_MS=10000;
    let hiddenAt=null, hiddenTimer=null, leaving=false, endingSession=false;
    const el = id => document.getElementById(id);
    const vaultForm = el('tech-vault-form');
    const offlineFeedback = () => el('tech-home-feedback');
    const errorMessage = error => error instanceof api.ApiError ? ui.errorMessage(error) : (error?.message || 'Falha na operação.');
    const isNetwork = e => e instanceof api.ApiError && e.status === 0;
    function canView() { return onlineReady || (vault.info() && vault.info().state !== 'expired'); }
    function resetView(preserveReload=false) {
        generation++; onlineReady = false; boundSession=false;
        vault.lock(preserveReload);
        searchRequestId++; clearTimeout(searchTimer);
        recentClients.clear(); clearClientDetails();
        currentQuery = ''; searchInputs.forEach(input => input.value = '');
        resultsList.replaceChildren(); recentList.replaceChildren();
        resultsTitle.textContent = ''; copyFeedback.textContent = '';
        copyFeedback.hidden = true; renderRecentClients();
    }
    async function updateVaultUI() {
        let method=null;
        try { method=vault.supported()?await vault.method():null; } catch {}
        const exists=!!method;
        const v=vault.info();
        el('tech-offline-login').hidden = !exists;
        el('tech-offline-login').textContent=method==='device'?'Desbloquear com biometria/PIN':'Desbloquear acesso offline';
        el('tech-offline-upgrade').hidden=!(deviceAvailable && v?.method==='phrase' && onlineReady);
        el('tech-offline-enable').hidden = !vault.supported() || !!v;
        el('tech-offline-enable').textContent = exists ? 'Desbloquear cópia offline' : 'Ativar acesso offline';
        el('tech-offline-lock').hidden = !v;
        el('tech-offline-info').textContent = v
            ? v.state === 'expired' ? 'Cópia vencida. Sincronize online para voltar a consultar.'
              : (v.state === 'warning' ? 'Atenção: mais de 3 dias sem sincronizar. ' : '') + v.count + ' cliente(s) disponíveis · ' + v.pending + ' consulta(s) pendentes.'
            : exists ? 'Cópia local bloqueada.' : 'Modo offline não configurado.';
        el('tech-sync-time').textContent = v ? ui.formatDate(new Date(v.syncedAt).toISOString(),true) : '—';
        if(v) el('tech-revision').textContent = 'Revisão local: '+v.revision;
        updateConnectionStatus();
    }
    function lockView(message) {
        const wasDevice=vault.info()?.method==='device';
        resetView(); if(wasDevice) auth.forgetTechnicianSession(); showScreen('login'); navigate('login',true);
        if(message) showFeedback(loginFeedback,message,'info');
        void updateVaultUI();
    }
    function selectMode(next) {
        mode=next;
        const phrase=mode==='phraseSetup'||mode==='phraseUnlock';
        const create=mode==='phraseSetup'||mode==='deviceSetup';
        el('tech-vault-title').textContent=create?'Ativar acesso offline':mode==='deviceMigrate'?'Trocar proteção local':'Desbloquear acesso offline';
        el('tech-vault-description').textContent=({
            phraseSetup:'Crie uma frase-senha exclusiva de pelo menos 12 caracteres. Você poderá tentar a proteção do aparelho depois, se disponível.',
            phraseUnlock:'Informe sua frase-senha offline. Após desbloquear online, poderá tentar usar biometria/PIN.',
            deviceSetup:'Confirme a biometria ou o PIN solicitado pelo aparelho. Depois os clientes serão baixados automaticamente.',
            deviceUnlock:'Confirme o desbloqueio do próprio aparelho para abrir seus dados. Não é a senha da conta.',
            deviceMigrate:'A cópia e as consultas pendentes serão preservadas. Confirme o desbloqueio do aparelho para substituir a frase-senha.'
        })[mode];
        el('tech-vault-password-label').hidden=!phrase;
        el('tech-vault-password').required=phrase;
        el('tech-vault-confirm-label').hidden=mode!=='phraseSetup';
        el('tech-vault-confirm').required=mode==='phraseSetup';
        el('tech-vault-submit').textContent=mode==='deviceUnlock'?'Desbloquear com biometria/PIN':mode==='deviceMigrate'?'Ativar biometria/PIN':create?'Ativar e baixar dados':'Desbloquear';
        el('tech-vault-fallback').hidden=mode!=='deviceSetup';
        el('tech-vault-erase').hidden=create||mode==='deviceMigrate';
        el('tech-vault-password').value=el('tech-vault-confirm').value='';
        ui.setMessage(el('tech-vault-feedback'),'');
        showScreen('vault');
    }
    async function openVaultForm() {
        const g=generation;
        if (!vault.supported()) { showFeedback(loginFeedback,'Acesso offline requer HTTPS ou localhost.'); return; }
        try {
            const method=await vault.method();
            const preferredDevice=await vault.deviceSupported();
            deviceAvailable=vault.deviceCanAttempt();
            if(g!==generation) return;
            if(!method && !onlineReady) { showFeedback(loginFeedback,'Entre online para ativar o acesso offline.'); return; }
            selectMode(method==='device'?'deviceUnlock':method==='phrase'?'phraseUnlock':preferredDevice?'deviceSetup':'phraseSetup');
        } catch(error) { showFeedback(loginFeedback,errorMessage(error)); }
    }
    async function remember() {
        if(boundSession && vault.info()?.method==='device') await vault.rememberSession(auth.getSession());
    }
    async function resumeUnlocked() {
        if(vault.info()?.method==='device' && !auth.getSession()) {
            const session=vault.restoredSession();
            if(session) auth.restoreTechnicianSession(session);
        }
        if(navigator.onLine && auth.getSession()) {
            try { await vault.sync(api,auth.getSession); onlineReady=true; boundSession=true; }
            catch(error) {if(!isNetwork(error))throw error; onlineReady=false;}
        } else onlineReady=false;
        if(!canView()) throw Error('Acesso local vencido ou encerrado. Entre online com a conta original.');
    }
    async function synchronize() {
        if(syncing || !vault.info()) return;
        const g=generation;
        syncing=true; lastSyncAttempt=Date.now();
        try {
            if(!auth.getSession() || auth.getSession().perfil!=='TECNICO') throw Error('Entre online com a conta original para sincronizar.');
            await vault.sync(api,auth.getSession);
            if(g!==generation) return;
            onlineReady=true; boundSession=true;
            await remember();
            showFeedback(offlineFeedback(),'Dados atualizados. Consultas pendentes enviadas.','info');
        } catch(error) {
            if(g!==generation) return;
            if(isNetwork(error)) {
                onlineReady=false;
                showFeedback(offlineFeedback(),'Servidor indisponível. Cópia local preservada.','info');
                if(vault.info()?.state==='expired') lockView('Cópia offline vencida. Entre online para sincronizar.');
            } else {
                if(error.status===401 || error.status===403) await vault.block().catch(()=>{});
                lockView(errorMessage(error));
            }
        } finally { syncing=false; void updateVaultUI(); }
    }
    vaultForm.addEventListener('submit',async event=>{
        event.preventDefault();
        if(vaultBusy) return;
        const pass=el('tech-vault-password').value, confirmation=el('tech-vault-confirm').value;
        const requestedMode=mode;
        el('tech-vault-password').value=el('tech-vault-confirm').value='';
        vaultBusy=true;
        const g=generation; ui.setBusy(el('tech-vault-submit'),true,'Aguarde...');
        try {
            if(requestedMode==='phraseSetup') {
                if(!onlineReady || pass!==confirmation) throw Error('Informe duas frases-senha iguais e entre online.');
                await vault.setup(pass,api);boundSession=true;
            } else if(requestedMode==='deviceSetup') {
                if(!onlineReady) throw Error('Entre online para ativar.');
                await vault.setupDevice(api,auth.getSession);boundSession=true;
            } else if(requestedMode==='deviceMigrate') {
                if(!onlineReady) throw Error('Conecte-se para trocar a proteção.');
                await vault.migrateDevice(api,auth.getSession);boundSession=true;
            } else {
                if(requestedMode==='deviceUnlock') await vault.openDevice(); else {
                    // Cofre legado não contém sessão online; exige login se servidor acessível.
                    if(navigator.onLine && !auth.getSession()) {
                        try {
                            await api.get('/sync/status',{auth:false,retryUnauthorized:false});
                            throw Error('Entre online antes de desbloquear.');
                        } catch(error) {if(!isNetwork(error))throw Error('O servidor está disponível. Entre online antes de desbloquear.');}
                    }
                    await vault.open(pass);
                }
                if(g!==generation) { vault.lock(); return; }
                await resumeUnlocked();
            }
            if(g!==generation) {vault.lock();return;}
            if(!canView()) throw Error('Cópia offline vencida. Conecte e entre online para sincronizar.');
            await remember();
            if(g!==generation) return;
            lastAction=Date.now();lastSyncAttempt=Date.now();
            showScreen('home'); navigate('inicio',true);
            void updateVaultUI();
        } catch(error) {
            if(error.status===401 || error.status===403) {await vault.block().catch(()=>{});auth.forgetTechnicianSession();}
            const hadOpen=vault.info();
            // Cancelar a migração não apaga a cópia anterior.
            if(requestedMode!=='deviceMigrate' || !hadOpen) {vault.lock();boundSession=false;if(!['deviceSetup','phraseSetup'].includes(requestedMode)||error.status===401||error.status===403)onlineReady=false;}
            if(g===generation) showFeedback(el('tech-vault-feedback'),errorMessage(error));
        } finally { vaultBusy=false; ui.setBusy(el('tech-vault-submit'),false); }
    });
    el('tech-vault-fallback').addEventListener('click',()=>{if(!vaultBusy)selectMode('phraseSetup');});
    el('tech-offline-upgrade').addEventListener('click',()=>{if(!vaultBusy && onlineReady && vault.info()?.method==='phrase')selectMode('deviceMigrate');});
    el('tech-offline-login').addEventListener('click',()=>void openVaultForm());
    el('tech-offline-enable').addEventListener('click',()=>void openVaultForm());
    el('tech-offline-lock').addEventListener('click',()=>lockView('Acesso local bloqueado.'));
    el('tech-vault-back').addEventListener('click',()=>{
        if(vaultBusy) { lockView('Operação cancelada.'); return; }
        if(onlineReady) showScreen('home'); else showScreen('login');
    });
    el('tech-vault-erase').addEventListener('click',async()=>{
        if(vaultBusy || !window.confirm('Apagar os dados deste navegador? Consultas ainda não enviadas serão perdidas. Esta ação não pode ser desfeita.')) return;
        try { await vault.erase(); lockView('Cópia local apagada.'); }
        catch(error) { showFeedback(el('tech-vault-feedback'),errorMessage(error)); }
    });
    async function retrieve(path, local) {
        if(!canView()) throw Error('Entre ou desbloqueie o modo offline.');
        if(onlineReady && navigator.onLine) {
            try { const value=await api.get(path); await remember(); return value; }
            catch(error) {
                if(!isNetwork(error)) {
                    if(error.status===401 || error.status===403) { await vault.block().catch(()=>{}); lockView('Acesso não autorizado. Entre novamente.'); }
                    throw error;
                }
                onlineReady=false; void updateVaultUI();
            }
        }
        if(!vault.info()) throw Error('Sem conexão. Ative o modo offline enquanto estiver conectado.');
        const result=await local(); void updateVaultUI(); return result;
    }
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
	let currentScreen = 'loading';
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
		const leavingStartup = currentScreen === 'loading' && name !== 'loading';
		currentScreen = name;
		screens.forEach((screen) => {
			screen.hidden = screen.dataset.screen !== name;
		});
		if (leavingStartup) window.connectYlonStartup?.finish();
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
			const clients = await retrieve(`/clientes?q=${encodeURIComponent(cleanQuery)}&page=0&size=50`, () => vault.search(cleanQuery));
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
		if (!client?.id || !canView()) return;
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
			const detail = await retrieve(`/clientes/${Number(client.id)}`, () => vault.consult(client.id));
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
        if(vault.info()) { await synchronize(); return; }
        const g=generation;
		try {
			const status = await api.get('/sync/status');
			if(g!==generation) return;
            onlineReady=true;
            document.querySelector('#tech-revision').textContent = `Revisão atual: ${status.revisao}`;
			void updateVaultUI();
            const method=vault.supported()?await vault.method().catch(()=>null):null;
            if(g!==generation)return;
            showFeedback(document.querySelector('#tech-home-feedback'), method?'Conectado. A cópia offline está bloqueada; desbloqueie para sincronizar consultas e cadastros.':'Conectado. Ative o acesso offline para baixar os dados neste dispositivo.', 'info');
		} catch (error) {
			if(g!==generation) return;
            onlineReady=false; updateConnectionStatus();
            showFeedback(document.querySelector('#tech-home-feedback'), ui.errorMessage(error));
            if(error.status===401 || error.status===403) lockView('Entre novamente.');
		}
	}

	function updateConnectionStatus() {
		const state = document.querySelector('#tech-online-state');
		document.querySelector('#tech-online-label').textContent = onlineReady && navigator.onLine ? 'Online' : 'Sem conexão';
		state.classList.toggle('is-offline', !(onlineReady && navigator.onLine));
	}

	async function logout() {
        if(endingSession)return;endingSession=true;vault.discardReload();
        if(vault.supported()) {
            try {await vault.signOut();}
            catch(error){endingSession=false;showFeedback(offlineFeedback(),'Não foi possível encerrar o acesso local. '+errorMessage(error));return;}
        }
        resetView();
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
            endingSession=false;
			navigate('login', true);
			showScreen('login');
            void updateVaultUI();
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
			resetView();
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
			onlineReady=true; lastAction=Date.now();
            showScreen('home');
			navigate('inicio', true);
			await loadRevision();
            if(onlineReady && vault.supported()) await openVaultForm();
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
            if(!canView()) { lockView('Entre ou desbloqueie o acesso offline.'); return; }
			currentQuery = form.elements.query.value;
			searchInputs.forEach((input) => { input.value = currentQuery; });
			showScreen('results');
			navigate('pesquisa');
			void searchClients(currentQuery);
		});
		form.elements.query.addEventListener('input', () => {
            if(!canView()) { lockView('Entre ou desbloqueie o acesso offline.'); return; }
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
		if (currentScreen === 'loading') return;
		if (!canView()) { clearClientDetails(); showScreen('login'); return; }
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
			showScreen(canView() ? 'home' : 'login');
		}
	});
	window.addEventListener('online',()=>{
        if(currentScreen==='loading')return;
        if(vault.info() && !auth.getSession()) { lockView('Conexão voltou. Entre online para enviar as consultas pendentes.'); return; }
        if(currentScreen!=='login' && currentScreen!=='vault') void loadRevision();
        updateConnectionStatus();
    });
    window.addEventListener('offline',()=>{onlineReady=false; updateConnectionStatus();});
    ['pointerdown','keydown','touchstart'].forEach(type=>window.addEventListener(type,()=>{lastAction=Date.now();},{passive:true}));
    window.setInterval(()=>{
        if((vault.info() || onlineReady) && (Date.now()-lastAction>=IDLE_MS || (vault.info()?.state==='expired' && !onlineReady))) lockView('Acesso offline bloqueado. Desbloqueie novamente.');
        else if(!document.hidden && vault.info() && navigator.onLine && auth.getSession() && ['home','results','client'].includes(currentScreen) && Date.now()-lastSyncAttempt>=60000 && !syncing) void synchronize();
    },15000);
    // Uma troca de tela curta (incluindo o início de um recarregamento) não destrói
    // imediatamente a sessão. A interface fica oculta; se exceder a tolerância, bloqueia.
    function restoreVisibility() { document.body.classList.remove('tech-private-hidden'); }
    document.addEventListener('visibilitychange',()=>{
        if(document.hidden) {
            if((!vault.info() && !onlineReady) || vaultBusy)return;
            hiddenAt=Date.now();
            document.body.classList.add('tech-private-hidden');
            clearTimeout(hiddenTimer);
            hiddenTimer=setTimeout(()=>{
                if(document.hidden && (vault.info() || onlineReady) && !vaultBusy) lockView('Acesso local bloqueado ao sair da tela.');
            },HIDDEN_GRACE_MS);
        } else {
            clearTimeout(hiddenTimer);
            if(hiddenAt!==null && Date.now()-hiddenAt>=HIDDEN_GRACE_MS && (vault.info() || onlineReady) && !vaultBusy)
                lockView('Acesso local bloqueado ao sair da tela.');
            hiddenAt=null;restoreVisibility();
        }
    });
    window.addEventListener('pagehide',event=>{
        clearTimeout(hiddenTimer);
        if(event.persisted) {lockView();return;}
        if(leaving)return;leaving=true;
        const wasDevice=vault.info()?.method==='device';
        const deadline=Math.min(lastAction+IDLE_MS,hiddenAt===null?Infinity:hiddenAt+HIDDEN_GRACE_MS);
        const offered=!endingSession && !vaultBusy && !syncing && !!vault.info() && vault.prepareReload(deadline,lastAction+IDLE_MS);
        if(vault.info() || vaultBusy || onlineReady) {
            resetView(offered);
            // Uma sessão de dispositivo só sobrevive cifrada no cofre, não como token
            // aberto de uma página encerrada. O handoff permite restaurá-la no reload.
            if(wasDevice)auth.forgetTechnicianSession();
        }
    });
    window.addEventListener('pageshow',event=>{
        if(!event.persisted)return;
        hiddenAt=null;leaving=false;restoreVisibility();
        // Voltar pelo cache de navegação nunca reabre um cofre bloqueado.
        if(currentScreen!=='loading' && !canView()) {showScreen('login');void updateVaultUI();}
    });

	const currentSession = auth.getSession();
	const notice = auth.takeNotice();
	if (notice) showFeedback(loginFeedback, notice);
	if (currentSession?.perfil === 'GERENCIA') {
		window.location.replace('../index.html');
		return;
	}
    async function initialize() {
        renderRecentClients();
        updateConnectionStatus();
        deviceAvailable=vault.deviceCanAttempt();
        await updateVaultUI();
        // Tenta a chave descartável do worker somente para um recarregamento real.
        // Se o navegador encerrou o worker, voltamos ao fluxo normal, sem perder dados.
        const g=generation;
        try {
            const resumed=await vault.resumeReload();
            if(resumed) {
                if(g!==generation){vault.lock();return;}
                if(resumed.method==='phrase' && navigator.onLine && !auth.getSession()) {
                    // Sem sessão, só preserve a consulta local quando o servidor não responde.
                    try {
                        await api.get('/sync/status',{auth:false,retryUnauthorized:false});
                        throw Error('Entre online antes de desbloquear.');
                    } catch(error) {if(!isNetwork(error))throw Error('O servidor está disponível. Entre online antes de desbloquear.');}
                }
                await resumeUnlocked();
                if(g!==generation){vault.lock();return;}
                await remember();
                if(g!==generation){vault.lock();return;}
                if(Date.now()>=resumed.idleUntil){lockView('Acesso local bloqueado por inatividade.');return;}
                lastAction=Math.min(Date.now(),resumed.idleUntil-IDLE_MS);lastSyncAttempt=Date.now();
                showScreen('home');navigate('inicio',true);void updateVaultUI();return;
            }
        } catch(error) {
            if(error.status===401 || error.status===403) {
                await vault.block().catch(()=>{});auth.forgetTechnicianSession();
            }
            resetView();
        }
        let method=null;
        try { if(vault.supported())method=await vault.method(); } catch {}
        if(auth.getSession()?.perfil==='TECNICO' && navigator.onLine && window.location.hash!=='#login') {
            // A sessão online válida permite consultar o servidor mesmo que o cofre
            // esteja fechado. Só solicite criação automática quando não houver cópia.
            const revisionGeneration=generation;
            await loadRevision();
            if(revisionGeneration!==generation)return;
            showScreen('home');
            if(onlineReady && vault.supported() && !method)await openVaultForm();
            return;
        }
        if(method==='device') {await openVaultForm();return;}
        void updateVaultUI();
    }
    void initialize().catch(()=>{
        lockView('Não foi possível preparar o acesso. Entre ou desbloqueie novamente.');
    }).finally(()=>{
        // O login só aparece depois de decidir que não há sessão recuperável.
        // Também cobre falha ou cancelamento da abertura do formulário offline.
        if(currentScreen==='loading')showScreen('login');
    });
})();
