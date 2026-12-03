import { test, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as api from '../api'
import AuthForm from './AuthForm'

vi.mock('../api')

beforeEach(() => vi.resetAllMocks())

function renderForm(props = {}) {
  const onLogin = vi.fn()
  render(<AuthForm onLogin={onLogin} {...props} />)
  return { user: userEvent.setup(), onLogin }
}

test('logging in sends the details and passes the user on', async () => {
  api.login.mockResolvedValue({ username: 'demo_tester' })
  const { user, onLogin } = renderForm()

  await user.type(screen.getByLabelText('Username'), 'demo_tester')
  await user.type(screen.getByLabelText('Password'), 'test-pass-alpha')
  await user.click(screen.getByRole('button', { name: 'Log in' }))

  expect(api.login).toHaveBeenCalledWith({ username: 'demo_tester', password: 'test-pass-alpha' })
  expect(onLogin).toHaveBeenCalledWith({ username: 'demo_tester' })
})

test('a wrong password shows the message and allows another try', async () => {
  api.login.mockRejectedValue(new Error('Wrong username or password'))
  const { user, onLogin } = renderForm()

  await user.type(screen.getByLabelText('Username'), 'demo_tester')
  await user.type(screen.getByLabelText('Password'), 'not-the-password{Enter}')

  expect(await screen.findByRole('alert')).toHaveTextContent('Wrong username or password')
  expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled()
  expect(onLogin).not.toHaveBeenCalled()
})

test('signing up checks that both passwords match before sending', async () => {
  const { user } = renderForm()
  await user.click(screen.getByRole('button', { name: /Create an account/ }))

  await user.type(screen.getByLabelText('Username'), 'demo_tester')
  await user.type(screen.getByLabelText('Password'), 'test-pass-alpha')
  await user.type(screen.getByLabelText('Confirm password'), 'something-else')
  await user.click(screen.getByRole('button', { name: 'Sign up' }))

  expect(screen.getByRole('alert')).toHaveTextContent('The two passwords do not match')
  expect(api.register).not.toHaveBeenCalled()
})

test('signing up creates the account', async () => {
  api.register.mockResolvedValue({ username: 'demo_tester' })
  const { user, onLogin } = renderForm()
  await user.click(screen.getByRole('button', { name: /Create an account/ }))

  await user.type(screen.getByLabelText('Username'), 'demo_tester')
  await user.type(screen.getByLabelText('Password'), 'test-pass-alpha')
  await user.type(screen.getByLabelText('Confirm password'), 'test-pass-alpha')
  await user.click(screen.getByRole('button', { name: 'Sign up' }))

  expect(api.register).toHaveBeenCalledWith({ username: 'demo_tester', password: 'test-pass-alpha' })
  expect(onLogin).toHaveBeenCalledWith({ username: 'demo_tester' })
})

test('switching between log in and sign up clears the password', async () => {
  const { user } = renderForm()
  await user.type(screen.getByLabelText('Password'), 'typed-secret')
  await user.click(screen.getByRole('button', { name: /Create an account/ }))

  expect(screen.getByRole('heading')).toHaveTextContent('Create your account')
  expect(screen.getByLabelText('Password')).toHaveValue('')
  await user.click(screen.getByRole('button', { name: /Already have an account/ }))
  expect(screen.getByRole('heading')).toHaveTextContent('Log in to PassOP')
})

test('a message passed in from outside is shown', () => {
  renderForm({ initialError: 'Your session ended. Please log in again.' })
  expect(screen.getByRole('alert')).toHaveTextContent('Your session ended')
})
