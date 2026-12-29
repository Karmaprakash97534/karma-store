FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /workspace
COPY pom.xml .
COPY src ./src
RUN mvn --batch-mode --no-transfer-progress package -DskipTests
FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --system --uid 10001 karvio
COPY --from=build /workspace/target/service-discovery-0.1.0-SNAPSHOT.jar app.jar
USER 10001
EXPOSE 8761
ENTRYPOINT ["java","-XX:MaxRAMPercentage=75","-jar","/app/app.jar"]