import { z } from "zod";

/** MIME types V1.0 accepts. Anything else is rejected with 415. */
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
] as const;

/**
 * Thumbnail encodings the client may declare. Web encodes WebP; the iOS client
 * uses ImageIO, which cannot emit WebP, so JPEG is also accepted (V2.0 iOS PRD
 * §4.4). The object key extension follows the declared type.
 */
export const ALLOWED_THUMBNAIL_MIME_TYPES = ["image/webp", "image/jpeg"] as const;

export const uploadFileSchema = z.object({
  /** Client-side stable id so upload results can be matched back to File objects. */
  clientId: z.string().min(1).max(64),
  filename: z.string().min(1).max(255),
  mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  size: z.number().int().positive(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  thumbnail: z
    .object({
      mimeType: z.enum(ALLOWED_THUMBNAIL_MIME_TYPES),
      size: z.number().int().positive(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    })
    .optional(),
});

export const uploadIntentsSchema = z.object({
  files: z.array(uploadFileSchema).min(1).max(60),
});

export const accessUrlsSchema = z.object({
  assetIds: z.array(z.string().min(1)).min(1).max(200),
  variant: z.enum(["thumbnail", "original"]).default("thumbnail"),
});

export type UploadFileInput = z.infer<typeof uploadFileSchema>;
export type UploadIntentsInput = z.infer<typeof uploadIntentsSchema>;
export type AccessUrlsInput = z.infer<typeof accessUrlsSchema>;
