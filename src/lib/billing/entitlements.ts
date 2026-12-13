import { AuthError } from '@/lib/auth/errors'
import type { UserPlan } from '@/db/schema'

/**
 * The free plan's ceiling on shows. A placeholder by design — any other number is a
 * one-line reversal here, plus the pricing copy.
 *
 * In v1 the podcast catalogue is global (see `src/lib/onboarding/service.ts`): there is
 * no per-user subscription table, so the limit is enforced on the import action — the
 * product's only show-adding verb — exactly like the existing `MAX_IMPORT_FEEDS` cap.
 * When per-user show sets arrive, this constant moves to a per-account count unchanged.
 */
export const FREE_SHOW_LIMIT = 3

/** The error the feed-add path maps to a 403 and the import UI surfaces. */
export class ShowLimitError extends AuthError {
  constructor() {
    super(
      'forbidden',
      `The free plan includes up to ${FREE_SHOW_LIMIT} shows. Upgrade for unlimited shows.`,
    )
    this.name = 'ShowLimitError'
  }
}

/** Whether a user on `plan` may add `newShowCount` new shows in one action. */
export function planAllowsShowInsert(plan: UserPlan, newShowCount: number): boolean {
  if (plan !== 'free') return true
  return newShowCount <= FREE_SHOW_LIMIT
}
