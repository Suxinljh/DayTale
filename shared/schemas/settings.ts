import { z } from "zod";

export const updateSettingsSchema = z
  .object({
    featuredAlbumId: z.string().min(1).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Nothing to update.",
  });

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
