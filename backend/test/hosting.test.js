// Settings for each place the app runs, and the Vercel entry point (backend/vercel.js).
// The Vercel part runs against a real local MongoDB, in a throwaway database.
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const http = require('node:http')
const { readSettings, buildApp } = require('../setup')

const MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://localhost:27017'
const DB_NAME = `passop_test_${crypto.randomBytes(4).toString('hex')}`
const KEY = crypto.randomBytes(32).toString('hex')

test('on your computer: local addresses, plain cookies, no proxy', () => {
  const settings = readSettings({ ENCRYPTION_KEY: KEY })
  assert.equal(settings.mongoUri, 'mongodb://localhost:27017')
  assert.equal(settings.host, '127.0.0.1')
  assert.ok(settings.allowedOrigins.includes('http://localhost:5173'))
  assert.equal(settings.secureCookie, false)
  assert.equal(settings.trustProxy, false)
  assert.equal(settings.serverless, false)
})

test('on Render: the site address, secure cookies, one proxy', () => {
  const settings = readSettings({ RENDER: 'true', RENDER_EXTERNAL_URL: 'https://passop.onrender.com' })
  assert.equal(settings.mongoUri, undefined)
  assert.equal(settings.host, '0.0.0.0')
  assert.deepEqual(settings.allowedOrigins, ['https://passop.onrender.com'])
  assert.equal(settings.secureCookie, true)
  assert.equal(settings.trustProxy, 1)
  assert.equal(settings.serverless, false)
})

test("on Vercel: the site's addresses, secure cookies, one proxy, serverless", () => {
  const settings = readSettings({
    VERCEL: '1',
    VERCEL_PROJECT_PRODUCTION_URL: 'passop.vercel.app',
    VERCEL_BRANCH_URL: 'passop-git-main-someone.vercel.app',
    VERCEL_URL: 'passop-abc123.vercel.app',
  })
  assert.equal(settings.mongoUri, undefined)
  assert.deepEqual(settings.allowedOrigins, [
    'https://passop.vercel.app',
    'https://passop-git-main-someone.vercel.app',
    'https://passop-abc123.vercel.app',
  ])
  assert.equal(settings.secureCookie, true)
  assert.equal(settings.trustProxy, 1)
  assert.equal(settings.serverless, true)
})

test('FRONTEND_ORIGIN replaces the addresses a host gives', () => {
  const settings = readSettings({
    VERCEL: '1',
    VERCEL_URL: 'passop-abc123.vercel.app',
    FRONTEND_ORIGIN: 'https://passop.example, https://www.passop.example',
  })
  assert.deepEqual(settings.allowedOrigins, ['https://passop.example', 'https://www.passop.example'])
})

test('a hosted app will not start without its secrets', () => {
  const vercel = { VERCEL: '1', VERCEL_URL: 'passop-abc123.vercel.app' }
  assert.throws(() => buildApp(readSettings(vercel)), /ENCRYPTION_KEY/)
  assert.throws(() => buildApp(readSettings({ ...vercel, ENCRYPTION_KEY: KEY })), /MONGO_URI is not set/)
})

test.describe('the Vercel entry point', () => {
  const SITE = 'https://passop.vercel.app'
  let app, server, base, cookie

  // Vercel calls the exported app as a plain (req, res) handler, like an http server does.
  // It starts with a wrong database password, which the first test then corrects.
  test.before(async () => {
    Object.assign(process.env, {
      VERCEL: '1',
      VERCEL_PROJECT_PRODUCTION_URL: 'passop.vercel.app',
      VERCEL_URL: 'passop-abc123.vercel.app',
      MONGO_URI: MONGO_URI.replace('mongodb://', 'mongodb://nobody:wrong-password@') + '/?authSource=admin',
      DB_NAME,
      ENCRYPTION_KEY: KEY,
    })
    app = require('../vercel')
    server = http.createServer(app).listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    base = `http://127.0.0.1:${server.address().port}`
  })

  test.after(async () => {
    server?.close()
    await app?.locals.client.db(DB_NAME).dropDatabase()
    await app?.locals.client.close()
  })

  const call = (method, path, { body, origin = SITE, raw } = {}) =>
    fetch(`${base}${path}`, {
      method,
      headers: {
        Origin: origin,
        ...((body || raw) && { 'Content-Type': 'application/json' }),
        ...(cookie && { Cookie: cookie }),
      },
      body: raw ?? (body && JSON.stringify(body)),
    })

  test('a failed connection is logged, and the next request tries again', async (t) => {
    const logged = t.mock.method(console, 'error', () => {})
    const failed = await fetch(`${base}/api/health`)
    assert.equal(failed.status, 500)
    assert.deepEqual(await failed.json(), { message: 'Server error' })
    assert.match(String(logged.mock.calls[0]?.arguments), /Authentication failed/)

    // The setting is fixed: no restart is needed.
    process.env.MONGO_URI = MONGO_URI
    const res = await fetch(`${base}/api/health`)
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { status: 'ok' })
  })

  test('signing up from the site gives a secure, httpOnly, same-site cookie', async () => {
    const res = await call('POST', '/api/auth/register', {
      body: { username: 'vercel_user', password: 'correct-horse-demo' },
    })
    assert.equal(res.status, 201)
    const header = res.headers.get('set-cookie')
    assert.match(header, /; Secure/i)
    assert.match(header, /HttpOnly/i)
    assert.match(header, /SameSite=Strict/i)
    cookie = header.split(';')[0]
  })

  test('a saved password is encrypted and listed back', async () => {
    const entry = { site: 'https://example.com', username: 'demo-user', password: 'demo-secret-value' }
    assert.equal((await call('POST', '/api/passwords', { body: entry })).status, 201)
    const list = await (await call('GET', '/api/passwords')).json()
    assert.deepEqual(list, [{ id: list[0]?.id, ...entry }])

    const stored = await app.locals.client.db(DB_NAME).collection('myCollection').findOne({})
    assert.match(stored.password, /^v1:/)
  })

  test('requests from another website are refused', async () => {
    const res = await call('GET', '/api/passwords', { origin: 'https://evil.example' })
    assert.equal(res.status, 403)
  })

  test('the 10 KB body limit still applies', async () => {
    const big = JSON.stringify({ site: 'https://example.com', username: 'x'.repeat(20_000), password: 'demo-secret' })
    const res = await call('POST', '/api/passwords', { raw: big })
    assert.equal(res.status, 413)
  })

  test('pages are left to Vercel: the function only answers /api', async () => {
    const res = await fetch(`${base}/`)
    assert.equal(res.status, 404)
    assert.deepEqual(await res.json(), { message: 'Not found' })
  })
})
