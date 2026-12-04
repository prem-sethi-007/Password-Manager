// Reads the settings and builds the app. Shared by server.js (your computer and Render) and
// vercel.js (Vercel), so the app behaves the same wherever it runs.
const { MongoClient } = require('mongodb')
const { attachDatabasePool } = require('@vercel/functions/db-connections')
const { createApp } = require('./app')
const { ensureIndexes } = require('./auth')
const { parseKey } = require('./crypto')

// The addresses the app is opened from on this computer: the Vite dev server and a local build.
const LOCAL_ORIGINS =
  'http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000'

// Each host tells the app where it runs, so the safe production values need no setup there:
// - Render sets RENDER and RENDER_EXTERNAL_URL (the site's https address).
// - Vercel sets VERCEL and the site's addresses without https:// in front: the production
//   address, the address of the Git branch, and the address of this one deployment.
function readSettings(env = process.env) {
  const onRender = Boolean(env.RENDER)
  const onVercel = Boolean(env.VERCEL)
  const hosted = onRender || onVercel
  const vercelOrigins = [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL]
    .filter(Boolean)
    .map((host) => `https://${host}`)
    .join(',')

  const {
    MONGO_URI = hosted ? undefined : 'mongodb://localhost:27017',
    DB_NAME = 'passop',
    PORT = '3000',
    // Locally only this computer can connect. A host such as Render needs every address.
    HOST = hosted ? '0.0.0.0' : '127.0.0.1',
    // Requests from any other address are refused (see app.js).
    FRONTEND_ORIGIN = (onRender && env.RENDER_EXTERNAL_URL) || (onVercel && vercelOrigins) || LOCAL_ORIGINS,
    // true when served over HTTPS, so the cookie is never sent unencrypted.
    COOKIE_SECURE = hosted ? 'true' : 'false',
    // How many proxies sit in front of the app (one on Render and on Vercel). 0 when run directly.
    TRUST_PROXY = hosted ? '1' : '0',
    ENCRYPTION_KEY,
  } = env

  return {
    mongoUri: MONGO_URI,
    dbName: DB_NAME,
    port: Number(PORT),
    host: HOST,
    allowedOrigins: FRONTEND_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean),
    secureCookie: COOKIE_SECURE === 'true',
    trustProxy: Number(TRUST_PROXY) || false,
    encryptionKey: ENCRYPTION_KEY,
    // On Vercel the app runs as a function that is paused between requests.
    serverless: onVercel,
  }
}

// Builds the Express app and the MongoDB client. Nothing waits for the database here:
// the client connects on the first query. `ready` settles once the indexes exist.
function buildApp(settings, { staticDir } = {}) {
  const key = parseKey(settings.encryptionKey)
  if (!settings.mongoUri) {
    throw new Error('MONGO_URI is not set. Add your MongoDB Atlas connection string.')
  }

  // A paused function cannot close idle connections, so on Vercel they are closed after
  // 5 idle seconds, and attachDatabasePool keeps the function awake until that happens.
  // If MongoDB cannot be reached, give up after 10 seconds instead of 30, so the visitor
  // gets an answer and the next request tries again.
  const client = new MongoClient(
    settings.mongoUri,
    settings.serverless
      ? { maxPoolSize: 10, maxIdleTimeMS: 5000, serverSelectionTimeoutMS: 10_000 }
      : {},
  )
  if (settings.serverless) attachDatabasePool(client)

  const db = client.db(settings.dbName)
  const entries = db.collection('myCollection')
  const users = db.collection('users')
  const sessions = db.collection('sessions')
  const attempts = db.collection('loginAttempts')

  // Creating an index that already exists changes nothing, so this is safe on every start.
  const ready = Promise.all([
    ensureIndexes({ users, sessions, attempts }),
    // Every entry query filters by owner, so look entries up by owner quickly.
    entries.createIndex({ userId: 1 }),
  ])

  const app = createApp({
    collection: entries,
    users,
    sessions,
    attempts,
    key,
    allowedOrigins: settings.allowedOrigins,
    secureCookie: settings.secureCookie,
    trustProxy: settings.trustProxy,
    staticDir,
  })
  return { app, client, ready }
}

module.exports = { readSettings, buildApp }
