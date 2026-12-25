/** Ảnh nhỏ hơn mức này thì gửi nguyên bản */
const COMPRESS_OVER_BYTES = 1024 * 1024;
const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.8;

/** Thu nhỏ ảnh chụp bằng điện thoại trước khi tải lên. Trình duyệt không đọc được ảnh thì trả lại file gốc. */
export async function compressImage(file: File): Promise<File> {
  if (file.size <= COMPRESS_OVER_BYTES) return file;
  try {
    // from-image: xoay theo thông tin EXIF, nếu không ảnh chụp dọc sẽ bị nằm ngang
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    // JPEG không có nền trong suốt, không tô trắng thì ảnh PNG bị nền đen
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
