// Runs against a real local MongoDB, in a throwaway database that is dropped afterwards.
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const { MongoClient } = require('mongodb')
const { createApp } = require('../app')
const { parseKey } = require('../crypto')

const MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://localhost:27017'
const DB_NAME = `passop_test_${crypto.randomBytes(4).toString('hex')}`
const ORIGIN = 'http://localhost:5173'

const sample = { site: 'https://example.com', username: 'demo-user', password: 'demo-secret-value' }

let client, collection, server, base, cookie, userId

// fetch() with the test user's session cookie added.
const authed = (url, options = {}) =>
  fetch(url, { ...options, headers: { ...options.headers, Cookie: cookie } })

test.before(async () => {
  client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 3000 })
  await client.connect()
  collection = client.db(DB_NAME).collection('passwords')
  const users = client.db(DB_NAME).collection('users')
  const app = createApp({
    collection,
    users,
    sessions: client.db(DB_NAME).collection('sessions'),
    attempts: client.db(DB_NAME).collection('loginAttempts'),
    key: parseKey(crypto.randomBytes(32).toString('hex')),
    allowedOrigins: [ORIGIN],
  })
  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`

  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'entry_tester', password: 'correct-horse-demo' }),
  })
  cookie = res.headers.get('set-cookie')?.split(';')[0]
  userId = (await users.findOne({ username: 'entry_tester' }))?._id
})

test.after(async () => {
  server?.close()
  await client?.db(DB_NAME).dropDatabase()
  await client?.close()
})

test.beforeEach(() => collection.deleteMany({}))

const post = (body, headers = { 'Content-Type': 'application/json' }) =>
  authed(`${base}/api/passwords`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const list = async () => (await authed(`${base}/api/passwords`)).json()

test('a saved password is listed back with a string id', async () => {
  const res = await post(sample)
  assert.equal(res.status, 201)
  const created = await res.json()
  assert.equal(typeof created.id, 'string')
  assert.deepEqual(await list(), [{ id: created.id, ...sample }])
})

test('the password is not stored in plain text', async () => {
  await post(sample)
  const stored = await collection.findOne({})
  assert.ok(!JSON.stringify(stored).includes(sample.password))
  assert.match(stored.password, /^v1:/)
})

test('the same password encrypts differently each time', async () => {
  await post(sample)
  await post(sample)
  const [a, b] = await collection.find({}).toArray()
  assert.notEqual(a.password, b.password)
})

test('delete removes the record using the id the API returned', async () => {
  const { id } = await (await post(sample)).json()
  const res = await authed(`${base}/api/passwords/${id}`, { method: 'DELETE' })
  assert.equal(res.status, 204)
  assert.deepEqual(await list(), [])
})

test('delete of a malformed or unknown id is a 404', async () => {
  for (const id of ['not-an-id', '000000000000000000000000']) {
    const res = await authed(`${base}/api/passwords/${id}`, { method: 'DELETE' })
    assert.equal(res.status, 404, id)
  }
})

test('invalid input is rejected and nothing is stored', async () => {
  const bad = [
    {},
    { ...sample, site: '' },
    { ...sample, username: '   ' },
    { ...sample, password: '    ' },
    { ...sample, password: { $ne: null } },
    { ...sample, site: 'x'.repeat(2001) },
    { ...sample, site: 'javascript:alert(1)' },
  ]
  for (const body of bad) {
    const res = await post(body)
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80))
    assert.equal(typeof (await res.json()).message, 'string')
  }
  assert.equal(await collection.countDocuments(), 0)
})

test('a short username can be saved', async () => {
  const res = await post({ ...sample, username: 'raj' })
  assert.equal(res.status, 201)
  assert.equal((await list())[0].username, 'raj')
})

test('only the three known fields are stored', async () => {
  await post({ ...sample, _id: 'chosen-by-client', admin: true })
  const stored = await collection.findOne({})
  assert.deepEqual(Object.keys(stored).sort(), ['_id', 'password', 'site', 'userId', 'username'])
  assert.notEqual(String(stored._id), 'chosen-by-client')
})

test('malformed JSON gets a JSON 400', async () => {
  const res = await post('{ nope')
  assert.equal(res.status, 400)
  assert.equal(typeof (await res.json()).message, 'string')
})

test('a record that cannot be decrypted does not hide the others', async () => {
  await post(sample)
  await collection.insertOne({ userId, site: 'https://old.example', username: 'older', password: 'v1:AAAA:AAAA:AAAA' })
  const items = await list()
  assert.equal(items.length, 2)
  assert.equal(items.find((i) => i.username === 'older').password, null)
  assert.equal(items.find((i) => i.username === 'demo-user').password, sample.password)
})

test('the API accepts its own site and refuses other websites', async () => {
  const ok = await authed(`${base}/api/passwords`, { headers: { Origin: ORIGIN } })
  assert.equal(ok.status, 200)
  // The app and API share one address, so no cross-site (CORS) permission is ever granted.
  assert.equal(ok.headers.get('access-control-allow-origin'), null)
  const other = await authed(`${base}/api/passwords`, { headers: { Origin: 'https://other.example' } })
  assert.equal(other.status, 403)
})

test('parseKey refuses a missing or short key', () => {
  for (const value of [undefined, '', 'abc123', 'z'.repeat(64)]) {
    assert.throws(() => parseKey(value), /ENCRYPTION_KEY/)
  }
})

const patch = (id, body) =>
  authed(`${base}/api/passwords/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

