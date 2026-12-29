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

/**
 * Conditional MongoDB updates prevent over-refunding and make each refund reservation
 * single-use. A refundId marker is removed only by its one successful terminal accounting update.
 */
@Repository
public class PaymentRefundAccountingRepositoryImpl implements PaymentRefundAccountingRepository {
    private final MongoTemplate mongoTemplate;

    public PaymentRefundAccountingRepositoryImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public boolean reserveRefund(String paymentId, String refundId, long amountPaise) {
        validate(paymentId, refundId, amountPaise);
        Document committed = new Document("$ifNull", List.of("$refundedAmountPaise", 0));
        Document pending = new Document("$ifNull", List.of("$pendingRefundAmountPaise", 0));
        Document total = new Document("$add", List.of(committed, pending, amountPaise));
        Document withinCapturedAmount = new Document("$lte", List.of(total, "$amountPaise"));
        String reservationPath = "refundReservations." + refundId;
        Document filter = new Document("_id", paymentId)
                .append("status", new Document("$in", List.of("CAPTURED", "PARTIALLY_REFUNDED", "REFUND_PENDING")))
                .append(reservationPath, new Document("$exists", false))
                .append("refundOperationIds", new Document("$ne", refundId))
                .append("$expr", withinCapturedAmount);
        Update update = new Update().inc("pendingRefundAmountPaise", amountPaise)
                .set(reservationPath, amountPaise).addToSet("refundOperationIds", refundId)
                .set("updatedAt", Instant.now());
        return mongoTemplate.updateFirst(new BasicQuery(filter), update, Payment.class).getModifiedCount() == 1;
    }

    @Override
    public boolean releaseRefundReservation(String paymentId, String refundId, long amountPaise) {
        validate(paymentId, refundId, amountPaise);
        String reservationPath = "refundReservations." + refundId;
        Query query = Query.query(Criteria.where("_id").is(paymentId)
                .and(reservationPath).is(amountPaise)
                .and("pendingRefundAmountPaise").gte(amountPaise));
        Update update = new Update().unset(reservationPath)
                .inc("pendingRefundAmountPaise", -amountPaise).set("updatedAt", Instant.now());
        return mongoTemplate.updateFirst(query, update, Payment.class).getModifiedCount() == 1;
    }

    @Override
    public boolean completeRefundReservation(String paymentId, String refundId, long amountPaise) {
        validate(paymentId, refundId, amountPaise);
        String reservationPath = "refundReservations." + refundId;
        Query query = Query.query(Criteria.where("_id").is(paymentId)
                .and(reservationPath).is(amountPaise)
                .and("pendingRefundAmountPaise").gte(amountPaise));
        Update update = new Update().unset(reservationPath)
                .inc("pendingRefundAmountPaise", -amountPaise)
                .inc("refundedAmountPaise", amountPaise).set("updatedAt", Instant.now());
        return mongoTemplate.updateFirst(query, update, Payment.class).getModifiedCount() == 1;
    }

    private static void validate(String paymentId, String refundId, long amountPaise) {
        if (paymentId == null || paymentId.isBlank() || amountPaise <= 0
                || refundId == null || !refundId.matches("[A-Za-z0-9_-]{1,128}")) {
            throw new IllegalArgumentException("paymentId, a safe refundId and positive refund amount are required");
        }
    }
}
