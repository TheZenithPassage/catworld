package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.PublicSiteContent;
import com.allegaeon.catworld.dto.PublicSiteContent.Photo;
import com.allegaeon.catworld.dto.PublicSiteContent.Text;
import com.allegaeon.catworld.dto.PublicSiteGuide;
import com.allegaeon.catworld.dto.PublicSiteGuide.Illustration;
import com.allegaeon.catworld.dto.PublicSiteGuide.Item;
import com.allegaeon.catworld.dto.PublicSiteGuide.Section;
import com.allegaeon.catworld.dto.PublicSiteGuide.Tab;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.exception.ResourceNotFoundException;
import jakarta.validation.Validator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.MultiValueMap;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardCopyOption.REPLACE_EXISTING;

@Service
public class PublicSiteService {
    private static final Logger log = LoggerFactory.getLogger(PublicSiteService.class);
    private static final String DEFAULT_ALT = "Foto de la guardería";
    private static final Set<String> ART = Set.of("over", "together", "door", "meal", "book", "carrier", "peek");

    private final String directory;
    private final ObjectMapper json;
    private final LibVipsCatPhotoNormalizer normalizer;
    private final Validator validator;

    public PublicSiteService(@Value("${catworld.public-site.directory:}") String directory,
                             ObjectMapper json, LibVipsCatPhotoNormalizer normalizer, Validator validator) {
        this.directory = directory;
        this.json = json;
        this.normalizer = normalizer;
        this.validator = validator;
    }

    public synchronized PublicSiteContent current() throws IOException {
        return read(storage());
    }

