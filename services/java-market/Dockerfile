FROM eclipse-temurin:21-jre-alpine AS runtime

ENV JAVA_OPTS="-Xms256m -Xmx512m"

WORKDIR /app

RUN adduser -D appuser

COPY contracts/ /app/contracts/

COPY services/java-market/target/java-market-*.jar /app/app.jar

RUN chown -R appuser:appuser /app

USER appuser

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:8080/health || exit 1

ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar /app/app.jar"]
