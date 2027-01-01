(() => {
	const loginForm = document.querySelector('#login-form');
	const companyInput = document.querySelector('#login-company');
	const emailInput = document.querySelector('#login-email');
	const passwordInput = document.querySelector('#login-password');
	const loginMessage = document.querySelector('#login-message');
	const passwordToggle = document.querySelector('#toggle-password');
	const submitButton = loginForm.querySelector('[type="submit"]');

	function redirectForProfile(profile) {
		window.location.assign(profile === 'GERENCIA' ? '../index.html' : 'tecnico.html');
	}

	function showLoginMessage(message) {
		window.connectYlonUi.setMessage(loginMessage, message);
	}

	const notice = window.connectYlonAuth.takeNotice();
	if (notice) showLoginMessage(notice);

	const currentSession = window.connectYlonAuth.getSession();
	if (currentSession) redirectForProfile(currentSession.perfil);
	else { try { window.sessionStorage.removeItem('connectylon.startup.admin.seen'); } catch {} }

	companyInput.addEventListener('input', () => {
		const formatted = window.connectYlonUi.formatCnpj(companyInput.value);
		if (companyInput.value !== formatted) companyInput.value = formatted;
	});

	passwordToggle.addEventListener('click', () => {
		const showPassword = passwordInput.type === 'password';
		passwordInput.type = showPassword ? 'text' : 'password';
		passwordToggle.setAttribute('aria-pressed', String(showPassword));
		passwordToggle.setAttribute('aria-label', showPassword ? 'Ocultar senha' : 'Mostrar senha');
	});

	loginForm.addEventListener('submit', async (event) => {
		event.preventDefault();
		window.connectYlonUi.setMessage(loginMessage, '');

		const company = companyInput.value.replace(/\D/g, '');
		const email = emailInput.value.trim();
		if (company.length !== 14 || !emailInput.validity.valid || !passwordInput.value) {
			showLoginMessage('Informe um CNPJ com 14 dígitos, um e-mail válido e sua senha.');
			return;
		}

		window.connectYlonUi.setBusy(submitButton, true, 'Entrando...');
		try {
			const session = await window.connectYlonAuth.login({
				empresa: company,
				email,
				senha: passwordInput.value
			});
			passwordInput.value = '';
			redirectForProfile(session.perfil);
		} catch (error) {
			showLoginMessage(window.connectYlonUi.errorMessage(error));
		} finally {
			window.connectYlonUi.setBusy(submitButton, false);
		}
	});

	document.querySelector('#forgot-password').addEventListener('click', () => {
		showLoginMessage('A recuperação automática ainda não está disponível. Solicite redefinição à Gerência.');
		emailInput.focus();
	});

	[companyInput, emailInput, passwordInput].forEach((input) => {
		input.addEventListener('input', () => window.connectYlonUi.setMessage(loginMessage, ''));
	});
})();