    public String guideRevision(PublicSiteContent content) {
        try {
            byte[] guideContent = json.writeValueAsBytes(withPhotos(content, List.of()));
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(guideContent));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is required by Java", exception);
        }
    }

    public synchronized PublicSiteContent updateText(Text text, String revision) throws IOException {
        Path root = storage();
        PublicSiteContent current = read(root);
        PublicSiteContent updated = withText(text, current.photos(), current.guide());
        if (!guideRevision(current).equals(revision)) {
            if (updated.equals(current)) return current;
            throw staleGuide();
        }
        return publish(root, updated, Map.of());
    }

    public synchronized PublicSiteContent updateGuide(PublicSiteGuide.Edit edit, String revision,
            MultiValueMap<String, MultipartFile> uploads) throws IOException {
        validate(edit);
        Text text = edit.text();
        validate(text);
        PublicSiteGuide guide = edit.guide();
        validateGuide(guide);

        Path root = storage();
        PublicSiteContent current = read(root);
        var existing = illustrations(current.guide());
        var requested = illustrations(guide);
        // Check the draft's base while holding the same lock as publication and album updates.
        if (!guideRevision(current).equals(revision)) {
            // A retry can confirm the exact current content without writing or touching media.
            if (uploads.isEmpty() && existing.keySet().containsAll(requested.keySet())
                    && withText(text, current.photos(), replaceIllustrations(guide, existing)).equals(current)) {
                return current;
            }
            throw staleGuide();
        }
        if (uploads.keySet().stream().anyMatch(id -> !id.startsWith("upload-") || !requested.containsKey(id))) {
            throw new BadRequestException("An upload was not referenced in the guide");
        }
        var resolved = new LinkedHashMap<String, Illustration>();
        var media = new LinkedHashMap<Path, byte[]>();
        for (String id : requested.keySet()) {
            if (id.startsWith("upload-")) {
                List<MultipartFile> files = uploads.get(id);
                if (files == null || files.size() != 1) {
                    throw new BadRequestException("An illustration upload must have exactly one file");
                }
                resolved.put(id, prepareIllustration(root, files.getFirst(), media));
            } else {
                Illustration image = existing.get(id);
                if (image == null) {
                    throw new BadRequestException("The illustration is not in the current guide");
                }
                resolved.put(id, image);
            }
        }
        PublicSiteGuide publishedGuide = replaceIllustrations(guide, resolved);
        PublicSiteContent updated = publish(root, withText(text, current.photos(), publishedGuide), media);

        var retained = illustrations(publishedGuide);
        existing.values().stream().filter(image -> !retained.containsKey(image.id())).forEach(image -> {
            deleteBestEffort(illustrationPath(root, image.id(), image.format()));
            if (image.format().equals("gif")) {
                deleteBestEffort(illustrationPath(root, image.id(), "jpg"));
            }
        });
        return updated;
    }

    public synchronized IllustrationFile publishedIllustration(UUID id, boolean still) throws IOException {
        Path root = storage();
        Illustration image = illustrations(read(root).guide()).get(id.toString());
        if (image == null) {
            throw new ResourceNotFoundException("Published illustration", id);
        }
        String format = still ? "jpg" : image.format();
        try {
            return new IllustrationFile(Files.readAllBytes(illustrationPath(root, image.id(), format)),
                    format.equals("gif"));
        } catch (NoSuchFileException exception) {
            throw new ResourceNotFoundException("Published illustration", id);
        }
    }

    public record IllustrationFile(byte[] bytes, boolean gif) {}

    public synchronized PublicSiteContent addPhoto(MultipartFile file, String alt) throws IOException {
        Path root = storage();
        return savePhoto(root, read(root), null, file, alt);
    }

    public synchronized PublicSiteContent replacePhoto(UUID id, MultipartFile file, String alt) throws IOException {
        Path root = storage();
        return savePhoto(root, read(root), id, file, alt);
    }

    public synchronized PublicSiteContent removePhoto(UUID id) throws IOException {
        Path root = storage();
        PublicSiteContent current = read(root);
        var photos = new ArrayList<>(current.photos());
        photos.remove(photoIndex(photos, id));
        PublicSiteContent updated = publish(root, withPhotos(current, photos), Map.of());
        deleteBestEffort(photoPath(root, id));
        return updated;
    }

    public synchronized byte[] publishedPhoto(UUID id) throws IOException {
        Path root = storage();
        photoIndex(read(root).photos(), id);
        try {
            return Files.readAllBytes(photoPath(root, id));
        } catch (NoSuchFileException exception) {
            throw new ResourceNotFoundException("Published photo", id);
        }
    }

    private PublicSiteContent savePhoto(Path root, PublicSiteContent current, UUID previousId,
                                        MultipartFile file, String alt) throws IOException {
        var photos = new ArrayList<>(current.photos());
        int index = previousId == null ? photos.size() : photoIndex(photos, previousId);
        String cleanAlt = alt == null ? "" : alt.strip();
        if (cleanAlt.length() > 240) {
            throw new BadRequestException("Photo alt text must have at most 240 characters");
        }
        UUID id = UUID.randomUUID();
        var photo = new Photo(id, cleanAlt.isEmpty() ? DEFAULT_ALT : cleanAlt);
        if (previousId == null) {
            photos.add(photo);
        } else {
            photos.set(index, photo);
        }

        byte[] jpeg = normalizer.normalize(file).bytes();
        PublicSiteContent updated = publish(root, withPhotos(current, photos), Map.of(photoPath(root, id), jpeg));
        if (previousId != null) {
            deleteBestEffort(photoPath(root, previousId));
        }
        return updated;
    }

    private PublicSiteContent read(Path root) throws IOException {
        try {
            byte[] contents = Files.readAllBytes(manifestPath(root));
            var current = json.readValue(contents, PublicSiteContent.class);
            if (current == null) {
                throw new IOException("The public site manifest is empty");
            }
            return current;
        } catch (NoSuchFileException exception) {
            return PublicSiteContent.initial();
        } catch (JacksonException exception) {
            throw new IOException("The published site manifest could not be read", exception);
        }
    }

    private PublicSiteContent publish(Path root, PublicSiteContent updated, Map<Path, byte[]> media)
            throws IOException {
        byte[] manifest = json.writeValueAsBytes(updated);
        Files.createDirectories(manifestPath(root).getParent());
        Path staging = Files.createTempDirectory(root, ".publish-");
        Path stagedManifest = staging.resolve("site.json");
        var newFiles = new ArrayList<Path>();
        try {
            Files.write(stagedManifest, manifest);
            for (var entry : media.entrySet()) {
                Path target = entry.getKey();
                Path stagedFile = staging.resolve(target.getFileName());
                Files.createDirectories(target.getParent());
                Files.write(stagedFile, entry.getValue());
                Files.move(stagedFile, target, ATOMIC_MOVE);
                newFiles.add(target);
            }
            // Nginx can read the prior manifest during a write. Switch it only when the new media exists.
            Files.move(stagedManifest, manifestPath(root), ATOMIC_MOVE, REPLACE_EXISTING);
            return updated;
        } catch (IOException exception) {
            newFiles.forEach(PublicSiteService::deleteBestEffort);
            throw exception;
        } finally {
            media.keySet().forEach(path -> deleteBestEffort(staging.resolve(path.getFileName())));
            deleteBestEffort(stagedManifest);
            deleteBestEffort(staging);
        }
    }

    private Path storage() throws IOException {
        if (directory.isBlank()) {
            throw new IOException("The public site storage directory is not configured");
        }
        try {
            return Path.of(directory);
        } catch (InvalidPathException exception) {
            throw new IOException("The public site storage directory is invalid", exception);
        }
    }

    private static Path manifestPath(Path root) {
        return root.resolve("published/site.json");
    }

    private static Path photoPath(Path root, UUID id) {
        return root.resolve("published/photos").resolve(id + ".jpg");
    }

    private static Path illustrationPath(Path root, String id, String format) {
        return root.resolve("published/illustrations").resolve(id + "." + format);
    }

    private static int photoIndex(List<Photo> photos, UUID id) {
        for (int index = 0; index < photos.size(); index++) {
            if (id.equals(photos.get(index).id())) {
                return index;
            }
        }
        throw new ResourceNotFoundException("Published photo", id);
    }

    private static PublicSiteContent withPhotos(PublicSiteContent current, List<Photo> photos) {
        return new PublicSiteContent(current.descriptor(), current.introduction(), current.placeTitle(),
                current.placeDescription(), photos, current.guide());
    }

    private static PublicSiteContent withText(Text text, List<Photo> photos, PublicSiteGuide guide) {
        return new PublicSiteContent(text.descriptor().strip(), text.introduction().strip(),
                text.placeTitle().strip(), text.placeDescription().strip(), photos, guide);
    }

    private static ConflictException staleGuide() {
        return new ConflictException("The published guide changed after this draft was opened");
    }

    private void validate(Object content) {
        var violations = validator.validate(content);
        if (!violations.isEmpty()) {
            throw new BadRequestException("Invalid public site guide content");
        }
    }

    private static void validateGuide(PublicSiteGuide guide) {
        if (guide == null) {
            return;
        }
        validateSections(guide.home(), true);
        validateSections(guide.packing().sections(), false);
        validateSections(guide.arrival().sections(), false);
    }

    private static void validateSections(List<Section> sections, boolean galleryAllowed) {
        boolean hasGallery = false;
        for (Section section : sections) {
            switch (section.kind()) {
                case "gallery" -> {
                    if (!galleryAllowed || hasGallery) {
                        throw new BadRequestException("Only one gallery is allowed, in the home tab");
                    }
                    hasGallery = true;
                    validateSectionFields(section, false, false);
                }
                case "faq", "things" -> {
                    validateSectionFields(section, false, true);
                    if (section.items() == null) {
                        throw new BadRequestException("A list of guide items is required");
                    }
                    section.items().forEach(item -> validateArt(item.art(), item.image()));
                }
                case "feature" -> {
                    validateSectionFields(section, true, false);
                    if (section.title() == null || section.title().isBlank()
                            || section.text() == null || section.text().isBlank()) {
                        throw new BadRequestException("Guide sections require a title and text");
                    }
                    validateArt(section.art(), section.image());
                }
            }
        }
    }

    private static void validateSectionFields(Section section, boolean presentationAllowed, boolean itemsAllowed) {
        if ((!presentationAllowed && (section.title() != null || section.text() != null
                || section.art() != null || section.image() != null)) || (!itemsAllowed && section.items() != null)) {
            throw new BadRequestException("Guide fields do not match the section type");
        }
    }

    private static void validateArt(String art, Illustration image) {
        if (art != null && !art.isEmpty() && (image != null || !ART.contains(art))) {
            throw new BadRequestException("Choose a guide illustration or a built-in illustration");
        }
    }

    private static Map<String, Illustration> illustrations(PublicSiteGuide guide) {
        var images = new LinkedHashMap<String, Illustration>();
        if (guide != null) {
            Stream.of(guide.home(), guide.packing().sections(), guide.arrival().sections()).flatMap(List::stream)
                    .flatMap(section -> switch (section.kind()) {
                        case "feature" -> Stream.ofNullable(section.image());
                        case "faq", "things" -> section.items().stream().map(Item::image);
                        default -> Stream.empty();
                    })
                    .filter(image -> image != null).forEach(image -> images.put(image.id(), image));
        }
        return images;
    }

    private Illustration prepareIllustration(Path root, MultipartFile file, Map<Path, byte[]> media)
            throws IOException {
        String id = UUID.randomUUID().toString();
        if (PublicSiteGif.isGif(file)) {
            byte[] animation = PublicSiteGif.read(file);
            media.put(illustrationPath(root, id, "jpg"), PublicSiteGif.still(animation));
            media.put(illustrationPath(root, id, "gif"), animation);
            return new Illustration(id, "gif");
        }
        media.put(illustrationPath(root, id, "jpg"), normalizer.normalize(file).bytes());
        return new Illustration(id, "jpg");
    }

    private static PublicSiteGuide replaceIllustrations(PublicSiteGuide guide, Map<String, Illustration> images) {
        return guide == null ? null : new PublicSiteGuide(replaceSections(guide.home(), images),
                replaceTab(guide.packing(), images), replaceTab(guide.arrival(), images));
    }

    private static Tab replaceTab(Tab tab, Map<String, Illustration> images) {
        return new Tab(tab.title().strip(), tab.text() == null ? "" : tab.text().strip(),
                replaceSections(tab.sections(), images));
    }

    private static List<Section> replaceSections(List<Section> sections, Map<String, Illustration> images) {
        return sections.stream().map(section -> switch (section.kind()) {
            case "gallery" -> new Section(section.kind(), null, null, null, null, null);
            case "feature" -> new Section(section.kind(), section.title().strip(), section.text().strip(),
                    section.art(), replaceImage(section.image(), images), null);
            case "faq", "things" -> new Section(section.kind(), null, null, null, null,
                    section.items().stream().map(item -> new Item(item.title().strip(), item.text().strip(),
                            item.art(), replaceImage(item.image(), images))).toList());
            default -> throw new IllegalStateException("Unsupported guide section");
        }).toList();
    }

    private static Illustration replaceImage(Illustration image, Map<String, Illustration> images) {
        return image == null ? null : images.get(image.id());
    }

    private static void deleteBestEffort(Path path) {
        try {
            Files.deleteIfExists(path);
        } catch (IOException exception) {
            log.warn("Could not remove public site file {}", path, exception);
        }
    }
}
