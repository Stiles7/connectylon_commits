(() => {
	function escapeHtml(value) {
		return String(value ?? '').replace(/[&<>"']/g, (character) => ({
			'&': '&amp;',
			'<': '&lt;',
			'>': '&gt;',
			'"': '&quot;',
			"'": '&#39;'
		})[character]);
	}

	function errorMessage(error) {
		const status = error instanceof window.connectYlonApi.ApiError ? error.status : -1;
		switch (status) {
			case 0:
				return 'Não foi possível conectar ao servidor. Verifique a conexão e tente novamente.';
			case 400:
				return 'Revise os campos informados e tente novamente.';
			case 401:
				return 'CNPJ, e-mail ou senha inválidos.';
			case 403:
				return 'Seu perfil não tem permissão para esta operação.';
			case 404:
				return 'O registro não foi encontrado ou não está disponível.';
			case 409:
				return 'Os dados foram alterados. Atualize a página antes de tentar novamente.';
			case 422:
				return 'Há dados inválidos que precisam ser corrigidos.';
			case 429:
				return 'Muitas tentativas. Aguarde um pouco antes de tentar novamente.';
			default:
				return 'Não foi possível concluir a operação. Tente novamente mais tarde.';
		}
	}

	function formatDate(value, includeTime = false) {
		if (!value) return '—';
		const date = new Date(value);
		if (Number.isNaN(date.getTime())) return '—';
		return new Intl.DateTimeFormat('pt-BR', includeTime
			? { dateStyle: 'short', timeStyle: 'short' }
			: { dateStyle: 'short' }).format(date);
	}

	function formatCnpj(value) {
		const digits = String(value ?? '').replace(/\D/g, '').slice(0, 14);
		return digits
			.replace(/^(\d{2})(\d)/, '$1.$2')
			.replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
			.replace(/\.(\d{3})(\d)/, '.$1/$2')
			.replace(/(\d{4})(\d{1,2})$/, '$1-$2');
	}

	function setBusy(button, busy, busyText = 'Aguarde...') {
		if (!button) return;
		if (busy) {
			if (!button.dataset.originalText) button.dataset.originalText = button.textContent;
			button.disabled = true;
			button.textContent = busyText;
			return;
		}
		button.disabled = false;
		if (button.dataset.originalText) {
			button.textContent = button.dataset.originalText;
			delete button.dataset.originalText;
		}
	}

	function setMessage(element, message, kind = 'error') {
		if (!element) return;
		element.textContent = message;
		element.hidden = !message;
		element.dataset.kind = kind;
	}

	window.connectYlonUi = Object.freeze({
		escapeHtml,
		errorMessage,
		formatDate,
		formatCnpj,
		setBusy,
		setMessage
	});
})();
