const MAX_EDGE = 2000;

/**
 * Re-draws a phone photo onto a canvas and saves it again as a JPEG. That drops every EXIF field, including the GPS
 * position some phones add, so a visit photo carries no location (owner decision: no geotagging). The picture is also
 * scaled down, which keeps it well under the upload limit.
 *
 * shortcut: where the browser has no `createImageBitmap` or canvas (old WebViews) the original file is sent as it is,
 * and the server stores the bytes it was given; upgrade by refusing the upload instead if that ever matters.
 */
export async function stripPhotoMetadata(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}
