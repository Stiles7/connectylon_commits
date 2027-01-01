(() => {
	const session = window.connectYlonAuth.requireRole(['GERENCIA']);
	if (!session) return;
	const $ = id => document.getElementById(id);
	const api = window.connectYlonApi, ui = window.connectYlonUi;
	const manager = session.perfil === 'GERENCIA';
	const params = new URLSearchParams(location.search);
	const id = Number(params.get('id'));
	const base = '/clientes/' + id;
	let client, historical, editorOriginal = '', historyRequest = 0;
	if (params.get('origem') === 'gerencia') { $('text-back').href = 'gerencia.html'; $('text-back').textContent = '← Gerenciar cadastros'; }
	function editing(value) {
		$('text-form').hidden = !value; $('text-view').hidden = value;
		$('text-cancel').hidden = !value; $('text-save').disabled = !value;
		$('text-save').textContent = value ? 'Salvar alterações' : 'Salvar';
		$('text-lines').textContent = value ? 'Modo de edição' : client?.dadosTecnicos == null ? 'Sem registro textual' : client.dadosTecnicos.split(/\r\n|\r|\n/).length + ' linhas · Somente leitura';
		$('text-toggle').hidden = value || !manager;
		$('text-edit').hidden = value || !manager || !client?.ativo;
		if (value) {
			$('text-name-input').value = client.nome;
			editorOriginal=client.dadosTecnicos ?? ''; $('text-input').value = editorOriginal;
			$('text-input').focus();
		} else {
			$('text-input').value = '';
		}
	}
	async function load() {
		client = await api.get(base);
		$('text-name').textContent = client.nome; $('text-code').textContent = client.codigo;
		$('text-active').textContent = client.ativo ? 'Ativo' : 'Inativo';
		$('text-active').classList.toggle('is-active', client.ativo);
		$('text-toggle').classList.toggle('button-delete', client.ativo);
		$('text-toggle').classList.toggle('button-secondary', !client.ativo);
		$('text-panel').hidden = false;
		$('text-toggle').textContent = client.ativo ? 'Desativar cliente' : 'Restaurar cliente';
		$('text-lines').textContent = client.dadosTecnicos == null ? 'Sem registro textual' :
			client.dadosTecnicos.split(/\r\n|\r|\n/).length + ' linhas · Somente leitura';
		if (client.dadosTecnicos == null) $('text-view').textContent = 'Cadastro antigo. Reimporte o TXT ou registre o texto manualmente.';
		else window.connectYlonText.render($('text-view'),client.dadosTecnicos,true);
		$('text-save').hidden = !manager;
		editing(false);
		if (manager) { $('text-history').hidden = false; await loadHistory(); }
	}
	async function loadHistory() {
		historyRequest++;
		historical = null; $('history-view').replaceChildren(); $('history-use').hidden = true;
		const select = $('history-list');
		select.replaceChildren(new Option('Selecione uma versão',''));
		try {
			const rows = await api.get(base+'/historico-textual');
			for (const row of rows) select.add(new Option('Versão '+row.versao+' · '+ui.formatDate(row.criado_em,true),row.id));
			$('history-message').textContent = rows.length ? '' : 'Nenhuma versão anterior.';
		} catch(e) { $('history-message').textContent = ui.errorMessage(e); }
	}
	$('text-toggle').addEventListener('click',async()=>{
		if(!manager||!client)return;
		const active=client.ativo;
		if(!window.confirm(active?'Desativar este cliente?':'Restaurar este cliente?'))return;
		ui.setBusy($('text-toggle'),true);
		try {
			if(active)await api.delete(base);else await api.post(base+'/restaurar');
			await load();ui.setMessage($('text-message'),'Status atualizado.','success');
		}catch(e){ui.setMessage($('text-message'),ui.errorMessage(e));}
		finally{ui.setBusy($('text-toggle'),false);$('text-toggle').textContent=client?.ativo?'Desativar cliente':'Restaurar cliente';}
	});
	$('text-edit').addEventListener('click',()=>editing(true));
	$('text-cancel').addEventListener('click',()=>editing(false));
	$('text-form').addEventListener('submit',async e=>{
		e.preventDefault(); if (!manager || !client?.ativo) return;
		let text = $('text-input').value;
		// Textarea normaliza quebras. Preserve CRLF/CR do original se a edição não mudou esse padrão.
		const old = editorOriginal;
		const normalized = old.replace(/\r\n|\r/g,'\n');
		if(text === normalized) text = old;
		else if(old.includes('\r\n') && !old.replace(/\r\n/g,'').includes('\n') && !old.replace(/\r\n/g,'').includes('\r')) text = text.replace(/\n/g,'\r\n');
		else if(old.includes('\r') && !old.includes('\n')) text = text.replace(/\n/g,'\r');
		ui.setBusy($('text-save'),true,'Salvando...');
		try {
			await api.patch(base,{versao:client.versao,nome:$('text-name-input').value.trim(),dadosTecnicos:text});
			await load(); ui.setMessage($('text-message'),'Dados atualizados.','success');
		} catch(e) {ui.setMessage($('text-message'),ui.errorMessage(e));}
		finally {ui.setBusy($('text-save'),false); $('text-save').disabled=$('text-form').hidden; $('text-save').textContent=$('text-form').hidden?'Salvar':'Salvar alterações';}
	});
	$('history-list').addEventListener('change',async e=>{
		const request=++historyRequest, version=Number(e.target.value);
		historical=null;$('history-view').replaceChildren();$('history-use').hidden=true;
		if(!version)return;
		try {
			const row=await api.get(base+'/historico-textual/'+version);
			if(request!==historyRequest)return;
			historical=row;
			window.connectYlonText.render($('history-view'),row.dadosTecnicos,true);
			$('history-use').hidden=!client.ativo;
		} catch(e) {if(request===historyRequest) $('history-message').textContent=ui.errorMessage(e);}
	});
	$('history-use').addEventListener('click',()=>{
		if(!historical||!manager)return; editing(true);editorOriginal=historical.dadosTecnicos;$('text-input').value=editorOriginal;
		$('text-name-input').value=historical.nome;
		$('text-form').scrollIntoView({block:'start'});
	});
	window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
	window.addEventListener('pagehide',()=>{client=null;historical=null;$('text-view').replaceChildren();$('history-view').replaceChildren();$('text-input').value='';});
	if(!Number.isSafeInteger(id)||id<=0){
		ui.setMessage($('text-message'),'Cliente inválido.');
		window.connectYlonStartup?.waitFor([]);
		return;
	}
	const initialLoad = load().then(()=>{if(manager&&client.ativo&&params.get('editar')==='1')editing(true);}).catch(e=>ui.setMessage($('text-message'),ui.errorMessage(e)));
	window.connectYlonStartup?.waitFor([initialLoad]);
})();
