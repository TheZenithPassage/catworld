package com.allegaeon.catworld.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public record PublicSiteContent(String descriptor, String introduction, String placeTitle,
                                String placeDescription, List<Photo> photos, PublicSiteGuide guide) {
    public PublicSiteContent {
        photos = List.copyOf(photos);
    }

    // The first saved photo also publishes these texts. Keep them in sync with public-site/index.html.
    public static PublicSiteContent initial() {
        return new PublicSiteContent(
                "Guardería felina en Mar del Plata",
                "Hola, soy Melina.\nCuido a tu gatito como si fuera mío. Te invito a conocer Cat World.",
                "Conocé el lugar",
                "Cinco habitaciones con sol y espacio para jugar. Cada una es para una sola familia.",
                List.of(), null);
    }

    public record Photo(UUID id, String alt) {}

    public record Text(
            @NotBlank @Size(max = 120) String descriptor,
            @NotBlank @Size(max = 600) String introduction,
            @NotBlank @Size(max = 120) String placeTitle,
            @NotBlank @Size(max = 3000) String placeDescription) {}
}
