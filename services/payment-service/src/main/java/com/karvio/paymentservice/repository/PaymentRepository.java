package com.karvio.paymentservice.repository;

import java.util.Optional;
import org.springframework.data.mongodb.repository.MongoRepository;
import com.karvio.paymentservice.domain.Payment;

public interface PaymentRepository extends MongoRepository<Payment, String>,
        PaymentAttemptClaimRepository, PaymentStateTransitionRepository {
    Optional<Payment> findByOrderIdAndIdempotencyKey(String orderId, String idempotencyKey);
    Optional<Payment> findByProviderOrderId(String providerOrderId);
    Optional<Payment> findByProviderPaymentId(String providerPaymentId);
    Optional<Payment> findByIdAndCustomerId(String id, String customerId);
}
