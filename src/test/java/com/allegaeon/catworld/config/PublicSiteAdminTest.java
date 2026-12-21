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

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;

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
                delete(API + "/photos/{id}", "photo"))) {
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
                        .contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest());
        mvc.perform(put(API + "/text").with(user("admin").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(TEXT.replace("Las habitaciones", "  ")))
                .andExpect(status().isBadRequest());
        mvc.perform(multipart(API + "/photos").file(upload("<svg></svg>".getBytes()))
                        .with(user("admin").roles("ADMIN")))
                .andExpect(status().isBadRequest());
        assertFalse(Files.exists(directory.resolve("site/published/site.json")));
    }

    @Test
    void unusableStorageRejectsPublicationWithoutDisablingTheApplication() throws Exception {
        Files.writeString(directory.resolve("site"), "A file occupies the configured directory");
        mvc.perform(put(API + "/text").with(user("admin").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON).content(TEXT))
                .andExpect(status().isServiceUnavailable());
        mvc.perform(get("/api/owners").with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk());
    }

    private static MockMultipartFile upload(byte[] bytes) {
        return new MockMultipartFile("file", "uploaded.jpg", "image/jpeg", bytes);
    }

    private static Path photoPath(String id) {
        return directory.resolve("site/published/photos/" + id + ".jpg");
    }

    private static String publishedManifest() throws Exception {
        return Files.readString(directory.resolve("site/published/site.json"));
    }
}
