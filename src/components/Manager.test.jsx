import { describe, test, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, act, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as api from '../api'
import Manager from './Manager'

// The server is replaced by these fake functions, so no backend is needed.
vi.mock('../api')

const entries = [
  { id: 'a1', site: 'example.com', username: 'demo-user', password: 'demo-secret-value' },
  { id: 'b2', site: 'my bank account', username: 'second-user', password: 'another-secret' },
]

const newEntry = { site: 'https://new.example', username: 'new-user', password: 'new-secret-value' }

beforeEach(() => {
  vi.resetAllMocks()
  api.getPasswords.mockResolvedValue(entries.map((entry) => ({ ...entry })))
})

async function renderManager() {
  const user = userEvent.setup()
  render(<Manager />)
  await screen.findByRole('table')
  return user
}

const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
const row = (index) => within(rows()[index])
const addButton = () => screen.getByRole('button', { name: /Add Password|Saving/ })

async function fillForm(user, { site, username, password }) {
  await user.type(screen.getByRole('textbox', { name: 'Website' }), site)
  await user.type(screen.getByRole('textbox', { name: 'Username' }), username)
  await user.type(screen.getByLabelText('Password'), password)
}

describe('list', () => {
  test('shows saved entries with passwords hidden', async () => {
    await renderManager()
    expect(rows()).toHaveLength(2)
    expect(row(0).getByText('demo-user')).toBeInTheDocument()
    expect(row(0).getByText('••••••••')).toBeInTheDocument()
    expect(screen.queryByText('demo-secret-value')).not.toBeInTheDocument()
  })

  test('says so when there are no entries', async () => {
    api.getPasswords.mockResolvedValue([])
    render(<Manager />)
    expect(await screen.findByText('No passwords to show')).toBeInTheDocument()
  })

  test('shows the error when the list cannot be loaded', async () => {
    api.getPasswords.mockRejectedValue(new Error('Cannot reach the server. Is the backend running?'))
    render(<Manager />)
    expect(await screen.findByText(/Cannot reach the server/)).toBeInTheDocument()
  })

  test('does not call the list empty while it is still loading', async () => {
    api.getPasswords.mockReturnValue(new Promise(() => {}))
    render(<Manager />)
    expect(screen.getByText('Loading your passwords…')).toBeInTheDocument()
    expect(screen.queryByText('No passwords to show')).not.toBeInTheDocument()
  })

  test('does not call the list empty when it could not be loaded, and can try again', async () => {
    api.getPasswords.mockRejectedValueOnce(new Error('The server is not responding.'))
    const user = userEvent.setup()
    render(<Manager />)
    expect(await screen.findByText('Your passwords could not be loaded.')).toBeInTheDocument()
    expect(screen.queryByText('No passwords to show')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('demo-user')).toBeInTheDocument()
    expect(screen.queryByText('Your passwords could not be loaded.')).not.toBeInTheDocument()
  })

  test('an entry added before the list arrives is kept', async () => {
    let arrive
    api.getPasswords.mockReturnValue(new Promise((resolve) => { arrive = resolve }))
    api.addPassword.mockImplementation(async (entry) => ({ id: 'c3', ...entry }))
    const user = userEvent.setup()
    render(<Manager />)
    await fillForm(user, newEntry)
    await user.click(addButton())
    await screen.findByText('new-user')

    await act(async () => arrive(entries))
    expect(rows()).toHaveLength(3)
    expect(row(2).getByText('new-user')).toBeInTheDocument()
  })

  test('a website links to the real site, and other text is not a link', async () => {
    await renderManager()
    expect(row(0).getByRole('link', { name: 'example.com' })).toHaveAttribute('href', 'https://example.com/')
    expect(row(0).getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer')
    expect(row(1).queryByRole('link')).not.toBeInTheDocument()
    expect(row(1).getByText('my bank account')).toBeInTheDocument()
  })
})

describe('adding', () => {
  test('saves the entry, shows it and clears the form', async () => {
    api.addPassword.mockImplementation(async (entry) => ({ id: 'c3', ...entry }))
    const user = await renderManager()

    await fillForm(user, newEntry)
    await user.click(addButton())

    expect(api.addPassword).toHaveBeenCalledWith(newEntry)
    expect(await screen.findByText('Password saved!')).toBeInTheDocument()
    expect(rows()).toHaveLength(3)
    expect(row(2).getByText('new-user')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Website' })).toHaveValue('')
    expect(screen.getByLabelText('Password')).toHaveValue('')
  })

  test('pressing Enter adds the entry', async () => {
    api.addPassword.mockImplementation(async (entry) => ({ id: 'c3', ...entry }))
    const user = await renderManager()

    await fillForm(user, { ...newEntry, password: `${newEntry.password}{Enter}` })

    expect(api.addPassword).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(rows()).toHaveLength(3))
  })

  test('a short field is reported by name and nothing is sent', async () => {
    const user = await renderManager()
    await fillForm(user, { ...newEntry, password: 'abc' })
    await user.click(addButton())

    expect(await screen.findByText('Password must be at least 4 characters')).toBeInTheDocument()
    expect(api.addPassword).not.toHaveBeenCalled()
  })

  test('clicking twice while saving saves only once', async () => {
    let finish
    api.addPassword.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    const user = await renderManager()
    await fillForm(user, newEntry)

    // All three clicks land before React redraws, as fast clicks can in a real browser,
    // so the disabled button alone cannot stop the extra ones.
    const button = addButton()
    act(() => {
      button.click()
      button.click()
      button.click()
    })

    expect(api.addPassword).toHaveBeenCalledTimes(1)
    expect(addButton()).toBeDisabled()
    expect(addButton()).toHaveTextContent('Saving…')

    finish({ id: 'c3', ...newEntry })
    await waitFor(() => expect(addButton()).toBeEnabled())
    expect(rows()).toHaveLength(3)
  })

  test('a failed save keeps what was typed', async () => {
    api.addPassword.mockRejectedValue(new Error('Cannot reach the server. Is the backend running?'))
    const user = await renderManager()
    await fillForm(user, newEntry)
    await user.click(addButton())

    expect(await screen.findByText(/Cannot reach the server/)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Website' })).toHaveValue(newEntry.site)
    expect(screen.getByLabelText('Password')).toHaveValue(newEntry.password)
    expect(rows()).toHaveLength(2)
  })

  test('the eye button shows and hides the typed password', async () => {
    const user = await renderManager()
    const input = screen.getByLabelText('Password')
    const form = input.parentElement

    expect(input).toHaveAttribute('type', 'password')
    await user.click(within(form).getByRole('button', { name: 'Show password' }))
    expect(input).toHaveAttribute('type', 'text')
    await user.click(within(form).getByRole('button', { name: 'Hide password' }))
    expect(input).toHaveAttribute('type', 'password')
  })
})

describe('show, hide and copy', () => {
  test('Show reveals only that row, and Hide covers it again', async () => {
    const user = await renderManager()

    await user.click(row(0).getByRole('button', { name: 'Show password' }))
    expect(row(0).getByText('demo-secret-value')).toBeInTheDocument()
    expect(row(1).getByText('••••••••')).toBeInTheDocument()

    await user.click(row(0).getByRole('button', { name: 'Hide password' }))
    expect(screen.queryByText('demo-secret-value')).not.toBeInTheDocument()
  })

  test('copy puts only that value on the clipboard, even while hidden', async () => {
    const user = await renderManager()

    await user.click(row(0).getByRole('button', { name: 'Copy password' }))
    expect(await navigator.clipboard.readText()).toBe('demo-secret-value')
    expect(await screen.findByText('Password copied!')).toBeInTheDocument()

    await user.click(row(0).getByRole('button', { name: 'Copy username' }))
    expect(await navigator.clipboard.readText()).toBe('demo-user')
  })

  test('every icon has a label for hovering and screen readers', async () => {
    await renderManager()
    for (const name of ['Edit website', 'Delete entry', 'Copy username', 'Edit username', 'Copy password', 'Edit password']) {
      expect(row(0).getByRole('button', { name })).toBeInTheDocument()
    }
  })
})

describe('editing', () => {
  test('Enter saves the new value', async () => {
    api.updatePassword.mockImplementation(async (id, changes) => ({ ...entries[0], ...changes }))
    const user = await renderManager()

    await user.click(row(0).getByRole('button', { name: 'Edit username' }))
    const input = row(0).getByRole('textbox', { name: 'New username' })
    await user.clear(input)
    await user.type(input, 'renamed-user{Enter}')

    expect(api.updatePassword).toHaveBeenCalledWith('a1', { username: 'renamed-user' })
    expect(await row(0).findByText('renamed-user')).toBeInTheDocument()
    expect(row(0).queryByRole('textbox')).not.toBeInTheDocument()
  })

  test('Escape cancels without saving', async () => {
    const user = await renderManager()
    await user.click(row(0).getByRole('button', { name: 'Edit username' }))
    await user.type(row(0).getByRole('textbox', { name: 'New username' }), '-changed{Escape}')

    expect(api.updatePassword).not.toHaveBeenCalled()
    expect(row(0).getByText('demo-user')).toBeInTheDocument()
  })

  test('a rejected edit keeps the box open with the text', async () => {
    api.updatePassword.mockRejectedValue(new Error('username must be at least 4 characters'))
    const user = await renderManager()
    await user.click(row(0).getByRole('button', { name: 'Edit username' }))
    const input = row(0).getByRole('textbox', { name: 'New username' })
    await user.clear(input)
    await user.type(input, 'abc{Enter}')

    expect(await screen.findByText('username must be at least 4 characters')).toBeInTheDocument()
    expect(row(0).getByRole('textbox', { name: 'New username' })).toHaveValue('abc')
  })

  test('editing a hidden password keeps the typing hidden', async () => {
    const user = await renderManager()
    await user.click(row(0).getByRole('button', { name: 'Edit password' }))
    expect(row(0).getByLabelText('New password')).toHaveAttribute('type', 'password')
  })
})

describe('deleting', () => {
  test('cancelling the question keeps the entry', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const user = await renderManager()
    await user.click(row(0).getByRole('button', { name: 'Delete entry' }))

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('example.com'))
    expect(api.deletePassword).not.toHaveBeenCalled()
    expect(rows()).toHaveLength(2)
  })

  test('confirming removes the entry', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    api.deletePassword.mockResolvedValue(null)
    const user = await renderManager()
    await user.click(row(0).getByRole('button', { name: 'Delete entry' }))

    expect(api.deletePassword).toHaveBeenCalledWith('a1')
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(screen.queryByText('demo-user')).not.toBeInTheDocument()
  })

  test('a failed delete keeps the entry and says why', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    api.deletePassword.mockRejectedValue(new Error('Password not found'))
    const user = await renderManager()
    await user.click(row(0).getByRole('button', { name: 'Delete entry' }))

    expect(await screen.findByText('Password not found')).toBeInTheDocument()
    expect(rows()).toHaveLength(2)
  })
})
