package com.karvio.paymentservice.repository;

import java.time.Instant;
import java.util.Set;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Repository;
import com.karvio.paymentservice.domain.Payment;
import com.karvio.paymentservice.domain.PaymentStatus;

/** Mongo conditional update: only one competing webhook can win a state transition. */
@Repository
public class PaymentStateTransitionRepositoryImpl implements PaymentStateTransitionRepository {
    private final MongoTemplate mongoTemplate;

    public PaymentStateTransitionRepositoryImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public boolean transitionFromStatuses(String providerOrderId, Set<PaymentStatus> allowedCurrentStatuses,
                                          PaymentStatus nextStatus, String providerPaymentId) {
        if (providerOrderId == null || providerOrderId.isBlank()
                || allowedCurrentStatuses == null || allowedCurrentStatuses.isEmpty()
                || nextStatus == null || providerPaymentId == null || providerPaymentId.isBlank()) {
            throw new IllegalArgumentException("Payment transition arguments are required");
        }

        Criteria paymentIdMatches = new Criteria().orOperator(
                Criteria.where("providerPaymentId").exists(false),
                Criteria.where("providerPaymentId").is(null),
                Criteria.where("providerPaymentId").is(providerPaymentId));
        Query query = new Query(new Criteria().andOperator(
                Criteria.where("providerOrderId").is(providerOrderId),
                Criteria.where("status").in(allowedCurrentStatuses),
                paymentIdMatches));
        Update update = new Update()
                .set("status", nextStatus)
                .set("providerPaymentId", providerPaymentId)
                .set("updatedAt", Instant.now());
        return mongoTemplate.updateFirst(query, update, Payment.class).getModifiedCount() == 1;
    }
}
