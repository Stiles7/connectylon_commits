(() => {
	const session = window.connectYlonAuth.requireRole(['GERENCIA']);
	if (!session) return;

	const ui = window.connectYlonUi;
	const profile = document.querySelector('#dashboard-profile');
	const message = document.querySelector('#dashboard-message');
	const importsBody = document.querySelector('#dashboard-imports');
	const importsEmpty = document.querySelector('#dashboard-imports-empty');
	profile.textContent = 'Connect Ylon · Gerência';

	const statusLabels = {
		PREVIA: 'Prévia pendente',
		CONFIRMADA: 'Confirmada',
		CANCELADA: 'Cancelada'
	};

	async function loadDashboard() {
		try {
			const data = await window.connectYlonApi.get('/dashboard');
			document.querySelector('#dashboard-clients').textContent = Number(data.clientes || 0).toLocaleString('pt-BR');
			document.querySelector('#dashboard-equipment').textContent = Number(data.clientesTextuais || 0).toLocaleString('pt-BR');
			document.querySelector('#dashboard-users').textContent = Number(data.usuarios || 0).toLocaleString('pt-BR');
			
		} catch (error) {
			ui.setMessage(message, ui.errorMessage(error));
		}
	}

	let importRecords = [];
	function renderImports(imports) {
		document.querySelector('#dashboard-last-update').textContent = imports.length ? ui.formatDate(imports[0].criado_em) : '—';
		importsBody.innerHTML = imports.map((item) => `
			<tr>
				<td>Importação #${ui.escapeHtml(item.id)}</td>
				<td>${ui.escapeHtml(ui.formatDate(item.criado_em, true))}</td>
				<td><span class="status ${item.status === 'CONFIRMADA' ? 'success' : 'warning'}">${ui.escapeHtml(statusLabels[item.status] || 'Status indisponível')}</span></td>
				<td><span>—</span></td>
				<td><span class="errors">—</span></td>
			</tr>
		`).join('');
		importsEmpty.hidden = imports.length > 0;
		importsBody.hidden = imports.length === 0;
	}
	const importsPager = window.connectYlonScroll.mount({
		body: importsBody, label: 'Últimas importações', size: 20,
		fetchPage: (page, size) => window.connectYlonApi.get(`/importacoes?page=${page}&size=${size}`),
		onReset() { importRecords = []; renderImports(importRecords); },
		onPage(rows) {
			importRecords = window.connectYlonScroll.mergeById(importRecords, rows);
			renderImports(importRecords);
		},
		errorMessage: ui.errorMessage
	});

	const initialLoads = [loadDashboard(), importsPager.reset()];
	window.connectYlonStartup?.waitFor(initialLoads);
})();
