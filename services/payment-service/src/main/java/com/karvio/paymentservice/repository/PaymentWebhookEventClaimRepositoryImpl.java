package com.karvio.paymentservice.repository;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Repository;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;
import com.karvio.paymentservice.domain.WebhookProcessingStatus;

@Repository
public class PaymentWebhookEventClaimRepositoryImpl implements PaymentWebhookEventClaimRepository {
    private final MongoTemplate mongoTemplate;

    public PaymentWebhookEventClaimRepositoryImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    /**
     * Claims one due event in a single findAndModify operation. An expired PROCESSING
     * lease can be reclaimed after a worker crash; attempts are bounded.
     */
    @Override
    public Optional<PaymentWebhookEvent> claimNextDue(Instant now, Duration lease, int maxAttempts) {
        if (now == null || lease == null || lease.isNegative() || lease.isZero()) {
            throw new IllegalArgumentException("A valid clock time and positive lease are required");
        }
        if (maxAttempts < 1) throw new IllegalArgumentException("maxAttempts must be positive");

        Instant expiredBefore = now.minus(lease);
        Query exhausted = Query.query(new Criteria().andOperator(
                Criteria.where("processingStatus").is(WebhookProcessingStatus.PROCESSING),
                Criteria.where("claimedAt").lte(expiredBefore),
                Criteria.where("processingAttempts").gte(maxAttempts)));
        mongoTemplate.updateMulti(exhausted,
                new Update().set("processingStatus", WebhookProcessingStatus.DEAD_LETTER)
                        .set("lastProcessingError", "Processing lease expired after maximum attempts")
                        .unset("claimedAt").unset("nextAttemptAt"),
                PaymentWebhookEvent.class);

        Criteria ready = new Criteria().andOperator(
                Criteria.where("processingStatus").in(WebhookProcessingStatus.RECEIVED,
                        WebhookProcessingStatus.RETRYABLE_FAILURE),
                Criteria.where("nextAttemptAt").lte(now),
                Criteria.where("processingAttempts").lt(maxAttempts));
        Criteria abandoned = new Criteria().andOperator(
                Criteria.where("processingStatus").is(WebhookProcessingStatus.PROCESSING),
                Criteria.where("claimedAt").lte(expiredBefore),
                Criteria.where("processingAttempts").lt(maxAttempts));
        Query claim = new Query(new Criteria().orOperator(ready, abandoned))
                .with(Sort.by(Sort.Direction.ASC, "receivedAt"));
        Update update = new Update().set("processingStatus", WebhookProcessingStatus.PROCESSING)
                .set("claimedAt", now).unset("nextAttemptAt").inc("processingAttempts", 1);
        PaymentWebhookEvent event = mongoTemplate.findAndModify(claim, update,
                FindAndModifyOptions.options().returnNew(true), PaymentWebhookEvent.class);
        return Optional.ofNullable(event);
    }
}
