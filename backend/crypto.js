// AES-256-GCM encryption for stored passwords.
// Stored format: v1:<iv>:<auth tag>:<ciphertext>, each part base64.
const crypto = require('node:crypto')

const ALGORITHM = 'aes-256-gcm'
const IV_BYTES = 12
const TAG_BYTES = 16

function parseKey(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/i.test(value)) {
    throw new Error('ENCRYPTION_KEY must be 64 hex characters (32 bytes). See .env.example.')
  }
  return Buffer.from(value, 'hex')
}

function encrypt(plainText, key) {
  const iv = crypto.randomBytes(IV_BYTES)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES })
  const data = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  return ['v1', iv, cipher.getAuthTag(), data]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64')))
    .join(':')
}

// Throws if the value is malformed, was changed, or was encrypted with another key.
function decrypt(stored, key) {
  const [version, iv, tag, data] = String(stored).split(':')
  if (version !== 'v1' || data === undefined) throw new Error('Unknown password format')
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64'), {
    authTagLength: TAG_BYTES,
  })
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
}

module.exports = { parseKey, encrypt, decrypt }
