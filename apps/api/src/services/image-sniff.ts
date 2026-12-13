import { AppError } from '../middleware/error-handler.js';

/**
 * Identify an uploaded image from its leading bytes (never from the client's
 * Content-Type) and read its dimensions from the file header, without decoding
 * the pixels. Only raster formats a browser renders as a plain image are
 * accepted: anything else (SVG, HTML, PDF…) could carry active content once it
 * is served from the public bucket.
 */

export type ImageType = 'png' | 'jpeg' | 'webp';

export interface ImageInfo {
  type: ImageType;
  mime: string;
  ext: string;
  width: number;
  height: number;
}

export const IMAGE_LIMITS = {
  /** Longest accepted side, in pixels. */
  MAX_SIDE: 16_384,
  /** Total pixel budget (width × height), roughly an 8K frame with headroom. */
  MAX_PIXELS: 50_000_000,
} as const;

const FORMATS: Record<ImageType, { mime: string; ext: string }> = {
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  webp: { mime: 'image/webp', ext: 'webp' },
};

export class UnsupportedImageError extends AppError {
  constructor() {
    super(415, 'Unsupported image type — use PNG, JPEG or WebP', 'unsupported_image_type');
  }
}

export class InvalidImageError extends AppError {
  constructor(message = 'The image file is empty or corrupted') {
    super(400, message, 'invalid_image');
  }
}

export class ImageTooLargeError extends AppError {
  constructor() {
    super(
      422,
      `Image dimensions are too large (max ${IMAGE_LIMITS.MAX_SIDE}px per side, ${IMAGE_LIMITS.MAX_PIXELS / 1_000_000} megapixels)`,
      'image_too_large',
    );
  }
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Detect the image type from magic bytes; `null` when it is not PNG, JPEG or WebP. */
export function detectImageType(buf: Buffer): ImageType | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function pngDimensions(buf: Buffer): { width: number; height: number } | null {
  // Signature (8) + IHDR length (4) + "IHDR" (4) + width (4) + height (4)
  if (buf.length < 24 || buf.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Start-of-frame markers carry the frame size (C4 DHT, C8 JPG and CC DAC are not frames). */
function isJpegSof(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function jpegDimensions(buf: Buffer): { width: number; height: number } | null {
  let offset = 2; // after SOI (FF D8)
  while (offset < buf.length) {
    if (buf[offset] !== 0xff) return null;
    // Markers may be preceded by any number of 0xFF fill bytes
    while (offset < buf.length && buf[offset] === 0xff) offset += 1;
    if (offset >= buf.length) return null;
    const marker = buf[offset];
    offset += 1;
    // Standalone markers without a length field
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    // End of image or start of scan before any frame header: no dimensions
    if (marker === 0xd9 || marker === 0xda) return null;
    if (offset + 2 > buf.length) return null;
    const length = buf.readUInt16BE(offset);
    if (length < 2) return null;
    if (isJpegSof(marker)) {
      // length (2) + precision (1) + height (2) + width (2)
      if (offset + 7 > buf.length) return null;
      return { height: buf.readUInt16BE(offset + 3), width: buf.readUInt16BE(offset + 5) };
    }
    offset += length;
  }
  return null;
}

function webpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30) return null;
  const chunk = buf.toString('latin1', 12, 16);
  if (chunk === 'VP8 ') {
    // Lossy: 3-byte frame tag at 20, start code 9D 01 2A at 23, then 14-bit sizes
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L') {
    // Lossless: signature 0x2F at 20, then width-1 and height-1 on 14 bits each
    if (buf[20] !== 0x2f) return null;
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') {
    // Extended: canvas width-1 and height-1 on 24 bits each, at 24 and 27
    return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  }
  return null;
}

/**
 * Validate an uploaded image: real type from magic bytes (415 otherwise),
 * readable non-zero dimensions (400 otherwise) within `IMAGE_LIMITS` (422 otherwise).
 */
export function inspectImage(buf: Buffer | undefined | null): ImageInfo {
  if (!buf || buf.length === 0) throw new InvalidImageError('Empty image file');
  const type = detectImageType(buf);
  if (!type) throw new UnsupportedImageError();

  const dims = type === 'png' ? pngDimensions(buf) : type === 'jpeg' ? jpegDimensions(buf) : webpDimensions(buf);
  if (!dims || dims.width <= 0 || dims.height <= 0) throw new InvalidImageError();
  if (
    dims.width > IMAGE_LIMITS.MAX_SIDE
    || dims.height > IMAGE_LIMITS.MAX_SIDE
    || dims.width * dims.height > IMAGE_LIMITS.MAX_PIXELS
  ) {
    throw new ImageTooLargeError();
  }

  return { type, ...FORMATS[type], ...dims };
}
