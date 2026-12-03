import { z } from "zod";

export const eventDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Event date must use the YYYY-MM-DD format.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "Event date is not a valid calendar date.");

export const momentTitleSchema = z
  .string()
  .trim()
  .min(1, "Moment title is required.")
  .max(120, "Moment title must be 120 characters or fewer.");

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
    message: "Nothing to update.",
  });

export type CreateMomentInput = z.infer<typeof createMomentSchema>;
export type UpdateMomentInput = z.infer<typeof updateMomentSchema>;
