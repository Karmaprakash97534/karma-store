package com.karvio.paymentservice.repository;

/** Atomic refund accounting. Pending reservations count against the captured amount. */
public interface PaymentRefundAccountingRepository {
    boolean reserveRefund(String paymentId, long amountPaise);
    boolean releaseRefundReservation(String paymentId, long amountPaise);
    boolean completeRefundReservation(String paymentId, long amountPaise);
}
