const MAX_EDGE = 2048;
const JPEG_QUALITY = 0.82;
const SKIP_UNDER_BYTES = 700_000;

export async function shrinkPhoto(file: File, contentType: string): Promise<File> {
  if (contentType === "image/gif") return file;
  const heic = contentType === "image/heic" || contentType === "image/heif" || contentType === "image/heic-sequence";
  if (!heic && file.size <= SKIP_UNDER_BYTES) return file;

  try {
    const source = await decodePhoto(file);
    const width = "naturalWidth" in source ? source.naturalWidth : source.width;
    const height = "naturalHeight" in source ? source.naturalHeight : source.height;
    if (!width || !height) {
      closeSource(source);
      return file;
    }
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      closeSource(source);
      return file;
    }
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    closeSource(source);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY);
    });
    if (!blob || blob.size >= file.size) return file;
    const base = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}

async function decodePhoto(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // Some browsers can't decode HEIC this way. The image element gets another try.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function closeSource(source: ImageBitmap | HTMLImageElement) {
  if ("close" in source) source.close();
}
