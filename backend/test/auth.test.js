// Accounts, sessions and per-user data. Uses a throwaway database.
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const { MongoClient } = require('mongodb')
const { createApp } = require('../app')
const { ensureIndexes } = require('../auth')
const { parseKey } = require('../crypto')

const MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://localhost:27017'
const DB_NAME = `passop_test_${crypto.randomBytes(4).toString('hex')}`
const ORIGIN = 'http://localhost:5173'
const PASSWORD = 'correct-horse-demo'
const entry = { site: 'https://example.com', username: 'demo-user', password: 'demo-secret-value' }

let client, entries, users, sessions, attempts, server, base

test.before(async () => {
  client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 3000 })
  await client.connect()
  const db = client.db(DB_NAME)
  entries = db.collection('passwords')
  users = db.collection('users')
  sessions = db.collection('sessions')
  attempts = db.collection('loginAttempts')
  await ensureIndexes({ users, sessions, attempts })
  const app = createApp({
    collection: entries,
    users,
    sessions,
    attempts,
    key: parseKey(crypto.randomBytes(32).toString('hex')),
    allowedOrigins: [ORIGIN],
  })
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

test.after(async () => {
  server?.close()
  await client?.db(DB_NAME).dropDatabase()
  await client?.close()
})

function call(method, path, { body, cookie, headers = {} } = {}) {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(cookie && { Cookie: cookie }),
      ...headers,
    },
    body: body && JSON.stringify(body),
  })
}

const cookieOf = (res) => res.headers.get('set-cookie')?.split(';')[0]
const unique = () => `user_${crypto.randomBytes(4).toString('hex')}`
const register = (username = unique(), password = PASSWORD) =>
  call('POST', '/api/auth/register', { body: { username, password } })
const login = (username, password = PASSWORD) =>
  call('POST', '/api/auth/login', { body: { username, password } })
const signedIn = async () => {
  const username = unique()
  return { username, cookie: cookieOf(await register(username)) }
}

test('registering logs the user in with a protected cookie', async () => {
  const username = unique()
  const res = await register(username)
  assert.equal(res.status, 201)
  assert.deepEqual(await res.json(), { username })
  const header = res.headers.get('set-cookie')
  assert.match(header, /HttpOnly/i)
  assert.match(header, /SameSite=Strict/i)

  const me = await call('GET', '/api/auth/me', { cookie: cookieOf(res) })
  assert.equal(me.status, 200)
  assert.deepEqual(await me.json(), { username })
})

test('account passwords are hashed with a fresh salt', async () => {
  const a = unique()
  const b = unique()
  await register(a)
  await register(b)
  const first = await users.findOne({ username: a })
  const second = await users.findOne({ username: b })
  assert.match(first.passwordHash, /^scrypt:/)
  assert.ok(!JSON.stringify(first).includes(PASSWORD))
  assert.notEqual(first.passwordHash, second.passwordHash)
})

test('the session token itself is not stored', async () => {
  const { cookie } = await signedIn()
  const token = cookie.split('=')[1]
  assert.ok(!JSON.stringify(await sessions.find({}).toArray()).includes(token))
})

test('a username can only be taken once, ignoring case', async () => {
  const username = unique()
  await register(username)
  assert.equal((await register(username.toUpperCase())).status, 409)
  assert.equal(await users.countDocuments({ username }), 1)
})

test('invalid sign-ups are rejected', async () => {
  const before = await users.countDocuments()
  const bad = [
    {},
    { username: 'ab', password: PASSWORD },
    { username: 'has space', password: PASSWORD },
    { username: unique(), password: 'short' },
    { username: unique(), password: 'x'.repeat(129) },
    { username: { $ne: null }, password: PASSWORD },
    { username: unique(), password: ['array-value'] },
  ]
  for (const body of bad) {
    const res = await call('POST', '/api/auth/register', { body })
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60))
  }
  assert.equal(await users.countDocuments(), before)
})

test('wrong password and unknown user get the same answer', async () => {
  const username = unique()
  await register(username)
  assert.equal((await login(username)).status, 200)

  const wrong = await login(username, 'not-the-password')
  const unknown = await login(unique())
  assert.equal(wrong.status, 401)
  assert.equal(unknown.status, 401)
  assert.deepEqual(await wrong.json(), await unknown.json())
  assert.equal(cookieOf(wrong), undefined)
})

test('a missing or made-up session is refused everywhere', async () => {
  const forged = `passop_session=${crypto.randomBytes(32).toString('hex')}`
  const id = '000000000000000000000000'
  for (const cookie of [undefined, forged]) {
    for (const [method, path, body] of [
      ['GET', '/api/auth/me'],
      ['GET', '/api/passwords'],
      ['POST', '/api/passwords', entry],
      ['PATCH', `/api/passwords/${id}`, { username: 'new-user' }],
      ['DELETE', `/api/passwords/${id}`],
    ]) {
      assert.equal((await call(method, path, { cookie, body })).status, 401, `${method} ${path}`)
    }
  }
})

test('logging out ends the session on the server', async () => {
  const { cookie } = await signedIn()
  assert.equal((await call('POST', '/api/auth/logout', { cookie })).status, 204)
  assert.equal((await call('GET', '/api/auth/me', { cookie })).status, 401)
})

