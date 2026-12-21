package com.allegaeon.catworld.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public record PublicSiteContent(String descriptor, String introduction, String placeTitle,
                                String placeDescription, List<Photo> photos) {
    public PublicSiteContent {
        photos = List.copyOf(photos);
    }

    // The first saved photo also publishes these texts. Keep them in sync with public-site/index.html.
    public static PublicSiteContent initial() {
        return new PublicSiteContent(
                "Guardería felina en Mar del Plata",
                "Un lugar para tu gato mientras vos viajás\nTambién te acompañamos si estás de mudanza o en obra.",
                "Conocé el lugar",
                "Soy Melina y estoy al frente de Cat World. La guardería tiene cinco habitaciones.",
                List.of());
    }

    public record Photo(UUID id, String alt) {}

    public record Text(
            @NotBlank @Size(max = 120) String descriptor,
            @NotBlank @Size(max = 600) String introduction,
            @NotBlank @Size(max = 120) String placeTitle,
            @NotBlank @Size(max = 3000) String placeDescription) {}
}
