import { z } from "zod";

export const albumTitleSchema = z
  .string()
  .trim()
  .min(1, "请填写相册名称。")
  .max(120, "相册名称不能超过 120 个字符。");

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
    message: "没有需要更新的内容。",
  });

export type CreateAlbumInput = z.infer<typeof createAlbumSchema>;
export type UpdateAlbumInput = z.infer<typeof updateAlbumSchema>;