test('an expired session is refused', async () => {
  const { username, cookie } = await signedIn()
  const user = await users.findOne({ username })
  await sessions.updateMany({ userId: user._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } })
  assert.equal((await call('GET', '/api/passwords', { cookie })).status, 401)
})

test("one user cannot see, change or delete another user's entries", async () => {
  const alice = await signedIn()
  const bob = await signedIn()
  const { id } = await (await call('POST', '/api/passwords', { cookie: alice.cookie, body: entry })).json()

  assert.deepEqual(await (await call('GET', '/api/passwords', { cookie: bob.cookie })).json(), [])
  const edit = await call('PATCH', `/api/passwords/${id}`, { cookie: bob.cookie, body: { password: 'taken-over' } })
  assert.equal(edit.status, 404)
  assert.equal((await call('DELETE', `/api/passwords/${id}`, { cookie: bob.cookie })).status, 404)

  const mine = await (await call('GET', '/api/passwords', { cookie: alice.cookie })).json()
  assert.deepEqual(mine, [{ id, ...entry }])
})

test('the owner of an entry cannot be chosen or changed by the client', async () => {
  const alice = await signedIn()
  const bob = await signedIn()
  const bobId = String((await users.findOne({ username: bob.username }))._id)

  const { id } = await (
    await call('POST', '/api/passwords', { cookie: alice.cookie, body: { ...entry, userId: bobId } })
  ).json()
  await call('PATCH', `/api/passwords/${id}`, { cookie: alice.cookie, body: { username: 'renamed', userId: bobId } })

  assert.deepEqual(await (await call('GET', '/api/passwords', { cookie: bob.cookie })).json(), [])
  assert.equal((await (await call('GET', '/api/passwords', { cookie: alice.cookie })).json()).length, 1)
})

test('five wrong passwords lock that username for a while', async () => {
  const username = unique()
  const other = unique()
  await register(username)
  await register(other)
  for (let i = 0; i < 5; i++) {
    assert.equal((await login(username, 'wrong-password')).status, 401)
  }
  const blocked = await login(username)
  assert.equal(blocked.status, 429)
  assert.ok(Number(blocked.headers.get('retry-after')) > 0)
  assert.equal((await login(other)).status, 200)
})

test('parallel guesses cannot get past the limit', async () => {
  const username = unique()
  await register(username)
  const results = await Promise.all(
    Array.from({ length: 12 }, () => login(username, 'wrong-password')),
  )
  assert.equal(results.filter((res) => res.status === 401).length, 5)
  assert.equal(results.filter((res) => res.status === 429).length, 7)
})

test('a successful login resets the count', async () => {
  const username = unique()
  await register(username)
  for (let i = 0; i < 4; i++) await login(username, 'wrong-password')
  assert.equal((await login(username)).status, 200)
  for (let i = 0; i < 4; i++) await login(username, 'wrong-password')
  assert.equal((await login(username)).status, 200)
})

test('another website cannot log in or use a session', async () => {
  const ok = await call('GET', '/api/auth/me', { headers: { Origin: ORIGIN } })
  assert.equal(ok.status, 401)
  assert.equal(ok.headers.get('access-control-allow-credentials'), null)
  const other = await call('POST', '/api/auth/login', {
    headers: { Origin: 'http://localhost:9999' },
    body: { username: 'someone', password: PASSWORD },
  })
  assert.equal(other.status, 403)
})

test('the login count is shared by every copy of the server', async () => {
  // On Vercel, requests from one visitor can reach different copies of the server.
  const otherCopy = createApp({
    collection: entries,
    users,
    sessions,
    attempts,
    key: parseKey(crypto.randomBytes(32).toString('hex')),
    allowedOrigins: [ORIGIN],
  }).listen(0, '127.0.0.1')
  await new Promise((resolve) => otherCopy.once('listening', resolve))
  try {
    const username = unique()
    await register(username)
    for (let i = 0; i < 5; i++) await login(username, 'wrong-password')
    const res = await fetch(`http://127.0.0.1:${otherCopy.address().port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: PASSWORD }),
    })
    assert.equal(res.status, 429)
  } finally {
    otherCopy.close()
  }
})

test('stored login counts hold no address or username, and expire by themselves', async () => {
  await attempts.deleteMany({}) // the sign-ups of earlier tests are counted here too
  const username = unique()
  await login(username, 'wrong-password')
  const stored = JSON.stringify(await attempts.find({}).toArray())
  assert.ok(!stored.includes(username))
  assert.ok(!stored.includes('127.0.0.1'))

  const ttl = (await attempts.indexes()).find((index) => index.key.resetAt === 1)
  assert.equal(ttl.expireAfterSeconds, 0)
  const latest = await attempts.find({}).sort({ resetAt: -1 }).limit(1).next()
  const minutesLeft = (latest.resetAt - Date.now()) / 60_000
  assert.ok(minutesLeft > 14 && minutesLeft <= 15, String(minutesLeft))
})

test('once the 15 minutes are over, the count starts again', async () => {
  const username = unique()
  await register(username)
  for (let i = 0; i < 6; i++) await login(username, 'wrong-password')
  assert.equal((await login(username)).status, 429)

  // MongoDB deletes old counts about once a minute, so an expired one may still be there.
  await attempts.updateMany({}, { $set: { resetAt: new Date(Date.now() - 1000) } })
  assert.equal((await login(username, 'wrong-password')).status, 401)
  assert.equal((await login(username)).status, 200)
})
