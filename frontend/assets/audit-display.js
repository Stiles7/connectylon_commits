// Metadados atuais; não usa endpoints de detalhes nem dados técnicos sensíveis.
(() => {
	const types = {CLIENTE:'Cliente', EQUIPAMENTO:'Equipamento', USUARIO:'Usuário', IMPORTACAO:'Importação', DISPOSITIVO:'Dispositivo'};
	const user = r => r.usuario_nome || (r.usuario_id == null ? 'Não identificado' : 'Usuário #' + r.usuario_id);
	const company = r => r.empresa_nome || (r.empresa_id == null ? '—' : 'Empresa #' + r.empresa_id);
	const role = r => ({GERENCIA:'Gerência', TECNICO:'Técnico'})[r.usuario_perfil] || '';
	function target(r) {
		const type = types[r.registro_tipo] || 'Registro';
		return r.registro_nome || (r.alvo_id == null ? '—' : type+' #'+r.alvo_id);
	}
	function targetMeta(r) {
		return [r.registro_cliente, r.registro_codigo != null ? 'Código '+r.registro_codigo : ''].filter(Boolean).join(' · ');
	}
	function normalize(value) {
		return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
	}
	function matches(r,q,actionLabel='') {
		return normalize([r.id,r.acao,actionLabel,r.usuario_id,user(r),role(r),r.empresa_id,company(r),r.alvo_id,target(r),targetMeta(r),r.registro_tipo].join(' ')).includes(normalize(q).trim());
	}
	window.connectYlonAuditDisplay = Object.freeze({user, company, role, target, targetMeta, matches});
})();
