import { z } from "zod";

export const emailSchema = z
  .string()
  .min(1, "Email is required")
  .email("Invalid email address")
  .transform((v) => v.toLowerCase().trim());

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters");

export const turnstileTokenSchema = z.string().min(1, "Verification required");

export const signupSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().optional(),
  phone: z.string().optional(),
  marketingOptIn: z.boolean().optional(),
  turnstileToken: turnstileTokenSchema,
});

export const profileUpdateSchema = z.object({
  name: z.string().max(100).optional(),
  email: emailSchema.optional(),
  phone: z.string().max(30).optional(),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
  turnstileToken: turnstileTokenSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Token is required"),
  password: passwordSchema,
});

export const waitlistSchema = z.object({
  email: emailSchema,
  turnstileToken: turnstileTokenSchema,
});

export const supportSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  email: emailSchema,
  category: z.enum([
    "getting-started",
    "billing",
    "device",
    "bug",
    "feature",
    "data-loss",
    "other",
  ], { message: "Invalid category" }),
  subject: z.string().min(1, "Subject is required").max(120),
  message: z.string().min(1, "Message is required").max(4000),
  turnstileToken: turnstileTokenSchema,
});

export const checkoutSchema = z.object({
  priceId: z.string().optional(),
  plan: z.enum(["pro", "max"]).optional(),
  interval: z.enum(["monthly", "annual"]).optional(),
  promoCode: z.string().optional(),
});

export const backupPresignSchema = z.object({
  sizeBytes: z.number().int().positive("Size must be positive").max(200 * 1024 * 1024, "Max 200MB per backup"),
  sources: z.array(z.string().min(1)).min(1, "At least one source required"),
  localCreatedAt: z.string().optional(),
});

/** Extract first field error from a ZodError for API responses */
export function zodFirstError(error: z.ZodError): { error: string; field?: string } {
  const first = error.issues[0];
  return {
    error: first.message,
    field: first.path.length > 0 ? String(first.path[0]) : undefined,
  };
}
