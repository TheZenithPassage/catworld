package com.allegaeon.catworld.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;

/** Both the servlet upload and the file fetched by Instagram must be temporary. */
@Component
final class ReelTransferStorage {
    private final String uploads;

    ReelTransferStorage(@Value("${spring.servlet.multipart.location:}") String uploads) {
        this.uploads = uploads;
    }

    boolean available(Path transfer) {
        if (uploads.isBlank()) return false;
        try {
            return memoryBacked(Path.of(uploads)) && memoryBacked(transfer);
        } catch (IOException | InvalidPathException | SecurityException unavailable) {
            return false;
        }
    }

    private static boolean memoryBacked(Path path) throws IOException {
        return path.isAbsolute() && Files.isDirectory(path) && Files.isWritable(path)
                && Files.getFileStore(path).type().equals("tmpfs");
    }
}
