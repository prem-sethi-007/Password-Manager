// How the app talks to the backend: same-address paths, the cookie, and error messages.
import { test, expect, vi, beforeEach } from 'vitest'
import * as api from './api'

const reply = (status, body) =>
  Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }))

let fetchMock
beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  api.setSessionEndHandler(() => {})
})

test('calls the API on the same address, sending the login cookie', async () => {
  fetchMock.mockReturnValue(reply(200, []))
  await api.getPasswords()
  const [url, options] = fetchMock.mock.calls[0]
  expect(url).toBe('/api/passwords')
  expect(options.credentials).toBe('same-origin')
})

test('uses the right address and method for each action', async () => {
  fetchMock.mockImplementation(() => reply(200, {}))
  await api.addPassword({ site: 'example.com' })
  await api.updatePassword('abc', { username: 'new_name' })
  await api.deletePassword('abc')
  await api.login({ username: 'demo_tester' })
  expect(fetchMock.mock.calls.map(([url, { method }]) => `${method} ${url}`)).toEqual([
    'POST /api/passwords',
    'PATCH /api/passwords/abc',
    'DELETE /api/passwords/abc',
    'POST /api/auth/login',
  ])
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ username: 'new_name' })
})

test('shows the message the server sends', async () => {
  fetchMock.mockReturnValue(reply(400, { message: 'Website is too short' }))
  await expect(api.addPassword({})).rejects.toThrow('Website is too short')
})

test('a sleeping or broken server gives a clear message', async () => {
  fetchMock.mockReturnValue(Promise.resolve(new Response('<html>Bad gateway</html>', { status: 502 })))
  await expect(api.getPasswords()).rejects.toThrow('The server is not responding')

  fetchMock.mockReturnValue(Promise.reject(new TypeError('Failed to fetch')))
  await expect(api.getPasswords()).rejects.toThrow('Cannot reach the server')
})

test('an ended session is reported, except while logging in', async () => {
  const onEnd = vi.fn()
  api.setSessionEndHandler(onEnd)
  fetchMock.mockImplementation(() => reply(401, { message: 'Please log in' }))

  await expect(api.login({})).rejects.toThrow()
  expect(onEnd).not.toHaveBeenCalled()

  await expect(api.getPasswords()).rejects.toThrow('Please log in')
  expect(onEnd).toHaveBeenCalledOnce()
})

test('nobody logged in is not an error', async () => {
  fetchMock.mockReturnValue(reply(401, { message: 'Please log in' }))
  expect(await api.getCurrentUser()).toBeNull()
})
