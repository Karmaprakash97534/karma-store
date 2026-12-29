package com.karvio.paymentservice.repository;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Repository;
import com.karvio.paymentservice.domain.Refund;
import com.karvio.paymentservice.domain.RefundStatus;

/**
 * Claims refund requests with expiring leases. A provider PENDING result is moved to
 * a separately scheduled reconciliation state, not counted as a failed execution.
 */
@Repository
public class RefundClaimRepositoryImpl implements RefundClaimRepository {
    private final MongoTemplate mongoTemplate;

    public RefundClaimRepositoryImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public Optional<Refund> claimNextDue(Instant now, Duration lease, int maxAttempts) {
        if (now == null || lease == null || lease.isNegative() || lease.isZero()) {
            throw new IllegalArgumentException("A valid clock time and positive lease are required");
        }
        if (maxAttempts < 1) throw new IllegalArgumentException("maxAttempts must be positive");

        Instant expiredBefore = now.minus(lease);
        Query exhausted = Query.query(new Criteria().andOperator(
                Criteria.where("status").is(RefundStatus.PROCESSING),
                Criteria.where("claimedAt").lte(expiredBefore),
                Criteria.where("processingAttempts").gte(maxAttempts)));
        mongoTemplate.updateMulti(exhausted,
                new Update().set("status", RefundStatus.FAILED)
                        .set("failureReason", "Processing lease expired after maximum attempts")
                        .unset("claimedAt").unset("claimToken"),
                Refund.class);

        Criteria requested = Criteria.where("status").is(RefundStatus.REQUESTED);
        Criteria reconciliationDue = new Criteria().andOperator(
                Criteria.where("status").is(RefundStatus.RECONCILIATION_REQUIRED),
                Criteria.where("nextAttemptAt").lte(now));
        Criteria abandoned = new Criteria().andOperator(
                Criteria.where("status").is(RefundStatus.PROCESSING),
                Criteria.where("claimedAt").lte(expiredBefore),
                Criteria.where("processingAttempts").lt(maxAttempts));
        Query query = new Query(new Criteria().orOperator(requested, reconciliationDue, abandoned))
                .with(Sort.by(Sort.Direction.ASC, "createdAt"));
        Update update = new Update().set("status", RefundStatus.PROCESSING)
                .set("claimedAt", now).set("claimToken", UUID.randomUUID().toString())
                .inc("processingAttempts", 1).set("updatedAt", now).unset("nextAttemptAt");
        return Optional.ofNullable(mongoTemplate.findAndModify(query, update,
                FindAndModifyOptions.options().returnNew(true), Refund.class));
    }

    @Override
    public boolean attachProviderRefundId(String refundId, String claimToken,
                                          String providerRefundId, Instant updatedAt) {
        requireClaim(refundId, claimToken);
        if (providerRefundId == null || providerRefundId.isBlank() || updatedAt == null) {
            throw new IllegalArgumentException("providerRefundId and updatedAt are required");
        }
        Query query = Query.query(new Criteria().andOperator(
                activeClaimCriteria(refundId, claimToken),
                new Criteria().orOperator(
                        Criteria.where("providerRefundId").exists(false),
                        Criteria.where("providerRefundId").is(null),
                        Criteria.where("providerRefundId").is(providerRefundId))));
        Update update = new Update().set("providerRefundId", providerRefundId).set("updatedAt", updatedAt);
        return mongoTemplate.updateFirst(query, update, Refund.class).getModifiedCount() == 1;
    }

    @Override
    public boolean scheduleReconciliation(String refundId, String claimToken,
                                          Instant nextAttemptAt, Instant updatedAt) {
        requireClaim(refundId, claimToken);
        if (nextAttemptAt == null || updatedAt == null || nextAttemptAt.isBefore(updatedAt)) {
            throw new IllegalArgumentException("A reconciliation time at or after updatedAt is required");
        }
        Query query = Query.query(new Criteria().andOperator(
                activeClaimCriteria(refundId, claimToken),
                Criteria.where("providerRefundId").exists(true).nin(null, "")));
        Update update = new Update().set("status", RefundStatus.RECONCILIATION_REQUIRED)
                .set("nextAttemptAt", nextAttemptAt).set("updatedAt", updatedAt)
                .unset("claimedAt").unset("claimToken").unset("failureReason");
        return mongoTemplate.updateFirst(query, update, Refund.class).getModifiedCount() == 1;
    }

    @Override
    public boolean markSucceeded(String refundId, String claimToken, Instant updatedAt) {
        requireClaim(refundId, claimToken);
        if (updatedAt == null) throw new IllegalArgumentException("updatedAt is required");
        Query query = Query.query(new Criteria().andOperator(
                activeClaimCriteria(refundId, claimToken),
                Criteria.where("providerRefundId").exists(true).nin(null, "")));
        Update update = new Update().set("status", RefundStatus.SUCCEEDED)
                .set("updatedAt", updatedAt).unset("claimedAt").unset("claimToken")
                .unset("nextAttemptAt").unset("failureReason");
        return mongoTemplate.updateFirst(query, update, Refund.class).getModifiedCount() == 1;
    }

    @Override
    public boolean markFailed(String refundId, String claimToken, String reason, Instant updatedAt) {
        requireClaim(refundId, claimToken);
        if (reason == null || reason.isBlank() || updatedAt == null) {
            throw new IllegalArgumentException("reason and updatedAt are required");
        }
        Query query = activeClaim(refundId, claimToken);
        Update update = new Update().set("status", RefundStatus.FAILED)
                .set("failureReason", reason.substring(0, Math.min(500, reason.length())))
                .set("updatedAt", updatedAt).unset("claimedAt").unset("claimToken").unset("nextAttemptAt");
        return mongoTemplate.updateFirst(query, update, Refund.class).getModifiedCount() == 1;
    }

    private Criteria activeClaimCriteria(String refundId, String claimToken) {
        return new Criteria().andOperator(
                Criteria.where("_id").is(refundId),
                Criteria.where("status").is(RefundStatus.PROCESSING),
                Criteria.where("claimToken").is(claimToken));
    }

    private Query activeClaim(String refundId, String claimToken) {
        return Query.query(activeClaimCriteria(refundId, claimToken));
    }

    private void requireClaim(String refundId, String claimToken) {
        if (refundId == null || refundId.isBlank() || claimToken == null || claimToken.isBlank()) {
            throw new IllegalArgumentException("refundId and claimToken are required");
        }
    }
}
