package com.karvio.paymentservice.repository;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.MongoDBContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import com.karvio.paymentservice.domain.Payment;
import com.karvio.paymentservice.domain.PaymentStatus;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;
import com.karvio.paymentservice.domain.WebhookProcessingStatus;
import com.mongodb.client.MongoClients;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.SimpleMongoClientDatabaseFactory;

/**
 * Real MongoDB tests for atomic claims, lease fencing, and payment state transitions.
 * Docker-backed tests are skipped automatically on hosts without Docker.
 */
@Testcontainers(disabledWithoutDocker = true)
class PaymentMongoConcurrencyIntegrationTest {
    @Container
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:7.0");

    private static com.mongodb.client.MongoClient client;
    private static MongoTemplate mongo;
    private PaymentWebhookEventClaimRepositoryImpl eventClaims;
    private PaymentStateTransitionRepositoryImpl paymentTransitions;

    @org.junit.jupiter.api.BeforeAll
    static void connect() {
        client = MongoClients.create(MONGO.getReplicaSetUrl());
        mongo = new MongoTemplate(new SimpleMongoClientDatabaseFactory(client, "karvio_payment_it"));
    }

    @AfterAll
    static void close() {
        if (client != null) client.close();
    }

    @BeforeEach
    void cleanCollections() {
        mongo.dropCollection(PaymentWebhookEvent.class);
        mongo.dropCollection(Payment.class);
        eventClaims = new PaymentWebhookEventClaimRepositoryImpl(mongo);
        paymentTransitions = new PaymentStateTransitionRepositoryImpl(mongo);
    }

    @Test
    void concurrentWorkersCannotClaimTheSameWebhookMoreThanOnce() throws Exception {
        Instant now = Instant.parse("2026-12-30T10:00:00Z");
        mongo.save(new PaymentWebhookEvent("evt-concurrent", "payment.captured", "{}", now));

        int workers = 16;
        ExecutorService pool = Executors.newFixedThreadPool(workers);
        CountDownLatch ready = new CountDownLatch(workers);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Callable<Optional<PaymentWebhookEvent>>> tasks = new ArrayList<>();
            for (int i = 0; i < workers; i++) {
                tasks.add(() -> {
                    ready.countDown();
                    start.await();
                    return eventClaims.claimNextDue(now, Duration.ofMinutes(2), 8);
                });
            }
            List<Future<Optional<PaymentWebhookEvent>>> futures = new ArrayList<>();
            for (Callable<Optional<PaymentWebhookEvent>> task : tasks) futures.add(pool.submit(task));
            ready.await();
            start.countDown();

            long successfulClaims = 0;
            for (Future<Optional<PaymentWebhookEvent>> future : futures) {
                if (future.get().isPresent()) successfulClaims++;
            }
            assertEquals(1, successfulClaims, "Mongo findAndModify must grant one worker the claim");
            PaymentWebhookEvent stored = mongo.findOne(org.springframework.data.mongodb.core.query.Query.query(\n                    org.springframework.data.mongodb.core.query.Criteria.where("eventId").is("evt-concurrent")),\n                    PaymentWebhookEvent.class);
            assertNotNull(stored);
            assertEquals(1, stored.getProcessingAttempts());
            assertEquals(WebhookProcessingStatus.PROCESSING, stored.getProcessingStatus());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void expiredLeaseCanBeReclaimedButOldWorkerIsFencedOut() {
        Instant firstClaimAt = Instant.parse("2026-12-30T10:00:00Z");
        mongo.save(new PaymentWebhookEvent("evt-lease", "payment.captured", "{}", firstClaimAt));

        PaymentWebhookEvent first = eventClaims.claimNextDue(firstClaimAt, Duration.ofMinutes(2), 8).orElseThrow();
        PaymentWebhookEvent second = eventClaims.claimNextDue(firstClaimAt.plus(Duration.ofMinutes(3)),
                Duration.ofMinutes(2), 8).orElseThrow();

        assertNotEquals(first.getClaimToken(), second.getClaimToken());
        assertFalse(eventClaims.markProcessed("evt-lease", first.getClaimToken(), firstClaimAt.plusSeconds(181)),
                "stale worker must not complete a reclaimed event");
        assertTrue(eventClaims.markProcessed("evt-lease", second.getClaimToken(), firstClaimAt.plusSeconds(182)));
        assertEquals(WebhookProcessingStatus.PROCESSED,
                mongo.findById("evt-lease", PaymentWebhookEvent.class).getProcessingStatus());
    }

    @Test
    void capturedPaymentCannotBeDowngradedByLateFailure() {
        Payment payment = new Payment("order-atomic", "customer-1", 459900, "INR", "idem-atomic");
        payment.attachProviderOrder("rzp_order_atomic");
        mongo.save(payment);

        assertTrue(paymentTransitions.transitionFromStatuses("rzp_order_atomic",
                Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED),
                PaymentStatus.CAPTURED, "rzp_pay_atomic"));
        assertFalse(paymentTransitions.transitionFromStatuses("rzp_order_atomic",
                Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED),
                PaymentStatus.FAILED, "rzp_pay_atomic"));

        Payment stored = mongo.findById(payment.getId(), Payment.class);
        assertEquals(PaymentStatus.CAPTURED, stored.getStatus());
        assertEquals("rzp_pay_atomic", stored.getProviderPaymentId());
    }

    @Test
    void competingProviderPaymentIdCannotOverwriteExistingPayment() {
        Payment payment = new Payment("order-provider-id", "customer-1", 9900, "INR", "idem-provider-id");
        payment.attachProviderOrder("rzp_order_provider_id");
        payment.attachProviderPayment("rzp_pay_original");
        payment.transitionTo(PaymentStatus.AUTHORIZED);
        mongo.save(payment);

        assertFalse(paymentTransitions.transitionFromStatuses("rzp_order_provider_id",
                Set.of(PaymentStatus.AUTHORIZED), PaymentStatus.CAPTURED, "rzp_pay_attacker"));
        Payment stored = mongo.findById(payment.getId(), Payment.class);
        assertEquals(PaymentStatus.AUTHORIZED, stored.getStatus());
        assertEquals("rzp_pay_original", stored.getProviderPaymentId());
    }
}
