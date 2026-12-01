package com.connectylon.demo.service;

import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.stereotype.Component;

/** AES-GCM com nonce aleatório; chave externa de 32 bytes. */
@Component
public class Cofre {
    private final SecretKeySpec key;

    public Cofre() {
        byte[] k = Base64.getDecoder().decode(System.getenv().getOrDefault("DATA_KEY", ""));
        if (k.length != 32)
            throw new IllegalStateException("DATA_KEY deve conter 32 bytes em Base64");
        key = new SecretKeySpec(k, "AES");
    }

    public String cifrar(String s) {
        try {
            byte[] n = new byte[12];
            new SecureRandom().nextBytes(n);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, n));
            byte[] b = c.doFinal(s.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return Base64.getEncoder()
                    .encodeToString(java.nio.ByteBuffer.allocate(n.length + b.length).put(n).put(b).array());
        } catch (Exception e) {
            throw new IllegalStateException("Falha de criptografia");
        }
    }

    public String abrir(String s) {
        try {
            byte[] b = Base64.getDecoder().decode(s);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Arrays.copyOf(b, 12)));
            return new String(c.doFinal(Arrays.copyOfRange(b, 12, b.length)), java.nio.charset.StandardCharsets.UTF_8);
        } catch (Exception e) {
            throw new IllegalStateException("Falha de descriptografia");
        }
    }
}
