export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_IMAGE_EDGE = 1_280;

export async function compressPhoto(
  file: File,
  maxEdge = DEFAULT_IMAGE_EDGE,
): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Yalnızca görsel dosyaları paylaşabilirsin.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Fotoğrafın boyutu 5 MB sınırını aşamaz.');
  }
  if (!Number.isInteger(maxEdge) || maxEdge < 1) {
    throw new Error('Fotoğraf boyutu ayarı geçersiz.');
  }

  const image = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) {
    image.close();
    throw new Error('Fotoğraf küçültülemedi. Başka bir görsel deneyebilirsin.');
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  const compressed = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        reject(new Error('Fotoğraf hazırlanamadı. Başka bir görsel deneyebilirsin.'));
      },
      'image/jpeg',
      0.82,
    );
  });
  if (compressed.size > MAX_IMAGE_BYTES) {
    throw new Error('Küçültülmüş fotoğraf 5 MB sınırını aşıyor.');
  }
  return compressed;
}
