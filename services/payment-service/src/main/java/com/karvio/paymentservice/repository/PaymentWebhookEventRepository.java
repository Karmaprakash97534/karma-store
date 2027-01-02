package com.karvio.paymentservice.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;

public interface PaymentWebhookEventRepository extends MongoRepository<PaymentWebhookEvent, String>,
        PaymentWebhookEventClaimRepository {
}
