import { describe, expect, it } from 'vitest'
import {
  AUTO_QUEUE_THRESHOLD,
  REVIEW_THRESHOLD,
  classifyScore,
  cosineSimilarity,
  embedText,
  scoreEpisode,
  scoreEpisodeText,
} from '@/lib/interest-matching/scoring'

describe('embedText / cosineSimilarity', () => {
  it('is deterministic and self-similar', () => {
    const a = embedText('AI agents in production')
    const b = embedText('AI agents in production')
    expect(cosineSimilarity(a, b)).toBeCloseTo(1, 10)
  })

  it('scores completely disjoint vocabulary as unrelated', () => {
    const a = embedText('artificial intelligence agents in production')
    const b = embedText('celebrity gossip weekly recap entertainment news')
    expect(cosineSimilarity(a, b)).toBe(0)
  })

  it('is case- and punctuation-insensitive', () => {
    const a = embedText('AI Agents, in Production!')
    const b = embedText('ai agents in production')
    expect(cosineSimilarity(a, b)).toBeCloseTo(1, 10)
  })
})

describe('classifyScore', () => {
  it('classifies the three bands using the exported thresholds', () => {
    expect(classifyScore(AUTO_QUEUE_THRESHOLD)).toBe('auto_queued')
    expect(classifyScore(AUTO_QUEUE_THRESHOLD - 0.001)).toBe('review')
    expect(classifyScore(REVIEW_THRESHOLD)).toBe('review')
    expect(classifyScore(REVIEW_THRESHOLD - 0.001)).toBe('skipped')
  })
})

describe('scoreEpisodeText (cheap pass)', () => {
  it('picks the best-matching interest and ignores unrelated ones', () => {
    const episode = {
      title: 'How AI agents are reshaping production engineering teams',
      description: 'A deep dive into deploying autonomous AI agents in real production systems.',
    }
    const result = scoreEpisodeText(episode, [
      { id: 'related', text: 'AI agents in production', weight: 1 },
      { id: 'unrelated', text: 'celebrity gossip weekly recap', weight: 1 },
    ])

    expect(result.matchedInterestId).toBe('related')
    expect(result.score).toBeGreaterThan(REVIEW_THRESHOLD)
  })

  it('returns a zero score with no matched interest when there are no active interests', () => {
    expect(scoreEpisodeText({ title: 'Anything' }, [])).toEqual({
      score: 0,
      matchedInterestId: null,
    })
  })

  it('lets weight lower the effective bar for the same raw similarity', () => {
    const episode = { title: 'AI agents in production' }
    const interestText = 'AI agents in production'

    // Identical text on both sides means cosine similarity is exactly 1, so the weight
    // alone determines which band the weighted score lands in.
    expect(
      scoreEpisodeText(episode, [{ id: 'x', text: interestText, weight: 1 }]).score,
    ).toBeCloseTo(1, 10)
    expect(
      scoreEpisodeText(episode, [{ id: 'x', text: interestText, weight: 0.5 }]).score,
    ).toBeCloseTo(0.5, 10)
    expect(
      scoreEpisodeText(episode, [{ id: 'x', text: interestText, weight: 0.3 }]).score,
    ).toBeCloseTo(0.3, 10)
  })

  it('clamps the weighted score at 1 even when weight pushes it higher', () => {
    const episode = { title: 'AI agents in production' }
    const result = scoreEpisodeText(episode, [
      { id: 'x', text: 'AI agents in production', weight: 5 },
    ])
    expect(result.score).toBe(1)
  })

  // Regression: found live during v1 QA against a real Lenny's Podcast RSS item. Episode
  // descriptions arrive as raw show-note HTML (sponsor links, chapter markers, `<a href
  // target>` attributes), and before this fix that markup was tokenized right alongside
  // the real words — padding the bag-of-words vector with `a`, `href`, `target`, `blank`,
  // URL fragments, etc. On the real row (a Lenny's episode titled almost verbatim after
  // the interest, ~8KB of HTML show notes) that pushed the score down to 0.232 — skipped
  // — versus 0.730 from the title alone. This fix recovers it to 0.352 (review); tags
  // carry no topical signal, so a markup-wrapped description should score the same as
  // its plain-text equivalent, which is what this test pins down.
  it('scores an HTML-wrapped description the same as its plain-text equivalent', () => {
    const interest = { id: 'sales', text: 'founder-led sales', weight: 1 }
    // Same visible words in the same order in both — only the markup wrapping differs.
    // The <a> tag's own attribute values (the href) are inside the tag and vanish with it;
    // only the anchor's visible text survives, which the plain version reproduces exactly.
    const visibleWords =
      'Pete Kazanjy talks about founder-led sales and how to scale a sales team from zero. ' +
      'Thank you to our sponsors Vanta https://vanta.com/lenny'
    const htmlDescription =
      '<p>Pete Kazanjy talks about founder-led sales and how to scale a sales team from zero.</p>' +
      '<p><strong>Thank you to our sponsors</strong></p>' +
      '<p>Vanta: <a target="_blank" href="https://vanta.com/lenny-tracking-param">https://vanta.com/lenny</a></p>'

    const plainResult = scoreEpisodeText(
      { title: 'Founder-led sales', description: visibleWords },
      [interest],
    )
    const htmlResult = scoreEpisodeText(
      { title: 'Founder-led sales', description: htmlDescription },
      [interest],
    )

    // The equivalence is the point: markup contributes zero net signal once stripped,
    // where before this fix an HTML-wrapped description would have scored measurably
    // lower than the same words in plain text.
    expect(htmlResult.score).toBeCloseTo(plainResult.score, 10)
    expect(htmlResult.score).toBeGreaterThan(REVIEW_THRESHOLD)
  })
})

