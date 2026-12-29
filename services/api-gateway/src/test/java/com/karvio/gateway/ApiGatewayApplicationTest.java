package com.karvio.gateway;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiGatewayApplicationTest {
    @Test
    void applicationContextLoads() {
        // A real reactive web context validates Gateway's server and route configuration.
    }
}