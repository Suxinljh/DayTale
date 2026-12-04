/**
 * Magic-number checks for uploaded images.
 *
 * The intent carries a client-declared MIME type, and a presigned PUT cannot
 * bind the request body or its headers. Reading the first bytes after upload is
 * the only place where the Worker can prove the bytes match that declaration.
 */

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** HEIF-family brands we accept for `image/heic` and `image/heif`. */
const HEIF_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
  "heif",
]);

const AVIF_BRANDS = new Set(["avif", "avis"]);

function startsWith(bytes: Uint8Array, prefix: number[]): boolean {
  if (bytes.length < prefix.length) return false;
  return prefix.every((value, index) => bytes[index] === value);
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  if (bytes.length < end) return "";
  return String.fromCharCode(...bytes.slice(start, end));
}

/**
 * True when `bytes` looks like the container the client declared.
 * `image/webp` is also what every thumbnail claims, so it is checked the same way.
 */
export function matchesDeclaredImageType(
  bytes: Uint8Array,
  mimeType: string,
): boolean {
  switch (mimeType) {
    case "image/jpeg":
      return startsWith(bytes, JPEG);
    case "image/png":
      return startsWith(bytes, PNG);
    case "image/webp":
      return ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP";
    case "image/avif":
      return ascii(bytes, 4, 8) === "ftyp" && AVIF_BRANDS.has(ascii(bytes, 8, 12));
    case "image/heic":
    case "image/heif":
      return ascii(bytes, 4, 8) === "ftyp" && HEIF_BRANDS.has(ascii(bytes, 8, 12));
    default:
      return false;
  }
}
