import { describe, expect, it } from 'vitest'
import {
  digestWindowFor,
  formatDateOnly,
  isDigestDue,
  startOfIsoWeekUtc,
  startOfUtcDay,
} from '@/lib/digest/week'

describe('startOfIsoWeekUtc', () => {
  it('returns the same Monday for every day inside that ISO week', () => {
    const monday = startOfIsoWeekUtc(new Date('2026-08-24T00:00:00.000Z'))
    const wednesday = startOfIsoWeekUtc(new Date('2026-08-26T15:30:00.000Z'))
    const sunday = startOfIsoWeekUtc(new Date('2026-08-30T23:59:59.000Z'))

    expect(formatDateOnly(monday)).toBe('2026-08-24')
    expect(formatDateOnly(wednesday)).toBe('2026-08-24')
    expect(formatDateOnly(sunday)).toBe('2026-08-24')
  })

  it('rolls a Sunday back to the prior Monday, not forward', () => {
    const result = startOfIsoWeekUtc(new Date('2026-08-30T00:00:00.000Z'))
    expect(formatDateOnly(result)).toBe('2026-08-24')
  })
})

describe('digestWindowFor', () => {
  it('produces a 7-day [start, end) window ending at weekOf', () => {
    const weekOf = new Date('2026-08-24T00:00:00.000Z')
    const { start, end } = digestWindowFor(weekOf)

    expect(end).toEqual(weekOf)
    expect(formatDateOnly(start)).toBe('2026-08-17')
    expect(end.getTime() - start.getTime()).toBe(7 * 24 * 60 * 60 * 1000)
  })

  it('keeps the weekly 7-day window when the cadence is explicit', () => {
    const weekOf = new Date('2026-08-24T00:00:00.000Z')
    expect(digestWindowFor(weekOf, 'weekly')).toEqual(digestWindowFor(weekOf))
  })

  it('produces a 1-day window for the daily cadence', () => {
    const dayOf = new Date('2026-08-26T00:00:00.000Z')
    const { start, end } = digestWindowFor(dayOf, 'daily')

    expect(end).toEqual(dayOf)
    expect(formatDateOnly(start)).toBe('2026-08-25')
    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000)
  })
})

describe('startOfUtcDay', () => {
  it('floors a timestamp to midnight UTC of its own day', () => {
    expect(formatDateOnly(startOfUtcDay(new Date('2026-12-12T15:30:00.000Z')))).toBe('2026-12-12')
    expect(startOfUtcDay(new Date('2026-12-12T00:00:01.000Z')).getUTCHours()).toBe(0)
  })
})

describe('isDigestDue', () => {
  const monday = new Date('2026-08-24T13:00:00.000Z')
  const wednesday = new Date('2026-08-26T13:00:00.000Z')

  it('is due every day on the daily cadence', () => {
    expect(isDigestDue(monday, 'daily')).toBe(true)
    expect(isDigestDue(wednesday, 'daily')).toBe(true)
  })

  it('is due on Mondays only on the weekly cadence', () => {
    expect(isDigestDue(monday, 'weekly')).toBe(true)
    expect(isDigestDue(wednesday, 'weekly')).toBe(false)
  })
})
