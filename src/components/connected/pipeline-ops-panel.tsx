'use client'

import { useRouter } from 'next/navigation'
import { PipelineOps } from '@/components/pipeline-ops'
import type { PipelineHealthReport } from '@/lib/ops/pipeline-health'
import { postJson } from '@/lib/http-client'

/**
 * Wires the operator report to the admin APIs. The report itself is fetched by the
 * server component; after any mutation the page re-renders so the panel shows what
 * pg-boss now says, not a locally patched copy of what it used to say.
 */
export function PipelineOpsPanel({ report }: { report: PipelineHealthReport }) {
  const router = useRouter()

  const refresh = () => router.refresh()

  return (
    <PipelineOps
      report={report}
      onRetryJob={async (queue, jobId) => {
        await postJson('/api/admin/pipeline/retry', { queue, jobId })
        refresh()
      }}
      onRetryAll={async () => {
        await postJson('/api/admin/pipeline/retry', {})
        refresh()
      }}
      onBackfillEpisode={async (episodeId) => {
        await postJson('/api/admin/pipeline/backfill', { episodeId })
        refresh()
      }}
    />
  )
}