const create = async () => (await post(sample)).json()

test('editing one field leaves the other two as they were', async () => {
  const { id } = await create()
  const before = await collection.findOne({})

  const res = await patch(id, { username: '  new-user  ' })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { id, ...sample, username: 'new-user' })
  assert.equal((await collection.findOne({})).password, before.password)
})

test('an edited password is encrypted again', async () => {
  const { id } = await create()
  const before = await collection.findOne({})

  const res = await patch(id, { password: 'changed-secret-value' })
  assert.equal(res.status, 200)
  const after = await collection.findOne({})
  assert.match(after.password, /^v1:/)
  assert.notEqual(after.password, before.password)
  assert.ok(!after.password.includes('changed-secret-value'))
  assert.equal((await list())[0].password, 'changed-secret-value')
})

test('invalid edits are rejected and change nothing', async () => {
  const { id } = await create()
  const before = await collection.findOne({})
  const bad = [
    {},
    { admin: true },
    { site: '' },
    { username: '   ' },
    { password: '    ' },
    { password: null },
    { username: 'valid-name', password: 'x' },
    { site: 'javascript:alert(1)' },
  ]
  for (const body of bad) {
    assert.equal((await patch(id, body)).status, 400, JSON.stringify(body))
  }
  assert.deepEqual(await collection.findOne({}), before)
})

test('an edit cannot add unknown fields or change the id', async () => {
  const { id } = await create()
  await patch(id, { username: 'new-user', _id: 'chosen-by-client', admin: true })
  const stored = await collection.findOne({})
  assert.deepEqual(Object.keys(stored).sort(), ['_id', 'password', 'site', 'userId', 'username'])
  assert.equal(String(stored._id), id)
})

test('editing a malformed or unknown id is a 404', async () => {
  for (const id of ['not-an-id', '000000000000000000000000']) {
    assert.equal((await patch(id, { username: 'new-user' })).status, 404, id)
  }
  assert.equal(await collection.countDocuments(), 0)
})

test('responses are never cached and do not advertise the server', async () => {
  for (const res of [await authed(`${base}/api/passwords`), await post(sample)]) {
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('x-powered-by'), null)
  }
})

test('an oversized body gets a clear 413', async () => {
  const res = await post({ ...sample, site: 'x'.repeat(20_000) })
  assert.equal(res.status, 413)
  assert.match((await res.json()).message, /too large/i)
})

test('entries are listed oldest first', async () => {
  const names = ['first-user', 'second-user', 'third-user']
  for (const username of names) await post({ ...sample, username })
  assert.deepEqual((await list()).map((item) => item.username), names)
})
