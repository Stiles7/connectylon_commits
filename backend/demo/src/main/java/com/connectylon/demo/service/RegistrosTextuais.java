package com.connectylon.demo.service;

import java.util.Map;
import java.util.List;
import java.util.LinkedHashMap;
import com.connectylon.demo.importer.MoniTextParserService;
import static com.connectylon.demo.security.Seguranca.atual;

/** Deve ser chamado dentro das transações de cadastro, com lock da empresa. */
public final class RegistrosTextuais {
    private RegistrosTextuais() {}

    public static Object ler(Cadastros s, long id) {
        String cifrado = s.db.queryForObject(
            "SELECT dados_tecnicos_cifrados FROM clientes WHERE id=? AND empresa_id=?",
            String.class, id, s.empresa());
        return cifrado == null ? null : s.cofre.abrir(cifrado);
    }

    public static void guardarAnterior(Cadastros s, long id) {
        s.db.update("""
            INSERT INTO historico_textual_clientes(cliente_id,versao,nome,dados_cifrados,usuario_id)
            SELECT id,versao,nome,dados_tecnicos_cifrados,?
            FROM clientes WHERE id=? AND empresa_id=? AND dados_tecnicos_cifrados IS NOT NULL
            ON CONFLICT(cliente_id,versao) DO NOTHING
            """, atual().id(), id, s.empresa());
    }

    public static void salvar(Cadastros s, long id, String nome, String codigo, Object texto) {
        String dados = MoniTextParserService.validarTexto(texto);
        guardarAnterior(s, id);
        s.db.update("""
            UPDATE clientes SET codigo=?,nome=?,dados_tecnicos_cifrados=?,
                dados_tecnicos_atualizado_em=now(),versao=versao+1
            WHERE id=? AND empresa_id=?
            """, codigo, nome, s.cofre.cifrar(dados), id, s.empresa());
    }

    public static List<Map<String,Object>> historico(Cadastros s, long id) {
        s.cliente(id);
        return s.db.queryForList("""
            SELECT h.id,h.versao,h.nome,h.usuario_id,h.criado_em
            FROM historico_textual_clientes h JOIN clientes c ON c.id=h.cliente_id
            WHERE c.empresa_id=? AND c.id=? ORDER BY h.versao DESC LIMIT 100
            """, s.empresa(), id);
    }

    public static Map<String,Object> versao(Cadastros s, long id, long historico) {
        var row = s.um("""
            SELECT h.id,h.versao,h.nome,h.usuario_id,h.criado_em,h.dados_cifrados
            FROM historico_textual_clientes h JOIN clientes c ON c.id=h.cliente_id
            WHERE c.empresa_id=? AND c.id=? AND h.id=?
            """, s.empresa(), id, historico);
        var result = new LinkedHashMap<>(row);
        result.put("dadosTecnicos", s.cofre.abrir((String)result.remove("dados_cifrados")));
        s.audit("CONSULTA_HISTORICO_TEXTUAL", id);
        return result;
    }
}
