import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth/admin'
import { errorResponse } from '@/lib/http'
import { getPipelineHealth } from '@/lib/ops/pipeline-health'

export const dynamic = 'force-dynamic'

/** The operator report. Reads pg-boss internals, so it sits behind the admin gate. */
export async function GET() {
  try {
    await requireAdmin()
    const report = await getPipelineHealth()
    return NextResponse.json(report)
  } catch (error) {
    return errorResponse(error)
  }
}
