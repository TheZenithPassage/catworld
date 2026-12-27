package com.allegaeon.catworld.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class InstagramReelsTest {
    private static final String FAKE_TOKEN = "synthetic-token";
    private static final URI VIDEO = URI.create("https://media.example/reel-transfer/synthetic.mp4?key=one%2Btwo");

    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient http = mock(HttpClient.class);
    private final InstagramReels reels = new InstagramReels("123", FAKE_TOKEN, json, http);

    @Test
    void createsAndPublishesWithSeparateContainerAndMediaIds() throws Exception {
        doReturn(response(200, "{\"id\":\"456\"}"),
                response(200, "{\"status_code\":\"FINISHED\"}"),
                response(200, "{\"id\":\"789\"}"),
                response(200, "{\"permalink\":\"https://www.instagram.com/reel/Cat-_1/\"}"))
                .when(http).<String>send(any(), any());

        assertThat(reels.configured()).isTrue();
        String caption = "Adiós \"bigotes\" & más 🐈\nHasta pronto";
        String containerId = reels.create(VIDEO, caption);
        assertThat(containerId).isEqualTo("456");
        assertThat(reels.status(containerId)).isEqualTo(InstagramReels.State.FINISHED);
        String mediaId = reels.publish(containerId);
        assertThat(mediaId).isEqualTo("789");
        assertThat(reels.permalink(mediaId)).isEqualTo("https://www.instagram.com/reel/Cat-_1/");

        ArgumentCaptor<HttpRequest> requests = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http, times(4)).<String>send(requests.capture(), any());
        List<HttpRequest> calls = requests.getAllValues();
        assertThat(calls).allSatisfy(request -> {
            assertThat(request.uri().getScheme()).isEqualTo("https");
            assertThat(request.uri().getHost()).isEqualTo("graph.instagram.com");
            assertThat(request.headers().firstValue("Authorization")).contains("Bearer " + FAKE_TOKEN);
            assertThat(request.uri().toString()).doesNotContain(FAKE_TOKEN, VIDEO.toString(), caption);
            assertThat(request.timeout()).isPresent();
        });
        assertThat(calls).extracting(HttpRequest::method).containsExactly("POST", "GET", "POST", "GET");
        assertThat(calls).extracting(request -> request.uri().getPath())
                .containsExactly("/v26.0/123/media", "/v26.0/456", "/v26.0/123/media_publish", "/v26.0/789");
        assertThat(calls.get(1).uri().getRawQuery()).isEqualTo("fields=status_code");
        assertThat(calls.get(3).uri().getRawQuery()).isEqualTo("fields=permalink");
        HttpRequest create = calls.getFirst();
        assertThat(create.headers().firstValue("Content-Type")).contains("application/json");
        assertThat(body(create)).isEqualTo(json.createObjectNode()
                .put("media_type", "REELS").put("video_url", VIDEO.toString()).put("caption", caption));
        assertThat(body(calls.get(2))).isEqualTo(json.createObjectNode().put("creation_id", "456"));
    }

    @ParameterizedTest
    @CsvSource({"IN_PROGRESS,PROCESSING", "FINISHED,FINISHED", "PUBLISHED,PUBLISHED", "ERROR,ERROR", "EXPIRED,EXPIRED"})
    void mapsOnlyKnownContainerStates(String providerState, InstagramReels.State state) throws Exception {
        doReturn(response(200, "{\"status_code\":\"" + providerState + "\"}")).when(http).<String>send(any(), any());

        assertThat(reels.status("456")).isEqualTo(state);
    }

    @Test
    void rejectsUnknownStateEvenWithProviderDetails() throws Exception {
        doReturn(response(200, "{\"status_code\":\"SOMETHING_EXTRA\",\"status\":\"private detail\"}"))
                .when(http).<String>send(any(), any());

        assertThatThrownBy(() -> reels.status("456")).isInstanceOf(IOException.class)
                .hasMessage("Instagram returned an unknown container status.").hasNoCause();
    }

    @Test
    void canReadTheCanonicalPostPermalinkAfterAnUnsuccessfulReadWithoutPublishingAgain() throws Exception {
        doReturn(response(200, "{\"permalink\":\"https://www.instagram.com/reel/123/?tracking=x\"}"),
                response(200, "{\"permalink\":\"https://www.instagram.com/p/ABC_123-/\"}"))
                .when(http).<String>send(any(), any());

        assertThatThrownBy(() -> reels.permalink("789")).isInstanceOf(IOException.class);
        assertThat(reels.permalink("789")).isEqualTo("https://www.instagram.com/p/ABC_123-/");
        ArgumentCaptor<HttpRequest> requests = ArgumentCaptor.forClass(HttpRequest.class);
        verify(http, times(2)).<String>send(requests.capture(), any());
        assertThat(requests.getAllValues()).allSatisfy(request -> assertThat(request.method()).isEqualTo("GET"));
    }

    @Test
    void doesNotReachTransportWhenUnconfiguredOrGivenNoncanonicalInputs() {
        InstagramReels unconfigured = new InstagramReels("123", "", json, http);
        assertThat(unconfigured.configured()).isFalse();
        assertThat(new InstagramReels("", FAKE_TOKEN, json, http).configured()).isFalse();
        assertThatThrownBy(() -> unconfigured.create(VIDEO, "Caption")).isInstanceOf(IOException.class);
        assertThatThrownBy(() -> reels.create(URI.create("http://media.example/secret.mp4"), "Caption"))
                .isInstanceOf(IOException.class).hasMessage("Instagram requires an HTTPS video URL.");
        assertThatThrownBy(() -> reels.permalink("123/?access_token=secret"))
                .isInstanceOf(IOException.class).hasMessage("Instagram requires a valid identifier.");
        verifyNoInteractions(http);
    }

    @ParameterizedTest
    @ValueSource(ints = {302, 400, 429, 500})
    void failsWritesOnceAndKeepsProviderErrorsPrivate(int status) throws Exception {
        doReturn(response(status, "details " + FAKE_TOKEN + " " + VIDEO)).when(http).<String>send(any(), any());

        assertThatThrownBy(() -> reels.publish("456")).isInstanceOf(IOException.class)
                .hasMessage("Instagram request failed (HTTP " + status + ").").hasNoCause();
        verify(http).<String>send(any(), any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"malformed private body", "{}", "{\"id\":\"private detail\"}",
            "{\"id\":\"789\",\"error\":{\"message\":\"private detail\"}}"})
    void doesNotConfirmPublicationWithAnInvalidResponse(String body) throws Exception {
        doReturn(response(200, body)).when(http).<String>send(any(), any());

        assertThatThrownBy(() -> reels.publish("456")).isInstanceOf(IOException.class)
                .hasMessageNotContaining("private").hasNoCause();
        verify(http).<String>send(any(), any());
    }

    @Test
    void propagatesAnAmbiguousTimeoutWithoutRetryingOrExposingItsDetails() throws Exception {
        when(http.<String>send(any(), any())).thenThrow(new HttpTimeoutException("details " + FAKE_TOKEN + " " + VIDEO));

        assertThatThrownBy(() -> reels.publish("456")).isInstanceOf(IOException.class)
                .hasMessage("Could not confirm the Instagram response.").hasNoCause();
        verify(http).<String>send(any(), any());
    }

    @Test
    void restoresInterruptWithoutConfirmingPublication() throws Exception {
        when(http.<String>send(any(), any())).thenThrow(new InterruptedException("private detail"));

        try {
            assertThatThrownBy(() -> reels.publish("456")).isInstanceOf(IOException.class)
                    .hasMessage("The Instagram request was interrupted.").hasNoCause();
            assertThat(Thread.currentThread().isInterrupted()).isTrue();
        } finally {
            Thread.interrupted();
        }
        verify(http).<String>send(any(), any());
    }

    private HttpResponse<String> response(int status, String body) {
        HttpResponse<String> response = mock();
        when(response.statusCode()).thenReturn(status);
        when(response.body()).thenReturn(body);
        return response;
    }

    private JsonNode body(HttpRequest request) throws Exception {
        var body = HttpResponse.BodySubscribers.ofString(StandardCharsets.UTF_8);
        request.bodyPublisher().orElseThrow().subscribe(new Flow.Subscriber<ByteBuffer>() {
            @Override
            public void onSubscribe(Flow.Subscription subscription) {
                body.onSubscribe(subscription);
            }

            @Override
            public void onNext(ByteBuffer buffer) {
                body.onNext(List.of(buffer));
            }

            @Override
            public void onError(Throwable error) {
                body.onError(error);
            }

            @Override
            public void onComplete() {
                body.onComplete();
            }
        });
        return json.readTree(body.getBody().toCompletableFuture().get(1, TimeUnit.SECONDS));
    }
}
