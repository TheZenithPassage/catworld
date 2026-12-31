const MAX_VIDEO_BYTES = 32 * 1024 * 1024;
const MAX_COVER_BYTES = 512 * 1024;
const COVER_EDGE = 960;

export const MEMORY_VIDEO_ACCEPT = '.mp4,.mov,video/mp4,video/quicktime';
export const MEMORY_PHOTO_ACCEPT = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';

export function memoryVideo(file: File): File | null {
  const extension = file.name.split('.').at(-1)?.toLowerCase();
  if (!file.size || file.size > MAX_VIDEO_BYTES || (extension !== 'mp4' && extension !== 'mov')) {
    return null;
  }
  const type = extension === 'mp4' ? 'video/mp4' : 'video/quicktime';
  return new File([file], `video.${extension}`, { type });
}

export async function videoFrameCover(video: HTMLVideoElement): Promise<Blob | null> {
  if (video.readyState < 2 || video.seeking || video.error) return null;
  video.pause();
  return jpegCover(video, video.videoWidth, video.videoHeight);
}

export async function photoMemoryCover(file: File): Promise<Blob | null> {
  if (!file.type.match(/^image\/(?:jpeg|png|webp)$/) && !/\.(?:jpe?g|png|webp)$/i.test(file.name))
    return null;

  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    return await jpegCover(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function jpegCover(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<Blob | null> {
  if (!width || !height) return null;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return null;

  const scale = Math.min(1, COVER_EDGE / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.85, 0.65, 0.45]) {
    const jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
    if (jpeg?.type === 'image/jpeg' && jpeg.size <= MAX_COVER_BYTES) return jpeg;
  }
  return null;
}
