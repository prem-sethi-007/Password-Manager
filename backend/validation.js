const FIELDS = ['site', 'username', 'password']
// Usernames can be as short as the other site allows.
const MIN_LENGTH = { site: 4, username: 1, password: 4 }
const MAX_LENGTH = { site: 2000, username: 200, password: 200 }

// Returns { text } with the value to store, or { error }.
function validateField(field, raw) {
  if (typeof raw !== 'string') return { error: `${field} is required` }

  // Spaces can be part of a password, so only the other fields are trimmed.
  const text = field === 'password' ? raw : raw.trim()

  if (text.trim().length === 0 && MIN_LENGTH[field] === 1) return { error: `${field} is required` }
  if (text.trim().length === 0 || text.length < MIN_LENGTH[field]) {
    return { error: `${field} must be at least ${MIN_LENGTH[field]} characters` }
  }
  if (text.length > MAX_LENGTH[field]) {
    return { error: `${field} must be at most ${MAX_LENGTH[field]} characters` }
  }
  // The site is shown as a link, so refuse addresses that can run code.
  if (field === 'site' && /^(javascript|data|vbscript):/i.test(text)) {
    return { error: 'site must be a web address' }
  }

  return { text }
}

function validateFields(body, fields) {
  const value = {}
  for (const field of fields) {
    const { text, error } = validateField(field, body?.[field])
    if (error) return { error }
    value[field] = text
  }
  return { value }
}

// A new entry needs all three fields. Returns { value } or { error }.
const validateEntry = (body) => validateFields(body, FIELDS)

// An edit may change any of the three, but at least one.
function validateChanges(body) {
  const fields = FIELDS.filter((field) => body?.[field] !== undefined)
  if (fields.length === 0) return { error: 'Nothing to change' }
  return validateFields(body, fields)
}

module.exports = { validateEntry, validateChanges }
