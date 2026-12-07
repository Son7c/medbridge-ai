export type CompressibleImageMimeType =
  | "image/jpeg"
  | "image/png"
  | "image/webp";

export interface ImageCompressionOptions {
  readonly maxWidth?: number;
  readonly quality?: number;
}

export interface CompressedImageResult {
  readonly mimeType: CompressibleImageMimeType;
  readonly base64Data: string;
  readonly fileName: string;
  readonly originalBytes: number;
  readonly compressedBytes: number;
}

export const DEFAULT_MAX_IMAGE_WIDTH = 1280;
export const DEFAULT_IMAGE_QUALITY = 0.8;
const MAX_SAFE_PNG_BYTES = 3.2 * 1024 * 1024;

const COMPRESSIBLE_TYPES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function isCompressibleImageMimeType(
  mimeType: string
): mimeType is CompressibleImageMimeType {
  return COMPRESSIBLE_TYPES.has(mimeType);
}

/**
 * Computes proportional target dimensions bounded by `maxDimension` on the longest edge without upscaling.
 */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxDimension: number = DEFAULT_MAX_IMAGE_WIDTH
): { readonly width: number; readonly height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const longestEdge = Math.max(width, height);
  if (longestEdge <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / longestEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function extractDataUrlMimeType(
  dataUrl: string,
  fallback: CompressibleImageMimeType
): CompressibleImageMimeType {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(dataUrl);
  const extracted = match?.[1];
  if (extracted && isCompressibleImageMimeType(extracted)) {
    return extracted;
  }
  return fallback;
}

function stripDataUrlPrefix(dataUrl: string): string {
  const commaIndex = dataUrl.indexOf(",");
  if (commaIndex === -1) {
    return dataUrl;
  }
  return dataUrl.slice(commaIndex + 1);
}

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error("Unable to decode the selected image file."));
    img.src = objectUrl;
  });
}

/**
 * Reads any browser `File` into a raw base64 string (without a `data:` URI prefix).
 */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Failed to read file contents."));
        return;
      }
      resolve(stripDataUrlPrefix(reader.result));
    };
    reader.onerror = () => reject(new Error("Failed to read file contents."));
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses an uploaded image (`image/jpeg`, `image/png`, or `image/webp`)
 * on an HTML5 `<canvas>` to at most 1280px width and `<= 0.8` quality
 * before encoding as base64.
 */
export async function compressImageAttachment(
  file: File,
  options: ImageCompressionOptions = {}
): Promise<CompressedImageResult> {
  if (!isCompressibleImageMimeType(file.type)) {
    throw new Error(`Unsupported image format: ${file.type || "unknown"}`);
  }

  const maxWidth = options.maxWidth ?? DEFAULT_MAX_IMAGE_WIDTH;
  const quality = Math.min(0.8, Math.max(0.1, options.quality ?? DEFAULT_IMAGE_QUALITY));
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImageElement(objectUrl);
    const target = computeTargetDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxWidth
    );

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;

    const context = canvas.getContext("2d");
    if (!context) {
      const fallbackBase64 = await fileToBase64(file);
      return {
        mimeType: file.type,
        base64Data: fallbackBase64,
        fileName: file.name,
        originalBytes: file.size,
        compressedBytes: estimateBase64Bytes(fallbackBase64),
      };
    }

    context.drawImage(img, 0, 0, target.width, target.height);

    let outputMimeType: CompressibleImageMimeType = file.type;
    let dataUrl = canvas.toDataURL(outputMimeType, quality);
    outputMimeType = extractDataUrlMimeType(dataUrl, outputMimeType);
    let base64Data = stripDataUrlPrefix(dataUrl);
    let compressedBytes = estimateBase64Bytes(base64Data);

    // Canvas ignores `quality` for PNG; re-encode oversized PNGs as JPEG at <=0.8 quality.
    if (outputMimeType === "image/png" && compressedBytes > MAX_SAFE_PNG_BYTES) {
      outputMimeType = "image/jpeg";
      if (typeof context.fillRect === "function") {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, target.width, target.height);
      }
      context.drawImage(img, 0, 0, target.width, target.height);
      dataUrl = canvas.toDataURL(outputMimeType, quality);
      outputMimeType = extractDataUrlMimeType(dataUrl, outputMimeType);
      base64Data = stripDataUrlPrefix(dataUrl);
      compressedBytes = estimateBase64Bytes(base64Data);
    }

    return {
      mimeType: outputMimeType,
      base64Data,
      fileName: file.name,
      originalBytes: file.size,
      compressedBytes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
