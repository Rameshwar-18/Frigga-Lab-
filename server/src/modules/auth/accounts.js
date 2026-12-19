import { Schema } from 'mongoose'
import MongoStore from 'connect-mongo'

// # Keep password hashes out of ordinary profile queries
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    sessionVersion: { type: Number, default: 0, required: true },
    // # Email alerts require both mailbox verification and an active opt-in.
    emailVerifiedAt: Date,
    emailEnabledAt: Date,
    codeDigest: { type: String, select: false },
    codeExpiresAt: Date,
    codeRequestedAt: Date,
    codeAttempts: Number,
  },
  { timestamps: true },
)

// # Reuse the app's MongoDB pool and ensure indexes exist before accepting signups
export async function createUserModel(database) {
  const User = database.model('User', userSchema)
  await User.init()
  return User
}

export async function createAccounts(database) {
  const User = await createUserModel(database)
  await database.collection('sessions').createIndex({ expires: 1 }, { expireAfterSeconds: 0 })

  const store = MongoStore.create({
    client: database.getClient(),
    dbName: database.name,
    autoRemove: 'disabled', // MongoDB's TTL index above removes expired sessions.
  })

  const users = {
    create: (fields) => User.create(fields),
    findByEmail: (email) => User.findOne({ email }).select('+passwordHash'),
    findById: (id) => User.findById(id),
    // Check the version again at write time in case another device changed the password.
    updateName: (id, version, name) =>
      User.findOneAndUpdate(
        { _id: id, sessionVersion: version },
        { $set: { name } },
        { returnDocument: 'after', runValidators: true },
      ),

    // A concurrent password change must never overwrite a newer credential.
    changePassword: (id, version, passwordHash) =>
      User.findOneAndUpdate(
        { _id: id, sessionVersion: version },
        { $set: { passwordHash }, $inc: { sessionVersion: 1 } },
        { returnDocument: 'after' },
      ),
  }
  return { users, store }
}
