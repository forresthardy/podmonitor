/** What settings shows and what it can change, in one serializable shape. */

import type { DigestCadence } from '@/db/schema'

export interface InterestView {
  id: string
  text: string
  weight: number
}

export interface DigestView {
  id: string
  /** Start of the digest period (`YYYY-MM-DD`): the Monday for weekly, the day for daily. */
  weekOf: string
  sentAt: string | null
  episodeCount: number
}

export interface SettingsView {
  email: string
  /**
   * Whether the digest job should include this user. Stored per user rather than
   * inferred from activity: "stop emailing me" has to be a decision the reader can make,
   * not a side effect of not reading.
   */
  weeklyDigestOptIn: boolean
  /** How often the digest email arrives, when it is on at all. */
  digestCadence: DigestCadence
  /**
   * Whether a fresh episode clearing the auto-queue threshold may trigger an alert
   * email. Off by default: unlike the digest, these arrive unscheduled and an existing
   * account never asked for them.
   */
  alertEmailsOptIn: boolean
  interests: InterestView[]
  recentDigests: DigestView[]
}
