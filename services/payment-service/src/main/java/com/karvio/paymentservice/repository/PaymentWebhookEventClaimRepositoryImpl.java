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
import com.karvio.paymentservice.domain.PaymentWebhookEvent;
import com.karvio.paymentservice.domain.WebhookProcessingStatus;

@Repository
public class PaymentWebhookEventClaimRepositoryImpl implements PaymentWebhookEventClaimRepository {
    private final MongoTemplate mongoTemplate;

    public PaymentWebhookEventClaimRepositoryImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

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
                        .unset("claimedAt").unset("claimToken").unset("nextAttemptAt"),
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
                .set("claimedAt", now).set("claimToken", UUID.randomUUID().toString())
                .unset("nextAttemptAt").inc("processingAttempts", 1);
        PaymentWebhookEvent event = mongoTemplate.findAndModify(claim, update,
                FindAndModifyOptions.options().returnNew(true), PaymentWebhookEvent.class);
        return Optional.ofNullable(event);
    }

    @Override
    public boolean markProcessed(String eventId, String claimToken, Instant processedAt) {
        requireClaim(eventId, claimToken);
        if (processedAt == null) throw new IllegalArgumentException("processedAt is required");
        Query query = activeClaim(eventId, claimToken);
        Update update = new Update().set("processingStatus", WebhookProcessingStatus.PROCESSED)
                .set("processedAt", processedAt).unset("claimedAt").unset("claimToken")
                .unset("lastProcessingError");
        return mongoTemplate.updateFirst(query, update, PaymentWebhookEvent.class).getModifiedCount() == 1;
    }

    @Override
    public boolean markRetryableFailure(String eventId, String claimToken, String error, Instant nextAttemptAt) {
        requireClaim(eventId, claimToken);
        if (error == null || error.isBlank() || nextAttemptAt == null) {
            throw new IllegalArgumentException("error and nextAttemptAt are required");
        }
        Query query = activeClaim(eventId, claimToken);
        Update update = new Update().set("processingStatus", WebhookProcessingStatus.RETRYABLE_FAILURE)
                .set("lastProcessingError", error).set("nextAttemptAt", nextAttemptAt)
                .unset("claimedAt").unset("claimToken");
        return mongoTemplate.updateFirst(query, update, PaymentWebhookEvent.class).getModifiedCount() == 1;
    }

    @Override
    public boolean markDeadLetter(String eventId, String claimToken, String error) {
        requireClaim(eventId, claimToken);
        if (error == null || error.isBlank()) throw new IllegalArgumentException("error is required");
        Query query = activeClaim(eventId, claimToken);
        Update update = new Update().set("processingStatus", WebhookProcessingStatus.DEAD_LETTER)
                .set("lastProcessingError", error).unset("claimedAt").unset("claimToken")
                .unset("nextAttemptAt");
        return mongoTemplate.updateFirst(query, update, PaymentWebhookEvent.class).getModifiedCount() == 1;
    }

    private Query activeClaim(String eventId, String claimToken) {
        return Query.query(new Criteria().andOperator(
                Criteria.where("eventId").is(eventId),
                Criteria.where("processingStatus").is(WebhookProcessingStatus.PROCESSING),
                Criteria.where("claimToken").is(claimToken)));
    }

    private void requireClaim(String eventId, String claimToken) {
        if (eventId == null || eventId.isBlank() || claimToken == null || claimToken.isBlank()) {
            throw new IllegalArgumentException("eventId and claimToken are required");
        }
    }
}
