import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../../middleware/validate.js'
import { statusReport } from './report.js'

const slug = z
  .string()
  .min(3)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const label = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[\p{L}\p{M}\p{N} .&'()+_-]+$/u)
const component = z.strictObject({
  monitorId: z.string().regex(/^[0-9a-f]{24}$/),
  publicLabel: label,
})
const settings = z.strictObject({
  title: label,
  slug,
  published: z.boolean(),
  components: z.array(component).max(52),
})
function fail(res, status, code, message) {
  return res.status(status).json({ error: { code, message } })
}
function privateView(page) {
  const { title, slug, published, components, revision } = page
  return { title, slug, published, components, revision }
}

// # Publishing and previewing must apply identical selection checks.
export function statusRouter(models) {
  const { StatusPage, Monitor } = models
  const router = Router()
  router.get('/', async (req, res) => {
    const [page, monitors] = await Promise.all([
      StatusPage.findOne({ ownerId: req.user.id }).lean(),
      Monitor.find({ ownerId: req.user.id, archivedAt: null })
        .select('name')
        .sort({ name: 1, _id: 1 })
        .lean(),
    ])
    const active = new Set(monitors.map((m) => String(m._id)))
    if (page) page.components = page.components.filter((c) => active.has(String(c.monitorId)))
    res.json({
      page: page ? privateView(page) : null,
      monitors: monitors.map((m) => ({ id: m._id, name: m.name })),
    })
  })

  async function selection(req, res, next) {
    const { components, published } = req.body
    if (!components.length && (published || req.method === 'POST'))
      return fail(res, 400, 'EMPTY', 'Select at least one monitor.')
    const ids = components.map((c) => c.monitorId)
    const labels = components.map((c) => c.publicLabel.toLowerCase())
    if (new Set(ids).size !== ids.length || new Set(labels).size !== labels.length)
      return fail(res, 400, 'DUPLICATE', 'Choose each monitor once and use distinct public labels.')
    const count = await Monitor.countDocuments({
      _id: { $in: ids },
      ownerId: req.user.id,
      archivedAt: null,
    })
    if (count !== ids.length)
      return fail(
        res,
        400,
        'UNAVAILABLE',
        'A selected monitor is unavailable. Reload your settings.',
      )
    next()
  }
  router.post('/preview', validate(settings), selection, async (req, res) => {
    const report = await statusReport(models, { ...req.body, ownerId: req.user.id })
    if (!report) return fail(res, 400, 'UNAVAILABLE', 'Reload your monitor selection.')
    res.json(report)
  })

  // # A stale editor must never silently republish a page hidden in another tab.
  const conflict = (res) =>
    fail(res, 412, 'STALE_PAGE', 'Settings changed in another tab. Reload before saving.')
  async function save(req, res) {
    const ownerId = req.user.id
    const expected = req.get('If-Match')
    if (!/^"(0|[1-9]\d{0,9})"$/.test(expected ?? '')) return conflict(res)
    const revision = Number(expected.slice(1, -1))
    try {
      const page =
        revision === 0
          ? await StatusPage.create({ ...req.body, ownerId })
          : await StatusPage.findOneAndUpdate(
              { ownerId, revision },
              { $set: req.body, $inc: { revision: 1 } },
              { returnDocument: 'after', runValidators: true },
            )
      if (!page) return conflict(res)
      res.json({ page: privateView(page) })
    } catch (error) {
      if (error.code !== 11000) throw error
      if (error.keyPattern?.ownerId) return conflict(res)
      return fail(res, 409, 'SLUG_TAKEN', 'This address is already taken. Choose another.')
    }
  }
  router.put('/', validate(settings), selection, save)
  // # Hide the saved version independently of unsaved edits or archived selections.
  router.patch('/', validate(z.strictObject({ published: z.literal(false) })), async (req, res) => {
    if (req.get('If-Match') === '"0"') return conflict(res)
    return save(req, res)
  })
  return router
}

// # The anonymous endpoint does not load sessions or reveal whether a draft exists.
export function publicStatus(models) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store')
    const value = req.params.slug
    const missing = () => fail(res, 404, 'NOT_FOUND', 'Status page unavailable.')
    if (!slug.safeParse(value).success) return missing()
    const page = await models.StatusPage.findOne({ slug: value, published: true }).lean()
    if (!page) return missing()
    const report = await statusReport(models, page)
    if (!report) return missing()
    res.json(report)
  }
}
