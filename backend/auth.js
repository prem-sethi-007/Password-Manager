// Accounts and sessions.
// Account passwords are hashed with scrypt (one way). A session is a random token kept in an
// httpOnly cookie; the database holds only its SHA-256 hash.
const crypto = require('node:crypto')
const { promisify } = require('node:util')
const express = require('express')

const scrypt = promisify(crypto.scrypt)

const COOKIE = 'passop_session'
const SESSION_MS = 24 * 60 * 60 * 1000
const LOGIN_LIMIT = { max: 5, windowMs: 15 * 60 * 1000 }
const SIGN_UP_WINDOW_MS = 60 * 60 * 1000
const USERNAME = /^[a-z0-9_.-]{3,30}$/
const PASSWORD_LENGTH = { min: 8, max: 128 }

// Cost settings, saved inside each hash so they can be raised later.
const SCRYPT = { N: 32768, r: 8, p: 3 }
const KEY_BYTES = 64
const derive = (password, salt, { N, r, p }) =>
  scrypt(password, salt, KEY_BYTES, { N, r, p, maxmem: 64 * 1024 * 1024 })

async function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const hash = await derive(password, salt, SCRYPT)
  const { N, r, p } = SCRYPT
  return ['scrypt', N, r, p, salt.toString('base64'), hash.toString('base64')].join(':')
}

async function verifyPassword(password, stored) {
  const [, N, r, p, salt, hash] = stored.split(':')
  const actual = await derive(password, Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +p })
  return crypto.timingSafeEqual(actual, Buffer.from(hash, 'base64'))
}

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex')

function readToken(req) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [name, value] = part.trim().split('=')
    if (name === COOKIE) return value
  }
}

async function ensureIndexes({ users, sessions, attempts }) {
  await Promise.all([
    users.createIndex({ username: 1 }, { unique: true }),
    // MongoDB removes sessions and old login counts by itself once they expire.
    sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    attempts.createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 }),
  ])
}

// Counts attempts under a name: logins per address and username, sign-ups per address. The counts live in MongoDB, not in memory,
// so every copy of the server shares them: on Vercel each request may reach a different copy,
// and copies start and stop all the time. Only a hash of the name is stored.
function createLimiter(attempts, { max, windowMs }) {
  return {
    // Counts the attempt before the password is checked, so parallel guesses are all counted.
    // Resolves to the seconds to wait, or 0 if the attempt may go ahead.
    async take(id) {
      const now = new Date()
      const counting = { $gt: ['$resetAt', now] }
      // One atomic update: add 1 to a count that is still running, or start a new one. Parallel requests therefore never read the same old number.
      const entry = await attempts.findOneAndUpdate(
        { _id: hashToken(id) },
        [{
          $set: {
            count: { $cond: [counting, { $add: ['$count', 1] }, 1] },
            resetAt: { $cond: [counting, '$resetAt', new Date(now.getTime() + windowMs)] },
          },
        }],
        { upsert: true, returnDocument: 'after' },
      )
      return entry.count > max ? Math.ceil((entry.resetAt - now) / 1000) : 0
    },
    clear: (id) => attempts.deleteOne({ _id: hashToken(id) }),
  }
}

function createAuth({ users, sessions, attempts, secureCookie = false, signUpLimit = 20 }) {
  const router = express.Router()
  const limiter = createLimiter(attempts, LOGIN_LIMIT)
  const signUps = createLimiter(attempts, { max: signUpLimit, windowMs: SIGN_UP_WINDOW_MS })
  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: secureCookie, path: '/' }
  // Checked when the username does not exist, so both cases take about as long.
  const dummyHash = hashPassword(crypto.randomBytes(16).toString('hex'))

  // Answers a request that went over a limit.
  const tooMany = (res, what, wait) => {
    res.set('Retry-After', String(wait))
    res.status(429).json({ message: `Too many ${what}. Try again in ${Math.ceil(wait / 60)} minutes.` })
  }

  const credentials = (body) => {
    const { username, password } = body || {}
    if (typeof username !== 'string' || typeof password !== 'string') return null
    return { username: username.trim().toLowerCase(), password }
  }

  async function startSession(res, user) {
    const token = crypto.randomBytes(32).toString('hex')
    await sessions.insertOne({
      _id: hashToken(token),
      userId: user._id,
      expiresAt: new Date(Date.now() + SESSION_MS),
    })
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS })
  }

  async function requireAuth(req, res, next) {
    const token = readToken(req)
    const session = token && (await sessions.findOne({
      _id: hashToken(token),
      expiresAt: { $gt: new Date() },
    }))
    const user = session && (await users.findOne({ _id: session.userId }))
    if (!user) return res.status(401).json({ message: 'Please log in' })
    req.user = user
    next()
  }

  router.post('/register', async (req, res) => {
    const input = credentials(req.body)
    if (!input || !USERNAME.test(input.username)) {
      return res.status(400).json({
        message: 'Username must be 3 to 30 characters: letters, numbers, dot, dash or underscore',
      })
    }
    const { length } = input.password
    if (length < PASSWORD_LENGTH.min || length > PASSWORD_LENGTH.max) {
      return res.status(400).json({
        message: `Password must be ${PASSWORD_LENGTH.min} to ${PASSWORD_LENGTH.max} characters`,
      })
    }

    // Each new account costs a slow password hash and stays in the database, so one address
    // cannot create them without end. Counted only once the input is valid.
    const wait = await signUps.take(`sign-up ${req.ip}`)
    if (wait) return tooMany(res, 'new accounts from this address', wait)

    const user = { username: input.username, passwordHash: await hashPassword(input.password) }
    try {
      await users.insertOne(user) // adds _id to the object
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: 'That username is taken' })
      throw error
    }
    await startSession(res, user)
    res.status(201).json({ username: user.username })
  })

  router.post('/login', async (req, res) => {
    const input = credentials(req.body)
    const wrong = () => res.status(401).json({ message: 'Wrong username or password' })
    if (!input || !USERNAME.test(input.username) || input.password.length > PASSWORD_LENGTH.max) {
      return wrong()
    }

    const attemptId = `${req.ip} ${input.username}`
    const wait = await limiter.take(attemptId)
    if (wait) return tooMany(res, 'attempts', wait)

    const user = await users.findOne({ username: input.username })
    const matches = await verifyPassword(input.password, user ? user.passwordHash : await dummyHash)
    if (!user || !matches) return wrong()

    await limiter.clear(attemptId)
    await startSession(res, user)
    res.json({ username: user.username })
  })

  router.post('/logout', async (req, res) => {
    const token = readToken(req)
    if (token) await sessions.deleteOne({ _id: hashToken(token) })
    res.clearCookie(COOKIE, cookieOptions)
    res.status(204).end()
  })

  router.get('/me', requireAuth, (req, res) => res.json({ username: req.user.username }))

  return { router, requireAuth }
}

module.exports = { createAuth, ensureIndexes, hashPassword, verifyPassword }
