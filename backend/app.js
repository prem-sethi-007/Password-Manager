const path = require('node:path')
const express = require('express')
const { ObjectId } = require('mongodb')
const { createAuth } = require('./auth')
const { encrypt, decrypt } = require('./crypto')
const { validateEntry, validateChanges } = require('./validation')

// The API lives under /api. When `staticDir` is given (the folder `npm run build` creates),
// the React app is served from the same address, so the login cookie works without any
// cross-site settings.
function createApp({
  collection,
  users,
  sessions,
  attempts,
  key,
  allowedOrigins,
  secureCookie = false,
  trustProxy = false,
  signUpLimit, // new accounts per address per hour
  staticDir,
}) {
  const app = express()
  const { router: authRouter, requireAuth } = createAuth({
    users, sessions, attempts, secureCookie, signUpLimit,
  })

  app.disable('x-powered-by')
  // Behind a host's proxy, read the visitor's real address so login limits apply per visitor.
  if (trustProxy) app.set('trust proxy', trustProxy)

  // Sent with every response, pages included.
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      // A password manager must not be shown inside another site's frame (clickjacking).
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      // Opening a saved website must not tell that site where the link came from.
      'Referrer-Policy': 'no-referrer',
    })
    if (secureCookie) res.set('Strict-Transport-Security', 'max-age=31536000')
    next()
  })

  app.use('/api', createApiRouter({ collection, key, allowedOrigins, authRouter, requireAuth }))

  if (staticDir) {
    // Built files have a content hash in their names, so they can be cached for a year.
    app.use('/assets', express.static(path.join(staticDir, 'assets'), {
      immutable: true,
      maxAge: '1y',
      fallthrough: false,
    }))
    app.use(express.static(staticDir, { index: false, maxAge: '1h' }))
    // Any other page address gets the app, which then decides what to show.
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next()
      res.set('Cache-Control', 'no-cache')
      res.sendFile(path.join(staticDir, 'index.html'))
    })
  }

  app.use((req, res) => res.status(404).json({ message: 'Not found' }))

  app.use((err, req, res, _next) => {
    const status = err.status || err.statusCode || 500
    if (status >= 500) console.error(err)
    const message =
      status >= 500 ? 'Server error'
      : status === 404 ? 'Not found'
      : status === 413 ? 'Request too large'
      : 'Invalid request body'
    res.status(status).json({ message })
  })

  return app
}

function createApiRouter({ collection, key, allowedOrigins, authRouter, requireAuth }) {
  const api = express.Router()

  api.use((req, res, next) => {
    // Browsers name the page that sent a request; only this app's own address is accepted.
    const { origin } = req.headers
    if (origin && !allowedOrigins.includes(origin)) {
      return res.status(403).json({ message: 'Origin not allowed' })
    }
    // Responses can hold decrypted passwords, so the browser must not keep a copy on disk.
    res.set('Cache-Control', 'no-store')
    next()
  })
  api.use(express.json({ limit: '10kb' }))

  api.get('/health', (req, res) => res.json({ status: 'ok' }))
  api.use('/auth', authRouter)

  const toResponse = (doc) => {
    let password = null
    try {
      password = decrypt(doc.password, key)
    } catch {
      console.error(`Could not decrypt record ${doc._id}. Was ENCRYPTION_KEY changed?`)
    }
    return { id: String(doc._id), site: doc.site, username: doc.username, password }
  }

  // Every query below includes the logged-in user's id, so nobody can reach another's entries.
  const notFound = (res) => res.status(404).json({ message: 'Password not found' })
  const isId = (id) => /^[0-9a-f]{24}$/i.test(id)
  const owned = (req) => ({ _id: new ObjectId(req.params.id), userId: req.user._id })

  api.get('/passwords', requireAuth, async (req, res) => {
    const docs = await collection.find({ userId: req.user._id }).sort({ _id: 1 }).toArray()
    res.json(docs.map(toResponse))
  })

  api.post('/passwords', requireAuth, async (req, res) => {
    const { value, error } = validateEntry(req.body)
    if (error) return res.status(400).json({ message: error })

    const { insertedId } = await collection.insertOne({
      ...value,
      password: encrypt(value.password, key),
      userId: req.user._id,
    })
    res.status(201).json({ id: String(insertedId), ...value })
  })

  api.patch('/passwords/:id', requireAuth, async (req, res) => {
    if (!isId(req.params.id)) return notFound(res)

    const { value, error } = validateChanges(req.body)
    if (error) return res.status(400).json({ message: error })
    if (value.password !== undefined) value.password = encrypt(value.password, key)

    const updated = await collection.findOneAndUpdate(
      owned(req),
      { $set: value },
      { returnDocument: 'after' },
    )
    if (!updated) return notFound(res)
    res.json(toResponse(updated))
  })

  api.delete('/passwords/:id', requireAuth, async (req, res) => {
    if (!isId(req.params.id)) return notFound(res)

    const { deletedCount } = await collection.deleteOne(owned(req))
    if (deletedCount === 0) return notFound(res)
    res.status(204).end()
  })

  api.use((req, res) => res.status(404).json({ message: 'Not found' }))
  return api
}

module.exports = { createApp }
