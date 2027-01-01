(() => {
	const session = window.connectYlonAuth.requireRole(['GERENCIA']);
	if (!session) return;

	const api = window.connectYlonApi;
	const ui = window.connectYlonUi;
	const eq = window.connectYlonEquipment;
	const fileInput = document.querySelector('#import-file');
	const dropzone = document.querySelector('#upload-dropzone');
	const uploadButton = document.querySelector('#upload-files');
	const uploadMessage = document.querySelector('#upload-message');
	const previewPanel = document.querySelector('#import-preview');
	const previewContent = document.querySelector('#import-preview-content');
	const previewEmpty = document.querySelector('#import-preview-empty');
	const previewItems = document.querySelector('#import-preview-items');
	const previewFull = document.querySelector('#import-preview-full');
	const previewMessage = document.querySelector('#import-status-message');
	const confirmButton = document.querySelector('#confirm-import');
	const historyBody = document.querySelector('#import-history-body');
	const historyEmpty = document.querySelector('#import-history-empty');
	const clientsBody = document.querySelector('#manage-clients-body');
	const clientsEmpty = document.querySelector('#manage-empty');
	const clientSearch = document.querySelector('#manage-search');
	const clientCount = document.querySelector('#manage-count');
	const toast = document.querySelector('#manage-toast');
	const correctionDialog = document.querySelector('#import-correction-dialog');
	const correctionForm = document.querySelector('#import-correction-form');
	const correctionName = document.querySelector('#correction-name');
	const correctionEquipments = document.querySelector('#correction-equipments');
	const correctionMessage = document.querySelector('#correction-message');
	const editDialog = document.querySelector('#edit-dialog');
	const editForm = document.querySelector('#edit-form');
	const editName = document.querySelector('#edit-name');
	const editCode = document.querySelector('#edit-code');
	const editEquipments = document.querySelector('#edit-equipment-list');
	const editValidation = document.querySelector('#edit-validation');
	let selectedFiles = [];
	let preview = null;
	let correctionCode = null;
	let editingClient = null;
	let editRequestId = 0;
	let managerEditSaving = false;
	let clientQuery = '';
	let clientFilter = 'all';
	let clientsOnPage = [];
	let summaryData = null;
	let summaryRequest = 0;
	let clientSearchTimer;
	let toastTimer;
	const clientPageSize = 50;

	document.querySelector('#manage-profile').textContent = 'Connect Ylon · Gerência';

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
	const statusLabels = {
		PREVIA: 'Prévia pendente',
		CONFIRMADA: 'Confirmada',
		CANCELADA: 'Cancelada'
	};

	function showToast(message) {
		toast.textContent = message;
		toast.classList.add('visible');
		window.clearTimeout(toastTimer);
		toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 4000);
	}

	function validateFiles(files) {
		if (!files.length) return 'Selecione pelo menos um arquivo TXT.';
		if (files.length > 50) return 'O lote deve conter no máximo 50 arquivos.';
		if (files.some((file) => !file.name.toLowerCase().endsWith('.txt') || file.size === 0)) {
			return 'Envie somente arquivos TXT não vazios.';
		}
		if (files.some((file) => file.size > 1024 * 1024)) {
			return 'Cada arquivo deve ter no máximo 1 MB.';
		}
		if (files.reduce((total, file) => total + file.size, 0) > 10 * 1024 * 1024 - 64 * 1024) {
			return 'O tamanho total do lote deve ser de até 10 MB.';
		}
		return '';
	}

	function acceptFiles(files) {
		selectedFiles = Array.from(files || []);
		const error = validateFiles(selectedFiles);
		if (error) {
			selectedFiles = [];
			fileInput.value = '';
			document.querySelector('#import-filename').textContent = '';
			ui.setMessage(uploadMessage, error);
			uploadButton.disabled = true;
			uploadButton.hidden = true;
			return;
		}
		ui.setMessage(uploadMessage, `${selectedFiles.length} arquivo(s) selecionado(s).`, 'success');
		document.querySelector('#import-filename').textContent = selectedFiles.map((file) => file.name).join(', ');
		uploadButton.disabled = false;
		uploadButton.hidden = false;
	}

	function safeChangeValue(value) {
		if (Array.isArray(value)) return value.map(safeChangeValue);
		if (!value || typeof value !== 'object') return value;
		return Object.fromEntries(Object.entries(value).map(([key, item]) => [
			key,
			key.toLowerCase() === 'senha' && item ? '••••••••' : safeChangeValue(item)
		]));
	}

	function displayChangeValue(value, changeId = '') {
		if (value === null || value === undefined) return '—';
		if (/(^|:)senha$/i.test(changeId) && value !== '') return '••••••••';
		const safe = safeChangeValue(value);
		return typeof safe === 'object' ? JSON.stringify(safe) : String(safe);
	}

	function refreshConfirmState() {
		if (!preview) {
			confirmButton.disabled = true;
			return;
		}
		const selected = [...previewItems.querySelectorAll('[data-item-select]:checked')];
		const hasBlockedItem = selected.some((checkbox) => {
			const item = preview.itens.find((candidate) => candidate.codigo === checkbox.dataset.itemSelect);
			return item && item.pendencias.length > 0;
		});
		confirmButton.disabled = selected.length === 0 || hasBlockedItem;
		if (hasBlockedItem) {
			ui.setMessage(previewMessage, 'Corrija ou desmarque os itens selecionados que ainda têm pendências.');
		} else if (selected.length === 0) {
			ui.setMessage(previewMessage, preview.modo === 'TEXTUAL' && preview.itens.every(item => item.alteracoes.length === 0) ? 'Nenhuma alteração encontrada. Os registros atuais já estão atualizados.' : 'Selecione ao menos um item para confirmar.', 'info');
		} else {
			ui.setMessage(previewMessage, '');
		}
	}

	function renderPreview() {
		previewFull.hidden = !preview;
		if (!preview) {
			previewPanel.hidden = false;
			previewContent.hidden = false;
			previewEmpty.hidden = true;
			previewItems.replaceChildren();
			confirmButton.disabled = true;
			document.querySelector('#cancel-import').disabled = true;
			document.querySelector('#preview-new-count').textContent = '—';
			document.querySelector('#preview-existing-count').textContent = '—';
			document.querySelector('#preview-pending-count').textContent = '—';
			document.querySelector('#import-status-message').textContent = '';
			document.querySelector('#download-errors').hidden = true;
			return;
		}
		previewPanel.hidden = false;
		previewContent.hidden = false;
		previewEmpty.hidden = true;
		document.querySelector('#cancel-import').disabled = false;
		const items = Array.isArray(preview.itens) ? preview.itens : [];
		const newCount = items.filter((item) => item.clienteId === null).length;
		const existingCount = items.length - newCount;
		const pendingCount = items.filter((item) => item.pendencias.length > 0).length;
		document.querySelector('#preview-new-count').textContent = String(newCount);
		document.querySelector('#preview-existing-count').textContent = String(existingCount);
		document.querySelector('#preview-pending-count').textContent = String(pendingCount);
		document.querySelector('#download-errors').hidden = pendingCount === 0;

		previewItems.innerHTML = items.map((item) => {
			if (preview.modo === 'TEXTUAL') {
				const noChanges = item.alteracoes.length === 0;
				const blocked = item.pendencias.length > 0;
				return `<article class="import-item-card">
				<header class="import-item-heading"><label class="import-item-select">
				<input type="checkbox" data-item-select="${ui.escapeHtml(item.codigo)}" ${noChanges || blocked ? 'disabled' : 'checked'}>
				<span><strong>${ui.escapeHtml(item.nome)}</strong><small>Código ${ui.escapeHtml(item.codigo)} · ${noChanges ? 'Sem alterações' : item.clienteId === null ? 'Novo cliente' : 'Atualizar registro completo'}</small></span></label></header>
				${blocked ? '<p class="import-pending">'+ui.escapeHtml(item.pendencias.join('; '))+'</p>' : ''}
				${noChanges ? '' : `<input type="checkbox" hidden checked data-change-key="registro" data-change-code="${ui.escapeHtml(item.codigo)}">
				<details><summary>Conferir texto original e alterações</summary><div class="textual-compare">
				<div><strong>Anterior</strong><pre data-text-side="anterior" data-text-code="${ui.escapeHtml(item.codigo)}"></pre></div>
				<div><strong>Novo · ${ui.escapeHtml(item.nome)}</strong><pre data-text-side="novo" data-text-code="${ui.escapeHtml(item.codigo)}"></pre></div></div>
				${item.nomeAnterior && item.nomeAnterior !== item.nome ? '<p>Nome anterior: '+ui.escapeHtml(item.nomeAnterior)+'</p>' : ''}
				</details>`}</article>`;
			}
			const changes = (item.alteracoes || []).map((change) => `
				<label class="import-change">
					<input type="checkbox" data-change-key="${ui.escapeHtml(change.id)}" data-change-code="${ui.escapeHtml(item.codigo)}" checked>
					<span>
						<strong>${ui.escapeHtml(change.id)}</strong>
						<small>Antes: ${ui.escapeHtml(displayChangeValue(change.anterior, change.id))} · Novo: ${ui.escapeHtml(displayChangeValue(change.novo, change.id))}</small>
					</span>
				</label>
			`).join('');
			const pending = (item.pendencias || []).map((issue) => `<li>${ui.escapeHtml(issue)}</li>`).join('');
			const noChanges = item.clienteId !== null && (item.alteracoes || []).length === 0;
			return `
				<article class="import-item-card">
					<header class="import-item-heading">
						<label class="import-item-select">
							<input type="checkbox" data-item-select="${ui.escapeHtml(item.codigo)}" ${noChanges ? 'disabled' : 'checked'}>
							<span><strong>${ui.escapeHtml(item.nome)}</strong><small>Código ${ui.escapeHtml(item.codigo)} · ${item.clienteId === null ? 'novo cliente' : `cliente #${Number(item.clienteId)}`}</small></span>
						</label>
						<button class="button button-secondary" type="button" data-correct-item="${ui.escapeHtml(item.codigo)}">Corrigir dados</button>
					</header>
					${pending ? `<div class="import-pending"><strong>Pendências</strong><ul>${pending}</ul></div>` : ''}
					<div class="import-change-list">${changes || `<p>${noChanges ? 'Nenhuma alteração detectada; este item não será confirmado.' : 'Novo cliente sem equipamento. Selecione o item para cadastrá-lo.'}</p>`}</div>
				</article>
			`;
		}).join('');
		// TextContent preserva inclusive a primeira quebra de linha; não interpreta HTML.
		if (preview.modo === 'TEXTUAL') {
			const byCode = new Map(items.map(item => [String(item.codigo),item]));
			for (const pre of previewItems.querySelectorAll('[data-text-side]')) {
				const item = byCode.get(pre.dataset.textCode);
				pre.textContent = pre.dataset.textSide === 'anterior' ? item.anterior ?? 'Sem registro textual anterior' : item.dadosTecnicos ?? '';
			}
		}

		refreshConfirmState();
	}

	function getItem(code) {
		return preview?.itens?.find((item) => item.codigo === code) || null;
	}

	function buildCorrectionEquipment(type, sequence, name, data = {}) {
		const card = document.createElement('section');
		card.className = 'correction-equipment-card';
		const heading = document.createElement('header');
		heading.className = 'correction-equipment-heading';
		const select = document.createElement('select');
		select.dataset.equipmentType = '';
		select.setAttribute('aria-label', 'Tipo de equipamento');
		select.innerHTML = '<option value="DVR_NVR">DVR/NVR</option><option value="CENTRAL_ALARME">Central de alarme</option>';
		select.value = fieldsByType[type] ? type : 'DVR_NVR';
		const remove = document.createElement('button');
		remove.type = 'button';
		remove.className = 'button button-delete';
		remove.textContent = 'Remover';
		heading.append(select, remove);

		const sequenceLabel = document.createElement('label');
		sequenceLabel.className = 'edit-field';
		const sequenceCaption = document.createElement('span');
		sequenceCaption.textContent = 'Sequência';
		const sequenceInput = document.createElement('input');
		sequenceInput.type = 'number';
		sequenceInput.min = '1';
		sequenceInput.value = String(sequence || 1);
		sequenceInput.dataset.equipmentSequence = '';
		sequenceLabel.append(sequenceCaption, sequenceInput);

		const nameLabel = document.createElement('label');
		nameLabel.className = 'edit-field';
		const nameCaption = document.createElement('span');
		nameCaption.textContent = 'Nome';
		const nameInput = document.createElement('input');
		nameInput.maxLength = 150;
		nameInput.value = name || '';
		nameInput.dataset.equipmentName = '';
		nameLabel.append(nameCaption, nameInput);

		const fields = document.createElement('div');
		fields.className = 'correction-fields';
		const populate = () => {
			fields.replaceChildren(...fieldsByType[select.value].map((key) => {
				const label = document.createElement('label');
				label.className = 'edit-field';
				const caption = document.createElement('span');
				caption.textContent = eq.labels[key] || fieldLabels[key] || key;
				const input = document.createElement('input');
				input.type = key === 'senha' ? 'password' : 'text';
				input.autocomplete = 'off';
				input.value = select.value === type ? data[key] ?? '' : '';
				input.dataset.equipmentField = key;
				label.append(caption, input);
				return label;
			}));
		};
		select.addEventListener('change', populate);
		remove.addEventListener('click', () => card.remove());
		populate();
		card.append(heading, sequenceLabel, nameLabel, fields);
		return card;
	}

	function openCorrection(code) {
		const item = getItem(code);
		if (!item) return;
		correctionCode = code;
		document.querySelector('#correction-code').textContent = `Código ${item.codigo}`;
		correctionName.value = item.nome || '';
		correctionEquipments.replaceChildren(...(item.equipamentos || []).map((equipment) =>
			buildCorrectionEquipment(
				equipment.tipo,
				equipment.sequencia,
				equipment.nome,
				equipment.dados || {})));
		ui.setMessage(correctionMessage, '');
		correctionDialog.showModal();
	}

	function collectCorrectedEquipment() {
		return [...correctionEquipments.querySelectorAll('.correction-equipment-card')].map((card) => {
			const type = card.querySelector('[data-equipment-type]').value;
			const data = {};
			card.querySelectorAll('[data-equipment-field]').forEach((input) => {
				const value = input.value.trim();
				if (value) data[input.dataset.equipmentField] = input.dataset.equipmentField.toLowerCase().includes('porta')
					? Number(value)
					: value;
			});
			return {
				tipo: type,
				sequencia: Number(card.querySelector('[data-equipment-sequence]').value),
				nome: card.querySelector('[data-equipment-name]').value.trim(),
				dados: data
			};
		});
	}

	async function saveCorrection(event) {
		event.preventDefault();
		if (!preview || !correctionCode || !correctionName.value.trim()) {
			ui.setMessage(correctionMessage, 'Informe o nome do cliente.');
			return;
		}
		const equipments = collectCorrectedEquipment();
		if (equipments.some((equipment) => !equipment.sequencia || !equipment.nome)) {
			ui.setMessage(correctionMessage, 'Informe sequência e nome para cada equipamento ou remova a linha incompleta.');
			return;
		}
		const button = document.querySelector('#save-correction');
		ui.setBusy(button, true, 'Validando...');
		try {
			const response = await api.patch(
				`/importacoes/${Number(preview.id)}/itens/${encodeURIComponent(correctionCode)}`,
				{ nome: correctionName.value.trim(), equipamentos: equipments });
			preview.itens = response.itens;
			correctionDialog.close();
			renderPreview();
			showToast('Correção salva. Confira novamente as alterações e pendências.');
		} catch (error) {
			ui.setMessage(correctionMessage, ui.errorMessage(error));
		} finally {
			ui.setBusy(button, false);
		}
	}

	async function uploadFiles() {
		const errorMessage = validateFiles(selectedFiles);
		if (errorMessage) {
			ui.setMessage(uploadMessage, errorMessage);
			return;
		}
		const formData = new FormData();
		selectedFiles.forEach((file) => formData.append('files', file, file.name));
		ui.setBusy(uploadButton, true, 'Enviando...');
		try {
			preview = await api.upload('/importacoes/textual', formData);
			document.querySelector('#import-filename').textContent = selectedFiles.map((file) => file.name).join(', ');
			renderPreview();
			previewItems.scrollTop = 0;
			previewFull.scrollIntoView({behavior:'smooth',block:'start'});
			fileInput.value = '';
			selectedFiles = [];
			ui.setMessage(uploadMessage, 'Prévia gerada pelo backend. Revise todos os itens antes de confirmar.', 'success');
			await loadHistory();
		} catch (error) {
			ui.setMessage(uploadMessage, error.status === 400 ? 'TXT inválido: confira os cabeçalhos (5 ou 6 dígitos e nome), os registros e o limite de 50 clientes.' : error.status === 409 ? 'Código repetido no lote ou conflito. Confira o arquivo.' : ui.errorMessage(error));
		} finally {
			ui.setBusy(uploadButton, false);
			uploadButton.disabled = selectedFiles.length === 0;
			uploadButton.hidden = selectedFiles.length === 0;
		}
	}

	async function confirmImport() {
		if (!preview) return;
		const selected = [...previewItems.querySelectorAll('[data-item-select]:checked')];
		if (!selected.length) {
			ui.setMessage(previewMessage, 'Selecione ao menos um item para confirmar.');
			return;
		}
		const items = selected.map((checkbox) => {
			const code = checkbox.dataset.itemSelect;
			return {
				codigo: code,
				alteracoes: [...previewItems.querySelectorAll('[data-change-code]:checked')]
					.filter((change) => change.dataset.changeCode === code)
					.map((change) => change.dataset.changeKey)
			};
		});
		const blocked = selected.some((checkbox) => getItem(checkbox.dataset.itemSelect)?.pendencias?.length > 0);
		if (blocked) {
			ui.setMessage(previewMessage, 'Corrija ou desmarque os itens selecionados que ainda têm pendências.');
			return;
		}
		if (!window.confirm(`Confirmar ${items.length} item(ns) e as alterações selecionadas?`)) return;
		ui.setBusy(confirmButton, true, 'Confirmando...');
		try {
			const result = await api.post(`/importacoes/${Number(preview.id)}/confirmar`, { itens: items });
			preview = null;
			renderPreview();
			showToast(`Importação #${result.id} confirmada.`);
			await loadHistory();
			await loadClientRegistry();
		} catch (error) {
			ui.setMessage(previewMessage, ui.errorMessage(error));
		} finally {
			ui.setBusy(confirmButton, false);
			refreshConfirmState();
		}
	}

	async function cancelImport() {
		if (!preview || !window.confirm('Cancelar esta prévia e descartar seus dados?')) return;
		const button = document.querySelector('#cancel-import');
		ui.setBusy(button, true, 'Cancelando...');
		try {
			await api.post(`/importacoes/${Number(preview.id)}/cancelar`);
			preview = null;
			renderPreview();
			showToast('Prévia cancelada.');
			await loadHistory();
		} catch (error) {
			ui.setMessage(previewMessage, ui.errorMessage(error));
		} finally {
			ui.setBusy(button, false);
		}
	}

	function csvCell(value) {
		const text = String(value ?? '');
		const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
		return `"${safeText.replace(/"/g, '""')}"`;
	}

	function downloadPendingReport() {
		if (!preview) return;
		const rows = [['Codigo', 'Pendencia']];
		preview.itens.forEach((item) => {
			item.pendencias.forEach((issue) => rows.push([item.codigo, issue]));
		});
		const csv = rows.map((row) => row.map(csvCell).join(';')).join('\r\n');
		const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
		const link = document.createElement('a');
		link.href = url;
		link.download = `pendencias-importacao-${Number(preview.id)}.csv`;
		link.click();
		window.setTimeout(() => URL.revokeObjectURL(url), 0);
	}

	function makeManagerEditField(item, key) {
		const wrapper = document.createElement('div');
		wrapper.className = 'edit-field-wrap';
		const label = document.createElement('label');
		label.className = 'edit-field';
		const inputId = `edit-equipment-${Number(item.id)}-${key}`;
		const caption = document.createElement('span');
		caption.textContent = eq.labels[key] || fieldLabels[key] || key;
		const input = document.createElement('input');
		input.id = inputId;
		input.dataset.editField = key;
		input.type = key === 'senha' ? 'password' : 'text';
		input.autocomplete = 'off';
		input.inputMode = key.toLowerCase().includes('porta') ? 'numeric' : 'text';
		input.maxLength = 1000;
		input.value = item.dados?.[key] === null || item.dados?.[key] === undefined
			? ''
			: String(item.dados[key]);
		if (!input.value) input.placeholder = 'Não informado';
		label.htmlFor = inputId;
		label.append(caption, input);
		wrapper.append(label);

		if (key === 'senha') {
			const actions = document.createElement('div');
			actions.className = 'edit-secret-actions';
			const toggle = document.createElement('button');
			toggle.className = 'text-button';
			toggle.type = 'button';
			toggle.dataset.editAction = 'toggle-secret';
			toggle.textContent = 'Mostrar';
			const copy = document.createElement('button');
			copy.className = 'text-button';
			copy.type = 'button';
			copy.dataset.editAction = 'copy-secret';
			copy.textContent = 'Copiar';
			copy.disabled = !input.value;
			actions.append(toggle, copy);
			wrapper.append(actions);
		}
		return wrapper;
	}

	function populateManagerEditor(client) {
		editingClient = client;
		document.querySelector('#edit-subtitle').textContent = `Código ${client.codigo} · versão ${client.versao}`;
		editName.value = client.nome;
		editCode.value = client.codigo;
		editEquipments.replaceChildren();
		(client.equipamentos || []).forEach((item) => {
			const card = document.createElement('section');
			card.className = 'edit-equipment-card';
			card.dataset.equipmentId = String(item.id);
			const title = document.createElement('h4');
			title.textContent = `${item.tipo === 'DVR_NVR' ? 'DVR/NVR' : 'Central de alarme'} · sequência ${item.sequencia}`;
			const nameLabel = document.createElement('label');
			nameLabel.className = 'edit-field';
			const nameCaption = document.createElement('span');
			nameCaption.textContent = 'Nome do equipamento';
			const nameInput = document.createElement('input');
			nameInput.dataset.equipmentName = '';
			nameInput.maxLength = 150;
			nameInput.value = item.nome || '';
			nameLabel.append(nameCaption, nameInput);
			const fields = document.createElement('div');
			fields.className = 'edit-device-fields';
			for (const group of eq.groups[item.tipo] || []) {
				const heading = document.createElement('h5');
				heading.className = 'equipment-group-title';
				heading.textContent = group.title;
				fields.append(heading, ...group.keys.map(key => makeManagerEditField(item, key)));
			}
			card.append(title, nameLabel, fields);
			editEquipments.append(card);
		});
		ui.setMessage(editValidation, '');
	}

	async function openManagerEditor(clientId) {
		const requestId = ++editRequestId;
		editingClient = null;
		editName.value = '';
		editCode.value = '';
		editEquipments.replaceChildren();
		document.querySelector('#edit-subtitle').textContent = 'Carregando dados...';
		ui.setMessage(editValidation, '');
		editDialog.showModal();
		try {
			const client = await api.get(`/clientes/${Number(clientId)}`);
			if (requestId !== editRequestId) return;
			if (typeof client.dadosTecnicos === 'string') { location.assign('dados-cliente.html?id='+Number(client.id)+'&origem=gerencia&editar=1'); return; }
			clientsOnPage = clientsOnPage.map(row => row.id === client.id ? { ...row, quality: eq.summarize(client) } : row);
			renderClientRegistry();
			populateManagerEditor(client);
			if (client.ativo) {
				const link = document.createElement('a');
				link.href='dados-cliente.html?id='+Number(client.id)+'&origem=gerencia&editar=1';
				link.className='button button-primary';link.textContent='Criar registro textual';
				editEquipments.prepend(link);
			}
		} catch (error) {
			if (requestId !== editRequestId) return;
			ui.setMessage(editValidation, ui.errorMessage(error));
		}
	}

	function collectManagerEdits() {
		const edits = [];
		if (editName.value.trim() !== editingClient.nome) {
			edits.push({
				kind: 'client',
				body: { versao: editingClient.versao, nome: editName.value.trim() }
			});
		}
		for (const item of editingClient.equipamentos || []) {
			const card = editEquipments.querySelector(`[data-equipment-id="${Number(item.id)}"]`);
			if (!card) continue;
			const body = { versao: item.versao };
			const name = card.querySelector('[data-equipment-name]').value.trim();
			if (name && name !== item.nome) body.nome = name;
			const changes = {};
			card.querySelectorAll('input[data-edit-field]').forEach((input) => {
				const key = input.dataset.editField;
				const value = key === 'senha' ? input.value : input.value.trim();
				const previous = item.dados?.[key];
				if (!value || value === String(previous ?? '')) return;
				changes[key] = key.toLowerCase().includes('porta') ? Number(value) : value;
			});
			if (Object.keys(changes).length) body.dados = changes;
			if (Object.keys(body).length > 1) edits.push({ kind: 'equipment', item, body });
		}
		return edits;
	}

	function validateManagerEdits() {
		// Equipment credentials are opaque strings, not account passwords.
		return '';
	}

	async function saveManagerEdits(event) {
		event.preventDefault();
		if (managerEditSaving || !editingClient || !editForm.reportValidity()) return;
		if (!editName.value.trim()) {
			ui.setMessage(editValidation, 'Informe um nome válido para o cliente.');
			return;
		}
		const validationError = validateManagerEdits();
		if (validationError) {
			ui.setMessage(editValidation, validationError);
			return;
		}
		const edits = collectManagerEdits();
		if (!edits.length) {
			editDialog.close();
			showToast('Nenhuma alteração para salvar.');
			return;
		}

		const button = document.querySelector('#save-edit');
		let saved = 0;
		managerEditSaving = true;
		document.querySelector('#close-edit').disabled = true;
		document.querySelector('#cancel-edit').disabled = true;
		ui.setBusy(button, true, 'Salvando...');
		try {
			for (const edit of edits) {
				if (edit.kind === 'client') {
					const updated = await api.patch(`/clientes/${Number(editingClient.id)}`, edit.body);
					if (updated) editingClient = { ...editingClient, ...updated };
					else editingClient.nome = edit.body.nome;
				} else {
					const updated = await api.patch(`/equipamentos/${Number(edit.item.id)}`, edit.body);
					if (updated) {
						editingClient.equipamentos = editingClient.equipamentos.map((item) =>
							item.id === edit.item.id ? updated : item);
					}
				}
				saved += 1;
			}
			editDialog.close();
			showToast('Dados atualizados.');
			await loadClientRegistry();
		} catch (error) {
			const message = saved > 0
				? `Parte das alterações foi salva. ${ui.errorMessage(error)} Revise os dados atualizados antes de continuar.`
				: ui.errorMessage(error);
			ui.setMessage(editValidation, message);
			if (saved > 0) await loadClientRegistry();
		} finally {
			managerEditSaving = false;
			document.querySelector('#close-edit').disabled = false;
			document.querySelector('#cancel-edit').disabled = false;
			ui.setBusy(button, false);
		}
	}

	function renderRegistrySummary() {
		for (const filter of ['all','complete','errors','active','inactive']) {
			document.querySelector('[data-manage-filter="'+filter+'"]').textContent = (filter === 'errors' ? '● ' : '') + eq.filterLabel(filter, summaryData, clientQuery);
		}
		const errors = summaryData?.clientesSemDados ?? 0;
		document.querySelector('#manage-error-banner').hidden = !errors;
		document.querySelector('#manage-error-count').textContent = errors + ' clientes sem dados textuais';
	}

	async function loadRegistrySummary() {
		const request = ++summaryRequest;
		try {
			const data = await api.get('/dashboard');
			if (request !== summaryRequest) return;
			if (!eq.validSummary(data)) throw new Error('Resumo indisponível.');
			summaryData = data;
			renderRegistrySummary();
		} catch {
			if (request !== summaryRequest) return;
			summaryData = null;
			renderRegistrySummary();
			showToast('Não foi possível atualizar os totais de clientes.');
		}
	}

	function renderClientRegistry() {
		const visibleClients = clientsOnPage;
		renderRegistrySummary();
		clientsBody.innerHTML = visibleClients.map((client) => {
			const equipmentCount = client.quality?.count ?? null;
			const status = eq.status(client);
			return `
				<tr class="${status.error ? 'has-error' : ''}">
					<td>${ui.escapeHtml(client.codigo)}</td>
					<td class="manage-client-name">${ui.escapeHtml(client.nome)}<small class="manage-client-version">Versão ${ui.escapeHtml(client.versao ?? '—')}</small></td>
					<td class="manage-equipment-count">${client.textual ? 'Texto original' : equipmentCount === null ? '—' : `${equipmentCount} ${equipmentCount === 1 ? 'equipamento' : 'equipamentos'}`}</td>
					<td><span class="manage-status ${status.cls}"><span aria-hidden="true"></span>${ui.escapeHtml(status.label)}</span></td>
					<td class="manage-row-actions"><button class="button button-edit manage-client-link" type="button" data-edit-client="${Number(client.id)}">Editar</button><button class="button button-delete" type="button" data-toggle-client="${Number(client.id)}">${client.ativo ? 'Desativar' : 'Restaurar'}</button></td>
				</tr>
			`;
		}).join('');
		clientsBody.hidden = visibleClients.length === 0;
		clientsEmpty.hidden = visibleClients.length > 0;
		clientsEmpty.textContent = 'Nenhum cliente encontrado para os filtros selecionados.';
		clientCount.textContent = `${visibleClients.length} ${visibleClients.length === 1 ? 'cliente carregado' : 'clientes carregados'}`;
	}

	const clientPager = window.connectYlonScroll.mount({
		body: clientsBody, label: 'Clientes cadastrados', size: clientPageSize,
		fetchPage: (page, size) => api.get('/clientes?' + new URLSearchParams({
			q: clientQuery, filtro: clientFilter, page: String(page), size: String(size)
		})),
		onReset() { clientsOnPage = []; renderClientRegistry(); },
		onPage(rows) {
			clientsOnPage = window.connectYlonScroll.mergeById(clientsOnPage, rows);
			renderClientRegistry();
		},
		errorMessage: ui.errorMessage
	});

	function loadClientRegistry() {
		return Promise.all([clientPager.reset(), loadRegistrySummary()]);
	}


	async function openImport(id) {
		try {
			const result = await api.get(`/importacoes/${Number(id)}`);
			if (result.status !== 'PREVIA') {
				showToast(`Importação #${result.id}: ${statusLabels[result.status] || 'status indisponível'}.`);
				return;
			}
			preview = { id: result.id, ...result.previa };
			document.querySelector('#import-filename').textContent = `Importação #${result.id}`;
			renderPreview();
			previewFull.scrollIntoView({ behavior: 'smooth', block: 'start' });
		} catch (error) {
			showToast(ui.errorMessage(error));
		}
	}

	let historyRecords = [];
	function renderHistory(records) {
		historyBody.innerHTML = records.map((item) => `
			<tr>
				<td>#${ui.escapeHtml(item.id)}</td>
				<td>${ui.escapeHtml(statusLabels[item.status] || 'Indisponível')}</td>
				<td>${ui.escapeHtml(ui.formatDate(item.criado_em, true))}</td>
				<td>${ui.escapeHtml(ui.formatDate(item.expira_em, true))}</td>
				<td><button class="button button-edit" type="button" data-import-id="${Number(item.id)}">Detalhes</button></td>
			</tr>
		`).join('');
		historyBody.hidden = records.length === 0;
		historyEmpty.hidden = records.length > 0;
		historyEmpty.textContent = records.length ? '' : 'Nenhuma importação encontrada.';
		document.querySelector('#import-history-count').textContent = records.length + ' importações carregadas';
	}
	const historyPager = window.connectYlonScroll.mount({
		body: historyBody, label: 'Histórico de importações', size: 100,
		fetchPage: (page, size) => api.get(`/importacoes?page=${page}&size=${size}`),
		onReset() { historyRecords = []; renderHistory(historyRecords); },
		onPage(rows) {
			historyRecords = window.connectYlonScroll.mergeById(historyRecords, rows);
			renderHistory(historyRecords);
		},
		errorMessage: ui.errorMessage
	});
	function loadHistory() { return historyPager.reset(); }

	document.querySelector('#select-file').addEventListener('click', () => fileInput.click());
	dropzone.addEventListener('click', (event) => {
		if (!event.target.closest('button')) fileInput.click();
	});
	dropzone.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			fileInput.click();
		}
	});
	fileInput.addEventListener('change', () => acceptFiles(fileInput.files));
	['dragenter', 'dragover'].forEach((name) => {
		dropzone.addEventListener(name, (event) => {
			event.preventDefault();
			dropzone.classList.add('drag-over');
		});
	});
	['dragleave', 'drop'].forEach((name) => {
		dropzone.addEventListener(name, (event) => {
			event.preventDefault();
			dropzone.classList.remove('drag-over');
		});
	});
	dropzone.addEventListener('drop', (event) => acceptFiles(event.dataTransfer.files));
	uploadButton.addEventListener('click', () => void uploadFiles());
	confirmButton.addEventListener('click', () => void confirmImport());
	document.querySelector('#cancel-import').addEventListener('click', () => void cancelImport());
	document.querySelector('#download-errors').addEventListener('click', downloadPendingReport);
	previewItems.addEventListener('click', (event) => {
		const button = event.target.closest('[data-correct-item]');
		if (button) openCorrection(button.dataset.correctItem);
	});
	historyBody.addEventListener('click', (event) => {
		const button = event.target.closest('[data-import-id]');
		if (button) void openImport(button.dataset.importId);
	});
	document.querySelector('#refresh-import-history').addEventListener('click', () => void loadHistory());
	clientSearch.addEventListener('input', () => {
		clientQuery = clientSearch.value.trim();
		clientPager.invalidate();
		window.clearTimeout(clientSearchTimer);
		clientSearchTimer = window.setTimeout(() => void loadClientRegistry(), 250);
	});
	clientsBody.addEventListener('click', async (event) => {
		const toggle = event.target.closest('[data-toggle-client]');
		if (toggle) {
			const client = clientsOnPage.find(c => Number(c.id) === Number(toggle.dataset.toggleClient));
			if (!client || !window.confirm('Confirma ' + (client.ativo ? 'desativar' : 'restaurar') + ' este cliente?')) return;
			ui.setBusy(toggle, true, 'Atualizando...');
			try {
				if (client.ativo) await api.delete('/clientes/' + Number(client.id));
				else await api.post('/clientes/' + Number(client.id) + '/restaurar');
				await loadClientRegistry();
				showToast(client.ativo ? 'Cliente desativado.' : 'Cliente restaurado.');
			} catch (error) {
				showToast(ui.errorMessage(error));
			} finally { ui.setBusy(toggle, false); }
			return;
		}
		const button = event.target.closest('[data-edit-client]');
		if (button) {
			const client = clientsOnPage.find(c => Number(c.id) === Number(button.dataset.editClient));
			if (client?.textual) location.assign('dados-cliente.html?id='+Number(client.id)+'&origem=gerencia&editar=1');
			else void openManagerEditor(button.dataset.editClient);
		}
	});
	editForm.addEventListener('submit', (event) => void saveManagerEdits(event));
	document.querySelector('#close-edit').addEventListener('click', () => {
		if (!managerEditSaving) editDialog.close();
	});
	document.querySelector('#cancel-edit').addEventListener('click', () => {
		if (!managerEditSaving) editDialog.close();
	});
	editEquipments.addEventListener('click', (event) => {
		const button = event.target.closest('[data-edit-action]');
		if (!button) return;
		const input = button.closest('.edit-field-wrap')?.querySelector('input[data-edit-field="senha"]');
		if (!input) return;
		if (button.dataset.editAction === 'toggle-secret') {
			const visible = input.type === 'text';
			input.type = visible ? 'password' : 'text';
			button.textContent = visible ? 'Mostrar' : 'Ocultar';
			return;
		}
		if (button.dataset.editAction === 'copy-secret' && input.value) {
			if (!navigator.clipboard?.writeText) {
				showToast('Cópia indisponível neste navegador.');
				return;
			}
			navigator.clipboard.writeText(input.value)
				.then(() => showToast('Senha copiada.'))
				.catch(() => showToast('Não foi possível copiar. Verifique a permissão do navegador.'));
		}
	});
	editDialog.addEventListener('click', (event) => {
		if (event.target === editDialog && !managerEditSaving) editDialog.close();
	});
	editDialog.addEventListener('cancel', (event) => {
		if (managerEditSaving) event.preventDefault();
	});
	editDialog.addEventListener('close', () => {
		editRequestId += 1;
		editingClient = null;
		editEquipments.replaceChildren();
		editName.value = '';
		editCode.value = '';
	});
	document.querySelector('#show-errors').addEventListener('click', () => {
		clientSearch.value = ''; clientQuery = '';
		document.querySelector('[data-manage-filter="errors"]').click();
	});
	document.querySelector('.manage-clients-panel').addEventListener('click', (event) => {
		const button = event.target.closest('[data-manage-filter]');
		if (!button) return;
		clientFilter = button.dataset.manageFilter;
		document.querySelectorAll('[data-manage-filter]').forEach((filter) => {
			filter.classList.toggle('active', filter === button);
			filter.setAttribute('aria-pressed',String(filter === button));
		});
		window.clearTimeout(clientSearchTimer);
		void loadClientRegistry();
	});
	previewItems.addEventListener('change', refreshConfirmState);
	correctionForm.addEventListener('submit', (event) => void saveCorrection(event));
	document.querySelector('#add-correction-equipment').addEventListener('click', () => {
		const current = [...correctionEquipments.querySelectorAll('[data-equipment-type]')];
		const lastEquipment = current[current.length - 1];
		const type = lastEquipment ? lastEquipment.value : 'DVR_NVR';
		const sequence = Math.max(0, ...current
			.filter((select) => select.value === type)
			.map((select) => Number(select.closest('.correction-equipment-card').querySelector('[data-equipment-sequence]').value))) + 1;
		correctionEquipments.append(buildCorrectionEquipment(type, sequence, '', {}));
	});
	['#close-correction', '#cancel-correction'].forEach((selector) => {
		document.querySelector(selector).addEventListener('click', () => correctionDialog.close());
	});
	correctionDialog.addEventListener('click', (event) => {
		if (event.target === correctionDialog) correctionDialog.close();
	});
	correctionDialog.addEventListener('close', () => {
		correctionName.value = '';
		correctionEquipments.replaceChildren();
		correctionCode = null;
	});

	renderPreview();
	const initialLoads = [loadClientRegistry(), loadHistory()];
	window.connectYlonStartup?.waitFor(initialLoads);
})();
