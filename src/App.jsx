import { useState, useEffect } from 'react'
import { toast } from 'react-toastify'
import './App.css'
import * as api from './api'
import AuthForm from './components/AuthForm'
import Navbar from './components/Navbar'
import Manager from './components/Manager'
import Footer from './components/Footer'

function App() {
  // undefined: still checking, null: logged out, object: logged in
  const [user, setUser] = useState(undefined)
  const [startError, setStartError] = useState('')

  useEffect(() => {
    api.setSessionEndHandler(() => {
      setStartError('Your session ended. Please log in again.')
      setUser(null)
    })
    api.getCurrentUser()
      .then(setUser)
      .catch((error) => {
        setStartError(error.message)
        setUser(null)
      })
  }, [])

  const login = (loggedIn) => {
    setStartError('')
    setUser(loggedIn)
  }

  const logout = async () => {
    try {
      await api.logout()
      setStartError('')
      setUser(null)
    } catch (error) {
      toast.error(error.message)
    }
  }

  return (
    <>
      <Navbar user={user} onLogout={logout} />
      <p role="note" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
        Demo project: please don't store real passwords here.
      </p>
      <div>
        {user === undefined && <p className="min-h-screen py-12 text-center text-slate-600">Loading…</p>}
        {user === null && <AuthForm onLogin={login} initialError={startError} />}
        {user && <Manager key={user.username} />}
      </div>
      <Footer />
    </>
  )
}

export default App
