package com.connectylon.demo.integration;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Base64;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

import com.connectylon.demo.integration.support.PostgreSqlTestContainerConfiguration;
import com.connectylon.demo.service.Cofre;

@SpringBootTest
@ActiveProfiles("test")
@Import(PostgreSqlTestContainerConfiguration.class)
class CofreIT {

    @Autowired
    private Cofre cofre;

    @Test
    void deveCifrarEDecifrarDadosFicticios() {
        String dadoFicticio = "{\"host\":\"192.0.2.10\",\"senha\":\"senha-ficticia\"}";

        String cifrado = cofre.cifrar(dadoFicticio);
        String decifrado = cofre.abrir(cifrado);

        assertTrue(!cifrado.equals(dadoFicticio), "O dado deve ser armazenado cifrado");
        assertTrue(dadoFicticio.equals(decifrado), "A descriptografia deve recuperar o dado original");
    }

    @Test
    void deveRejeitarCiphertextComTagAdulterada() {
        byte[] ciphertext = Base64.getDecoder().decode(cofre.cifrar("conteudo-ficticio"));
        ciphertext[ciphertext.length - 1] ^= 1;
        String adulterado = Base64.getEncoder().encodeToString(ciphertext);

        assertThrows(
                IllegalStateException.class,
                () -> cofre.abrir(adulterado),
                "AES-GCM deve rejeitar ciphertext adulterado");
    }
}
