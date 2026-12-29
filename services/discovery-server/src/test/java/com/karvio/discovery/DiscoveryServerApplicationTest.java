package com.karvio.discovery;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties = {
        "eureka.client.register-with-eureka=false",
        "eureka.client.fetch-registry=false",
        "eureka.client.service-url.defaultZone=http://localhost:8761/eureka/"
})
class DiscoveryServerApplicationTest {
    @Test
    void applicationContextLoads() {
        // Loading the context verifies the Eureka server starter and configuration.
    }
}