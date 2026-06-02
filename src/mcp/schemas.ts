import { z } from 'zod';

const scopeEnum = z.enum(['personal', 'project', 'team']);

export const RememberInputSchema = z.object({
  content: z.string().min(1, 'content must not be empty'),
  scope: scopeEnum,
  scopeKey: z.string().optional(),
  tags: z.array(z.string()).optional(),
  source: z.string().optional(),
});
export type RememberInput = z.infer<typeof RememberInputSchema>;

export const RecallInputSchema = z.object({
  query: z.string().min(1, 'query must not be empty'),
  scope: scopeEnum.optional(),
  scopeKey: z.string().optional(),
  tags: z.array(z.string()).optional(),
  limit: z.number().int().min(1).max(100).default(10),
});
export type RecallInput = z.infer<typeof RecallInputSchema>;

export const ForgetInputSchema = z.object({
  id: z.string().min(1, 'id must not be empty'),
});
export type ForgetInput = z.infer<typeof ForgetInputSchema>;
