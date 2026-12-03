const fs = require('node:fs')
const path = require('node:path')
const dotenv = require('dotenv')
const { MongoClient } = require('mongodb')
const { createApp } = require('./app')
const { ensureIndexes } = require('./auth')
const { parseKey } = require('./crypto')

dotenv.config({ path: path.join(__dirname, '.env'), quiet: true })

// Render sets RENDER=true and RENDER_EXTERNAL_URL (the site's https address) by itself,
// so the safe production values below need no setup there.
const onRender = Boolean(process.env.RENDER)

const {
  MONGO_URI = onRender ? undefined : 'mongodb://localhost:27017',
  DB_NAME = 'passop',
  PORT = '3000',
  // Locally only this computer can connect. A host such as Render needs every address.
  HOST = onRender ? '0.0.0.0' : '127.0.0.1',
  // The addresses the app is opened from. Locally: the Vite dev server and a local production build.
  FRONTEND_ORIGIN = process.env.RENDER_EXTERNAL_URL ||
    'http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000',
  // true when served over HTTPS, so the cookie is never sent unencrypted.
  COOKIE_SECURE = onRender ? 'true' : 'false',
  // How many proxies sit in front of the app (Render has one). 0 when running directly.
  TRUST_PROXY = onRender ? '1' : '0',
  ENCRYPTION_KEY,
} = process.env

// The folder `npm run build` creates. When it exists, the app is served next to the API.
const STATIC_DIR = path.join(__dirname, '..', 'dist')

async function startServer() {
  const key = parseKey(ENCRYPTION_KEY)
  if (!MONGO_URI) throw new Error('MONGO_URI is not set. Add your MongoDB Atlas connection string.')

  const client = new MongoClient(MONGO_URI)
  await client.connect()
  console.log('MongoDB connected successfully')

  const db = client.db(DB_NAME)
  const users = db.collection('users')
  const sessions = db.collection('sessions')
  await ensureIndexes({ users, sessions })
  const entries = db.collection('myCollection')
  // Every entry query filters by owner, so look entries up by owner quickly.
  await entries.createIndex({ userId: 1 })

  const hasBuild = fs.existsSync(path.join(STATIC_DIR, 'index.html'))
  const app = createApp({
    collection: entries,
    users,
    sessions,
    key,
    allowedOrigins: FRONTEND_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean),
    secureCookie: COOKIE_SECURE === 'true',
    trustProxy: Number(TRUST_PROXY) || false,
    staticDir: hasBuild ? STATIC_DIR : undefined,
  })

  const server = app.listen(Number(PORT), HOST, (error) => {
    if (error) throw error
    console.log(`PassOP listening on http://${HOST}:${PORT}`)
    console.log(hasBuild ? 'Serving the app from dist/' : 'No build in dist/, serving the API only')
  })

  // Hosts stop the old copy with SIGTERM during each deploy: finish open requests, then exit.
  const shutDown = (signal) => {
    console.log(`${signal} received, shutting down`)
    setTimeout(() => process.exit(1), 10_000).unref()
    server.close(() => client.close().finally(() => process.exit(0)))
  }
  process.once('SIGTERM', shutDown)
  process.once('SIGINT', shutDown)
}

startServer().catch((error) => {
  console.error('Could not start the server:', error.message)
  process.exit(1)
})
