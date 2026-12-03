import { useState } from 'react'
import * as api from '../api'

const INPUT = 'bg-white border border-slate-300 rounded-full w-full text-slate-900 p-2 px-4 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-400'

// Log in and sign up share one form.
const AuthForm = ({ onLogin, initialError = '' }) => {
  const [signingUp, setSigningUp] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState(initialError)
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    if (signingUp && password !== confirmation) return setError('The two passwords do not match')

    setError('')
    setBusy(true)
    try {
      const send = signingUp ? api.register : api.login
      onLogin(await send({ username, password }))
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }

  const switchMode = () => {
    setSigningUp(!signingUp)
    setPassword('')
    setConfirmation('')
    setError('')
  }

  return (
    <div className="relative min-h-screen">
      <div className="absolute inset-0 -z-10 bg-white [background:radial-gradient(125%_125%_at_50%_10%,#fff_40%,#63e_100%)]"></div>

      <form onSubmit={submit} className="mx-auto flex max-w-sm flex-col gap-4 px-4 py-12">
        <h1 className="text-slate-800 text-2xl text-center font-bold">
          {signingUp ? 'Create your account' : 'Log in to PassOP'}
        </h1>

        <input
          aria-label="Username"
          placeholder="Username"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className={INPUT}
          required
        />
        <input
          aria-label="Password"
          placeholder="Password"
          type="password"
          autoComplete={signingUp ? 'new-password' : 'current-password'}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={INPUT}
          required
        />
        {signingUp && (
          <>
            <input
              aria-label="Confirm password"
              placeholder="Confirm password"
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              className={INPUT}
              required
            />
            <p className="text-sm text-slate-600">
              Username: 3 to 30 characters. Password: at least 8. A forgotten password cannot be reset.
            </p>
          </>
        )}

        {error && <p role="alert" className="text-sm font-medium text-red-700 text-center">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="text-white bg-indigo-600 hover:bg-indigo-700 rounded-full p-2 font-medium shadow-md cursor-pointer disabled:cursor-wait disabled:opacity-60"
        >
          {busy ? 'Please wait…' : signingUp ? 'Sign up' : 'Log in'}
        </button>

        <button type="button" onClick={switchMode} className="text-sm text-indigo-700 hover:underline cursor-pointer">
          {signingUp ? 'Already have an account? Log in' : 'New here? Create an account'}
        </button>
      </form>
    </div>
  )
}

export default AuthForm
