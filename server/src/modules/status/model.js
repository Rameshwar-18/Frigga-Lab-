import { Schema } from 'mongoose'

// # Each account manages one page. A saved draft reserves its public address.
const component = new Schema(
  {
    monitorId: { type: Schema.Types.ObjectId, ref: 'Monitor', required: true },
    publicLabel: { type: String, required: true },
  },
  { _id: false },
)

const pageSchema = new Schema(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      unique: true,
      required: true,
      immutable: true,
    },
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    published: { type: Boolean, default: false },
    components: [component],
    revision: { type: Number, required: true, default: 1 },
  },
  { versionKey: false },
)

export async function createStatusPageModel(database) {
  const StatusPage = database.model('StatusPage', pageSchema)
  await StatusPage.init()
  return StatusPage
}
