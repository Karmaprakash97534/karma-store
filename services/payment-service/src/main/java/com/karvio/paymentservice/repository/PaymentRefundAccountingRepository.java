package com.karvio.paymentservice.repository;

/** Atomic, idempotent refund accounting. Each reservation is identified by refundId. */
public interface PaymentRefundAccountingRepository {
    boolean reserveRefund(String paymentId, String refundId, long amountPaise);
    boolean releaseRefundReservation(String paymentId, String refundId, long amountPaise);
    boolean completeRefundReservation(String paymentId, String refundId, long amountPaise);
}
