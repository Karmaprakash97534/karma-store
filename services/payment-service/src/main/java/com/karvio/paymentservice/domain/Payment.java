package com.karvio.paymentservice.domain;

import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

/** Payment aggregate. Amounts are stored as integer minor units (paise), never floating point. */
@Document(collection = "payments")
@CompoundIndexes({
    @CompoundIndex(name = "payment_order_idempotency_uq",
        def = "{'orderId': 1, 'idempotencyKey': 1}", unique = true)
})
public class Payment {
    @Id
    private String id;
    @Indexed
    private String orderId;
    @Indexed
    private String customerId;
    private long amountPaise;
    private long refundedAmountPaise;
    private long pendingRefundAmountPaise;
    /** Active refundId -> reserved paise; removed atomically on terminal accounting. */
    private Map<String, Long> refundReservations = new HashMap<>();
    /** Permanent refund operation IDs; retained after release or completion to prevent reuse. */
    private Set<String> refundOperationIds = new HashSet<>();
    private String currency;
    private PaymentStatus status;
    private String provider;
    private String providerOrderId;
    private String providerPaymentId;
    private String idempotencyKey;
    private boolean providerOrderCreationAttempted;
    private Instant createdAt;
    private Instant updatedAt;

    protected Payment() {}

    public Payment(String orderId, String customerId, long amountPaise,
                   String currency, String idempotencyKey) {
        if (orderId == null || orderId.isBlank()) throw new IllegalArgumentException("orderId is required");
        if (customerId == null || customerId.isBlank()) throw new IllegalArgumentException("customerId is required");
        if (amountPaise <= 0) throw new IllegalArgumentException("amountPaise must be positive");
        if (!"INR".equals(currency)) throw new IllegalArgumentException("Only INR is supported");
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new IllegalArgumentException("idempotencyKey is required");
        this.orderId = orderId;
        this.customerId = customerId;
        this.amountPaise = amountPaise;
        this.refundedAmountPaise = 0L;
        this.pendingRefundAmountPaise = 0L;
        this.refundReservations = new HashMap<>();
        this.refundOperationIds = new HashSet<>();
        this.currency = currency;
        this.idempotencyKey = idempotencyKey;
        this.status = PaymentStatus.CREATED;
        this.provider = "RAZORPAY";
        this.createdAt = Instant.now();
        this.updatedAt = this.createdAt;
    }

    public void attachProviderOrder(String providerOrderId) {
        if (providerOrderId == null || providerOrderId.isBlank()) {
            throw new IllegalArgumentException("providerOrderId is required");
        }
        if (this.providerOrderId != null && !this.providerOrderId.equals(providerOrderId)) {
            throw new IllegalStateException("Provider order is already attached");
        }
        this.providerOrderId = providerOrderId;
        this.updatedAt = Instant.now();
    }

    public void transitionTo(PaymentStatus next) {
        if (next == null) throw new IllegalArgumentException("next status is required");
        boolean allowed = switch (this.status) {
            case CREATED -> next == PaymentStatus.AUTHORIZED || next == PaymentStatus.CAPTURED || next == PaymentStatus.FAILED;
            case AUTHORIZED -> next == PaymentStatus.CAPTURED || next == PaymentStatus.FAILED;
            case CAPTURED -> next == PaymentStatus.REFUND_PENDING;
            case REFUND_PENDING -> next == PaymentStatus.PARTIALLY_REFUNDED || next == PaymentStatus.REFUNDED;
            case PARTIALLY_REFUNDED -> next == PaymentStatus.REFUND_PENDING || next == PaymentStatus.REFUNDED;
            case FAILED, REFUNDED -> false;
        };
        if (!allowed) throw new IllegalStateException("Invalid payment transition: " + status + " -> " + next);
        this.status = next;
        this.updatedAt = Instant.now();
    }

    public void attachProviderPayment(String providerPaymentId) {
        if (providerPaymentId == null || providerPaymentId.isBlank()) {
            throw new IllegalArgumentException("providerPaymentId is required");
        }
        if (this.providerPaymentId != null && !this.providerPaymentId.equals(providerPaymentId)) {
            throw new IllegalStateException("Provider payment is already attached");
        }
        this.providerPaymentId = providerPaymentId;
        this.updatedAt = Instant.now();
    }

    public String getId() { return id; }
    public String getOrderId() { return orderId; }
    public String getCustomerId() { return customerId; }
    public long getAmountPaise() { return amountPaise; }
    public long getRefundedAmountPaise() { return refundedAmountPaise; }
    public long getPendingRefundAmountPaise() { return pendingRefundAmountPaise; }
    public Map<String, Long> getRefundReservations() { return refundReservations; }
    public Set<String> getRefundOperationIds() { return refundOperationIds; }
    public String getCurrency() { return currency; }
    public PaymentStatus getStatus() { return status; }
    public String getProvider() { return provider; }
    public String getProviderOrderId() { return providerOrderId; }
    public String getProviderPaymentId() { return providerPaymentId; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public boolean isProviderOrderCreationAttempted() { return providerOrderCreationAttempted; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
