package com.karvio.gateway;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
class ApiGatewayApplicationTest {
    @Test
    void applicationContextLoads() {
        // Context startup verifies gateway configuration can be parsed and initialized.
    }
}