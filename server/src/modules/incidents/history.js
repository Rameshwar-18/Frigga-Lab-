import { z } from 'zod'

const filters = z.strictObject({
  state: z.enum(['open', 'resolved', 'interrupted']).optional(),
  monitorId: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .optional(),
  page: z
    .string()
    .regex(/^[1-9]\d{0,5}$/)
    .optional(),
})
const pageSize = 20

// # Never expose internal fields or endpoint URLs. Ongoing duration is the
// elapsed observation window, including any time during which checks were missed.
function entry(row, now) {
  const { startedAt, detectedAt, endedAt, outcome, reason, interruptedBy } = row
  return {
    id: String(row._id),
    monitorId: String(row.monitorId),
    startedAt,
    detectedAt,
    endedAt,
    outcome,
    reason,
    interruptedBy,
    durationMs: Math.max(0, (endedAt ?? now) - startedAt),
  }
}

// # Include incidents already open at the beginning of the chart period.
export async function recentIncidents(Incident, monitorId, start, end) {
  const rows = await Incident.find({
    monitorId,
    startedAt: { $lte: new Date(end) },
    $or: [{ endedAt: null }, { endedAt: { $gt: new Date(start) } }],
  })
    .sort({ startedAt: -1, _id: -1 })
    .limit(3)
    .lean()
  return rows.map((row) => entry(row, end))
}

export function incidentHistory(Monitor, Incident) {
  return async (req, res) => {
    const parsed = filters.safeParse(req.query)
    if (!parsed.success)
      return res
        .status(400)
        .json({ error: { code: 'INVALID_FILTER', message: 'Invalid incident filters.' } })
    const { state, monitorId } = parsed.data
    const page = Number(parsed.data.page ?? 1)
    // # Ownership comes from the session. Archived monitors remain available
    // in this history, even though they no longer have a live detail page.
    const owned = await Monitor.find({ ownerId: req.user.id })
      .select('name archivedAt')
      .sort({ name: 1, _id: 1 })
      .lean()
    const monitors = owned.map((m) => ({
      id: String(m._id),
      name: m.name,
      archived: Boolean(m.archivedAt),
    }))
    if (monitorId && !monitors.some((m) => m.id === monitorId)) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Monitor not found.' } })
    }
    const query = { monitorId: monitorId ?? { $in: owned.map((m) => m._id) } }
    if (state) query.outcome = state
    const rows = await Incident.find(query)
      .sort({ startedAt: -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize + 1)
      .lean()
    const now = Date.now()
    res.json({
      monitors,
      incidents: rows.slice(0, pageSize).map((row) => entry(row, now)),
      page,
      hasMore: rows.length > pageSize,
      asOf: now,
    })
  }
}
