import type { Database } from '@/db/client'
import { appEvents, type AppEventName } from '@/db/schema'

/**
 * First-party product events — the write half of the instrumentation behind
 * `docs/strategy.md`'s metric gates. Deliberately minimal: an event is a name, a user,
 * a timestamp, and at most a small metadata bag of ids. Never email content, search
 * text, or summary text.
 *
 * Recording is quiet by design (`recordAppEventQuietly`): a telemetry write must never
 * turn a working product action into a failure, so its errors are logged loudly and the
 * action proceeds. Callers that genuinely need the insert to be transactional use
 * `recordAppEvent` and let it throw.
 */

export interface AppEventInput {
  userId: string
  name: AppEventName
  metadata?: Record<string, unknown>
  /** Injectable clock for tests; defaults to now. */
  occurredAt?: Date
}

/** Inserts one event row. Throws on database failure — use inside real transactions. */
export async function recordAppEvent(db: Database, event: AppEventInput): Promise<void> {
  await db.insert(appEvents).values({
    userId: event.userId,
    name: event.name,
    occurredAt: event.occurredAt ?? new Date(),
    metadata: event.metadata,
  })
}

/**
 * Inserts one `first_*` event at most once per user: the partial unique index
 * (`app_events_first_once_unique`) is the arbiter, so a race or a replay is a no-op
 * rather than a duplicate. Returns true when this call was the one that created it.
 */
export async function recordFirstAppEvent(
  db: Database,
  event: AppEventInput,
): Promise<boolean> {
  const inserted = await db
    .insert(appEvents)
    .values({
      userId: event.userId,
      name: event.name,
      occurredAt: event.occurredAt ?? new Date(),
      metadata: event.metadata,
    })
    // The partial unique index only covers the once-per-user event names; a duplicate
    // of a recurring name (never passed here) would still insert a second row.
    .onConflictDoNothing()
    .returning({ id: appEvents.id })
  return inserted.length > 0
}

/** Records an event without ever failing the caller; failures go to the error log. */
export async function recordAppEventQuietly(
  db: Database,
  event: AppEventInput,
): Promise<void> {
  try {
    await recordAppEvent(db, event)
  } catch (error) {
    // Surfaced, not swallowed: telemetry gaps must be diagnosable, they just must not
    // break the user-facing action that produced the event.
    console.error(`[telemetry] failed to record ${event.name} event`, error)
  }
}

/** As `recordAppEventQuietly`, for the once-per-user `first_*` events. */
export async function recordFirstAppEventQuietly(
  db: Database,
  event: AppEventInput,
): Promise<void> {
  try {
    await recordFirstAppEvent(db, event)
  } catch (error) {
    console.error(`[telemetry] failed to record ${event.name} event`, error)
  }
}
