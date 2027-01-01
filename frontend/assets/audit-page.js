(() => {
	const session = window.connectYlonAuth.requireRole(['GERENCIA']);
	if (!session) return;

	const api = window.connectYlonApi;
	const ui = window.connectYlonUi;
	const display = window.connectYlonAuditDisplay;
	const filtersForm = document.querySelector('#audit-filters');
	const activityBody = document.querySelector('#audit-body');
	const emptyState = document.querySelector('#audit-empty');
	const message = document.querySelector('#audit-message');
	const detailDialog = document.querySelector('#audit-detail-dialog');
	const pageSize = 100;
	let records = [];
	let summaryRequest = 0;
	let summaryLoaded = false;

	document.querySelector('#audit-profile').textContent = 'Connect Ylon · Gerência';
	const today = new Intl.DateTimeFormat('pt-BR').format(new Date());
	document.querySelector('#audit-period option[value="day"]').textContent = `${today} a ${today}`;
	document.querySelector('#audit-period').value = 'all';

	const actionLabels = {
		CONSULTA_CLIENTE: 'Consulta de cliente',
        CONSULTA_CLIENTE_OFFLINE: 'Consulta de cliente offline',
		CONSULTA_HISTORICO_TEXTUAL: 'Consulta de histórico',
		ALTERAR_SENHA_USUARIO: 'Alteração de senha',
		CRIAR_CLIENTE: 'Cadastro de cliente',
		EDITAR_CLIENTE: 'Edição de cliente',
		DESATIVAR_CLIENTE: 'Desativação de cliente',
		RESTAURAR_CLIENTE: 'Restauração de cliente',
		CRIAR_EQUIPAMENTO: 'Cadastro de equipamento',
		EDITAR_EQUIPAMENTO: 'Edição de equipamento',
		DESATIVAR_EQUIPAMENTO: 'Desativação de equipamento',
		RESTAURAR_EQUIPAMENTO: 'Restauração de equipamento',
		CRIAR_USUARIO: 'Cadastro de usuário',
		EDITAR_USUARIO: 'Edição de usuário',
		RESET_SENHA: 'Redefinição de senha',
		SYNC_SNAPSHOT: 'Download de sincronização',
		SYNC_CONFIRMAR: 'Confirmação de sincronização',
		ALTERAR_DISPOSITIVO: 'Alteração de dispositivo',
		PREVIA_IMPORTACAO: 'Prévia de importação',
		CANCELAR_IMPORTACAO: 'Cancelamento de importação',
		IMPORTAR_CLIENTE: 'Importação de cliente',
		CONFIRMAR_IMPORTACAO: 'Confirmação de importação',
		LOGIN_SUCESSO: 'Login realizado',
		LOGIN_INVALIDO: 'Tentativa de login inválida',
		LOGOUT: 'Logout realizado',
		REFRESH_SUCESSO: 'Sessão renovada',
		SESSOES_REVOGADAS: 'Sessões revogadas',
		RATE_LIMIT_IP: 'Limite de tentativas por IP',
		RATE_LIMIT_PAR: 'Limite de tentativas de autenticação',
		TENTATIVAS_DISTRIBUIDAS: 'Tentativas distribuídas'
	};

	function formatAction(action) {
		return actionLabels[action] || String(action || 'Ação não informada').replace(/_/g, ' ').toLowerCase();
	}

	function category(action) {
		const value = String(action || '').toUpperCase();
		if (value.includes('CONSULTA')) return 'consulta';
		if (value.includes('IMPORT') || value.includes('PREVIA')) return 'importacao';
		if (value.startsWith('SYNC_')) return 'sincronizacao';
		if (value.includes('LOGIN') || value.includes('LOGOUT')) return 'acesso';
		if (value.includes('SESSAO') || value.includes('RATE_LIMIT') || value.includes('TENTATIVAS') || value.includes('REFRESH')) return 'seguranca';
		if (/CRIAR|EDITAR|DESATIVAR|RESTAURAR|ALTERAR|RESET/.test(value)) return 'alteracao';
		return 'outro';
	}

	function isWithinPeriod(record) {
		const eventTime = new Date(record.ocorrido_em).getTime();
		if (!Number.isFinite(eventTime)) return false;
		const now = Date.now();
		const period = document.querySelector('#audit-period').value;
		if (period === 'day') {
			const startOfDay = new Date();
			startOfDay.setHours(0, 0, 0, 0);
			return eventTime >= startOfDay.getTime() && eventTime <= now;
		}
		const ranges = { '7days': 7 * 24 * 60 * 60 * 1000, '30days': 30 * 24 * 60 * 60 * 1000 };
		return !ranges[period] || (eventTime <= now && now - eventTime <= ranges[period]);
	}

	function matchingRecords() {
		const query = document.querySelector('#audit-search').value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		const user = document.querySelector('#audit-user').value;
		const action = document.querySelector('#audit-action').value;
		return records.filter((record) => {
			const matchesUser = user === 'all' || String(record.usuario_id ?? '—') === user;
			const matchesAction = action === 'all' || category(record.acao) === action;
			return isWithinPeriod(record) && matchesUser && matchesAction && display.matches(record, query, formatAction(record.acao));
		});
	}

	function populateUserFilter() {
		const select = document.querySelector('#audit-user');
		const current = select.value;
		const users = new Map();
		for (const record of records) {
			if (record.usuario_id != null) users.set(String(record.usuario_id), display.user(record));
		}
		if (current && current !== 'all' && !users.has(current)) users.set(current,'Usuário #'+current);
		select.innerHTML = '<option value="all">Todos os usuários</option>' + [...users]
			.sort((a,b) => a[1].localeCompare(b[1],'pt-BR'))
			.map(([id,name]) => `<option value="${ui.escapeHtml(id)}">${ui.escapeHtml(name)}${[...users.values()].filter(n=>n===name).length>1?' (#'+ui.escapeHtml(id)+')':''}</option>`)
			.join('');
		if ([...select.options].some((option) => option.value === current)) select.value = current;
	}

	function renderAudit() {
		const matching = matchingRecords();
		const count = records.length;
		emptyState.textContent = 'Nenhum registro carregado corresponde aos filtros selecionados.';
		document.querySelector('#audit-period-count').textContent = `${matching.length} de ${count} eventos carregados`;
		document.querySelector('#audit-range').textContent = count ? `${matching.length} evento(s) após os filtros · ${count} carregados` : 'Nenhum evento carregado';
		activityBody.innerHTML = matching.map((record) => {
			const action = String(record.acao || '');
			const actionClass = category(action);
			const name = display.user(record);
			const role = display.role(record);
			return `
				<tr>
					<td>${ui.escapeHtml(ui.formatDate(record.ocorrido_em, true))}</td>
					<td class="audit-user">${ui.escapeHtml(name)}${role && name.localeCompare(role,'pt-BR',{sensitivity:'base'}) !== 0 ? '<div class="audit-meta">'+ui.escapeHtml(role)+'</div>':''}</td>
					<td><span class="audit-action-badge ${actionClass}">${ui.escapeHtml(formatAction(action))}</span></td>
					<td>${ui.escapeHtml(display.target(record))}${display.targetMeta(record)?'<div class="audit-meta">'+ui.escapeHtml(display.targetMeta(record))+'</div>':''}</td>
					<td class="audit-origin">${ui.escapeHtml(display.company(record))}</td>
					<td><button class="view-client audit-detail-link" type="button" data-audit-id="${Number(record.id)}">Ver registro</button></td>
				</tr>
			`;
		}).join('');
		emptyState.hidden = matching.length > 0;
		activityBody.hidden = matching.length === 0;
	}

	const auditPager = window.connectYlonScroll.mount({
		body: activityBody, label: 'Histórico de atividades', size: pageSize,
		fetchPage: page => api.get(`/auditoria?page=${page}`),
		onReset() { records = []; renderAudit(); },
		onPage(rows) {
			records = window.connectYlonScroll.mergeById(records, rows);
			populateUserFilter();
			renderAudit();
		},
		errorMessage: ui.errorMessage
	});
	async function refreshSummary() {
		const request = ++summaryRequest;
		const note = document.querySelector('#audit-summary-message');
		const fields = [['total','total'],['consultations','consultas'],['changes','alteracoes'],['accesses','acessos']];
		try {
			const data = await api.get('/auditoria/resumo');
			if (request !== summaryRequest) return;
			if (!fields.every(([,key]) => Number.isSafeInteger(data?.[key]) && data[key] >= 0)) throw new Error('Resumo inválido.');
			for (const [id,key] of fields) document.querySelector('#audit-'+id).textContent = data[key].toLocaleString('pt-BR');
			summaryLoaded = true;
			note.textContent = '';
		} catch {
			if (request !== summaryRequest) return;
			note.textContent = 'Não foi possível atualizar os totais' + (summaryLoaded ? ' (exibindo a última consulta).' : '.');
		}
	}
	function loadAudit() {
		ui.setMessage(message, '');
		return Promise.all([refreshSummary(), auditPager.reset()]);
	}

	function showRecord(id) {
		const record = records.find((item) => Number(item.id) === id);
		if (!record) return;
		document.querySelector('#audit-detail-date').textContent = ui.formatDate(record.ocorrido_em, true);
		document.querySelector('#audit-detail-title').textContent = formatAction(record.acao);
		const fields = [
			['Usuário',display.user(record)], ['Perfil',display.role(record)], ['Empresa',display.company(record)],
			['Registro',display.target(record)], ['Referência',display.targetMeta(record)],
			['Horário informado pelo dispositivo',record.ocorrido_dispositivo_em ? ui.formatDate(record.ocorrido_dispositivo_em,true) : null],
            ['Ação',formatAction(record.acao)], ['ID do evento','#'+record.id],
			['ID interno do registro',record.alvo_id], ['ID interno do usuário',record.usuario_id]
		];
		document.querySelector('#audit-detail-list').innerHTML = fields.filter(([,v])=>v!=null&&v!=='').map(([label,value]) =>
			`<div><dt>${ui.escapeHtml(label)}</dt><dd>${ui.escapeHtml(value)}</dd></div>`).join('');
		document.querySelector('#audit-detail-description').textContent = 'Nomes e códigos correspondem aos cadastros atuais. O ID do evento identifica a atividade registrada.';
		detailDialog.showModal();
	}

	filtersForm.addEventListener('submit', (event) => {
		event.preventDefault();
		renderAudit();
	});
	document.querySelector('#clear-audit-filters').addEventListener('click', () => {
		document.querySelector('#audit-period').value = 'all';
		document.querySelector('#audit-user').value = 'all';
		document.querySelector('#audit-action').value = 'all';
		document.querySelector('#audit-search').value = '';
		renderAudit();
	});
	document.querySelector('#audit-refresh').addEventListener('click', () => void loadAudit());
	activityBody.addEventListener('click', (event) => {
		const button = event.target.closest('[data-audit-id]');
		if (button) showRecord(Number(button.dataset.auditId));
	});
	detailDialog.querySelector('.dialog-close').addEventListener('click', () => detailDialog.close());
	detailDialog.addEventListener('click', (event) => {
		if (event.target === detailDialog) detailDialog.close();
	});

	const initialLoad = loadAudit();
	window.connectYlonStartup?.waitFor([initialLoad]);
})();
