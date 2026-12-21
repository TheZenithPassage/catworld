package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.PublicSiteContent;
import com.allegaeon.catworld.dto.PublicSiteContent.Photo;
import com.allegaeon.catworld.dto.PublicSiteContent.Text;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.ResourceNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardCopyOption.REPLACE_EXISTING;

@Service
public class PublicSiteService {
    private static final Logger log = LoggerFactory.getLogger(PublicSiteService.class);
    private static final String DEFAULT_ALT = "Foto de la guardería";

    private final String directory;
    private final ObjectMapper json;
    private final LibVipsCatPhotoNormalizer normalizer;

    public PublicSiteService(@Value("${catworld.public-site.directory:}") String directory,
                             ObjectMapper json, LibVipsCatPhotoNormalizer normalizer) {
        this.directory = directory;
        this.json = json;
        this.normalizer = normalizer;
    }

    public synchronized PublicSiteContent current() throws IOException {
        return read(storage());
    }

    public synchronized PublicSiteContent updateText(Text text) throws IOException {
        Path root = storage();
        PublicSiteContent current = read(root);
        var updated = new PublicSiteContent(text.descriptor().strip(), text.introduction().strip(),
                text.placeTitle().strip(), text.placeDescription().strip(), current.photos());
        return publish(root, updated, null, null);
    }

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
        PublicSiteContent updated = publish(root, withPhotos(current, photos), null, null);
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
        PublicSiteContent updated = publish(root, withPhotos(current, photos), id, jpeg);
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

    private PublicSiteContent publish(Path root, PublicSiteContent updated, UUID newPhotoId, byte[] jpeg)
            throws IOException {
        byte[] manifest = json.writeValueAsBytes(updated);
        Files.createDirectories(manifestPath(root).getParent());
        Path staging = Files.createTempDirectory(root, ".publish-");
        Path stagedManifest = staging.resolve("site.json");
        Path stagedPhoto = staging.resolve("photo.jpg");
        Path newPhoto = null;
        try {
            Files.write(stagedManifest, manifest);
            if (newPhotoId != null) {
                Path target = photoPath(root, newPhotoId);
                Files.createDirectories(target.getParent());
                Files.write(stagedPhoto, jpeg);
                Files.move(stagedPhoto, target, ATOMIC_MOVE);
                newPhoto = target;
            }
            // Nginx can read the prior manifest during a write. Switch it only when the new photo exists.
            Files.move(stagedManifest, manifestPath(root), ATOMIC_MOVE, REPLACE_EXISTING);
            return updated;
        } catch (IOException exception) {
            if (newPhoto != null) {
                deleteBestEffort(newPhoto);
            }
            throw exception;
        } finally {
            deleteBestEffort(stagedPhoto);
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
                current.placeDescription(), photos);
    }

    private static void deleteBestEffort(Path path) {
        try {
            Files.deleteIfExists(path);
        } catch (IOException exception) {
            log.warn("Could not remove public site file {}", path, exception);
        }
    }
}
