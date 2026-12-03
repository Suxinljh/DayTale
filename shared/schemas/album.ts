import { z } from "zod";

export const albumTitleSchema = z
  .string()
  .trim()
  .min(1, "Album title is required.")
  .max(120, "Album title must be 120 characters or fewer.");

export const createAlbumSchema = z.object({
  title: albumTitleSchema,
  description: z.string().trim().max(2000).optional(),
});

export const updateAlbumSchema = z
  .object({
    title: albumTitleSchema.optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    coverAssetId: z.string().min(1).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Nothing to update.",
  });

export type CreateAlbumInput = z.infer<typeof createAlbumSchema>;
export type UpdateAlbumInput = z.infer<typeof updateAlbumSchema>;
