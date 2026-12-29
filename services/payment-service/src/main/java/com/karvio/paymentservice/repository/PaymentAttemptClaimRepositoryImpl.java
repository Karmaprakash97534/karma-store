package com.karvio.paymentservice.repository;

import java.time.Instant;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Repository;
import com.karvio.paymentservice.domain.Payment;

@Repository
public class PaymentAttemptClaimRepositoryImpl implements PaymentAttemptClaimRepository {
    private final MongoTemplate mongoTemplate;

    public PaymentAttemptClaimRepositoryImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    /** Atomic single-winner claim prevents concurrent API requests from creating two provider orders. */
    @Override
    public boolean claimProviderOrderCreation(String paymentId) {
        Query query = Query.query(Criteria.where("_id").is(paymentId)
                .and("providerOrderCreationAttempted").is(false)
                .and("providerOrderId").is(null));
        Update update = new Update()
                .set("providerOrderCreationAttempted", true)
                .set("updatedAt", Instant.now());
        Payment claimed = mongoTemplate.findAndModify(query, update,
                FindAndModifyOptions.options().returnNew(true), Payment.class);
        return claimed != null;
    }
}
