import { test } from 'vitest'
import assert from 'node:assert/strict'
import { siteHref, checkEntry } from './entry.js'

test('a site without http:// or https:// still links to the real website', () => {
  assert.equal(siteHref('example.com'), 'https://example.com/')
  assert.equal(siteHref('  example.com/login  '), 'https://example.com/login')
  assert.equal(siteHref('example.com:8080'), 'https://example.com:8080/')
})

test('http and https addresses are kept as typed', () => {
  assert.equal(siteHref('http://example.com/a?b=1'), 'http://example.com/a?b=1')
  assert.equal(siteHref('HTTPS://Example.com'), 'https://example.com/')
  assert.equal(siteHref('http://localhost:8080'), 'http://localhost:8080/')
})

test('anything that is not a web address gets no link', () => {
  for (const site of [
    'javascript:alert(1)', 'ftp://files.example', 'file:///C:/secret', 'my bank account',
    'https://my bank.com', 'gdrlkijdldjd', 'https://intranet', '',
  ]) {
    assert.equal(siteHref(site), null, site)
  }
})

const valid = { site: 'https://example.com', username: 'demo-user', password: 'demo-secret' }

test('a complete entry passes', () => {
  assert.equal(checkEntry(valid), null)
  assert.equal(checkEntry({ ...valid, password: '  a b  ' }), null)
})

test('a short username is fine, as many sites allow them', () => {
  assert.equal(checkEntry({ ...valid, username: 'raj' }), null)
})

test('each short or blank field gets its own message', () => {
  assert.match(checkEntry({ ...valid, site: '  ab ' }), /Website/)
  assert.match(checkEntry({ ...valid, username: '   ' }), /Username/)
  assert.match(checkEntry({ ...valid, password: '      ' }), /Password/)
  assert.match(checkEntry({ ...valid, password: 'abc' }), /Password/)
})
