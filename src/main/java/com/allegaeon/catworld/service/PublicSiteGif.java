package com.allegaeon.catworld.service;

import com.allegaeon.catworld.exception.CatPhotoException;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.metadata.IIOMetadataNode;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

import static com.allegaeon.catworld.exception.CatPhotoErrorCode.CAT_PHOTO_UNDECODABLE;
import static com.allegaeon.catworld.exception.CatPhotoErrorCode.PUBLIC_SITE_GIF_DIMENSIONS_TOO_LARGE;
import static com.allegaeon.catworld.exception.CatPhotoErrorCode.PUBLIC_SITE_GIF_FILE_TOO_LARGE;
import static com.allegaeon.catworld.exception.CatPhotoErrorCode.PUBLIC_SITE_GIF_TOO_MANY_FRAMES;

final class PublicSiteGif {
    private static final long MAX_BYTES = 2L * 1024 * 1024;
    private static final int MAX_SIDE = 640;
    private static final int MAX_FRAMES = 60;

    static boolean isGif(MultipartFile file) throws IOException {
        try (var input = file.getInputStream()) {
            String header = new String(input.readNBytes(6), StandardCharsets.US_ASCII);
            return header.equals("GIF87a") || header.equals("GIF89a");
        }
    }

    static byte[] read(MultipartFile file) throws IOException {
        if (file.getSize() > MAX_BYTES) {
            throw new CatPhotoException(PUBLIC_SITE_GIF_FILE_TOO_LARGE);
        }
        return file.getBytes();
    }

    static byte[] still(byte[] animation) throws IOException {
        ImageReader reader = ImageIO.getImageReadersByFormatName("gif").next();
        BufferedImage still;
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(animation))) {
            reader.setInput(input);
            IIOMetadataNode screen = node(reader.getStreamMetadata()
                    .getAsTree("javax_imageio_gif_stream_1.0"), "LogicalScreenDescriptor");
            int width = number(screen, "logicalScreenWidth");
            int height = number(screen, "logicalScreenHeight");
            checkDimensions(width, height);

            int frames = reader.getNumImages(true);
            if (frames < 1) {
                throw new CatPhotoException(CAT_PHOTO_UNDECODABLE);
            }
            if (frames > MAX_FRAMES) {
                throw new CatPhotoException(PUBLIC_SITE_GIF_TOO_MANY_FRAMES);
            }
            still = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
            for (int index = 0; index < frames; index++) {
                // Check the frame rectangle before decoding its pixels. The canvas alone is not a bound.
                int frameWidth = reader.getWidth(index);
                int frameHeight = reader.getHeight(index);
                checkDimensions(frameWidth, frameHeight);
                IIOMetadataNode frame = node(reader.getImageMetadata(index)
                        .getAsTree("javax_imageio_gif_image_1.0"), "ImageDescriptor");
                int left = number(frame, "imageLeftPosition");
                int top = number(frame, "imageTopPosition");
                if (left + frameWidth > width || top + frameHeight > height) {
                    throw new CatPhotoException(CAT_PHOTO_UNDECODABLE);
                }
                BufferedImage decoded = reader.read(index);
                if (index == 0) {
                    var graphics = still.createGraphics();
                    try {
                        graphics.setColor(Color.WHITE);
                        graphics.fillRect(0, 0, width, height);
                        graphics.drawImage(decoded, left, top, null);
                    } finally {
                        graphics.dispose();
                    }
                }
            }
        } catch (IOException | IllegalArgumentException | IndexOutOfBoundsException exception) {
            throw new CatPhotoException(CAT_PHOTO_UNDECODABLE);
        } finally {
            reader.dispose();
        }

        var jpeg = new ByteArrayOutputStream();
        if (!ImageIO.write(still, "jpg", jpeg)) {
            throw new IOException("No JPEG encoder is available for the public site");
        }
        return jpeg.toByteArray();
    }

    private static IIOMetadataNode node(org.w3c.dom.Node tree, String name) {
        return (IIOMetadataNode) ((IIOMetadataNode) tree).getElementsByTagName(name).item(0);
    }

    private static int number(IIOMetadataNode node, String name) {
        return Integer.parseInt(node.getAttribute(name));
    }

    private static void checkDimensions(int width, int height) {
        if (width < 1 || height < 1) {
            throw new CatPhotoException(CAT_PHOTO_UNDECODABLE);
        }
        if (width > MAX_SIDE || height > MAX_SIDE) {
            throw new CatPhotoException(PUBLIC_SITE_GIF_DIMENSIONS_TOO_LARGE);
        }
    }

    private PublicSiteGif() {}
}
