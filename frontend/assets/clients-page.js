(() => {
	const session = window.connectYlonAuth.requireRole(['GERENCIA', 'TECNICO']);
	if (!session) return;

	const api = window.connectYlonApi;
	const ui = window.connectYlonUi;
	const eq = window.connectYlonEquipment;
	const manager = session.perfil === 'GERENCIA';
	const pageSize = 50;
	const fieldsByType = {
		DVR_NVR: ['ipInterno', 'mascaraSubRede', 'gateway', 'portaServidor', 'portaHttp', 'portaRtsp', 'ipExterno', 'portaExterna', 'usuario', 'senha'],
		CENTRAL_ALARME: ['codigoM', 'codigoI', 'ipLocal', 'mascaraSubRede', 'gateway', 'servidorDns', 'porta']
	};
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

	const clientSummary = document.querySelector('.client-summary');
	const clientHeader = document.querySelector('#clients-profile');
	const clientsBody = document.querySelector('#clients-body');
	const clientsSearch = document.querySelector('#clients-search');
	const clientCount = document.querySelector('#client-count');
	const emptyState = document.querySelector('#clients-empty');
	const clientDialog = document.querySelector('#client-dialog');
	const dialogClientName = document.querySelector('#dialog-client-name');
	const dialogClientCode = document.querySelector('#dialog-client-code');
	const clientNameEditor = document.querySelector('#client-name-editor');
	const clientNameInput = document.querySelector('#client-name-input');
	const clientRecordStatus = document.querySelector('#client-record-status');
	const equipmentList = document.querySelector('#equipment-list');
	const editError = document.querySelector('#client-edit-error');
	const editSuccess = document.querySelector('#client-edit-success');
	const editButton = document.querySelector('#edit-client');
	const cancelEditButton = document.querySelector('#cancel-client-edit');
	const saveEditButton = document.querySelector('#save-client-edit');
	const clientStatusButton = document.querySelector('#client-status-toggle');
	const addEquipmentButton = document.querySelector('#add-equipment');
	const pageMessage = document.querySelector('#clients-message');
	const newClientButton = document.querySelector('#new-client');
	const newClientDialog = document.querySelector('#new-client-dialog');
	const newClientForm = document.querySelector('#new-client-form');
	const newClientError = document.querySelector('#new-client-error');
	const equipmentDialog = document.querySelector('#equipment-editor-dialog');
	const equipmentForm = document.querySelector('#equipment-form');
	const equipmentType = document.querySelector('#equipment-type');
	const equipmentTypeField = document.querySelector('#equipment-type-field');
	const equipmentName = document.querySelector('#equipment-name');
	const equipmentFields = document.querySelector('#equipment-editor-fields');
	const equipmentError = document.querySelector('#equipment-editor-error');
	let currentQuery = '';
	let currentStatusFilter = 'all';
	let currentClients = [];
	let activeClient = null;
	let editingClientName = false;
	let editingEquipment = null;
	let clientRequestId = 0;
	let summaryData = null;
	let summaryRequest = 0;
	let searchTimer;
	let statusMutationInProgress = false;

	clientHeader.textContent = `Connect Ylon · ${manager ? 'Gerência' : 'Técnico'}`;
	newClientButton.hidden = !manager;
	if (!manager) clientSummary.hidden = true;

	function formatNumber(value) {
		return Number(value || 0).toLocaleString('pt-BR');
	}

	function renderFilterLabels() {
		for (const filter of ['all','complete','errors','active','inactive']) {
			document.querySelector('[data-client-filter="'+filter+'"]').textContent = eq.filterLabel(filter, summaryData, currentQuery);
		}
	}

	async function loadSummary() {
		if (!manager) return;
		const request = ++summaryRequest;
		try {
			const data = await api.get('/dashboard');
			if (request !== summaryRequest) return;
			if (!eq.validSummary(data)) throw new Error('Resumo indisponível. Atualize o backend.');
			summaryData = data;
			for (const [id, key] of [['total','clientesTotal'],['complete','clientesTextuais'],['errors','clientesSemDados'],['inactive','clientesInativos']]) {
				document.querySelector('#summary-'+id).textContent = formatNumber(data[key]);
			}
			document.querySelector('#summary-metadata').textContent = 'Revisão ' + formatNumber(data.revisao) + ' · Atualizado em ' + ui.formatDate(data.atualizadoEm) + ' · Totais da empresa; com/sem dados consideram clientes ativos.';
			renderFilterLabels();
		} catch (error) {
			if (request !== summaryRequest) return;
			document.querySelector('#summary-metadata').textContent = 'Não foi possível atualizar os totais' + (summaryData ? ' (exibindo a última consulta).' : '.');
		}
	}

	function rowHtml(client) {
		const status = eq.status(client);
		const equipmentCount = client.quality?.count ?? null;
		return `
			<tr class="${status.error ? 'has-error' : ''}">
				<td>${ui.escapeHtml(client.codigo)}</td>
				<td class="client-name">${ui.escapeHtml(client.nome)}</td>
				<td>${client.textual ? 'Texto original' : equipmentCount === null ? '—' : `${equipmentCount} ${equipmentCount === 1 ? 'equipamento' : 'equipamentos'}`}</td>
				<td><span class="client-status  ${status.cls}"><span aria-hidden="true"></span>${ui.escapeHtml(status.label)}</span></td>
				<td>${ui.escapeHtml(client.versao ?? '—')}</td>
				<td><button class="view-client" type="button" data-action="view" data-id="${Number(client.id)}">Ver cliente</button></td>
			</tr>
		`;
	}

	function renderClients() {
		const visibleClients = currentClients;
		renderFilterLabels();
		clientsBody.innerHTML = visibleClients.map(rowHtml).join('');
		clientsBody.hidden = visibleClients.length === 0;
		emptyState.hidden = visibleClients.length > 0;
		emptyState.textContent = 'Nenhum cliente encontrado para os filtros selecionados.';
		clientCount.textContent = `${visibleClients.length} ${visibleClients.length === 1 ? 'cliente carregado' : 'clientes carregados'}`;
	}

	const clientPager = window.connectYlonScroll.mount({
		body: clientsBody, label: 'Lista de clientes', size: pageSize,
		fetchPage: (page, size) => api.get('/clientes?' + new URLSearchParams({
			q: currentQuery, filtro: currentStatusFilter, page: String(page), size: String(size)
		})),
		onReset() { currentClients = []; renderClients(); },
		onPage(rows) {
			currentClients = window.connectYlonScroll.mergeById(currentClients, rows);
			renderClients();
		},
		errorMessage: ui.errorMessage
	});

	function loadClients() {
		return clientPager.reset();
	}


	function showClientError(message) {
		ui.setMessage(editError, message);
		ui.setMessage(editSuccess, '');
	}

	function renderEquipment(equipment) {
		if (!equipment.length) {
			equipmentList.innerHTML = '<p class="empty-state">Nenhum equipamento cadastrado.</p>';
			return;
		}

		equipmentList.innerHTML = equipment.map((item) => {
			const isDvr = item.tipo === 'DVR_NVR';
			const title = isDvr ? 'DVR/NVR' : 'Central de alarme';
			const image = isDvr ? 'camera-security.png' : 'alarm-shield-lock.png';
			const data = item.dados || {};
			const knownFields = fieldsByType[item.tipo] || [];
			const keys = [...knownFields, ...Object.keys(data).filter((key) => !knownFields.includes(key))];
			const renderField = (key) => {
				const value = data[key];
				const available = value !== null && value !== undefined && String(value).trim() !== '';
				const sensitive = key === 'senha' && available;
				return `
					<div class="equipment-field">
						<dt>${ui.escapeHtml(eq.labels[key] || fieldLabels[key] || key)}</dt>
						<dd>
							<span class="equipment-value ${available ? '' : 'missing'}" data-secret="${sensitive ? 'true' : 'false'}">${sensitive ? '••••••••' : available ? ui.escapeHtml(value) : 'Não informado'}</span>
							${sensitive ? `<button class="text-button equipment-reveal" type="button" data-action="reveal" data-equipment-id="${Number(item.id)}" data-field="${ui.escapeHtml(key)}">Mostrar</button>` : ''}
							${available ? `<button class="copy-detail" type="button" aria-label="Copiar ${ui.escapeHtml(eq.labels[key] || fieldLabels[key] || key)}" data-action="copy" data-equipment-id="${Number(item.id)}" data-field="${ui.escapeHtml(key)}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/></svg></button>` : ''}
						</dd>
					</div>
				`;
			};
			const groups = eq.groups[item.tipo] || [];
			const fields = groups.map(g => '<div class="equipment-group-title">' + g.title + '</div>' + g.keys.map(renderField).join('')).join('') + keys.filter(k => !knownFields.includes(k)).map(renderField).join('');
			const status = item.ativo ? '' : '<span class="equipment-inactive-label">Inativo</span>';
			const actions = manager ? `
				<div class="equipment-actions">
					<button class="button button-edit" type="button" data-action="edit-equipment" data-equipment-id="${Number(item.id)}">Editar</button>
					<button class="button button-delete" type="button" data-action="toggle-equipment" data-equipment-id="${Number(item.id)}" data-active="${Boolean(item.ativo)}">${item.ativo ? 'Desativar' : 'Restaurar'}</button>
				</div>
			` : '';
			return `
				<section class="equipment-card" aria-label="${title}, sequência ${Number(item.sequencia)}">
					<header class="equipment-heading">
						<img class="equipment-icon ${isDvr ? 'icon-camera' : 'icon-shield'}" src="../assets/img/${image}" alt="">
						<h2>${ui.escapeHtml(item.nome)} · ${title} ${Number(item.sequencia)}</h2>
						${status}
					</header>
					<dl class="equipment-fields">${fields || '<div class="equipment-field"><dt>Dados</dt><dd>Não informados</dd></div>'}</dl>
					${actions}
				</section>
			`;
		}).join('');
	}

	function setNameEditing(editing) {
		editingClientName = editing;
		dialogClientName.hidden = editing;
		clientNameEditor.hidden = !editing;
		clientNameInput.value = activeClient ? activeClient.nome : '';
		editButton.hidden = !manager || editing;
		cancelEditButton.hidden = !editing;
		saveEditButton.hidden = !editing;
	}

	function renderActiveClient() {
		if (!activeClient) return;
		dialogClientName.textContent = activeClient.nome;
		dialogClientCode.textContent = `Código ${activeClient.codigo} · versão ${activeClient.versao}`;
		clientRecordStatus.textContent = activeClient.ativo ? 'Cadastro ativo' : 'Cadastro inativo';
		clientStatusButton.hidden = !manager;
		clientStatusButton.textContent = activeClient.ativo ? 'Desativar cliente' : 'Restaurar cliente';
		clientStatusButton.dataset.active = String(Boolean(activeClient.ativo));
		addEquipmentButton.hidden = !manager || !activeClient.ativo;
		setNameEditing(false);
		renderEquipment(activeClient.equipamentos || []);
		if (manager && activeClient.ativo) {
			const link = document.createElement('a');
			link.href = 'dados-cliente.html?id='+Number(activeClient.id)+'&editar=1';
			link.className = 'button button-primary'; link.textContent = 'Criar registro textual';
			equipmentList.prepend(link);
		}
	}

	async function openClient(id) {
		const requestId = ++clientRequestId;
		activeClient = null;
		[editButton, cancelEditButton, saveEditButton, clientStatusButton, addEquipmentButton, clientNameEditor].forEach(button => button.hidden = true);
		dialogClientName.hidden = false;
		clientNameInput.value = '';
		clientRecordStatus.textContent = '';
		equipmentList.innerHTML = '<p class="empty-state">Carregando dados do cliente...</p>';
		dialogClientName.textContent = 'Carregando...';
		dialogClientCode.textContent = '';
		ui.setMessage(editError, '');
		ui.setMessage(editSuccess, '');
		if (!clientDialog.open) clientDialog.showModal();
		try {
			const client = await api.get(`/clientes/${Number(id)}`);
			if (requestId !== clientRequestId) return;
			if (typeof client.dadosTecnicos === 'string') { location.assign('dados-cliente.html?id='+Number(client.id)); return; }
			activeClient = client;
			currentClients = currentClients.map(row => row.id === client.id ? { ...row, quality: eq.summarize(client) } : row);
			renderClients();
			renderActiveClient();
		} catch (error) {
			if (requestId !== clientRequestId) return;
			showClientError(ui.errorMessage(error));
			equipmentList.replaceChildren();
		}
	}

	async function reloadAfterMutation(successMessage) {
		await loadClients();
		await loadSummary();
		if (activeClient) {
			await openClient(activeClient.id);
			ui.setMessage(editSuccess, successMessage, 'success');
		}
	}

	function makeEquipmentField(key, value = '') {
		const label = document.createElement('label');
		label.className = 'equipment-editor-field';
		const caption = document.createElement('span');
		caption.textContent = eq.labels[key] || fieldLabels[key] || key;
		const input = document.createElement('input');
		input.name = key;
		input.dataset.field = key;
		input.type = key === 'senha' ? 'password' : 'text';
		input.autocomplete = 'off';
		input.inputMode = key.toLowerCase().includes('porta') ? 'numeric' : 'text';
		input.value = value ?? '';
		input.maxLength = 1000;
		label.append(caption, input);
		return label;
	}

	function populateEquipmentFields(type, data = {}) {
		equipmentFields.replaceChildren();
		for (const group of eq.groups[type]) {
			const heading = document.createElement('h3'); heading.className = 'equipment-group-title'; heading.textContent = group.title;
			equipmentFields.append(heading, ...group.keys.map(key => makeEquipmentField(key, data[key])));
		}
	}

	function openEquipmentEditor(item = null) {
		editingEquipment = item;
		equipmentForm.reset();
		ui.setMessage(equipmentError, '');
		equipmentType.value = item ? item.tipo : 'DVR_NVR';
		equipmentType.disabled = Boolean(item);
		equipmentTypeField.hidden = Boolean(item);
		equipmentName.value = item ? item.nome : '';
		document.querySelector('#equipment-editor-title').textContent = item ? 'Editar equipamento' : 'Adicionar equipamento';
		document.querySelector('#equipment-editor-subtitle').textContent = item
			? `${item.tipo === 'DVR_NVR' ? 'DVR/NVR' : 'Central de alarme'} · sequência ${item.sequencia}`
			: 'Os campos específicos seguem as validações do backend.';
		document.querySelector('#equipment-sequence').textContent = item
			? `Sequência: ${item.sequencia} (não editável)`
			: 'A sequência será definida automaticamente.';
		populateEquipmentFields(equipmentType.value, item ? item.dados : {});
		equipmentDialog.showModal();
	}

	function parseEquipmentData(type, original = {}) {
		const data = {};
		for (const input of equipmentFields.querySelectorAll('input[data-field]')) {
			const key = input.dataset.field;
			const value = key === 'senha' ? input.value : input.value.trim();
			if (!editingEquipment) {
				if (value) data[key] = key.toLowerCase().includes('porta') ? Number(value) : value;
				continue;
			}
			const previous = original[key] ?? '';
			if (value !== String(previous)) {
				data[key] = value
					? key.toLowerCase().includes('porta') ? Number(value) : value
					: null;
			}
		}
		return data;
	}

	function validateEquipment(type, data) {
		for (const [key, value] of Object.entries(data)) {
			if (value === null || value === '') continue;
			if (['ipInterno', 'ipExterno', 'ipLocal', 'gateway', 'servidorDns', 'mascaraSubRede'].includes(key)) {
				const octets = String(value).split('.');
				if (octets.length !== 4 || octets.some((octet) => !/^\d{1,3}$/.test(octet) || Number(octet) > 255)) {
					return `${fieldLabels[key]} deve ser um IPv4 válido.`;
				}
				if (key === 'mascaraSubRede') {
					const mask = octets.reduce((value, octet) => (value * 256) + Number(octet), 0);
					const inverted = (~mask) >>> 0;
					if ((inverted & (inverted + 1)) !== 0) return 'A máscara de sub-rede deve conter bits contíguos.';
				}
			}
			if (key.toLowerCase().includes('porta') && (!Number.isInteger(value) || value < 1 || value > 65535)) {
				return `${fieldLabels[key]} deve estar entre 1 e 65535.`;
			}
		}
		return '';
	}

	async function setClientStatus(id, currentlyActive, button = clientStatusButton) {
		const action = currentlyActive ? 'desativar' : 'restaurar';
		if (!window.confirm(`Confirma ${action} este cliente?`)) return;
		if (statusMutationInProgress) return;
		statusMutationInProgress = true;
		ui.setBusy(button, true, 'Atualizando...');
		try {
			if (currentlyActive) {
				await api.delete(`/clientes/${Number(id)}`);
			} else {
				await api.post(`/clientes/${Number(id)}/restaurar`);
			}
			await loadClients();
			await loadSummary();
			if (activeClient && activeClient.id === Number(id)) await openClient(id);
			ui.setMessage(pageMessage, `Cliente ${currentlyActive ? 'desativado' : 'restaurado'}.`, 'success');
		} catch (error) {
			ui.setMessage(pageMessage, ui.errorMessage(error));
		} finally {
			statusMutationInProgress = false;
			ui.setBusy(button, false);
			if (activeClient && button === clientStatusButton) {
				button.textContent = activeClient.ativo ? 'Desativar cliente' : 'Restaurar cliente';
			}
		}
	}

	async function setEquipmentStatus(id, currentlyActive, button) {
		const action = currentlyActive ? 'desativar' : 'restaurar';
		if (!window.confirm(`Confirma ${action} este equipamento?`)) return;
		if (statusMutationInProgress) return;
		statusMutationInProgress = true;
		ui.setBusy(button, true, 'Atualizando...');
		try {
			if (currentlyActive) {
				await api.delete(`/equipamentos/${Number(id)}`);
			} else {
				await api.post(`/equipamentos/${Number(id)}/restaurar`);
			}
			await reloadAfterMutation(`Equipamento ${currentlyActive ? 'desativado' : 'restaurado'}.`);
		} catch (error) {
			showClientError(ui.errorMessage(error));
		} finally {
			statusMutationInProgress = false;
			ui.setBusy(button, false);
		}
	}

	async function copyEquipmentField(equipmentId, key) {
		const item = activeClient?.equipamentos?.find((equipment) => equipment.id === Number(equipmentId));
		const value = item?.dados?.[key];
		if (!value) return;
		try {
			await navigator.clipboard.writeText(String(value));
			ui.setMessage(editSuccess, 'Dado copiado para a área de transferência.', 'success');
		} catch {
			showClientError('Não foi possível copiar. Verifique a permissão do navegador.');
		}
	}

	clientsSearch.addEventListener('input', () => {
		currentQuery = clientsSearch.value.trim();
		clientPager.invalidate();
		window.clearTimeout(searchTimer);
		searchTimer = window.setTimeout(() => void loadClients(), 250);
	});

	document.querySelector('.client-controls').addEventListener('click', (event) => {
		const button = event.target.closest('[data-client-filter]');
		if (!button) return;
		currentStatusFilter = button.dataset.clientFilter;
		document.querySelectorAll('[data-client-filter]').forEach((filter) => {
			filter.classList.toggle('active', filter === button);
			filter.setAttribute('aria-pressed',String(filter === button));
		});
		window.clearTimeout(searchTimer);
		void loadClients();
	});


	clientsBody.addEventListener('click', (event) => {
		const button = event.target.closest('[data-action]');
		if (!button) return;
		if (button.dataset.action === 'view') {
			const client = currentClients.find(c => Number(c.id) === Number(button.dataset.id));
			if (client?.textual) location.assign('dados-cliente.html?id='+Number(client.id));
			else void openClient(button.dataset.id);
		}
	});

	editButton.addEventListener('click', () => setNameEditing(true));
	cancelEditButton.addEventListener('click', () => setNameEditing(false));
	saveEditButton.addEventListener('click', async () => {
		if (!activeClient || !clientNameInput.value.trim()) {
			showClientError('Informe um nome válido para o cliente.');
			return;
		}
		ui.setBusy(saveEditButton, true, 'Salvando...');
		try {
			await api.patch(`/clientes/${Number(activeClient.id)}`, {
				versao: activeClient.versao,
				nome: clientNameInput.value.trim()
			});
			await reloadAfterMutation('Dados do cliente atualizados.');
		} catch (error) {
			showClientError(ui.errorMessage(error));
		} finally {
			ui.setBusy(saveEditButton, false);
		}
	});

	clientStatusButton.addEventListener('click', () => {
		if (activeClient) void setClientStatus(activeClient.id, Boolean(activeClient.ativo), clientStatusButton);
	});
	addEquipmentButton.addEventListener('click', () => openEquipmentEditor());
	equipmentType.addEventListener('change', () => populateEquipmentFields(equipmentType.value));

	equipmentList.addEventListener('click', (event) => {
		const button = event.target.closest('[data-action]');
		if (!button) return;
		const id = button.dataset.equipmentId;
		if (button.dataset.action === 'edit-equipment') {
			const item = activeClient?.equipamentos?.find((equipment) => equipment.id === Number(id));
			if (item) openEquipmentEditor(item);
		}
		if (button.dataset.action === 'toggle-equipment') {
			void setEquipmentStatus(id, button.dataset.active === 'true', button);
		}
		if (button.dataset.action === 'reveal') {
			const item = activeClient?.equipamentos?.find((equipment) => equipment.id === Number(id));
			const value = item?.dados?.[button.dataset.field];
			const output = button.closest('dd').querySelector('.equipment-value');
			const visible = button.dataset.visible === 'true';
			output.textContent = visible ? '••••••••' : String(value || '');
			button.dataset.visible = String(!visible);
			button.textContent = visible ? 'Mostrar' : 'Ocultar';
		}
		if (button.dataset.action === 'copy') void copyEquipmentField(id, button.dataset.field);
	});

	equipmentForm.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (!activeClient || !equipmentName.value.trim()) {
			ui.setMessage(equipmentError, 'Informe o nome do equipamento.');
			return;
		}
		const type = equipmentType.value;
		const data = parseEquipmentData(type, editingEquipment?.dados || {});
		const validation = validateEquipment(type, data);
		if (validation) {
			ui.setMessage(equipmentError, validation);
			return;
		}
		const saveButton = document.querySelector('#save-equipment');
		ui.setBusy(saveButton, true, 'Salvando...');
		try {
			if (editingEquipment) {
				await api.patch(`/equipamentos/${Number(editingEquipment.id)}`, {
					versao: editingEquipment.versao,
					nome: equipmentName.value.trim(),
					dados: data
				});
			} else {
				const sequence = Math.max(0, ...(activeClient.equipamentos || [])
					.filter((item) => item.tipo === type)
					.map((item) => Number(item.sequencia))) + 1;
				await api.post(`/clientes/${Number(activeClient.id)}/equipamentos`, {
					tipo: type,
					sequencia: sequence,
					nome: equipmentName.value.trim(),
					dados: data
				});
			}
			const success = editingEquipment ? 'Equipamento atualizado.' : 'Equipamento cadastrado.';
			equipmentDialog.close();
			await reloadAfterMutation(success);
		} catch (error) {
			ui.setMessage(equipmentError, ui.errorMessage(error));
		} finally {
			ui.setBusy(saveButton, false);
		}
	});

	newClientButton.addEventListener('click', () => {
		newClientForm.reset();
		ui.setMessage(newClientError, '');
		newClientDialog.showModal();
	});
	newClientForm.addEventListener('submit', async (event) => {
		event.preventDefault();
		const code = document.querySelector('#new-client-code').value.trim();
		const name = document.querySelector('#new-client-name').value.trim();
		if (!code || !name || code.length > 50 || name.length > 150) {
			ui.setMessage(newClientError, 'Informe código (até 50 caracteres) e nome (até 150 caracteres).');
			return;
		}
		const submit = newClientForm.querySelector('[type="submit"]');
		ui.setBusy(submit, true, 'Cadastrando...');
		try {
			await api.post('/clientes', { codigo: code, nome: name, dadosTecnicos: document.querySelector('#new-client-text').value });
			newClientDialog.close();
				await loadClients();
			await loadSummary();
			ui.setMessage(pageMessage, 'Cliente cadastrado.', 'success');
		} catch (error) {
			ui.setMessage(newClientError, ui.errorMessage(error));
		} finally {
			ui.setBusy(submit, false);
		}
	});

	for (const [dialog, closeSelectors] of [
		[newClientDialog, ['#close-new-client', '#cancel-new-client']],
		[equipmentDialog, ['#close-equipment-editor', '#cancel-equipment-editor']]
	]) {
		for (const selector of closeSelectors) {
			dialog.querySelector(selector).addEventListener('click', () => dialog.close());
		}
		dialog.addEventListener('click', (event) => {
			if (event.target === dialog) dialog.close();
		});
	}

	equipmentDialog.addEventListener('close', () => { equipmentFields.replaceChildren(); editingEquipment = null; });
	clientDialog.querySelector('.dialog-close').addEventListener('click', () => clientDialog.close());
	clientDialog.addEventListener('click', (event) => {
		if (event.target === clientDialog) clientDialog.close();
	});
	clientDialog.addEventListener('close', () => {
		clientRequestId += 1;
		activeClient = null;
		equipmentList.replaceChildren();
		dialogClientName.textContent = '';
		dialogClientCode.textContent = '';
		clientNameInput.value = '';
	});

	const initialSearch = new URLSearchParams(window.location.search).get('q') || '';
	clientsSearch.value = initialSearch;
	currentQuery = initialSearch.trim();
	const requestedClientId = Number(new URLSearchParams(window.location.search).get('clienteId'));
	const initialClients = loadClients().then(() => {
		if (Number.isSafeInteger(requestedClientId) && requestedClientId > 0) {
			if (currentClients.some(c=>Number(c.id)===requestedClientId&&c.textual)) location.assign('dados-cliente.html?id='+requestedClientId); else void openClient(requestedClientId);
		}
	});
	const initialLoads = [initialClients];
	if (manager) initialLoads.push(loadSummary());
	window.connectYlonStartup?.waitFor(initialLoads);
})();
