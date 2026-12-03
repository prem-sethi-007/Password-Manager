// Runs before every test file.
import '@testing-library/jest-dom/vitest'
import { afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

// The animated Lordicon icons draw on a canvas, which jsdom does not have.
// Tests only need the buttons around them, so the icon is replaced by an empty element.
vi.mock('@lordicon/react', () => ({
  Player: () => null,
}))

afterEach(() => {
  cleanup()
})
