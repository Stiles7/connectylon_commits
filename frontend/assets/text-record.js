// Renderização literal: não interpreta HTML e não persiste dados técnicos.
(() => {
	function render(container, value, emphasize = false) {
		const text = String(value ?? '');
		const wrapper = document.createElement('div');
		wrapper.className = 'text-record-scroll';
		const numbers = document.createElement('pre');
		numbers.className = 'text-record-numbers';
		numbers.setAttribute('aria-hidden','true');
		numbers.textContent = text.split(/\r\n|\r|\n/).map((_,i) => i+1).join('\n');
		const content = document.createElement('pre');
		content.className = 'text-record-content';
		if (!emphasize) content.textContent = text;
		else {
			for (const part of text.split(/(\r\n|\r|\n)/)) {
				if (/^\s*(?:IP\s*\/\s*PORTA\s+(?:INTERNO|EXTERNO)|M[ÓO]DULO ETHERNET|DVR(?:\s+\d+)?|NVR(?:\s+\d+)?|CENTRAL DE ALARME)\s*$/i.test(part)) {
					const span = document.createElement('span'); span.className = 'text-record-section';
					span.textContent = part; content.append(span);
				} else content.append(document.createTextNode(part));
			}
		}
		wrapper.append(numbers, content);
		container.replaceChildren(wrapper);
	}
	window.connectYlonText = Object.freeze({render});
})();
