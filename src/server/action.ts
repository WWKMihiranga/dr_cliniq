import 'server-only';
import type { z } from 'zod';
import { type ActionState, typed } from '@/lib/action-state';
import type { ClinicRole } from '@/lib/roles';
import { fieldErrors } from '@/lib/validation';
import { type ClinicUser, requireClinic } from './auth/session';
import { UserError } from './errors';

/** Every clinic form: check the role, check the input, run, and turn known problems into messages. */
export async function clinicAction<S extends z.ZodType>(
  roles: ClinicRole[],
  rule: S,
  form: FormData,
  work: (user: ClinicUser, input: z.infer<S>) => Promise<ActionState | undefined>,
): Promise<ActionState> {
  const user = await requireClinic(...roles);
  const raw: Record<string, unknown> = Object.fromEntries(form);
  for (const many of ['days', 'methods']) if (form.has(many)) raw[many] = form.getAll(many);
  const parsed = rule.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: typed(form) };
  try {
    return (await work(user, parsed.data)) ?? { ok: true };
  } catch (error) {
    if (error instanceof UserError)
      return error.field ? { errors: { [error.field]: error.message }, values: typed(form) } : { message: error.message, values: typed(form) };
    throw error;
  }
}
