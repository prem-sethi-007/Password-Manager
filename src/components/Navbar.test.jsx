import { test, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Navbar from './Navbar'

test('logged out: only the GitHub link is shown', () => {
  render(<Navbar user={null} onLogout={vi.fn()} />)

  expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
  const github = screen.getByRole('link', { name: 'View the source code on GitHub' })
  expect(github).toHaveAttribute('href', 'https://github.com/prem-sethi-007/Password-Manager')
  expect(github).toHaveAttribute('target', '_blank')
  expect(github).toHaveAttribute('rel', 'noopener noreferrer')
})

test('logged in: shows who is signed in and logs out on click', async () => {
  const onLogout = vi.fn()
  render(<Navbar user={{ username: 'demo.tester' }} onLogout={onLogout} />)

  expect(screen.getByTitle('Signed in as demo.tester')).toBeInTheDocument()
  expect(screen.getByText('demo.tester')).toBeInTheDocument()
  expect(screen.getByText('d')).toBeInTheDocument() // the initial in the circle

  await userEvent.setup().click(screen.getByRole('button', { name: 'Log out' }))
  expect(onLogout).toHaveBeenCalledTimes(1)
})