describe('scoreEpisode (cheap-first, transcript on ambiguity)', () => {
  const interest = {
    id: 'ai-agents',
    text: 'artificial intelligence agents in production systems',
    weight: 1,
  }

  it('never runs the transcript pass when the cheap pass is confident', () => {
    const confidentEpisode = {
      title: 'artificial intelligence agents in production systems',
      description: 'artificial intelligence agents in production systems',
      // A transcript that would score very differently must be ignored: cheap already decided.
      transcriptExcerpt: 'celebrity gossip weekly recap entertainment news',
    }

    const result = scoreEpisode(confidentEpisode, [interest])
    expect(result.signal).toBe('cheap')
    expect(result.decision).toBe('auto_queued')
  })

  it('never runs the transcript pass when the cheap pass clearly misses, even with a transcript', () => {
    const clearMiss = {
      title: 'celebrity gossip weekly recap',
      description: 'entertainment news',
      transcriptExcerpt: 'artificial intelligence agents in production systems',
    }

    const result = scoreEpisode(clearMiss, [interest])
    expect(result.signal).toBe('cheap')
    expect(result.decision).toBe('skipped')
  })

  it('stays in review when the cheap pass is ambiguous and no transcript is available yet', () => {
    const ambiguousEpisode = {
      title: 'Weekly roundup on artificial intelligence agents',
      description: 'A brief mention of artificial intelligence trends this week.',
    }

    const result = scoreEpisode(ambiguousEpisode, [interest])
    expect(result.signal).toBe('cheap')
    expect(result.decision).toBe('review')
    expect(result.score).toBeGreaterThanOrEqual(REVIEW_THRESHOLD)
    expect(result.score).toBeLessThan(AUTO_QUEUE_THRESHOLD)
  })

  it('escalates an ambiguous cheap pass to auto_queued once the transcript confirms the match', () => {
    const ambiguousWithTranscript = {
      title: 'Weekly roundup on artificial intelligence agents',
      description: 'A brief mention of artificial intelligence trends this week.',
      transcriptExcerpt:
        'This episode is entirely about artificial intelligence agents in production systems, ' +
        'how teams deploy artificial intelligence agents in production systems reliably, and ' +
        'what breaks when artificial intelligence agents in production systems fail.',
    }

    const result = scoreEpisode(ambiguousWithTranscript, [interest])
    expect(result.signal).toBe('transcript')
    expect(result.decision).toBe('auto_queued')
    expect(result.score).toBeGreaterThanOrEqual(AUTO_QUEUE_THRESHOLD)
  })

  it('can resolve an ambiguous cheap pass down to skipped once the transcript rules it out', () => {
    const ambiguousButUnrelatedTranscript = {
      title: 'Weekly roundup on artificial intelligence agents',
      description: 'A brief mention of artificial intelligence trends this week.',
      transcriptExcerpt: 'celebrity gossip weekly recap entertainment news top ten list',
    }

    const result = scoreEpisode(ambiguousButUnrelatedTranscript, [interest])
    expect(result.signal).toBe('transcript')
    expect(result.decision).toBe('skipped')
  })
})
