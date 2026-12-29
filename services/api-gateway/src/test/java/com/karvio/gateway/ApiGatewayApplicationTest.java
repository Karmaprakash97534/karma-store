package com.karvio.gateway;

import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cloud.gateway.route.RouteLocator;
import org.springframework.test.web.reactive.server.WebTestClient;

import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiGatewayApplicationTest {
    @Autowired
    private RouteLocator routeLocator;

    @Autowired
    private WebTestClient webTestClient;

    @Test
    void applicationContextLoads() {
        // A real reactive web context validates Gateway's server and route configuration.
    }

    @Test
    void registersIsolatedJavaAndLegacyMarketplaceRoutes() {
        Set<String> routeIds = routeLocator.getRoutes()
                .map(route -> route.getId())
                .collect(Collectors.toSet())
                .block();

        assertTrue(routeIds.contains("java-identity-service"));
        assertTrue(routeIds.contains("java-order-service"));
        assertTrue(routeIds.contains("java-product-catalogue"));
        assertTrue(routeIds.contains("legacy-marketplace-api"));
    }

    @Test
    void returnsStandardRetryable503FromFallbackEndpoint() {
        webTestClient.get().uri("/fallback/service-unavailable")
                .exchange()
                .expectStatus().isEqualTo(503)
                .expectBody()
                .jsonPath("$.error").isEqualTo("UPSTREAM_SERVICE_UNAVAILABLE")
                .jsonPath("$.retryable").isEqualTo(true);
    }
}
