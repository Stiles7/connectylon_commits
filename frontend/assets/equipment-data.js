// Shared presentation of the current API contract. No data or credentials are persisted.
(() => {
	const groups = {
		DVR_NVR: [
			{ title: 'IP / PORTA INTERNO', keys: ['ipInterno','mascaraSubRede','gateway','portaServidor','portaHttp','portaRtsp'] },
			{ title: 'IP / PORTA EXTERNO', keys: ['ipExterno','portaExterna','usuario','senha'] }
		],
		CENTRAL_ALARME: [
			{ title: 'Identificadores', keys: ['codigoM','codigoI'] },
			{ title: 'MÓDULO ETHERNET', keys: ['ipLocal','mascaraSubRede','gateway','servidorDns','porta'] }
		]
	};
	const labels = {
		ipInterno:'Endereço IPv4', mascaraSubRede:'Máscara de sub-rede', gateway:'Gateway padrão',
		portaServidor:'Porta Servidor', portaHttp:'Porta HTTP', portaRtsp:'Porta RTSP',
		ipExterno:'Endereço', portaExterna:'Porta', usuario:'Usuário', senha:'Senha',
		codigoM:'Código M', codigoI:'Código I', ipLocal:'Endereço IP local', servidorDns:'Servidor DNS', porta:'Porta'
	};
	const present = value => value !== null && value !== undefined && String(value).trim() !== '';
	const ipKeys = new Set(['ipInterno','ipExterno','ipLocal','gateway','servidorDns','mascaraSubRede']);
	function issue(equipment) {
		const data = equipment.dados || {};
		const keys = (groups[equipment.tipo] || []).flatMap(g => g.keys);
		if (!keys.length) return 'Tipo não identificado';
		for (const key of keys) {
			if (!present(data[key])) return key === 'senha' ? 'Senha ausente' : 'Dados incompletos';
			if (ipKeys.has(key)) {
				const parts = String(data[key]).split('.');
				if (parts.length !== 4 || parts.some(x => !/^\d{1,3}$/.test(x) || +x > 255)) return 'IP inválido';
				if (key === 'mascaraSubRede') {
					const mask = parts.reduce((n,x) => n * 256 + +x, 0);
					const inv = (~mask) >>> 0;
					if ((inv & (inv + 1)) !== 0) return 'Máscara inválida';
				}
			}
			if (key.startsWith('porta') && (!Number.isInteger(data[key]) || data[key] < 1 || data[key] > 65535)) return 'Porta inválida';
		}
		return '';
	}
	function summarize(detail) {
		if (!Array.isArray(detail.equipamentos)) return { count: null, issue: null };
		const active = detail.equipamentos.filter(e => e.ativo !== false);
		return { count: active.length, issue: active.length ? active.map(issue).find(Boolean) || '' : 'Sem equipamentos' };
	}
	// The list endpoint does not include equipment or quality metadata. Read only
	// the displayed page, with bounded concurrency, and retain only counts/status.
	async function hydratePage(clients, api, current = () => true) {
		let index = 0;
		const result = clients.map(c => ({ ...c, quality: { count: null, issue: null } }));
		await Promise.all(Array.from({length: Math.min(4, clients.length)}, async () => {
			while (current() && index < result.length) {
				const i = index++;
				try {
					if (typeof result[i].textual === 'boolean') {
						const summary = await api.get('/clientes/' + Number(result[i].id) + '/resumo');
						result[i].textual = summary.textual;
						result[i].quality = {count: Number(summary.equipamentos_ativos), issue: null};
						continue;
					}
					const detail = await api.get('/clientes/' + Number(result[i].id));
					result[i].quality = summarize(detail);
				} catch { /* unknown, never count as complete */ }
			}
		}));
		return result;
	}
	function matches(client, filter) {
		if (filter === 'all') return true;
		if (filter === 'active') return !!client.ativo;
		if (filter === 'inactive') return !client.ativo;
		if (filter === 'complete' && typeof client.textual === 'boolean') return !!client.ativo && client.textual;
		if (filter === 'errors' && typeof client.textual === 'boolean') return !!client.ativo && !client.textual;
		if (filter === 'complete') return !!client.ativo && client.quality?.issue === '';
		if (filter === 'errors') return !!client.ativo && typeof client.quality?.issue === 'string' && !!client.quality.issue;
		return false;
	}
	function status(client) {
		if (!client.ativo) return {label:'Inativo', cls:'incomplete', error:false};
		if (typeof client.textual === 'boolean') return {label:client.textual?'Dados disponíveis':'Sem dados textuais (legado)',cls:client.textual?'complete':'incomplete',error:!client.textual};
		const error = matches(client,'errors');
		return { label: client.quality?.issue === null || client.quality?.issue === undefined ? 'Não verificado' : client.quality.issue || 'Completo', cls: error ? 'incomplete' : client.quality?.issue === '' ? 'complete' : '', error };
	}
	// As contagens globais são fornecidas pelo backend; pesquisas não exibem totais globais nos filtros.
	const counts = {all:'clientesTotal', complete:'clientesTextuais', errors:'clientesSemDados', active:'clientes', inactive:'clientesInativos'};
	const filterLabels = {all:'Todos', complete:'Com dados', errors:'Sem dados', active:'Ativos', inactive:'Inativos'};
	function validSummary(data) {
		return !!data && Object.values(counts).every(key => Number.isSafeInteger(data[key]) && data[key] >= 0)
			&& data.clientesTotal === data.clientes + data.clientesInativos
			&& data.clientes === data.clientesTextuais + data.clientesSemDados;
	}
	function filterLabel(filter, summary, query) {
		const label = filterLabels[filter];
		return !query && validSummary(summary) ? label + ' (' + summary[counts[filter]].toLocaleString('pt-BR') + ')' : label;
	}
	window.connectYlonEquipment = Object.freeze({groups, labels, present, summarize, hydratePage, matches, status, validSummary, filterLabel});
})();
