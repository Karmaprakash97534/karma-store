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
import com.karvio.paymentservice.domain.Payment;
import com.karvio.paymentservice.domain.PaymentStatus;
import com.karvio.paymentservice.domain.PaymentWebhookEvent;
import com.karvio.paymentservice.domain.WebhookProcessingStatus;
import com.mongodb.client.MongoClients;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.SimpleMongoClientDatabaseFactory;

/**
 * Real MongoDB tests for atomic claims, lease fencing, and payment state transitions.
 * CI supplies a MongoDB service; local runs can use MONGODB_URI or localhost.
 */
class PaymentMongoConcurrencyIntegrationTest {
    private static com.mongodb.client.MongoClient client;
    private static MongoTemplate mongo;
    private PaymentWebhookEventClaimRepositoryImpl eventClaims;
    private PaymentStateTransitionRepositoryImpl paymentTransitions;

    @org.junit.jupiter.api.BeforeAll
    static void connect() {
        String uri = System.getenv().getOrDefault("MONGODB_URI", "mongodb://127.0.0.1:27017/karvio_payment_it");
        client = MongoClients.create(uri);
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
            PaymentWebhookEvent stored = mongo.findOne(org.springframework.data.mongodb.core.query.Query.query(
                    org.springframework.data.mongodb.core.query.Criteria.where("eventId").is("evt-concurrent")),
                    PaymentWebhookEvent.class);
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
                mongo.findOne(org.springframework.data.mongodb.core.query.Query.query(
                        org.springframework.data.mongodb.core.query.Criteria.where("eventId").is("evt-lease")),
                        PaymentWebhookEvent.class).getProcessingStatus());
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

    @Test
    void duplicateCaptureIsIgnoredAfterPaymentIsAlreadyCaptured() {
        Payment payment = new Payment("order-duplicate-capture", "customer-1", 459900, "INR", "idem-duplicate-capture");
        payment.attachProviderOrder("rzp_order_duplicate_capture");
        mongo.save(payment);

        Set<PaymentStatus> capturable = Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED);
        assertTrue(paymentTransitions.transitionFromStatuses("rzp_order_duplicate_capture",
                capturable, PaymentStatus.CAPTURED, "rzp_pay_duplicate_capture"));
        assertFalse(paymentTransitions.transitionFromStatuses("rzp_order_duplicate_capture",
                capturable, PaymentStatus.CAPTURED, "rzp_pay_duplicate_capture"),
                "duplicate capture must not produce a second state transition");

        Payment stored = mongo.findById(payment.getId(), Payment.class);
        assertEquals(PaymentStatus.CAPTURED, stored.getStatus());
        assertEquals("rzp_pay_duplicate_capture", stored.getProviderPaymentId());
    }

    @Test
    void refundedPaymentCannotReturnToCaptured() {
        Payment payment = new Payment("order-refunded", "customer-1", 459900, "INR", "idem-refunded");
        payment.attachProviderOrder("rzp_order_refunded");
        payment.attachProviderPayment("rzp_pay_refunded");
        payment.transitionTo(PaymentStatus.CAPTURED);
        payment.transitionTo(PaymentStatus.REFUND_PENDING);
        payment.transitionTo(PaymentStatus.REFUNDED);
        mongo.save(payment);

        assertFalse(paymentTransitions.transitionFromStatuses("rzp_order_refunded",
                Set.of(PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED),
                PaymentStatus.CAPTURED, "rzp_pay_refunded"));

        Payment stored = mongo.findById(payment.getId(), Payment.class);
        assertEquals(PaymentStatus.REFUNDED, stored.getStatus());
    }

}
