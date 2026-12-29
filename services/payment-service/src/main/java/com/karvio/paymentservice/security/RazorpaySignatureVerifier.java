package com.karvio.paymentservice.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Verifies Razorpay checkout and webhook HMAC-SHA256 signatures.
 * Callers must pass the exact raw webhook body for webhook verification.
 */
public final class RazorpaySignatureVerifier {
    private static final String HMAC_SHA256 = "HmacSHA256";

    private RazorpaySignatureVerifier() {}

    public static boolean verify(String payload, String suppliedHexSignature, String secret) {
        if (payload == null || suppliedHexSignature == null || secret == null
                || suppliedHexSignature.isBlank() || secret.isBlank()) {
            return false;
        }
        try {
            byte[] expected = hmacSha256(payload, secret);
            byte[] supplied = HexFormat.of().parseHex(suppliedHexSignature);
            return supplied.length == expected.length
                    && MessageDigest.isEqual(expected, supplied);
        } catch (IllegalArgumentException ex) {
            return false;
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to calculate payment signature", ex);
        }
    }

    private static byte[] hmacSha256(String payload, String secret) throws Exception {
        Mac mac = Mac.getInstance(HMAC_SHA256);
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), HMAC_SHA256));
        return mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
    }
}
