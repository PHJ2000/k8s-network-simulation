FROM eclipse-temurin:17-jre-jammy@sha256:b3054a20e1a851574cdb1692dd0db5310c647e62214a2a7abecbec1b9e3ae8f1
WORKDIR /app
COPY --chown=10001:10001 target/gilmok-1.0.0.jar /app/gilmok.jar
ENV SERVER_ADDRESS=0.0.0.0
USER 10001:10001
EXPOSE 8827
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=3 \
  CMD ["curl", "--silent", "--show-error", "--fail", "--output", "/dev/null", "http://127.0.0.1:8827/actuator/health/readiness"]
ENTRYPOINT ["java","-Xms32m","-Xmx192m","-XX:ActiveProcessorCount=2","-jar","/app/gilmok.jar"]
