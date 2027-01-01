(() => {
	const session = window.connectYlonAuth.requireRole(['GERENCIA']);
	if (!session) return;

	const api = window.connectYlonApi;
	const ui = window.connectYlonUi;
	const usersBody = document.querySelector('#users-body');
	const usersEmpty = document.querySelector('#users-empty');
	const usersMessage = document.querySelector('#users-message');
	const userForm = document.querySelector('#user-form');
	const editorDialog = document.querySelector('#user-editor-dialog');
	const deleteDialog = document.querySelector('#user-delete-dialog');
	const devicesBody = document.querySelector('#devices-body');
	const devicesEmpty = document.querySelector('#devices-empty');
	let usersOnPage = [];
	let loadedDevices = [];
	let pendingUser = null;
	let pendingDevice = null;

	document.querySelector('#users-profile').textContent = 'Connect Ylon · Gerência';

	function renderUsers(users) {
		usersEmpty.textContent = 'Nenhum usuário cadastrado.';
		usersBody.innerHTML = users.map((user) => `
			<tr>
				<td><strong class="user-display-name">${ui.escapeHtml(user.nome)}</strong></td>
				<td>${ui.escapeHtml(user.email)}</td>
				<td>${user.perfil === 'GERENCIA' ? 'Gerência' : 'Técnico'}</td>
				<td><span class="user-status ${user.ativo ? 'active' : 'inactive'}">${user.ativo ? 'Ativo' : 'Inativo'}</span></td>
				<td class="user-last-access">${user.ultimo_acesso ? ui.escapeHtml(ui.formatDate(user.ultimo_acesso, true)) : '—'}</td>
				<td class="user-row-actions">
					<button class="button button-edit" type="button" data-user-action="edit" data-id="${Number(user.id)}">Editar</button>
					<button class="button button-delete" type="button" data-user-action="toggle" data-id="${Number(user.id)}">${user.ativo ? 'Desativar' : 'Ativar'}</button>
				</td>
			</tr>
		`).join('');
		usersBody.hidden = users.length === 0;
		usersEmpty.hidden = users.length > 0;
		document.querySelector('#users-total').textContent = `${users.length} ${users.length === 1 ? 'usuário carregado' : 'usuários carregados'}`;
	}

	const usersPager = window.connectYlonScroll.mount({
		body: usersBody, label: 'Usuários cadastrados', size: 100,
		fetchPage: (page, size) => api.get(`/usuarios?page=${page}&size=${size}`),
		onReset() { usersOnPage = []; renderUsers(usersOnPage); },
		onPage(rows) {
			usersOnPage = window.connectYlonScroll.mergeById(usersOnPage, rows);
			renderUsers(usersOnPage);
		},
		errorMessage: ui.errorMessage
	});
	function loadUsers() { return usersPager.reset(); }

	function renderDevices(devices) {
		devicesEmpty.textContent = 'Nenhum dispositivo registrado.';
		devicesBody.innerHTML = devices.map((device) => `
			<tr>
				<td>${ui.escapeHtml(device.identificador)}</td>
				<td>${Number(device.usuario_id)}</td>
				<td>${ui.escapeHtml(ui.formatDate(device.ultimo_acesso, true))}</td>
				<td>${Number(device.ultima_revisao || 0)}</td>
				<td><span class="user-status ${device.ativo ? 'active' : 'inactive'}">${device.ativo ? 'Ativo' : 'Bloqueado'}</span></td>
				<td class="user-row-actions">
					<button class="button button-delete" type="button" data-device-action="toggle" data-id="${Number(device.id)}">${device.ativo ? 'Bloquear' : 'Restaurar'}</button>
				</td>
			</tr>
		`).join('');
		devicesBody.hidden = devices.length === 0;
		devicesEmpty.hidden = devices.length > 0;
		document.querySelector('#devices-total').textContent = `${devices.length} ${devices.length === 1 ? 'dispositivo' : 'dispositivos'}`;
	}

	async function loadDevices() {
		devicesBody.innerHTML = '<tr><td colspan="6">Carregando dispositivos...</td></tr>';
		devicesBody.hidden = false;
		try {
			const devices = await api.get('/dispositivos');
			loadedDevices = devices;
			renderDevices(devices);
		} catch (error) {
			loadedDevices = [];
			devicesBody.replaceChildren();
			devicesEmpty.hidden = false;
			devicesEmpty.textContent = ui.errorMessage(error);
			document.querySelector('#devices-total').textContent = '';
		}
	}

	function openEditor(user = null) {
		const editing = Boolean(user);
		document.querySelector('#user-editor-title').textContent = editing ? 'Editar usuário' : 'Criar usuário';
		document.querySelector('#user-name').value = user?.nome || '';
		document.querySelector('#user-email').value = user?.email || '';
		document.querySelector('#user-email').readOnly = editing;
		document.querySelector('#user-email-note').hidden = !editing;
		document.querySelector('#user-password').required = !editing;
		document.querySelector('#user-password').value = '';
		document.querySelector('#user-password').type = 'password';
		document.querySelector('#user-password').placeholder = editing ? 'Digite a nova senha' : '';
		document.querySelector('#user-password-label').textContent = editing ? 'Senha' : 'Senha *';
		document.querySelector('#user-password-help').textContent = editing
			? 'Opcional. Deixe em branco para manter a senha atual; uma nova senha revoga as sessões ativas.'
			: 'Mínimo de 12 caracteres.';
		document.querySelector('#toggle-user-password').textContent = 'Mostrar';
		document.querySelector('#toggle-user-password').setAttribute('aria-pressed', 'false');
		document.querySelector('#user-role').value = user?.perfil || 'TECNICO';
		document.querySelector('#user-active').value = String(user?.ativo ?? true);
		document.querySelector('#user-active').disabled = !editing;
		ui.setMessage(document.querySelector('#user-form-error'), '');
		userForm.dataset.userId = editing ? String(user.id) : '';
		document.querySelector('#save-user-button').textContent = editing ? 'Salvar alterações' : 'Criar usuário';
		editorDialog.showModal();
	}

	function closeEditor() {
		editorDialog.close();
		userForm.reset();
		delete userForm.dataset.userId;
		document.querySelector('#user-password').value = '';
		document.querySelector('#user-password').type = 'password';
	}

	async function saveUser(event) {
		event.preventDefault();
		if (!userForm.reportValidity()) return;

		const userId = userForm.dataset.userId;
		const body = {
			nome: document.querySelector('#user-name').value.trim(),
			email: document.querySelector('#user-email').value.trim(),
			perfil: document.querySelector('#user-role').value
		};
		const password = document.querySelector('#user-password').value;
		const button = document.querySelector('#save-user-button');
		if (!body.nome || (!userId && !password)) {
			ui.setMessage(document.querySelector('#user-form-error'), 'Preencha todos os campos obrigatórios.');
			return;
		}
		if (password && password.length < 12) {
			ui.setMessage(document.querySelector('#user-form-error'), 'A senha deve conter ao menos 12 caracteres.');
			return;
		}
		if (password && new TextEncoder().encode(password).length > 72) {
			ui.setMessage(document.querySelector('#user-form-error'), 'A senha excede o limite aceito pelo servidor.');
			return;
		}
		const passwordChanged = Boolean(userId && password.trim());
		ui.setBusy(button, true, 'Salvando...');
		try {
			if (userId) {
				const changes = { nome: body.nome, perfil: body.perfil };
				const original = usersOnPage.find(user => Number(user.id) === Number(userId));
				const desiredStatus = document.querySelector('#user-active').value === 'true';
				if (original && original.ativo !== desiredStatus) changes.ativo = desiredStatus;
				if (password.trim()) changes.senha = password;
				await api.patch(`/usuarios/${Number(userId)}`, changes);
			} else {
				await api.post('/usuarios', { ...body, senha: password });
			}
			closeEditor();
			const message = userId
				? passwordChanged
					? 'Usuário atualizado; a nova senha foi definida e as sessões ativas foram revogadas.'
					: 'Usuário atualizado.'
				: 'Usuário cadastrado.';
			ui.setMessage(usersMessage, message, 'success');
			await loadUsers();
		} catch (error) {
			ui.setMessage(document.querySelector('#user-form-error'), ui.errorMessage(error));
		} finally {
			ui.setBusy(button, false);
		}
	}

	async function toggleUser() {
		if (!pendingUser) return;
		const button = document.querySelector('#confirm-user-delete');
		ui.setBusy(button, true, 'Atualizando...');
		try {
			await api.patch(`/usuarios/${pendingUser.id}`, { ativo: !pendingUser.ativo });
			deleteDialog.close();
			ui.setMessage(usersMessage, pendingUser.ativo ? 'Usuário desativado; sessões revogadas pelo servidor.' : 'Usuário ativado.');
			pendingUser = null;
			await loadUsers();
		} catch (error) {
			ui.setMessage(usersMessage, ui.errorMessage(error));
		} finally {
			ui.setBusy(button, false);
		}
	}

	async function toggleDevice() {
		if (!pendingDevice) return;
		const button = document.querySelector('#confirm-user-delete');
		ui.setBusy(button, true, 'Atualizando...');
		try {
			await api.patch(`/dispositivos/${pendingDevice.id}`, { ativo: !pendingDevice.ativo });
			deleteDialog.close();
			ui.setMessage(usersMessage, pendingDevice.ativo ? 'Dispositivo bloqueado.' : 'Dispositivo restaurado.');
			pendingDevice = null;
			await loadDevices();
		} catch (error) {
			ui.setMessage(usersMessage, ui.errorMessage(error));
		} finally {
			ui.setBusy(button, false);
		}
	}

	usersBody.addEventListener('click', (event) => {
		const button = event.target.closest('[data-user-action]');
		if (!button) return;
		void (async () => {
			try {
				const user = usersOnPage.find((item) => item.id === Number(button.dataset.id));
				if (!user) {
					ui.setMessage(usersMessage, 'O usuário não está mais disponível nesta página.');
					return;
				}
				if (button.dataset.userAction === 'edit') {
					openEditor(user);
					return;
				}
				pendingUser = user;
				document.querySelector('#delete-user-title').textContent = user.ativo ? 'Desativar usuário?' : 'Ativar usuário?';
				document.querySelector('#delete-user-name').textContent = user.nome;
				document.querySelector('#delete-user-email').textContent = user.email;
				document.querySelector('.delete-user-heading p').textContent = user.ativo
					? 'O acesso será bloqueado e as sessões ativas serão revogadas.'
					: 'O usuário poderá entrar novamente com as credenciais atuais.';
				document.querySelector('#user-confirm-note').textContent = user.ativo
					? 'Os cadastros associados ao usuário serão preservados.'
					: 'A alteração se aplica somente ao acesso do usuário.';
				document.querySelector('#confirm-user-delete').textContent = user.ativo ? 'Desativar usuário' : 'Ativar usuário';
				deleteDialog.showModal();
			} catch (error) {
				ui.setMessage(usersMessage, ui.errorMessage(error));
			}
		})();
	});

	devicesBody.addEventListener('click', (event) => {
		const button = event.target.closest('[data-device-action]');
		if (!button) return;
		void (async () => {
			try {
				const device = loadedDevices.find((item) => item.id === Number(button.dataset.id));
				if (!device) {
					ui.setMessage(usersMessage, 'O dispositivo não está mais disponível.');
					return;
				}
				pendingDevice = device;
				document.querySelector('#delete-user-title').textContent = device.ativo ? 'Bloquear dispositivo?' : 'Restaurar dispositivo?';
				document.querySelector('#delete-user-name').textContent = device.identificador;
				document.querySelector('#delete-user-email').textContent = `Usuário ID ${device.usuario_id}`;
				document.querySelector('.delete-user-heading p').textContent = device.ativo
					? 'O acesso do dispositivo será bloqueado e as sessões do usuário associado serão revogadas.'
					: 'O dispositivo poderá sincronizar novamente após a restauração.';
				document.querySelector('#user-confirm-note').textContent = 'A alteração será aplicada ao dispositivo selecionado.';
				document.querySelector('#confirm-user-delete').textContent = device.ativo ? 'Bloquear dispositivo' : 'Restaurar dispositivo';
				deleteDialog.showModal();
			} catch (error) {
				ui.setMessage(usersMessage, ui.errorMessage(error));
			}
		})();
	});

	userForm.addEventListener('submit', (event) => void saveUser(event));
	document.querySelector('#new-user').addEventListener('click', () => openEditor());
	document.querySelector('#close-user-editor').addEventListener('click', closeEditor);
	document.querySelector('#cancel-user-edit').addEventListener('click', closeEditor);
	document.querySelector('#cancel-user-delete').addEventListener('click', () => {
		pendingUser = null;
		pendingDevice = null;
		deleteDialog.close();
	});
	document.querySelector('#confirm-user-delete').addEventListener('click', () => {
		if (pendingUser) void toggleUser();
		else if (pendingDevice) void toggleDevice();
	});
	document.querySelector('#toggle-user-password').addEventListener('click', (event) => {
		const input = document.querySelector('#user-password');
		const visible = input.type === 'text';
		input.type = visible ? 'password' : 'text';
		event.currentTarget.textContent = visible ? 'Mostrar' : 'Ocultar';
		event.currentTarget.setAttribute('aria-pressed', String(!visible));
	});
	document.querySelector('#devices-refresh')?.addEventListener('click', () => void loadDevices());
	deleteDialog.addEventListener('click', (event) => {
		if (event.target === deleteDialog) {
			pendingUser = null;
			pendingDevice = null;
			deleteDialog.close();
		}
	});

	const initialLoads = [loadUsers(), loadDevices()];
	window.connectYlonStartup?.waitFor(initialLoads);
})();
