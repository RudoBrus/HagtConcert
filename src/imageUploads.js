export const imageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const maxImageSize = 5 * 1024 * 1024;

export function getImageValidationError(file) {
  if (!imageTypes[file.type]) return "Choose a JPG, PNG, or WebP image.";
  if (file.size > maxImageSize) return "That image is too large. Choose a file under 5 MB.";
  return "";
}
