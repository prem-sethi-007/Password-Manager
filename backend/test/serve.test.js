// Serving the built React app next to the API, and settings for running behind a host's proxy.
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { MongoClient } = require('mongodb')
const { createApp } = require('../app')
const { parseKey } = require('../crypto')

const MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://localhost:27017'
const DB_NAME = `passop_test_${crypto.randomBytes(4).toString('hex')}`
const ORIGIN = 'https://passop.example'

let client, staticDir, servers = []

// A stand-in for the folder that `npm run build` creates.
function makeBuild() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'passop-dist-'))
  fs.mkdirSync(path.join(dir, 'assets'))
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>PassOP</title><div id="root"></div>')
  fs.writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log("app")')
  fs.writeFileSync(path.join(dir, 'favicon.png'), 'png')
  return dir
}

async function start(options = {}) {
  const db = client.db(DB_NAME)
  const app = createApp({
    collection: db.collection('passwords'),
    users: db.collection('users'),
    sessions: db.collection('sessions'),
    attempts: db.collection('loginAttempts'),
    key: parseKey(crypto.randomBytes(32).toString('hex')),
    allowedOrigins: [ORIGIN],
    staticDir,
    ...options,
  })
  const server = app.listen(0, '127.0.0.1')
  servers.push(server)
  await new Promise((resolve) => server.once('listening', resolve))
  return `http://127.0.0.1:${server.address().port}`
}

let base
test.before(async () => {
  client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 3000 })
  await client.connect()
  staticDir = makeBuild()
  base = await start()
})

test.after(async () => {
  for (const server of servers) server.close()
  fs.rmSync(staticDir, { recursive: true, force: true })
  await client?.db(DB_NAME).dropDatabase()
  await client?.close()
})

test('the health check answers without logging in', async () => {
  const res = await fetch(`${base}/api/health`)
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { status: 'ok' })
})

test('the app page is served at the root and for any other page address', async () => {
  for (const page of ['/', '/settings', '/some/deep/page']) {
    const res = await fetch(`${base}${page}`)
    assert.equal(res.status, 200, page)
    assert.match(res.headers.get('content-type'), /text\/html/)
    assert.match(await res.text(), /<div id="root">/)
    assert.equal(res.headers.get('cache-control'), 'no-cache')
  }
})

test('built files are served, and hashed ones are cached for a long time', async () => {
  const asset = await fetch(`${base}/assets/index-abc123.js`)
  assert.equal(asset.status, 200)
  assert.match(asset.headers.get('cache-control'), /immutable/)
  assert.equal((await fetch(`${base}/favicon.png`)).status, 200)
})

test('a missing built file is a 404, not the app page', async () => {
  const res = await fetch(`${base}/assets/missing.js`)
  assert.equal(res.status, 404)
})

test('an unknown API address gets a JSON 404', async () => {
  const res = await fetch(`${base}/api/does-not-exist`)
  assert.equal(res.status, 404)
  assert.deepEqual(await res.json(), { message: 'Not found' })
})

test('pages cannot be framed by other sites and do not leak the address to links', async () => {
  const res = await fetch(`${base}/`)
  assert.equal(res.headers.get('x-frame-options'), 'DENY')
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
})

test('HTTPS-only header is sent only when cookies are secure', async () => {
  assert.equal((await fetch(`${base}/`)).headers.get('strict-transport-security'), null)
  const secure = await start({ secureCookie: true })
  assert.match((await fetch(`${secure}/`)).headers.get('strict-transport-security'), /max-age=/)
})

test('without a build, only the API is served', async () => {
  const apiOnly = await start({ staticDir: undefined })
  assert.equal((await fetch(`${apiOnly}/`)).status, 404)
  assert.equal((await fetch(`${apiOnly}/api/health`)).status, 200)
})

test('new accounts are limited per visitor', async () => {
  const proxied = await start({ trustProxy: 1, signUpLimit: 2 })
  const signUp = (ip, username, password = 'correct-horse-demo') =>
    fetch(`${proxied}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify({ username, password }),
    })

  // A sign-up refused for a short password does not use up the limit.
  assert.equal((await signUp('203.0.113.30', 'limit_one', 'short')).status, 400)
  assert.equal((await signUp('203.0.113.30', 'limit_one')).status, 201)
  assert.equal((await signUp('203.0.113.30', 'limit_two')).status, 201)

  const blocked = await signUp('203.0.113.30', 'limit_three')
  assert.equal(blocked.status, 429)
  assert.ok(Number(blocked.headers.get('retry-after')) > 0)
  assert.match((await blocked.json()).message, /Too many new accounts/)
  // Someone else can still sign up, also with the name that was refused.
  assert.equal((await signUp('198.51.100.40', 'limit_three')).status, 201)
})

test('behind a proxy, login attempts are counted per real visitor', async () => {
  const proxied = await start({ trustProxy: 1 })
  const login = (ip, password) =>
    fetch(`${proxied}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify({ username: 'proxy_user', password }),
    })
  await fetch(`${proxied}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'proxy_user', password: 'correct-horse-demo' }),
  })

  for (let i = 0; i < 6; i++) await login('203.0.113.7', 'wrong-password')
  assert.equal((await login('203.0.113.7', 'correct-horse-demo')).status, 429)
  // Someone else, arriving through the same proxy, is not locked out.
  assert.equal((await login('198.51.100.9', 'correct-horse-demo')).status, 200)
})
