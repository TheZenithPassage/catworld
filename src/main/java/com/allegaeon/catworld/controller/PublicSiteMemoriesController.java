package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.service.PublicSiteMemories;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.UUID;

@RestController
@RequestMapping(PublicSiteMemoriesController.PATH)
@ConditionalOnProperty(name = "catworld.public-site.enabled", havingValue = "true")
@ConditionalOnProperty(name = "catworld.demo.enabled", havingValue = "false", matchIfMissing = true)
@Profile("!demo")
@RequiredArgsConstructor
public class PublicSiteMemoriesController {
    public static final String PATH = "/api/admin/public-site/memories";
    private final PublicSiteMemories memories;

    @GetMapping
    public PublicSiteMemories.Listing list(@RequestParam UUID stayId) throws IOException {
        return memories.list(stayId);
    }

    @GetMapping("/published")
    public PublicSiteMemories.PublishedMemories listPublished() throws IOException {
        return memories.listPublished();
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public PublicSiteMemories.Memory publish(@RequestParam UUID id, @RequestParam UUID stayId,
            @RequestParam String title, @RequestParam String caption, @RequestParam String onWebsite,
            @RequestParam String permissionConfirmed, @RequestParam(defaultValue = "") String reviewedUnconfirmed,
            @RequestPart MultipartFile video,
            @RequestPart MultipartFile cover) throws IOException {
        if (!"true".equals(onWebsite) && !"false".equals(onWebsite)) {
            throw new BadRequestException("A website visibility choice is required");
        }
        return memories.publish(new PublicSiteMemories.Draft(id, stayId, title, caption,
                "true".equals(onWebsite), "true".equals(permissionConfirmed), reviewedUnconfirmed, video, cover));
    }

    @PutMapping("/{id}/visibility")
    public PublicSiteMemories.Memory visibility(@PathVariable UUID id, @Valid @RequestBody Visibility visibility)
            throws IOException {
        return memories.visibility(id, visibility.onWebsite());
    }

    @PostMapping("/{id}/permalink")
    public PublicSiteMemories.Memory recoverPermalink(@PathVariable UUID id) throws IOException {
        return memories.recoverPermalink(id);
    }

    @ExceptionHandler(IOException.class)
    public ResponseEntity<Void> unavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
    }

    public record Visibility(@NotNull Boolean onWebsite) {}
}
