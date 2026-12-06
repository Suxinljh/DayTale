import piexif from "piexifjs";

/**
 * HEIC → JPEG for the web client (V2.0 PRD §4.5, §4.2, §4.3).
 *
 * Chrome and Firefox cannot decode HEIC, so a photo picked from an iPhone used
 * to upload an original that only Safari could render. Web now converts it the
 * way iOS already does: original resolution, quality 0.9, EXIF/TIFF/GPS copied
 * back onto the JPEG and Orientation normalised to 1.
 *
 * The worker needs no change: `image/jpeg` is already an allowed MIME type.
 */

export interface UploadPayload {
  blob: Blob;
  filename: string;
  mimeType: string;
}

const HEIC_EXTENSIONS = [".heic", ".heif"] as const;
const HEIC_MIME_TYPES = ["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"];

/** JPEG quality for the conversion, §4.2.2 (0.85–0.9 by spec). */
const JPEG_QUALITY = 0.9;

/** `file.type` is often empty for HEIC on Windows, so the name decides too. */
export function isHeicLike(file: File): boolean {
  if (HEIC_MIME_TYPES.includes(file.type.toLowerCase())) return true;
  const name = file.name.toLowerCase();
  return HEIC_EXTENSIONS.some((extension) => name.endsWith(extension));
}

/** §4.2: images are accepted, HEIC included; anything else is filtered out. */
export function isSupportedImage(file: File): boolean {
  if (isHeicLike(file)) return true;
  return file.type.startsWith("image/");
}

export function jpegFilename(filename: string): string {
  if (/\.(heic|heif)$/i.test(filename)) {
    return filename.replace(/\.(heic|heif)$/i, ".jpg");
  }
  return /\.jpe?g$/i.test(filename) ? filename : `${filename}.jpg`;
}

/** Everything except a HEIC is uploaded byte for byte (§4.2). */
export async function prepareUploadPayload(file: File): Promise<UploadPayload> {
  if (!isHeicLike(file)) {
    return {
      blob: file,
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
    };
  }

  const bitmap = await decodeHeic(file);
  try {
    const jpeg = await encodeJpeg(bitmap);
    const withExif = await copyMetadata(file, jpeg);
    return {
      blob: withExif,
      filename: jpegFilename(file.name),
      mimeType: "image/jpeg",
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Safari decodes HEIC natively; elsewhere `heic2any` (libheif WASM) does it. The
 * import is dynamic so the ~1 MB decoder is only fetched when a HEIC is picked.
 */
async function decodeHeic(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const { default: heic2any } = await import("heic2any");
    const converted = await heic2any({
      blob: file,
      toType: "image/jpeg",
      quality: JPEG_QUALITY,
    });
    const blob = Array.isArray(converted) ? converted[0] : converted;
    if (!blob) throw new Error("这张 HEIC 解码失败，换一张试试。");
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  }
}

/**
 * A Display P3 canvas lets Chrome and Safari write the JPEG with a wide-gamut
 * ICC profile instead of silently flattening the photo into sRGB (§4.3).
 */
function drawToJpeg(bitmap: ImageBitmap): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;

  let context: CanvasRenderingContext2D | null = null;
  try {
    context = canvas.getContext("2d", { colorSpace: "display-p3" });
  } catch {
    context = null;
  }
  context ??= canvas.getContext("2d");
  if (!context) throw new Error("浏览器无法创建画布，无法转换这张照片。");

  context.drawImage(bitmap, 0, 0);
  return canvas;
}

function encodeJpeg(bitmap: ImageBitmap): Promise<Blob> {
  const canvas = drawToJpeg(bitmap);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("照片转成 JPEG 失败，换一张试试。"));
      },
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
}

/**
 * exifr reads the HEIC metadata, piexif writes it back onto the JPEG. Values are
 * kept raw (`translateValues: false`) so rationals stay `[numerator, denominator]`
 * and ASCII stays text — exactly what piexif dumps.
 */
export async function copyMetadata(source: File, jpeg: Blob): Promise<Blob> {
  const metadata = await readMetadata(source);
  if (!metadata) return jpeg;

  const exifDict = toPiexifDict(metadata);
  const binary = await blobToBinaryString(jpeg);

  try {
    // piexif's `thumbnail` is typed as a string, but it also accepts null
    // (no embedded thumbnail), which is what a re-encoded JPEG should have.
    const dump = piexif.dump(exifDict as unknown as Parameters<typeof piexif.dump>[0]);
    const merged = piexif.insert(dump, binary);
    return new Blob([binaryStringToBuffer(merged)], { type: "image/jpeg" });
  } catch (error) {
    // Losing metadata is the documented fallback; never fail the upload for it.
    console.warn("DayTale: HEIC metadata could not be written back", error);
    return jpeg;
  }
}

interface RawMetadata {
  ifd0?: Record<string, unknown>;
  exif?: Record<string, unknown>;
  gps?: Record<string, unknown>;
  interop?: Record<string, unknown>;
}

async function readMetadata(source: File): Promise<RawMetadata | undefined> {
  try {
    // Imported on demand: the parser is only needed once a HEIC is picked, and
    // its UMD bundle does not load in a server-side test environment.
    const { default: exifr } = await import("exifr");
    const parsed = (await exifr.parse(source, {
      tiff: true,
      exif: true,
      gps: true,
      interop: true,
      ifd1: false,
      makerNote: false,
      userComment: false,
      xmp: false,
      icc: false,
      iptc: false,
      jfif: false,
      translateKeys: false,
      translateValues: false,
      reviveValues: false,
      sanitize: false,
      mergeOutput: false,
    })) as RawMetadata | undefined;
    return parsed ?? undefined;
  } catch {
    return undefined;
  }
}

