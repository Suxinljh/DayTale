import { z } from "zod";

export const photoLayoutSchema = z.enum(["grid", "timeline"]);

export type PhotoLayoutInput = z.infer<typeof photoLayoutSchema>;

export const updateSettingsSchema = z
  .object({
    featuredAlbumId: z.string().min(1).nullable().optional(),
    photoLayout: photoLayoutSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "没有需要更新的内容。",
  });

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

/** Sign PRD §5.5: 8 characters minimum, matching the worker's auth config. */
export const passwordSchema = z.string().min(8).max(128);

export const setPasswordSchema = z.object({
  newPassword: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
  revokeOtherSessions: z.boolean().optional(),
});

export type SetPasswordInput = z.infer<typeof setPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
