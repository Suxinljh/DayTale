import { z } from "zod";

export const eventDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "发生日期需使用 YYYY-MM-DD 格式。")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "发生日期不是有效的日期。");

export const momentTitleSchema = z
  .string()
  .trim()
  .min(1, "请填写瞬间名称。")
  .max(120, "瞬间名称不能超过 120 个字符。");

export const createMomentSchema = z.object({
  title: momentTitleSchema,
  eventDate: eventDateSchema,
  description: z.string().trim().max(4000).optional(),
});

export const updateMomentSchema = z
  .object({
    title: momentTitleSchema.optional(),
    eventDate: eventDateSchema.optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    coverAssetId: z.string().min(1).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "没有需要更新的内容。",
  });

export type CreateMomentInput = z.infer<typeof createMomentSchema>;
export type UpdateMomentInput = z.infer<typeof updateMomentSchema>;
