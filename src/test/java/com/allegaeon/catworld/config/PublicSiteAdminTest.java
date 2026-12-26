package com.allegaeon.catworld.config;

import com.allegaeon.catworld.service.LibVipsCatPhotoNormalizer;
import com.allegaeon.catworld.service.NormalizedCatPhoto;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static com.allegaeon.catworld.controller.PublicSiteAdminController.GUIDE_REVISION_HEADER;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.doReturn;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "catworld.public-site.enabled=true",
        "spring.datasource.url=jdbc:h2:mem:catworld_public_site_test;DB_CLOSE_DELAY=-1;MODE=MySQL"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PublicSiteAdminTest {
    private static final String API = "/api/admin/public-site";
    private static final String TEXT = """
            {"descriptor":"Guardería felina","introduction":"Bienvenidos a Cat World.",
             "placeTitle":"Las habitaciones","placeDescription":"Una descripción.\\n\\nOtra línea."}
            """;

    @TempDir
    static Path directory;

    @DynamicPropertySource
    static void storage(DynamicPropertyRegistry registry) {
        registry.add("catworld.public-site.directory", () -> directory.resolve("site").toString());
    }

    @Autowired
    MockMvc mvc;

    @MockitoSpyBean
    LibVipsCatPhotoNormalizer normalizer;

    @BeforeEach
    void clearStorage() throws Exception {
        Path storage = directory.resolve("site");
        if (Files.exists(storage)) {
            try (var paths = Files.walk(storage)) {
                for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) {
                    Files.delete(path);
                }
            }
        }
    }

    @Test
    void defaultsAreAvailableBeforeTheFirstEdit() throws Exception {
        String initial = mvc.perform(get(API).with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(header().exists(GUIDE_REVISION_HEADER))
                .andExpect(jsonPath("$.photos").isEmpty())
                .andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertMatchesInitialPage(initial);
        assertFalse(Files.exists(directory.resolve("site/published/site.json")));
    }

    private static void assertMatchesInitialPage(String manifest) throws Exception {
        String page = Files.readString(Path.of("public-site", "index.html"));
        for (String field : List.of("descriptor", "introduction", "placeTitle", "placeDescription")) {
            String text = JsonPath.read(manifest, "$." + field);
            assertFalse(text.isBlank());
            text.lines().forEach(line -> assertTrue(page.contains(line), field + " differs from the public page"));
        }
    }

    @Test
    void onlyAdminCanAccessAllEditorialRoutes() throws Exception {
        for (var request : List.of(get(API), put(API + "/text"), post(API + "/photos"),
                get(API + "/photos/{id}", "photo"), put(API + "/photos/{id}", "photo"),
                delete(API + "/photos/{id}", "photo"), put(API + "/guide"), get(API + "/illustrations/{id}", "image"))) {
            mvc.perform(request).andExpect(status().isUnauthorized());
            mvc.perform(request.with(user("staff").roles("STAFF"))).andExpect(status().isForbidden());
        }
    }

    @Test
    void textAndPhotoEditsPreserveEachOtherInThePublishedFiles() throws Exception {
        // The native codec has its own integration suite. Verify the API publishes the normalized output.
        byte[] firstJpeg = {(byte) 0xff, (byte) 0xd8, 1};
        byte[] secondJpeg = {(byte) 0xff, (byte) 0xd8, 2};
        MockMultipartFile firstUpload = upload(new byte[] {1});
        MockMultipartFile secondUpload = upload(new byte[] {2});
        doReturn(new NormalizedCatPhoto(firstJpeg, 1, 1, "first")).when(normalizer).normalize(firstUpload);
        doReturn(new NormalizedCatPhoto(secondJpeg, 1, 1, "second")).when(normalizer).normalize(secondUpload);

        String first = mvc.perform(multipart(API + "/photos").file(firstUpload)
                        .with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.photos[0].alt").value("Foto de la guardería"))
                .andReturn().getResponse().getContentAsString();
        assertMatchesInitialPage(publishedManifest());
        String firstId = JsonPath.read(first, "$.photos[0].id");
        assertTrue(firstId.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"));
        assertArrayEquals(firstJpeg, Files.readAllBytes(photoPath(firstId)));

        mvc.perform(put(API + "/text").with(user("admin").roles("ADMIN"))
                        .header(GUIDE_REVISION_HEADER, guideRevision())
                        .contentType(MediaType.APPLICATION_JSON).content(TEXT))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.placeDescription").value("Una descripción.\n\nOtra línea."))
                .andExpect(jsonPath("$.photos[0].id").value(firstId));

        String second = mvc.perform(multipart(API + "/photos").file(secondUpload)
                        .param("alt", "Patio").with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String secondId = JsonPath.read(second, "$.photos[1].id");

        String replacement = mvc.perform(multipart(HttpMethod.PUT, API + "/photos/{id}", firstId)
                        .file(secondUpload).param("alt", "Habitación")
                        .with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.placeTitle").value("Las habitaciones"))
                .andExpect(jsonPath("$.photos[0].alt").value("Habitación"))
                .andExpect(jsonPath("$.photos[1].id").value(secondId))
                .andReturn().getResponse().getContentAsString();
        String replacementId = JsonPath.read(replacement, "$.photos[0].id");
        assertNotEquals(firstId, replacementId);
        assertFalse(Files.exists(photoPath(firstId)));
        assertArrayEquals(secondJpeg, Files.readAllBytes(photoPath(replacementId)));
        assertEquals("Guardería felina", JsonPath.read(publishedManifest(), "$.descriptor"));

        mvc.perform(get(API + "/photos/{id}", replacementId).with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG))
                .andExpect(content().bytes(secondJpeg));

        mvc.perform(delete(API + "/photos/{id}", replacementId).with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.photos.length()").value(1))
                .andExpect(jsonPath("$.photos[0].id").value(secondId));
        assertFalse(Files.exists(photoPath(replacementId)));
        Files.write(photoPath(replacementId), secondJpeg);
        mvc.perform(get(API + "/photos/{id}", replacementId).with(user("admin").roles("ADMIN")))
                .andExpect(status().isNotFound());
        assertEquals(secondId, JsonPath.read(publishedManifest(), "$.photos[0].id"));
        mvc.perform(delete(API + "/photos/{id}", secondId).with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.photos").isEmpty());
        assertEquals("Guardería felina", JsonPath.read(publishedManifest(), "$.descriptor"));
        assertFalse(Files.exists(photoPath(secondId)));
    }

    @Test
    void invalidEditsDoNotPublishContent() throws Exception {
        mvc.perform(put(API + "/text").with(user("admin").roles("ADMIN"))
                        .header(GUIDE_REVISION_HEADER, guideRevision())
                        .contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest());
        mvc.perform(put(API + "/text").with(user("admin").roles("ADMIN"))
                        .header(GUIDE_REVISION_HEADER, guideRevision())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(TEXT.replace("Las habitaciones", "  ")))
                .andExpect(status().isBadRequest());
        mvc.perform(multipart(API + "/photos").file(upload("<svg></svg>".getBytes()))
                        .with(user("admin").roles("ADMIN")))
                .andExpect(status().isBadRequest());
        assertFalse(Files.exists(directory.resolve("site/published/site.json")));
    }

    @Test
    void simultaneousGuidePublicationsFromTheSameRevisionAcceptOnlyOne() throws Exception {
        String revision = guideRevision();
        String firstDraft = guideContent("").replace("Guardería felina", "Guardería cerca del mar");
        String secondDraft = guideContent("").replace("Bienvenidos a Cat World.", "Hola, soy Melina.");
        var start = new CountDownLatch(1);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = executor.submit(() -> {
                start.await();
                return mvc.perform(guide(firstDraft, revision)).andReturn().getResponse().getStatus();
            });
            var second = executor.submit(() -> {
                start.await();
                return mvc.perform(guide(secondDraft, revision)).andReturn().getResponse().getStatus();
            });
            start.countDown();
            int firstStatus = first.get(10, TimeUnit.SECONDS);
            int secondStatus = second.get(10, TimeUnit.SECONDS);
            assertEquals(List.of(200, 409), List.of(firstStatus, secondStatus).stream().sorted().toList());
            String saved = publishedManifest();
            assertEquals(firstStatus == 200 ? "Guardería cerca del mar" : "Guardería felina",
                    JsonPath.read(saved, "$.descriptor"));
            assertEquals(secondStatus == 200 ? "Hola, soy Melina." : "Bienvenidos a Cat World.",
                    JsonPath.read(saved, "$.introduction"));
        }
    }

    @Test
    void albumChangesKeepTheGuideRevisionAndRetryConfirmsAnIdenticalGuide() throws Exception {
        String revision = guideRevision();
        MockMultipartFile file = upload(new byte[] {1});
        doReturn(new NormalizedCatPhoto(new byte[] {1}, 1, 1, "room")).when(normalizer).normalize(file);
        mvc.perform(multipart(API + "/photos").file(file).with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(header().doesNotExist(GUIDE_REVISION_HEADER));
        assertEquals(revision, guideRevision());
        String first = guideContent("{\"kind\":\"gallery\"}");
        String savedRevision = mvc.perform(guide(first, revision))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.photos.length()").value(1))
                .andReturn().getResponse().getHeader(GUIDE_REVISION_HEADER);
        assertNotEquals(revision, savedRevision);
        String saved = publishedManifest();
        assertFalse(saved.contains("guideRevision"));
        mvc.perform(guide(first, revision))
                .andExpect(status().isOk())
                .andExpect(header().string(GUIDE_REVISION_HEADER, savedRevision));
        mvc.perform(guide(first.replace("Guardería felina", "Otro título"), revision))
                .andExpect(status().isConflict());
        mvc.perform(put(API + "/text").with(user("admin").roles("ADMIN"))
                        .header(GUIDE_REVISION_HEADER, revision).contentType(MediaType.APPLICATION_JSON)
                        .content(TEXT.replace("Guardería felina", "Otro título")))
                .andExpect(status().isConflict());
        mvc.perform(multipart(HttpMethod.PUT, API + "/guide").param("content", first)
                        .with(user("admin").roles("ADMIN")))
                .andExpect(status().isBadRequest());
        assertEquals(saved, publishedManifest());
    }

    @Test
    void guideUpdatesPreserveOldManifestsAndMediaAndRespectDeliberatelyEmptyTabs() throws Exception {
        String oldPhoto = "074a3b4e-7dc7-4ee7-860d-2f8d3b20c2ee";
        Path manifest = directory.resolve("site/published/site.json");
        Files.createDirectories(manifest.getParent());
        Files.writeString(manifest, TEXT.strip().replaceFirst("}$", ",\"photos\":[{\"id\":\"" + oldPhoto
                + "\",\"alt\":\"Patio\"}]}"));
        mvc.perform(get(API).with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guide").doesNotExist())
                .andExpect(jsonPath("$.photos[0].id").value(oldPhoto));

        byte[] animation = gif(8, 8, 2);
        String item = """
                {"kind":"faq","items":[{"title":"¿Qué comen?","text":"Su alimento habitual.",
                "image":{"id":"upload-0","format":"jpg"}}]}
                """.strip();
        String feature = """
                {"kind":"feature","title":"Una habitación","text":"Su espacio para descansar.",
                "image":{"id":"upload-1","format":"gif"}}
                """.strip();
        MockMultipartFile photo = illustration("upload-1", new byte[] {1});
        byte[] jpeg = {(byte) 0xff, (byte) 0xd8, 1};
        doReturn(new NormalizedCatPhoto(jpeg, 1, 1, "illustration")).when(normalizer).normalize(photo);
        String saved = mvc.perform(guide(guideContent("{\"kind\":\"gallery\"}," + item + "," + feature))
                        .file(illustration(animation)).file(photo))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.photos[0].id").value(oldPhoto))
                .andExpect(jsonPath("$.guide.packing.text").value(""))
                .andExpect(jsonPath("$.guide.packing.sections").isEmpty())
                .andExpect(jsonPath("$.guide.home[1].items[0].image.format").value("gif"))
                .andExpect(jsonPath("$.guide.home[2].image.format").value("jpg"))
                .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(saved, "$.guide.home[1].items[0].image.id");
        String staticId = JsonPath.read(saved, "$.guide.home[2].image.id");
        assertArrayEquals(jpeg, Files.readAllBytes(illustrationPath(staticId, "jpg")));
        assertArrayEquals(animation, Files.readAllBytes(illustrationPath(id, "gif")));
        byte[] still = Files.readAllBytes(illustrationPath(id, "jpg"));
        BufferedImage thumbnail = ImageIO.read(new ByteArrayInputStream(still));
        Color firstFrame = new Color(thumbnail.getRGB(4, 4));
        assertTrue(firstFrame.getRed() > 200 && firstFrame.getGreen() < 40);
        mvc.perform(get(API + "/illustrations/{id}", id).with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk()).andExpect(content().contentType(MediaType.IMAGE_GIF))
                .andExpect(content().bytes(animation));
        mvc.perform(get(API + "/illustrations/{id}?still=true", id).with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk()).andExpect(content().contentType(MediaType.IMAGE_JPEG))
                .andExpect(content().bytes(still));

        mvc.perform(put(API + "/text").with(user("admin").roles("ADMIN"))
                        .header(GUIDE_REVISION_HEADER, guideRevision())
                        .contentType(MediaType.APPLICATION_JSON).content(TEXT))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guide.home[1].items[0].image.id").value(id));

        String reordered = guideContent(item.replace("upload-0", id) + ",{\"kind\":\"gallery\"}");
        mvc.perform(guide(reordered)).andExpect(status().isOk())
                .andExpect(jsonPath("$.guide.home[0].items[0].image.id").value(id))
                .andExpect(jsonPath("$.guide.home[1].kind").value("gallery"));
        assertEquals(id, JsonPath.read(publishedManifest(), "$.guide.home[0].items[0].image.id"));
        assertFalse(Files.exists(illustrationPath(staticId, "jpg")));

        mvc.perform(guide(guideContent(""))).andExpect(status().isOk())
                .andExpect(jsonPath("$.photos[0].id").value(oldPhoto))
                .andExpect(jsonPath("$.guide.home").isEmpty());
        assertFalse(Files.exists(illustrationPath(id, "gif")));
        assertFalse(Files.exists(illustrationPath(id, "jpg")));
        mvc.perform(get(API + "/illustrations/{id}", id).with(user("admin").roles("ADMIN")))
                .andExpect(status().isNotFound());
        mvc.perform(guide(reordered)).andExpect(status().isBadRequest());
        assertEquals(List.of(), JsonPath.read(publishedManifest(), "$.guide.home"));
    }

    @Test
    void invalidGuideMediaDoesNotPublishAnyPartOfTheChange() throws Exception {
        String first = """
                {"kind":"feature","title":"Una habitación","text":"Su espacio para descansar.",
                "image":{"id":"upload-0","format":"gif"}}
                """.strip();
        byte[] animated = gif(8, 8, 2);
        String revision = guideRevision();
        mvc.perform(guide(guideContent(first), revision).file(illustration(animated))).andExpect(status().isOk());
        String before = publishedManifest();
        mvc.perform(guide(guideContent(first), revision).file(illustration(animated)))
                .andExpect(status().isConflict());
        String id = JsonPath.read(before, "$.guide.home[0].image.id");
        String two = guideContent(first + "," + first.replace("upload-0", "upload-1"));

        byte[] large = java.util.Arrays.copyOf(animated, 2 * 1024 * 1024 + 1);
        mvc.perform(guide(two).file(illustration(animated)).file(illustration("upload-1", large)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("PUBLIC_SITE_GIF_FILE_TOO_LARGE"));
        mvc.perform(guide(guideContent(first)).file(illustration(gif(641, 1, 1))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("PUBLIC_SITE_GIF_DIMENSIONS_TOO_LARGE"));
        mvc.perform(guide(guideContent(first)).file(illustration(gif(1, 1, 61))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("PUBLIC_SITE_GIF_TOO_MANY_FRAMES"));
        mvc.perform(guide(guideContent(first)).file(illustration("GIF89a".getBytes())))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("CAT_PHOTO_UNDECODABLE"));
        mvc.perform(guide(guideContent(first)).file(illustration("<svg></svg>".getBytes())))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("CAT_PHOTO_UNSUPPORTED_FORMAT"));
        mvc.perform(guide(guideContent(first.replace("\"image\":", "\"art\":\"door\",\"image\":")))
                        .file(illustration(animated))).andExpect(status().isBadRequest());
        assertEquals(before, publishedManifest());
        try (var files = Files.list(illustrationPath(id, "gif").getParent())) {
            assertEquals(2, files.count());
        }
        assertArrayEquals(animated, Files.readAllBytes(illustrationPath(id, "gif")));
    }

    @Test
    void unusableStorageRejectsPublicationWithoutDisablingTheApplication() throws Exception {
        String revision = guideRevision();
        Files.writeString(directory.resolve("site"), "A file occupies the configured directory");
        mvc.perform(put(API + "/text").with(user("admin").roles("ADMIN"))
                        .header(GUIDE_REVISION_HEADER, revision)
                        .contentType(MediaType.APPLICATION_JSON).content(TEXT))
                .andExpect(status().isServiceUnavailable());
        mvc.perform(get("/api/owners").with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk());
    }

    private static MockMultipartFile upload(byte[] bytes) {
        return new MockMultipartFile("file", "uploaded.jpg", "image/jpeg", bytes);
    }

    private String guideRevision() throws Exception {
        return mvc.perform(get(API).with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getHeader(GUIDE_REVISION_HEADER);
    }

    private MockMultipartHttpServletRequestBuilder guide(String content) throws Exception {
        return guide(content, guideRevision());
    }

    private static MockMultipartHttpServletRequestBuilder guide(String content, String revision) {
        var request = multipart(HttpMethod.PUT, API + "/guide");
        request.param("content", content).header(GUIDE_REVISION_HEADER, revision)
                .with(user("admin").roles("ADMIN"));
        return request;
    }

    private static String guideContent(String home) {
        return TEXT.strip().replaceFirst("}$", "") + """
                ,"guide":{"home":[%s],"packing":{"title":"Qué llevar","sections":[]},
                "arrival":{"title":"Llegada y retiro","text":"","sections":[]}}}
                """.formatted(home);
    }

    private static MockMultipartFile illustration(byte[] bytes) {
        return illustration("upload-0", bytes);
    }

    private static MockMultipartFile illustration(String name, byte[] bytes) {
        return new MockMultipartFile(name, "illustration.jpg", "image/jpeg", bytes);
    }

    private static byte[] gif(int width, int height, int frames) throws Exception {
        var bytes = new ByteArrayOutputStream();
        var writer = ImageIO.getImageWritersByFormatName("gif").next();
        try (var output = new MemoryCacheImageOutputStream(bytes)) {
            writer.setOutput(output);
            writer.prepareWriteSequence(null);
            for (int index = 0; index < frames; index++) {
                var frame = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
                var graphics = frame.createGraphics();
                graphics.setColor(index == 0 ? Color.RED : Color.GREEN);
                graphics.fillRect(0, 0, width, height);
                graphics.dispose();
                writer.writeToSequence(new IIOImage(frame, null, null), null);
            }
            writer.endWriteSequence();
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
    }

    private static Path illustrationPath(String id, String format) {
        return directory.resolve("site/published/illustrations/" + id + "." + format);
    }

    private static Path photoPath(String id) {
        return directory.resolve("site/published/photos/" + id + ".jpg");
    }

    private static String publishedManifest() throws Exception {
        return Files.readString(directory.resolve("site/published/site.json"));
    }
}
