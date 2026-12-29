package com.karvio.paymentservice.repository;

import java.time.Instant;
import java.util.List;
import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.BasicQuery;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Repository;
import com.karvio.paymentservice.domain.Payment;

/** Uses MongoDB conditional updates so concurrent refund requests cannot over-reserve a payment. */
@Repository
public class PaymentRefundAccountingRepositoryImpl implements PaymentRefundAccountingRepository {
    private final MongoTemplate mongoTemplate;

    public PaymentRefundAccountingRepositoryImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public boolean reserveRefund(String paymentId, long amountPaise) {
        validate(paymentId, amountPaise);
        Document committed = new Document("$ifNull", List.of("$refundedAmountPaise", 0));
        Document pending = new Document("$ifNull", List.of("$pendingRefundAmountPaise", 0));
        Document total = new Document("$add", List.of(committed, pending, amountPaise));
        Document withinCapturedAmount = new Document("$lte", List.of(total, "$amountPaise"));
        Document filter = new Document("_id", paymentId)
                .append("status", new Document("$in", List.of("CAPTURED", "PARTIALLY_REFUNDED", "REFUND_PENDING")))
                .append("$expr", withinCapturedAmount);
        Query query = new BasicQuery(filter);
        Update update = new Update().inc("pendingRefundAmountPaise", amountPaise).set("updatedAt", Instant.now());
        return mongoTemplate.updateFirst(query, update, Payment.class).getModifiedCount() == 1;
    }

    @Override
    public boolean releaseRefundReservation(String paymentId, long amountPaise) {
        validate(paymentId, amountPaise);
        Query query = Query.query(Criteria.where("_id").is(paymentId).and("pendingRefundAmountPaise").gte(amountPaise));
        Update update = new Update().inc("pendingRefundAmountPaise", -amountPaise).set("updatedAt", Instant.now());
        return mongoTemplate.updateFirst(query, update, Payment.class).getModifiedCount() == 1;
    }

    @Override
    public boolean completeRefundReservation(String paymentId, long amountPaise) {
        validate(paymentId, amountPaise);
        Query query = Query.query(Criteria.where("_id").is(paymentId).and("pendingRefundAmountPaise").gte(amountPaise));
        Update update = new Update().inc("pendingRefundAmountPaise", -amountPaise)
                .inc("refundedAmountPaise", amountPaise).set("updatedAt", Instant.now());
        return mongoTemplate.updateFirst(query, update, Payment.class).getModifiedCount() == 1;
    }

    private static void validate(String paymentId, long amountPaise) {
        if (paymentId == null || paymentId.isBlank() || amountPaise <= 0) {
            throw new IllegalArgumentException("paymentId and positive refund amount are required");
        }
    }
}