type PiexifValue = string | number | Array<string | number> | Array<[number, number]>;
type PiexifIfd = Record<number, PiexifValue>;

export interface PiexifDict {
  "0th": PiexifIfd;
  Exif: PiexifIfd;
  GPS: PiexifIfd;
  Interop?: PiexifIfd;
  "1st": PiexifIfd;
  thumbnail: null;
}

/**
 * Pure mapping, kept separate so it can be tested without a browser. Two rules
 * from §4.3: pixels are already upright, so Orientation is forced to 1; and
 * MakerNotes (a vendor blob ImageIO does not carry over either) is dropped
 * because piexif cannot round-trip it.
 */
export function toPiexifDict(metadata: RawMetadata): PiexifDict {
  const dict: PiexifDict = {
    "0th": pickKnown(metadata.ifd0, "0th"),
    Exif: pickKnown(metadata.exif, "Exif"),
    GPS: pickKnown(metadata.gps, "GPS"),
    "1st": {},
    thumbnail: null,
  };

  const interop = pickKnown(metadata.interop, "Interop");
  if (Object.keys(interop).length > 0) dict.Interop = interop;

  // 274 = Orientation, 34665 = ExifIFDPointer, 34853 = GPSInfoIFDPointer (piexif
  // rebuilds the pointers itself), 37500 = MakerNote.
  dict["0th"][274] = 1;
  delete dict["0th"][34665];
  delete dict["0th"][34853];
  delete dict.Exif[40965];
  delete dict.Exif[37500];

  return dict;
}

/**
 * EXIF 2.31 tags that piexif's table predates. Without an entry it refuses to
 * dump the tag, which used to drop `OffsetTimeOriginal` from every photo.
 */
const EXTRA_TAGS: Record<"0th" | "Exif" | "GPS" | "Interop", Record<number, string>> = {
  "0th": {},
  Exif: {
    36880: "Ascii",
    36881: "Ascii",
    36882: "Ascii",
    42033: "Rational",
    42034: "Rational",
    42035: "Ascii",
    42036: "Ascii",
    42037: "Undefined",
  },
  GPS: {},
  Interop: {},
};

type TagType =
  | "Ascii"
  | "Byte"
  | "Short"
  | "Long"
  | "Rational"
  | "SShort"
  | "SLong"
  | "SRational"
  | "Float"
  | "Double"
  | "Undefined";

function registerExtraTags(): void {
  for (const [ifd, tags] of Object.entries(EXTRA_TAGS)) {
    const table = piexif.TAGS[ifd as keyof typeof piexif.TAGS] as Record<
      number,
      { name: string; type: string }
    >;
    for (const [rawTag, type] of Object.entries(tags)) {
      const tag = Number(rawTag);
      if (!(tag in table)) table[tag] = { name: String(tag), type };
    }
  }
}

registerExtraTags();

function pickKnown(
  source: Record<string, unknown> | undefined,
  ifd: "0th" | "Exif" | "GPS" | "Interop",
): PiexifIfd {
  const result: PiexifIfd = {};
  if (!source) return result;

  const known = piexif.TAGS[ifd] as Record<number, { type: string }>;
  for (const [rawKey, value] of Object.entries(source)) {
    const tag = Number(rawKey);
    const definition = known[tag];
    if (!Number.isFinite(tag) || !definition) continue;
    const normalized = normalizeValue(value, definition.type as TagType);
    if (normalized !== null) result[tag] = normalized;
  }
  return result;
}

/**
 * exifr hands back human numbers where piexif wants the raw EXIF shape: a
 * RATIONAL is `[numerator, denominator]`, and GPS coordinates are three of
 * them. Without this, coordinates were written as one fraction and read back
 * as decimal degrees divided by sixty.
 */
function normalizeValue(value: unknown, type: TagType): PiexifValue | null {
  if (type === "Rational" || type === "SRational") {
    if (typeof value === "number") return [toFraction(value)];
    if (Array.isArray(value) && value.every((entry) => typeof entry === "number")) {
      return (value as number[]).map((entry) => toFraction(entry));
    }
    if (
      Array.isArray(value) &&
      value.every(
        (entry) =>
          Array.isArray(entry) &&
          entry.length === 2 &&
          entry.every((part) => typeof part === "number"),
      )
    ) {
      return value as Array<[number, number]>;
    }
    return null;
  }

  if (type === "Ascii") {
    if (typeof value === "string") return value;
    return null;
  }

  if (Array.isArray(value)) {
    return value.every(
      (entry) => typeof entry === "number" || typeof entry === "string",
    )
      ? (value as Array<string | number>)
      : null;
  }

  if (typeof value === "number" || typeof value === "string") return value;
  return null;
}

/** A decimal angle as an exact-enough rational, which is what DMS tags want. */
function toFraction(value: number, denominator = 1_000_000): [number, number] {
  return [Math.round(value * denominator), denominator];
}

function blobToBinaryString(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("读取照片字节失败。"));
    reader.readAsBinaryString(blob);
  });
}

function binaryStringToBuffer(binary: string): ArrayBuffer {
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return buffer;
}
