import { test, expect, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as api from './api'
import App from './App'

vi.mock('./api')

beforeEach(() => {
  vi.resetAllMocks()
  api.getPasswords.mockResolvedValue([])
})

test('shows the login form when nobody is logged in', async () => {
  api.getCurrentUser.mockResolvedValue(null)
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Log in to PassOP' })).toBeInTheDocument()
  expect(api.getPasswords).not.toHaveBeenCalled()
})

test('goes straight to the passwords when already logged in', async () => {
  api.getCurrentUser.mockResolvedValue({ username: 'demo_tester' })
  render(<App />)
  expect(await screen.findByText('No passwords to show')).toBeInTheDocument()
  expect(screen.getByTitle('Signed in as demo_tester')).toBeInTheDocument()
})

test('logging in, then out, switches between the two screens', async () => {
  api.getCurrentUser.mockResolvedValue(null)
  api.login.mockResolvedValue({ username: 'demo_tester' })
  api.logout.mockResolvedValue(null)
  const user = userEvent.setup()
  render(<App />)

  await user.type(await screen.findByLabelText('Username'), 'demo_tester')
  await user.type(screen.getByLabelText('Password'), 'test-pass-alpha{Enter}')
  expect(await screen.findByText('No passwords to show')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Log out' }))
  expect(await screen.findByRole('heading', { name: 'Log in to PassOP' })).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('an ended session returns to the login form with a message', async () => {
  api.getCurrentUser.mockResolvedValue({ username: 'demo_tester' })
  render(<App />)
  await screen.findByText('No passwords to show')

  const endSession = api.setSessionEndHandler.mock.calls[0][0]
  act(() => endSession())

  expect(await screen.findByRole('alert')).toHaveTextContent('Your session ended. Please log in again.')
})

test('a server that cannot be reached is reported on the login form', async () => {
  api.getCurrentUser.mockRejectedValue(new Error('Cannot reach the server. Is the backend running?'))
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server')
})

test('always warns that this is a demo, logged in or not', async () => {
  api.getCurrentUser.mockResolvedValue(null)
  render(<App />)
  expect(await screen.findByRole('note')).toHaveTextContent("Demo project: please don't store real passwords here.")
})
