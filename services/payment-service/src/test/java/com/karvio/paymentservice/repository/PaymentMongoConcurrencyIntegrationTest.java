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
import com.karvio.paymentservice.domain.Refund;
import com.karvio.paymentservice.domain.RefundStatus;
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
    private PaymentRefundAccountingRepositoryImpl refundAccounting;
    private RefundClaimRepositoryImpl refundClaims;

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
        mongo.dropCollection(Refund.class);
        mongo.dropCollection(Payment.class);
        eventClaims = new PaymentWebhookEventClaimRepositoryImpl(mongo);
        paymentTransitions = new PaymentStateTransitionRepositoryImpl(mongo);
        refundAccounting = new PaymentRefundAccountingRepositoryImpl(mongo);
        refundClaims = new RefundClaimRepositoryImpl(mongo);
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
    void concurrentRefundReservationsNeverExceedCapturedAmount() throws Exception {
        Payment payment = new Payment("order-refund-limit", "customer-1", 10000, "INR", "idem-refund-limit");
        payment.transitionTo(PaymentStatus.CAPTURED);
        mongo.save(payment);

        int workers = 10;
        ExecutorService pool = Executors.newFixedThreadPool(workers);
        CountDownLatch ready = new CountDownLatch(workers);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Callable<Boolean>> tasks = new ArrayList<>();
            for (int i = 0; i < workers; i++) {
                final int workerId = i;
                tasks.add(() -> {
                    ready.countDown();
                    start.await();
                    return refundAccounting.reserveRefund(payment.getId(), "refund-concurrent-" + workerId, 2000);
                });
            }
            List<Future<Boolean>> futures = new ArrayList<>();
            for (Callable<Boolean> task : tasks) futures.add(pool.submit(task));
            ready.await();
            start.countDown();
            long accepted = 0;
            for (Future<Boolean> future : futures) if (future.get()) accepted++;
            assertEquals(5, accepted, "only five 2,000-paise reservations fit in a 10,000-paise payment");
            Payment stored = mongo.findById(payment.getId(), Payment.class);
            assertEquals(10000L, stored.getPendingRefundAmountPaise());
            assertEquals(0L, stored.getRefundedAmountPaise());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void completingAndReleasingReservationsKeepRefundLedgerConsistent() {
        Payment payment = new Payment("order-refund-ledger", "customer-1", 10000, "INR", "idem-refund-ledger");
        payment.transitionTo(PaymentStatus.CAPTURED);
        mongo.save(payment);

        assertTrue(refundAccounting.reserveRefund(payment.getId(), "refund-ledger-a", 3000));
        assertFalse(refundAccounting.reserveRefund(payment.getId(), "refund-ledger-a", 3000),
                "the same refund identity must not reserve twice");
        assertTrue(refundAccounting.completeRefundReservation(payment.getId(), "refund-ledger-a", 3000));
        assertFalse(refundAccounting.reserveRefund(payment.getId(), "refund-ledger-a", 3000),
                "a completed refund identity must never be reused");
        assertTrue(refundAccounting.reserveRefund(payment.getId(), "refund-ledger-b", 2000));
        assertFalse(refundAccounting.releaseRefundReservation(payment.getId(), "refund-ledger-a", 2000),
                "one refund must not release another refund's reservation");
        assertTrue(refundAccounting.releaseRefundReservation(payment.getId(), "refund-ledger-b", 2000));
        assertFalse(refundAccounting.reserveRefund(payment.getId(), "refund-ledger-b", 2000),
                "a released refund identity must never be reused");

        Payment stored = mongo.findById(payment.getId(), Payment.class);
        assertEquals(3000L, stored.getRefundedAmountPaise());
        assertEquals(0L, stored.getPendingRefundAmountPaise());
        assertFalse(refundAccounting.releaseRefundReservation(payment.getId(), "refund-ledger-b", 2000));
        assertFalse(refundAccounting.completeRefundReservation(payment.getId(), "refund-ledger-a", 3000));
    }

    @Test
    void concurrentCompletionAndReleaseForSameRefundCanOnlyWinOnce() throws Exception {
        Payment payment = new Payment("order-refund-terminal-race", "customer-1", 5000, "INR", "idem-refund-terminal-race");
        payment.transitionTo(PaymentStatus.CAPTURED);
        mongo.save(payment);
        assertTrue(refundAccounting.reserveRefund(payment.getId(), "refund-terminal-race", 2500));

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Callable<Boolean> complete = () -> {
                ready.countDown();
                start.await();
                return refundAccounting.completeRefundReservation(payment.getId(), "refund-terminal-race", 2500);
            };
            Callable<Boolean> release = () -> {
                ready.countDown();
                start.await();
                return refundAccounting.releaseRefundReservation(payment.getId(), "refund-terminal-race", 2500);
            };
            Future<Boolean> completed = pool.submit(complete);
            Future<Boolean> released = pool.submit(release);
            ready.await();
            start.countDown();

            int winners = (completed.get() ? 1 : 0) + (released.get() ? 1 : 0);
            assertEquals(1, winners, "only one terminal action may consume a refund reservation");
            Payment stored = mongo.findById(payment.getId(), Payment.class);
            assertTrue(stored.getPendingRefundAmountPaise() == 0L);
            assertTrue(stored.getRefundedAmountPaise() == 0L || stored.getRefundedAmountPaise() == 2500L);
            assertFalse(refundAccounting.reserveRefund(payment.getId(), "refund-terminal-race", 2500),
                    "the refund identity must remain consumed whichever terminal operation wins");
        } finally {
            pool.shutdownNow();
        }
    }


    @Test
    void concurrentWorkersCannotClaimSameRefundMoreThanOnce() throws Exception {
        Instant now = Instant.parse("2026-12-30T10:00:00Z");
        mongo.save(new Refund("payment-refund-claim", 2500, "INR", "refund-claim-key"));
        int workers = 12;
        ExecutorService pool = Executors.newFixedThreadPool(workers);
        CountDownLatch ready = new CountDownLatch(workers);
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Callable<Optional<Refund>>> tasks = new ArrayList<>();
            for (int i = 0; i < workers; i++) tasks.add(() -> {
                ready.countDown(); start.await();
                return refundClaims.claimNextDue(now, Duration.ofMinutes(2), 5);
            });
            List<Future<Optional<Refund>>> futures = new ArrayList<>();
            for (Callable<Optional<Refund>> task : tasks) futures.add(pool.submit(task));
            ready.await(); start.countDown();
            long winners = 0;
            for (Future<Optional<Refund>> future : futures) if (future.get().isPresent()) winners++;
            assertEquals(1, winners);
            Refund stored = mongo.findOne(org.springframework.data.mongodb.core.query.Query.query(
                    org.springframework.data.mongodb.core.query.Criteria.where("idempotencyKey").is("refund-claim-key")),
                    Refund.class);
            assertEquals(RefundStatus.PROCESSING, stored.getStatus());
            assertEquals(1, stored.getProcessingAttempts());
            assertNotNull(stored.getClaimToken());
        } finally { pool.shutdownNow(); }
    }

    @Test
    void expiredRefundLeaseCanBeReclaimedAndStaleWorkerIsFencedOut() {
        Instant firstAt = Instant.parse("2026-12-30T10:00:00Z");
        Refund saved = mongo.save(new Refund("payment-refund-lease", 1500, "INR", "refund-lease-key"));
        Refund first = refundClaims.claimNextDue(firstAt, Duration.ofMinutes(2), 5).orElseThrow();
        Refund second = refundClaims.claimNextDue(firstAt.plus(Duration.ofMinutes(3)),
                Duration.ofMinutes(2), 5).orElseThrow();
        assertEquals(saved.getId(), first.getId());
        assertEquals(first.getId(), second.getId());
        assertNotEquals(first.getClaimToken(), second.getClaimToken());
        assertFalse(refundClaims.attachProviderRefundId(first.getId(), first.getClaimToken(),
                "rfp_stale", firstAt.plusSeconds(181)));
        assertTrue(refundClaims.attachProviderRefundId(second.getId(), second.getClaimToken(),
                "rfp_current", firstAt.plusSeconds(182)));
        assertTrue(refundClaims.markSucceeded(second.getId(), second.getClaimToken(), firstAt.plusSeconds(183)));
        assertFalse(refundClaims.markFailed(first.getId(), first.getClaimToken(),
                "late stale failure", firstAt.plusSeconds(184)));
        Refund stored = mongo.findById(saved.getId(), Refund.class);
        assertEquals(RefundStatus.SUCCEEDED, stored.getStatus());
        assertEquals("rfp_current", stored.getProviderRefundId());
        assertEquals(2, stored.getProcessingAttempts());
    }

    @Test
    void refundCannotSucceedWithoutProviderReferenceAndProviderReferenceCannotBeReplaced() {
        Instant now = Instant.parse("2026-12-30T10:00:00Z");
        Refund saved = mongo.save(new Refund("payment-refund-provider", 900, "INR", "refund-provider-key"));
        Refund claimed = refundClaims.claimNextDue(now, Duration.ofMinutes(2), 5).orElseThrow();
        assertFalse(refundClaims.markSucceeded(saved.getId(), claimed.getClaimToken(), now.plusSeconds(1)));
        assertTrue(refundClaims.attachProviderRefundId(saved.getId(), claimed.getClaimToken(),
                "rfp_123", now.plusSeconds(2)));
        assertFalse(refundClaims.attachProviderRefundId(saved.getId(), claimed.getClaimToken(),
                "rfp_other", now.plusSeconds(3)));
        assertTrue(refundClaims.markSucceeded(saved.getId(), claimed.getClaimToken(), now.plusSeconds(4)));
    }

    @Test
    void refundLeaseAttemptsAreBoundedAndExhaustedWorkIsNotReclaimed() {
        Instant firstAt = Instant.parse("2026-12-30T10:00:00Z");
        Refund saved = mongo.save(new Refund("payment-refund-attempt-limit", 1200, "INR", "refund-attempt-limit"));
        Refund first = refundClaims.claimNextDue(firstAt, Duration.ofMinutes(1), 2).orElseThrow();
        Refund second = refundClaims.claimNextDue(firstAt.plus(Duration.ofMinutes(2)),
                Duration.ofMinutes(1), 2).orElseThrow();
        assertEquals(first.getId(), second.getId());
        assertEquals(2, second.getProcessingAttempts());
        assertTrue(refundClaims.claimNextDue(firstAt.plus(Duration.ofMinutes(4)),
                Duration.ofMinutes(1), 2).isEmpty());
        Refund stored = mongo.findById(saved.getId(), Refund.class);
        assertEquals(RefundStatus.FAILED, stored.getStatus());
        assertEquals("Processing lease expired after maximum attempts", stored.getFailureReason());
        assertNull(stored.getClaimToken());
    }

    @Test
    void pendingProviderRefundIsScheduledAndReclaimedOnlyWhenDue() {
        Instant now = Instant.parse("2026-12-30T10:00:00Z");
        Refund saved = mongo.save(new Refund("payment-refund-pending", 1800, "INR", "refund-pending-key"));
        Refund first = refundClaims.claimNextDue(now, Duration.ofMinutes(2), 5).orElseThrow();

        assertTrue(refundClaims.attachProviderRefundId(saved.getId(), first.getClaimToken(),
                "rfp_pending_123", now.plusSeconds(1)));
        Instant retryAt = now.plus(Duration.ofMinutes(10));
        assertTrue(refundClaims.scheduleReconciliation(saved.getId(), first.getClaimToken(),
                retryAt, now.plusSeconds(2)));

        Refund waiting = mongo.findById(saved.getId(), Refund.class);
        assertEquals(RefundStatus.RECONCILIATION_REQUIRED, waiting.getStatus());
        assertEquals(retryAt, waiting.getNextAttemptAt());
        assertNull(waiting.getClaimToken());

        assertTrue(refundClaims.claimNextDue(now.plus(Duration.ofMinutes(5)),
                Duration.ofMinutes(2), 5).isEmpty(), "pending provider result must not be polled early");

        Refund second = refundClaims.claimNextDue(retryAt, Duration.ofMinutes(2), 5).orElseThrow();
        assertEquals(saved.getId(), second.getId());
        assertEquals("rfp_pending_123", second.getProviderRefundId(),
                "reconciliation must retain the provider refund ID for lookup");
        assertEquals(2, second.getProcessingAttempts());
        assertNotEquals(first.getClaimToken(), second.getClaimToken());
        assertFalse(refundClaims.scheduleReconciliation(saved.getId(), first.getClaimToken(),
                retryAt.plusSeconds(60), retryAt), "stale worker must not reschedule a reclaimed refund");
    }

    @Test
    void reconciliationCannotBeScheduledWithoutProviderRefundReference() {
        Instant now = Instant.parse("2026-12-30T10:00:00Z");
        Refund saved = mongo.save(new Refund("payment-refund-pending-no-id", 1800, "INR", "refund-pending-no-id"));
        Refund claimed = refundClaims.claimNextDue(now, Duration.ofMinutes(2), 5).orElseThrow();
        assertFalse(refundClaims.scheduleReconciliation(saved.getId(), claimed.getClaimToken(),
                now.plus(Duration.ofMinutes(5)), now.plusSeconds(1)));
    }
}
