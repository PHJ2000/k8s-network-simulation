package dev.gilmok;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"server.address=127.0.0.1"})
class HttpTest {
    @LocalServerPort int port;
    final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    final JsonMapper mapper = JsonMapper.builder().build();

    private HttpResponse<String> send(String path, String body, String type) throws Exception {
        var request =
                HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                        .timeout(Duration.ofSeconds(5));
        if (body != null)
            request.header("Content-Type", type).POST(HttpRequest.BodyPublishers.ofString(body));
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> get(String path) throws Exception {
        return send(path, null, null);
    }

    private HttpResponse<String> simulate(String json) throws Exception {
        return send("/api/compare", json, "application/json");
    }

    @Test
    void indexHasLocalResources() throws Exception {
        var page = get("/");
        assertEquals(200, page.statusCode());
        assertTrue(page.body().contains("길목"));
        assertTrue(
                page.headers()
                        .firstValue("Content-Security-Policy")
                        .orElseThrow()
                        .contains("connect-src 'self'"));
        for (String file : List.of("desk.js", "logic.js", "visual.js", "symbol.svg", "gilmok.css"))
            assertEquals(200, get("/" + file).statusCode());
    }

    @Test
    void exampleReplays() throws Exception {
        var input = get("/api/example").body();
        var response = simulate(input);
        assertEquals(200, response.statusCode());
        var root = mapper.readTree(response.body());
        assertEquals("gilmok/1", root.path("version").asString());
        assertEquals(3, root.path("runs").size());
        assertEquals(90, root.path("runs").get(2).path("timeline").size());
        assertEquals(69640, root.path("runs").get(2).path("summary").path("dropped").asInt());
        assertEquals(response.body(), simulate(input).body());
    }

    @Test
    void rejectUnknownFieldsAndTypes() throws Exception {
        String input = get("/api/example").body();
        for (String invalid :
                List.of(
                        "null",
                        "{}",
                        "[[]]",
                        input + " {}",
                        input.replace("\"seconds\":90", "\"seconds\":90.5"),
                        input.replace("\"seconds\":90", "\"seconds\":null"),
                        input.replace("\"seconds\":90", "\"seconds\":\"90\""),
                        input.replace("\"seconds\":90", "\"seconds\":90,\"seconds\":80"),
                        input.replace("\"seconds\":90,", ""),
                        input.replace("\"seconds\":90", "\"seconds\":2"),
                        input.replace("\"nodes\":84", "\"nodes\":84,\"note\":\"dummy-value\""))) {
            var reply = simulate(invalid);
            assertEquals(422, reply.statusCode());
            assertFalse(reply.body().contains("dummy-value"));
        }
    }

    @Test
    void sizeAndContentType() throws Exception {
        assertEquals(413, simulate(" ".repeat(4150)).statusCode());
        assertEquals(415, send("/api/compare", "{}", "text/plain").statusCode());
        assertEquals(405, get("/api/compare").statusCode());
    }

    @Test
    void healthAndMetrics() throws Exception {
        simulate(get("/api/example").body());
        assertEquals(200, get("/actuator/health/readiness").statusCode());
        assertEquals(200, get("/actuator/health/liveness").statusCode());
        var r = get("/actuator/prometheus");
        assertEquals(200, r.statusCode());
        assertTrue(r.body().contains("gilmok_last_drop_ratio"));
        assertTrue(r.body().contains("gilmok_runs_total"));
        assertFalse(r.body().contains("burstPercent"));
    }
}
