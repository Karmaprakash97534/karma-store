package com.karvio.paymentservice.domain;

/** Durable lifecycle for a verified provider webhook receipt. */
public enum WebhookProcessingStatus {
    RECEIVED,
    PROCESSING,
    PROCESSED,
    RETRYABLE_FAILURE,
    DEAD_LETTER
}
