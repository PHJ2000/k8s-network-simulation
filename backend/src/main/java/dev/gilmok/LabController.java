package dev.gilmok;

import static tools.jackson.databind.DeserializationFeature.*;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.Semaphore;

@RestController
@RequestMapping("/api")
final class LabController {
    private static final int LIMIT = 4096;
    private final JsonMapper parser =
            JsonMapper.builder()
                    .enable(
                            FAIL_ON_UNKNOWN_PROPERTIES,
                            FAIL_ON_TRAILING_TOKENS,
                            FAIL_ON_MISSING_CREATOR_PROPERTIES,
                            FAIL_ON_NULL_CREATOR_PROPERTIES,
                            FAIL_ON_NULL_FOR_PRIMITIVES)
                    .disable(ACCEPT_FLOAT_AS_INT)
                    .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS)
                    .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
                    .build();
    private final Semaphore slots = new Semaphore(2);
    private final Simulator simulator = new Simulator();
    private final LabMetrics metrics;

    LabController(LabMetrics metrics) {
        this.metrics = metrics;
    }

    @GetMapping("/example")
    Scenario example() {
        return Scenario.example();
    }

    @PostMapping(value = "/compare", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<?> compare(HttpServletRequest request) throws IOException {
        if (request.getContentLengthLong() > LIMIT) return tooLarge();
        byte[] data = request.getInputStream().readNBytes(LIMIT + 1);
        if (data.length > LIMIT) return tooLarge();
        Scenario config;
        try {
            config = parser.readValue(data, Scenario.class);
        } catch (JacksonException | IllegalArgumentException invalid) {
            return invalid();
        }
        if (config == null) return invalid();
        if (!slots.tryAcquire()) {
            return ResponseEntity.status(429)
                    .header("Retry-After", "1")
                    .body(Map.of("message", "다른 실험을 계산하고 있습니다. 잠시 뒤 다시 실행하세요."));
        }
        try {
            return ResponseEntity.ok(metrics.measure(simulator, config));
        } finally {
            slots.release();
        }
    }

    private ResponseEntity<?> invalid() {
        return ResponseEntity.unprocessableContent()
                .body(Map.of("message", "시나리오의 항목, 정수와 범위를 확인하세요."));
    }

    private ResponseEntity<?> tooLarge() {
        return ResponseEntity.status(413).body(Map.of("message", "실험 설정은 4 KiB 이하여야 합니다."));
    }
}
