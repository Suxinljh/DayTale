import { z } from "zod";

import {
  DESCRIPTION_MAX_UNITS,
  TITLE_MAX_UNITS,
  limitedTextSchema,
} from "./text";

export const albumTitleSchema = limitedTextSchema("相册名称", TITLE_MAX_UNITS).refine(
  (value) => value.length > 0,
  "请填写相册名称。",
);

export const albumDescriptionSchema = limitedTextSchema(
  "相册描述",
  DESCRIPTION_MAX_UNITS,
);

export const createAlbumSchema = z.object({
  title: albumTitleSchema,
  description: albumDescriptionSchema.optional(),
});

export const updateAlbumSchema = z
  .object({
    title: albumTitleSchema.optional(),
    description: albumDescriptionSchema.nullable().optional(),
    coverAssetId: z.string().min(1).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "没有需要更新的内容。",
  });

export type CreateAlbumInput = z.infer<typeof createAlbumSchema>;
export type UpdateAlbumInput = z.infer<typeof updateAlbumSchema>;
