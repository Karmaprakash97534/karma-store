package com.karvio.paymentservice.security;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;

class RazorpaySignatureVerifierTest {
    private static final String SECRET = "test-webhook-secret";

    @Test
    void acceptsValidSignature() throws Exception {
        String body = "{\"event\":\"payment.captured\"}";
        assertTrue(RazorpaySignatureVerifier.verify(body, sign(body), SECRET));
    }

    @Test
    void rejectsModifiedPayload() throws Exception {
        String body = "{\"event\":\"payment.captured\"}";
        assertFalse(RazorpaySignatureVerifier.verify(body + " ", sign(body), SECRET));
    }

    @Test
    void rejectsWrongSecret() throws Exception {
        String body = "payload";
        assertFalse(RazorpaySignatureVerifier.verify(body, sign(body), "wrong-secret"));
    }

    @Test
    void rejectsMalformedHexSignature() {
        assertFalse(RazorpaySignatureVerifier.verify("payload", "not-hex", SECRET));
    }

    @Test
    void rejectsMissingInputs() {
        assertFalse(RazorpaySignatureVerifier.verify(null, "abcd", SECRET));
        assertFalse(RazorpaySignatureVerifier.verify("payload", null, SECRET));
        assertFalse(RazorpaySignatureVerifier.verify("payload", "abcd", " "));
    }

    private String sign(String payload) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
    }
}
