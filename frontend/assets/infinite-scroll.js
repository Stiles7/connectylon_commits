// Paginação interna da API, sem páginas numeradas na interface.
(function (root) {
	'use strict';

	function mergeById(existing, incoming) {
		const seen = new Set(existing.map(item => String(item.id)));
		return existing.concat(incoming.filter(item => {
			const key = String(item.id);
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		}));
	}

	function createPager({ size, fetchPage, onPage, onReset, onState }) {
		let generation = 0, nextPage = 0, loading = false, done = true, error = null;
		const state = () => ({ loading, done, error, nextPage });
		const publish = () => onState(state());
		async function more() {
			if (loading || done) return;
			const request = generation;
			const page = nextPage;
			loading = true;
			error = null;
			publish();
			try {
				const rows = await fetchPage(page, size);
				if (generation !== request) return;
				if (!Array.isArray(rows)) throw new Error('Resposta inválida da API.');
				onPage(rows, page);
				nextPage++;
				done = rows.length < size;
			} catch (failure) {
				if (generation === request) error = failure;
			} finally {
				if (generation === request) {
					loading = false;
					publish();
				}
			}
		}
		function invalidate() {
			generation++;
			loading = false;
			done = true;
			error = null;
		}
		function reset() {
			invalidate();
			nextPage = 0;
			done = false;
			onReset();
			return more();
		}
		return { more, reset, invalidate, state };
	}

	function mount({ body, label, size, fetchPage, onPage, onReset, errorMessage }) {
		const wrap = body.closest('.table-wrap');
		wrap.classList.add('continuous-scroll');
		wrap.tabIndex = 0;
		wrap.setAttribute('role', 'region');
		wrap.setAttribute('aria-label', label);
		const footer = document.createElement('div');
		footer.className = 'scroll-feedback';
		const status = document.createElement('span');
		status.setAttribute('role', 'status');
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'button button-secondary';
		button.textContent = 'Carregar mais';
		footer.append(status, button);
		wrap.append(footer);
		const pager = createPager({
			size, fetchPage, onPage,
			onReset() {
				wrap.scrollTop = 0;
				onReset();
			},
			onState({ loading, done, error, nextPage }) {
				wrap.setAttribute('aria-busy', String(loading));
				footer.hidden = done && !error;
				status.textContent = error ? errorMessage(error)
					: loading ? 'Carregando registros…' : 'Role para carregar mais registros.';
				button.textContent = error ? 'Tentar novamente' : 'Carregar mais';
				button.hidden = loading || done;
				// O botão também permite avançar quando filtros deixam a lista sem altura rolável.
				if (!loading && !done && !error && wrap.scrollHeight <= wrap.clientHeight + 2) {
					status.textContent = 'Há mais registros disponíveis.';
				}
			}
		});
		wrap.addEventListener('scroll', () => {
			const { loading, done, error } = pager.state();
			if (!loading && !done && !error && wrap.scrollHeight > wrap.clientHeight + 2
				&& wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight <= 100) void pager.more();
		}, { passive: true });
		button.addEventListener('click', () => void pager.more());
		return pager;
	}

	const exported = { createPager, mount, mergeById };
	if (typeof module !== 'undefined' && module.exports) module.exports = exported;
	else root.connectYlonScroll = Object.freeze(exported);
})(typeof window !== 'undefined' ? window : globalThis);
