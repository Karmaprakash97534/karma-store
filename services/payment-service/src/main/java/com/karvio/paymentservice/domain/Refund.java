package com.karvio.paymentservice.domain;

import java.time.Instant;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

/**
 * Durable refund intent. Amounts are integer paise. This aggregate does not call
 * Razorpay or mutate a Payment; those operations require a later reconciled workflow.
 */
@Document(collection = "payment_refunds")
@CompoundIndexes({
    @CompoundIndex(name = "refund_payment_idempotency_uq",
            def = "{'paymentId': 1, 'idempotencyKey': 1}", unique = true),
    @CompoundIndex(name = "refund_worker_due_idx", def = "{'status': 1, 'createdAt': 1}"),
    @CompoundIndex(name = "refund_worker_lease_idx", def = "{'status': 1, 'claimedAt': 1}"),
    @CompoundIndex(name = "refund_reconciliation_due_idx", def = "{'status': 1, 'nextAttemptAt': 1}")
})
public class Refund {
    @Id
    private String id;
    private String paymentId;
    private long amountPaise;
    private String currency;
    private String idempotencyKey;
    private RefundStatus status;
    private String providerRefundId;
    private String failureReason;
    private int processingAttempts;
    private Instant claimedAt;
    private String claimToken;
    private Instant nextAttemptAt;
    private Instant createdAt;
    private Instant updatedAt;

    protected Refund() {}

    public Refund(String paymentId, long amountPaise, String currency, String idempotencyKey) {
        if (paymentId == null || paymentId.isBlank()) {
            throw new IllegalArgumentException("paymentId is required");
        }
        if (amountPaise <= 0) throw new IllegalArgumentException("amountPaise must be positive");
        if (!"INR".equals(currency)) throw new IllegalArgumentException("Only INR refunds are supported");
        if (idempotencyKey == null || idempotencyKey.isBlank() || idempotencyKey.length() > 128) {
            throw new IllegalArgumentException("idempotencyKey is required and must be at most 128 characters");
        }
        this.paymentId = paymentId;
        this.amountPaise = amountPaise;
        this.currency = currency;
        this.idempotencyKey = idempotencyKey;
        this.status = RefundStatus.REQUESTED;
        this.createdAt = Instant.now();
        this.updatedAt = this.createdAt;
    }

    public void markProcessing() {
        if (status != RefundStatus.REQUESTED && status != RefundStatus.RECONCILIATION_REQUIRED) {
            throw new IllegalStateException("Refund cannot enter PROCESSING from " + status);
        }
        status = RefundStatus.PROCESSING;
        failureReason = null;
        nextAttemptAt = null;
        updatedAt = Instant.now();
    }

    public void attachProviderRefundId(String providerRefundId) {
        if (providerRefundId == null || providerRefundId.isBlank()) {
            throw new IllegalArgumentException("providerRefundId is required");
        }
        if (this.providerRefundId != null && !this.providerRefundId.equals(providerRefundId)) {
            throw new IllegalStateException("A different provider refund is already attached");
        }
        this.providerRefundId = providerRefundId;
        updatedAt = Instant.now();
    }

    public void markSucceeded() {
        if (status != RefundStatus.PROCESSING) {
            throw new IllegalStateException("Refund cannot succeed from " + status);
        }
        if (providerRefundId == null) {
            throw new IllegalStateException("Provider refund ID is required before success");
        }
        status = RefundStatus.SUCCEEDED;
        failureReason = null;
        nextAttemptAt = null;
        updatedAt = Instant.now();
    }

    public void markFailed(String reason) {
        if (status != RefundStatus.PROCESSING) {
            throw new IllegalStateException("Refund cannot fail from " + status);
        }
        if (reason == null || reason.isBlank()) {
            throw new IllegalArgumentException("failure reason is required");
        }
        failureReason = reason.substring(0, Math.min(reason.length(), 500));
        status = RefundStatus.FAILED;
        nextAttemptAt = null;
        updatedAt = Instant.now();
    }

    public String getId() { return id; }
    public String getPaymentId() { return paymentId; }
    public long getAmountPaise() { return amountPaise; }
    public String getCurrency() { return currency; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public RefundStatus getStatus() { return status; }
    public String getProviderRefundId() { return providerRefundId; }
    public String getFailureReason() { return failureReason; }
    public int getProcessingAttempts() { return processingAttempts; }
    public Instant getClaimedAt() { return claimedAt; }
    public String getClaimToken() { return claimToken; }
    public Instant getNextAttemptAt() { return nextAttemptAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
