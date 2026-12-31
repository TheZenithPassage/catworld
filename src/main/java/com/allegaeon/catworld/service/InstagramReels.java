package com.allegaeon.catworld.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Instagram Login transport for one professional account. The caller owns staging, polling and
 * reconciliation after a write whose result could not be read.
 */
@Service
public class InstagramReels {
    private static final String API_BASE = "https://graph.instagram.com/v26.0/";
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(15);
    private static final Pattern ID = Pattern.compile("[0-9]+");
    private static final Pattern BEARER = Pattern.compile("[A-Za-z0-9._~+/-]+=*");
    private static final Pattern PERMALINK = Pattern.compile("https://www\\.instagram\\.com/(?:reel|p)/[A-Za-z0-9_-]+/");

    private final String userId;
    private final String accessToken;
    private final ObjectMapper json;
    private final HttpClient http;

    @Autowired
    public InstagramReels(@Value("${catworld.instagram.user-id:}") String userId,
                          @Value("${catworld.instagram.access-token:}") String accessToken,
                          ObjectMapper json) {
        this(userId, accessToken, json, HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build());
    }

    InstagramReels(String userId, String accessToken, ObjectMapper json, HttpClient http) {
        this.userId = userId.strip();
        this.accessToken = accessToken.strip();
        this.json = json;
        this.http = http;
    }

    public boolean configured() {
        return ID.matcher(userId).matches() && BEARER.matcher(accessToken).matches();
    }

    public String create(URI videoUrl, String caption) throws IOException {
        if (videoUrl == null || !"https".equalsIgnoreCase(videoUrl.getScheme()) || videoUrl.getHost() == null
                || videoUrl.getRawUserInfo() != null || videoUrl.getRawFragment() != null) {
            throw new IOException("Instagram requires an HTTPS video URL.");
        }
        return requireId(post(userId + "/media", Map.of(
                "media_type", "REELS",
                "video_url", videoUrl.toASCIIString(),
                "caption", caption)).path("id").asString(""));
    }

    public State status(String containerId) throws IOException {
        String path = requireId(containerId) + "?fields=status_code";
        String status = send(request(path).GET().build()).path("status_code").asString("");
        return switch (status) {
            case "IN_PROGRESS" -> State.PROCESSING;
            case "FINISHED" -> State.FINISHED;
            case "PUBLISHED" -> State.PUBLISHED;
            case "ERROR" -> State.ERROR;
            case "EXPIRED" -> State.EXPIRED;
            default -> throw new IOException("Instagram returned an unknown container status.");
        };
    }

    public String publish(String containerId) throws IOException {
        return requireId(post(userId + "/media_publish", Map.of("creation_id", requireId(containerId)))
                .path("id").asString(""));
    }

    public String permalink(String mediaId) throws IOException {
        String path = requireId(mediaId) + "?fields=permalink";
        String link = send(request(path).GET().build()).path("permalink").asString("");
        if (!PERMALINK.matcher(link).matches()) {
            throw new IOException("Instagram returned an invalid permalink.");
        }
        return link;
    }

    private static String requireId(String id) throws IOException {
        if (id == null || !ID.matcher(id).matches()) {
            throw new IOException("Instagram requires a valid identifier.");
        }
        return id;
    }

    private HttpRequest.Builder request(String path) throws IOException {
        if (!configured()) {
            throw new IOException("Instagram publishing is unavailable.");
        }
        return HttpRequest.newBuilder(URI.create(API_BASE + path))
                .timeout(REQUEST_TIMEOUT)
                .header("Accept", "application/json")
                .header("Authorization", "Bearer " + accessToken);
    }

    private JsonNode post(String path, Map<String, String> fields) throws IOException {
        HttpRequest.Builder request = request(path).header("Content-Type", "application/json");
        try {
            return send(request.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(fields))).build());
        } catch (JacksonException exception) {
            throw new IOException("Could not encode the Instagram request.");
        }
    }

    private JsonNode send(HttpRequest request) throws IOException {
        HttpResponse<String> response;
        try {
            response = http.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IOException("The Instagram request was interrupted.");
        } catch (IOException exception) {
            throw new IOException("Could not confirm the Instagram response.");
        }

        int status = response.statusCode();
        if (status < 200 || status >= 300) {
            throw new IOException("Instagram request failed (HTTP " + status + ").");
        }
        try {
            JsonNode result = json.readTree(response.body());
            if (result != null && result.isObject() && !result.has("error")) {
                return result;
            }
        } catch (JacksonException exception) {
            // Provider diagnostics can contain the request contents.
        }
        throw new IOException("Instagram returned an invalid response.");
    }

    public enum State {
        PROCESSING,
        FINISHED,
        PUBLISHED,
        ERROR,
        EXPIRED
    }
}
