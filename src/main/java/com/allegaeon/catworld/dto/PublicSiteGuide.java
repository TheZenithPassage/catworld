package com.allegaeon.catworld.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

public record PublicSiteGuide(
        @NotNull List<@NotNull @Valid Section> home,
        @NotNull @Valid Tab packing,
        @NotNull @Valid Tab arrival) {

    public record Edit(String descriptor, String introduction, String placeTitle, String placeDescription,
                       @Valid PublicSiteGuide guide) {
        public PublicSiteContent.Text text() {
            return new PublicSiteContent.Text(descriptor, introduction, placeTitle, placeDescription);
        }
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Tab(@NotBlank @Size(max = 200) String title, @Size(max = 3000) String text,
                      @NotNull List<@NotNull @Valid Section> sections) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Section(@NotBlank @Pattern(regexp = "gallery|faq|things|feature") String kind,
                          @Size(max = 200) String title, @Size(max = 3000) String text,
                          String art, @Valid Illustration image, List<@NotNull @Valid Item> items) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Item(@NotBlank @Size(max = 200) String title, @NotBlank @Size(max = 3000) String text,
                       String art, @Valid Illustration image) {}

    public record Illustration(@NotBlank @Pattern(regexp = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|upload-[0-9]+") String id,
                               @NotBlank @Pattern(regexp = "jpg|gif") String format) {}
}
