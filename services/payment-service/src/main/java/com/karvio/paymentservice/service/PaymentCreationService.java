package com.karvio.paymentservice.service;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import com.karvio.paymentservice.domain.Payment;
import com.karvio.paymentservice.order.OrderPaymentContextClient;
import com.karvio.paymentservice.order.OrderSnapshot;
import com.karvio.paymentservice.provider.RazorpayOrderClient;
import com.karvio.paymentservice.repository.PaymentRepository;

@Service
public class PaymentCreationService {
    private final PaymentRepository paymentRepository;
    private final OrderPaymentContextClient orderClient;
    private final RazorpayOrderClient razorpayClient;

    public PaymentCreationService(PaymentRepository paymentRepository,
                                  OrderPaymentContextClient orderClient,
                                  RazorpayOrderClient razorpayClient) {
        this.paymentRepository = paymentRepository;
        this.orderClient = orderClient;
        this.razorpayClient = razorpayClient;
    }

    public PaymentCheckout create(String orderId, String customerId, String bearerToken, String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank() || idempotencyKey.length() > 128) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Idempotency-Key header is required and must be at most 128 characters");
        }

        OrderSnapshot order = orderClient.getOwnedOrder(orderId, bearerToken);
        if (order == null || !orderId.equals(order.id()) || !customerId.equals(order.customerId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found");
        }
        if (!"PLACED".equals(order.status()) && !"CONFIRMED".equals(order.status())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Order is not eligible for payment");
        }
        long amountPaise = toPaise(order);

        Payment payment = paymentRepository.findByOrderIdAndIdempotencyKey(orderId, idempotencyKey)
                .orElseGet(() -> createPendingPayment(orderId, customerId, amountPaise, idempotencyKey));

        if (payment.getAmountPaise() != amountPaise || !customerId.equals(payment.getCustomerId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Idempotency key was already used for a different payment request");
        }
        if (payment.getProviderOrderId() != null) {
            return checkout(payment);
        }

        if (!paymentRepository.claimProviderOrderCreation(payment.getId())) {
            Payment latest = paymentRepository.findByIdAndCustomerId(payment.getId(), customerId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Payment attempt not found"));
            if (latest.getProviderOrderId() != null) return checkout(latest);
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Payment attempt is already being processed or requires provider reconciliation");
        }

        // If the network times out after Razorpay accepts the request, keep the claim.
        // A retry must reconcile the provider receipt rather than blindly create another order.
        RazorpayOrderClient.RazorpayOrder providerOrder =
                razorpayClient.createOrder(amountPaise, payment.getId());
        payment.attachProviderOrder(providerOrder.id());
        paymentRepository.save(payment);
        return checkout(payment);
    }

    private Payment createPendingPayment(String orderId, String customerId, long amountPaise, String key) {
        try {
            return paymentRepository.save(new Payment(orderId, customerId, amountPaise, "INR", key));
        } catch (DuplicateKeyException duplicate) {
            return paymentRepository.findByOrderIdAndIdempotencyKey(orderId, key)
                    .orElseThrow(() -> duplicate);
        }
    }

    private long toPaise(OrderSnapshot order) {
        if (order.totalAmount() == null || order.totalAmount().signum() <= 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Order has no payable total");
        }
        try {
            return order.totalAmount().movePointRight(2).longValueExact();
        } catch (ArithmeticException invalidAmount) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Order total must be a positive INR amount with at most two decimal places");
        }
    }

    private PaymentCheckout checkout(Payment payment) {
        return new PaymentCheckout(payment.getId(), payment.getOrderId(), payment.getProviderOrderId(),
                payment.getAmountPaise(), payment.getCurrency(), razorpayClient.getKeyId());
    }

    public record PaymentCheckout(String paymentId, String orderId, String razorpayOrderId,
                                  long amountPaise, String currency, String razorpayKeyId) {}
}
