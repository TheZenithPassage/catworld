package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.dto.PublicSiteContent;
import com.allegaeon.catworld.dto.PublicSiteContent.Text;
import com.allegaeon.catworld.dto.PublicSiteGuide;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.service.PublicSiteService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MultipartHttpServletRequest;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin/public-site")
@ConditionalOnProperty(name = "catworld.public-site.enabled", havingValue = "true")
@ConditionalOnProperty(name = "catworld.demo.enabled", havingValue = "false", matchIfMissing = true)
@Profile("!demo")
@RequiredArgsConstructor
@Slf4j
public class PublicSiteAdminController {
    public static final String GUIDE_REVISION_HEADER = "X-Guide-Revision";

    private final PublicSiteService site;
    private final ObjectMapper json;

    @GetMapping
    public ResponseEntity<PublicSiteContent> current() throws IOException {
        return guideResponse(site.current());
    }

    @PutMapping("/text")
    public ResponseEntity<PublicSiteContent> updateText(@Valid @RequestBody Text text,
            @RequestHeader(GUIDE_REVISION_HEADER) String revision) throws IOException {
        return guideResponse(site.updateText(text, revision));
    }

    @PutMapping(value = "/guide", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<PublicSiteContent> updateGuide(@RequestParam("content") String content,
            @RequestHeader(GUIDE_REVISION_HEADER) String revision,
            MultipartHttpServletRequest request) throws IOException {
        PublicSiteGuide.Edit edit;
        try {
            edit = json.readerFor(PublicSiteGuide.Edit.class)
                    .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).readValue(content);
        } catch (JacksonException exception) {
            throw new BadRequestException("Invalid public site guide content");
        }
        if (edit == null) {
            throw new BadRequestException("Public site guide content is required");
        }
        return guideResponse(site.updateGuide(edit, revision, request.getMultiFileMap()));
    }

    private ResponseEntity<PublicSiteContent> guideResponse(PublicSiteContent content) {
        return ResponseEntity.ok().header(GUIDE_REVISION_HEADER, site.guideRevision(content)).body(content);
    }

    @GetMapping("/illustrations/{id}")
    public ResponseEntity<byte[]> publishedIllustration(@PathVariable UUID id,
            @RequestParam(defaultValue = "false") boolean still) throws IOException {
        var image = site.publishedIllustration(id, still);
        return ResponseEntity.ok().contentType(image.gif() ? MediaType.IMAGE_GIF : MediaType.IMAGE_JPEG)
                .body(image.bytes());
    }

    @PostMapping(value = "/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public PublicSiteContent addPhoto(@RequestPart("file") MultipartFile file,
                                      @RequestParam(required = false) String alt) throws IOException {
        return site.addPhoto(file, alt);
    }

    @PutMapping(value = "/photos/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public PublicSiteContent replacePhoto(@PathVariable UUID id, @RequestPart("file") MultipartFile file,
                                          @RequestParam(required = false) String alt) throws IOException {
        return site.replacePhoto(id, file, alt);
    }

    @DeleteMapping("/photos/{id}")
    public PublicSiteContent removePhoto(@PathVariable UUID id) throws IOException {
        return site.removePhoto(id);
    }

    @GetMapping(value = "/photos/{id}", produces = MediaType.IMAGE_JPEG_VALUE)
    public ResponseEntity<byte[]> publishedPhoto(@PathVariable UUID id) throws IOException {
        return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG).body(site.publishedPhoto(id));
    }

    @ExceptionHandler(IOException.class)
    public ResponseEntity<Void> storageUnavailable(IOException exception) {
        log.warn("Public site storage is unavailable", exception);
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
    }
}
