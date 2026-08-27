import 'dotenv/config'
import { fileURLToPath } from 'node:url'
import { closeDb } from './client'
import { ensureSeedPodcasts } from '@/lib/feeds/seed-podcasts'
import { SEED_SHOWS } from '@/lib/feeds/seed-shows'

/**
 * Registers the four spec seed shows (spec §Evidence) as `podcasts` rows, without waiting
 * for the first `poll-feeds` tick or an onboarding submit to do it implicitly. Idempotent —
 * see `ensureSeedPodcasts` — so running this against an already-seeded database is a no-op.
 */
export async function seedPodcasts(): Promise<void> {
  await ensureSeedPodcasts()
}

const isDirectRun =
  process.argv[1] !== undefined && process.argv[1] === fileURLToPath(import.meta.url)

if (isDirectRun) {
  seedPodcasts()
    .then(async () => {
      console.log(`[db] seeded ${SEED_SHOWS.length} podcast(s): ${SEED_SHOWS.map((s) => s.title).join(', ')}`)
      await closeDb()
    })
    .catch(async (error: unknown) => {
      console.error('[db] seed failed', error)
      await closeDb()
      process.exitCode = 1
    })
}
