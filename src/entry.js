// Small helpers for saved entries. No React here, so they can be tested with plain Node.

// The link for a saved website, or null when it is not a web address.
// "example.com" becomes "https://example.com/" so it opens the real site, not a page of this app.
export function siteHref(site) {
  const text = site.trim()
  // Checked by hand because browsers differ: Chrome accepts "my bank" as a host name, Node does not.
  if (/\s/.test(text)) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`
  try {
    const url = new URL(withScheme)
    const isWeb = url.protocol === 'http:' || url.protocol === 'https:'
    // A real site has a dot in its name (example.com); a single word would only open an error page.
    const isDomain = url.hostname.includes('.') || url.hostname === 'localhost'
    return isWeb && isDomain ? url.href : null
  } catch {
    return null
  }
}

const MIN_LENGTH = 4

// Same rules as the server, so mistakes show up before anything is sent.
// Returns a message, or null when the entry is fine.
export function checkEntry({ site, username, password }) {
  if (site.trim().length < MIN_LENGTH) return `Website must be at least ${MIN_LENGTH} characters`
  if (username.trim().length < MIN_LENGTH) return `Username must be at least ${MIN_LENGTH} characters`
  // Spaces can be part of a password, but a password of only spaces is refused.
  if (password.trim().length === 0 || password.length < MIN_LENGTH) {
    return `Password must be at least ${MIN_LENGTH} characters`
  }
  return null
}
