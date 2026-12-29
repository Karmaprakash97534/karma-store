package com.karvio.paymentservice.provider;

/** Provider failure that must be reconciled before an ambiguous operation is retried. */
public class RefundProviderException extends RuntimeException {
    public RefundProviderException(String message) {
        super(message);
    }

    public RefundProviderException(String message, Throwable cause) {
        super(message, cause);
    }
}
