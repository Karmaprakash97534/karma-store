package com.karvio.identity.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;

class SecurityConfigTest {
    private final SecurityConfig config = new SecurityConfig();

    @Test
    void acceptsASecretWithAtLeastThirtyTwoUtf8Bytes() {
        SecretKey key = config.jwtSecretKey("0123456789abcdef0123456789abcdef");

        assertEquals("HmacSHA256", key.getAlgorithm());
        assertEquals(32, key.getEncoded().length);
    }

    @Test
    void rejectsAnEmptySecret() {
        assertThrows(IllegalStateException.class, () -> config.jwtSecretKey(""));
    }

    @Test
    void rejectsASecretShorterThanThirtyTwoUtf8Bytes() {
        assertThrows(IllegalStateException.class, () -> config.jwtSecretKey("short-development-secret"));
    }
}
