import { z } from "zod";

import {
  DESCRIPTION_MAX_UNITS,
  TITLE_MAX_UNITS,
  limitedTextSchema,
} from "./text";

export const eventDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "发生日期需使用 YYYY-MM-DD 格式。")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "发生日期不是有效的日期。");

export const momentTitleSchema = limitedTextSchema("瞬间名称", TITLE_MAX_UNITS).refine(
  (value) => value.length > 0,
  "请填写瞬间名称。",
);

export const momentDescriptionSchema = limitedTextSchema(
  "瞬间描述",
  DESCRIPTION_MAX_UNITS,
);

export const createMomentSchema = z.object({
  title: momentTitleSchema,
  eventDate: eventDateSchema,
  description: momentDescriptionSchema.optional(),
});

export const updateMomentSchema = z
  .object({
    title: momentTitleSchema.optional(),
    eventDate: eventDateSchema.optional(),
    description: momentDescriptionSchema.nullable().optional(),
    coverAssetId: z.string().min(1).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "没有需要更新的内容。",
  });

export type CreateMomentInput = z.infer<typeof createMomentSchema>;
export type UpdateMomentInput = z.infer<typeof updateMomentSchema>;
