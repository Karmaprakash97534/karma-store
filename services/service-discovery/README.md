# KARVIO Service Discovery

Eureka registry for independently deployed Spring services.

## Local run
Requires JDK 21 and Maven 3.9+.
```bash
mvn --batch-mode test
mvn spring-boot:run
```
Dashboard: http://localhost:8761
Health: http://localhost:8761/actuator/health

## Configuration
- SERVER_PORT (default 8761)
- EUREKA_HOSTNAME (default localhost)
- EUREKA_SERVER_URL (default http://localhost:8761/eureka/)

The registry is a development/staging foundation. Do not expose the dashboard publicly without network restrictions and authentication. For multi-instance production, configure peer-aware registry nodes and health/backup procedures.