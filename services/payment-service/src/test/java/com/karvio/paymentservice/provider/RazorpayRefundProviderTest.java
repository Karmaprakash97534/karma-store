package com.karvio.paymentservice.provider;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class RazorpayRefundProviderTest {
    private MockRestServiceServer server;
    private RazorpayRefundProvider provider;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        provider = new RazorpayRefundProvider(builder, "https://api.razorpay.com", "rzp_test_key", "test_secret");
    }

    @Test
    void sendsStableIdempotencyKeyAndExactPaiseAmount() {
        RefundProviderRequest request = RefundProviderRequest.forRefund(
                "refund-operation-123", "pay_123", 2500L, "INR");
        server.expect(requestTo("https://api.razorpay.com/v1/payments/pay_123/refund"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("X-Refund-Idempotency", request.idempotencyKey()))
                .andExpect(header("Authorization", "Basic cnpwX3Rlc3Rfa2V5OnRlc3Rfc2VjcmV0"))
                .andExpect(content().json("{\"amount\":2500,\"currency\":\"INR\"}"))
                .andRespond(withSuccess("""
                        {"id":"rfnd_123","payment_id":"pay_123","amount":2500,"currency":"INR","status":"pending"}
                        """, MediaType.APPLICATION_JSON));

        RefundProviderResult result = provider.createOrGetRefund(request);

        assertEquals("rfnd_123", result.providerRefundId());
        assertEquals(RefundProviderStatus.PENDING, result.status());
        server.verify();
    }

    @Test
    void fetchesRefundForReconciliation() {
        server.expect(requestTo("https://api.razorpay.com/v1/refunds/rfnd_123"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("""
                        {"id":"rfnd_123","payment_id":"pay_123","amount":2500,"currency":"INR","status":"processed"}
                        """, MediaType.APPLICATION_JSON));

        RefundProviderResult result = provider.fetchRefund("rfnd_123");

        assertEquals(RefundProviderStatus.PROCESSED, result.status());
        server.verify();
    }

    @Test
    void rejectsMismatchedProviderResponse() {
        RefundProviderRequest request = RefundProviderRequest.forRefund(
                "refund-operation-123", "pay_123", 2500L, "INR");
        server.expect(requestTo("https://api.razorpay.com/v1/payments/pay_123/refund"))
                .andRespond(withSuccess("""
                        {"id":"rfnd_123","payment_id":"pay_other","amount":2500,"currency":"INR","status":"processed"}
                        """, MediaType.APPLICATION_JSON));

        assertThrows(RefundProviderException.class, () -> provider.createOrGetRefund(request));
        server.verify();
    }

    @Test
    void rejectsLookupResponseForDifferentRefundId() {
        server.expect(requestTo("https://api.razorpay.com/v1/refunds/rfnd_expected"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("""
                        {"id":"rfnd_other","payment_id":"pay_123","amount":2500,"currency":"INR","status":"processed"}
                        """, MediaType.APPLICATION_JSON));

        assertThrows(RefundProviderException.class, () -> provider.fetchRefund("rfnd_expected"));
        server.verify();
    }

    @Test
    void surfacesProviderErrorsForReconciliationInsteadOfAssumingSuccess() {
        RefundProviderRequest request = RefundProviderRequest.forRefund(
                "refund-operation-123", "pay_123", 2500L, "INR");
        server.expect(requestTo("https://api.razorpay.com/v1/payments/pay_123/refund"))
                .andRespond(withServerError());

        assertThrows(RefundProviderException.class, () -> provider.createOrGetRefund(request));
        server.verify();
    }
}
