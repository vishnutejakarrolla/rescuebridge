/**
 * Downscales large (> 900 KB) mobile camera images to <= 1600px on the longest
 * edge before previewing and uploading so Gemini analysis stays fast even on
 * mobile connections. Falls back cleanly to the original file if resizing fails.
 */
export async function optimizeUploadedImageFile(
  file: File,
  resolvedMime: string
): Promise<{ file: File; dataUrl: string; mimeType: string }> {
  const readOriginal = (): Promise<{ file: File; dataUrl: string; mimeType: string }> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve({ file, dataUrl: reader.result, mimeType: resolvedMime });
        } else {
          reject(new Error('Could not read the selected image.'));
        }
      };
      reader.onerror = () =>
        reject(new Error('Failed to read the selected image file.'));
      reader.readAsDataURL(file);
    });

  if (
    file.size <= 900 * 1024 ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL === 'undefined'
  ) {
    return readOriginal();
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });

    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return readOriginal();
    ctx.drawImage(img, 0, 0, width, height);

    const outMime = resolvedMime === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outMime, 0.84)
    );
    if (!blob || blob.size >= file.size) {
      return readOriginal();
    }

    const optimizedFile = new File(
      [blob],
      file.name.replace(/\.\w+$/, outMime === 'image/webp' ? '.webp' : '.jpg'),
      { type: outMime }
    );
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () =>
        typeof r.result === 'string'
          ? resolve(r.result)
          : reject(new Error('Encoding failed'));
      r.onerror = () => reject(new Error('Encoding failed'));
      r.readAsDataURL(blob);
    });

    return { file: optimizedFile, dataUrl, mimeType: outMime };
  } catch {
    return readOriginal();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
