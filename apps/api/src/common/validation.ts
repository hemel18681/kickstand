import { BadRequestException } from '@nestjs/common';
import { z, ZodTypeAny } from 'zod';

/** Parses a request body with a zod schema and returns a 400 listing every problem. */
export function parseBody<S extends ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    throw new BadRequestException({
      message: 'Some fields need attention',
      fields: Object.fromEntries(result.error.issues.map((i) => [i.path.join('.') || '_', i.message])),
    });
  }
  return result.data;
}

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);
export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(200, 'Use at most 200 characters');
/** A password typed to prove who you are (sign-in, confirming a change). Any length a real one could have. */
export const enteredPasswordSchema = z
  .string({ required_error: 'Enter your password', invalid_type_error: 'Enter your password' })
  .min(1, 'Enter your password')
  .max(200, 'Use at most 200 characters');
export const nameSchema = z.string().trim().min(1, 'Required').max(80, 'Use at most 80 characters');
export const roleSchema = z.enum(['owner', 'admin', 'member']);
export type Role = z.infer<typeof roleSchema>;
