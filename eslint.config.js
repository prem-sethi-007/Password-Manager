import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

// Arguments starting with _ are allowed to be unused (Express error handlers need all four).
const unusedVars = ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }]

export default defineConfig([
  globalIgnores(['dist', '**/node_modules']),
  {
    // The React app runs in the browser.
    files: ['src/**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: { 'no-unused-vars': unusedVars },
  },
  {
    // Tests of the frontend helpers run in Node.
    files: ['src/**/*.test.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // The API runs in Node and uses require().
    files: ['backend/**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node, sourceType: 'commonjs' },
    rules: { 'no-unused-vars': unusedVars },
  },
  {
    // The Vercel function runs in Node.
    files: ['api/**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    // Build and lint settings.
    files: ['*.config.js'],
    languageOptions: { globals: globals.node },
  },
])
