package com.karvio.paymentservice.repository;

import java.util.Set;
import com.karvio.paymentservice.domain.PaymentStatus;

/** Atomic, conditional payment-state changes used by asynchronous provider callbacks. */
public interface PaymentStateTransitionRepository {
    boolean transitionFromStatuses(String providerOrderId, Set<PaymentStatus> allowedCurrentStatuses,
                                   PaymentStatus nextStatus, String providerPaymentId);
}
