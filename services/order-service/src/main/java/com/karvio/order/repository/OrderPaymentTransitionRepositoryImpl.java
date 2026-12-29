package com.karvio.order.repository;

import java.time.Instant;
import java.util.Set;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Repository;
import com.karvio.order.model.OrderDocument;
import com.karvio.order.model.OrderPaymentStatus;

@Repository
public class OrderPaymentTransitionRepositoryImpl implements OrderPaymentTransitionRepository {
    private final MongoTemplate mongoTemplate;

    public OrderPaymentTransitionRepositoryImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public boolean transitionPaymentStatus(String orderId, Set<OrderPaymentStatus> allowedStatuses,
                                           OrderPaymentStatus nextStatus, String providerPaymentId) {
        if (orderId == null || orderId.isBlank() || allowedStatuses == null || allowedStatuses.isEmpty()
                || nextStatus == null || providerPaymentId == null || providerPaymentId.isBlank()) {
            throw new IllegalArgumentException("Payment transition arguments are required");
        }
        Criteria paymentIdMatches = new Criteria().orOperator(
                Criteria.where("providerPaymentId").exists(false),
                Criteria.where("providerPaymentId").is(null),
                Criteria.where("providerPaymentId").is(providerPaymentId));
        Query query = new Query(new Criteria().andOperator(
                Criteria.where("_id").is(orderId),
                Criteria.where("paymentStatus").in(allowedStatuses),
                paymentIdMatches));
        Update update = new Update()
                .set("paymentStatus", nextStatus)
                .set("providerPaymentId", providerPaymentId)
                .set("updatedAt", Instant.now());
        return mongoTemplate.updateFirst(query, update, OrderDocument.class).getModifiedCount() == 1;
    }
}
