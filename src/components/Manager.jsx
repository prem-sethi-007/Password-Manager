import { useState, useRef, useEffect } from 'react'
import { Player } from '@lordicon/react'
import PLUS_ICON from '../assets/plus-circle.json'
import COPY_ICON from '../assets/copy-icon.json'
import BIN_ICON from '../assets/bin-icon.json'
import { ToastContainer, toast, Bounce } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import * as api from '../api'
import { siteHref, checkEntry } from '../entry'
import EditableCell from './EditableCell'
import IconButton from './IconButton'
import PasswordCell from './PasswordCell'

const Manager = () => {
  const playerRef = useRef(null)
  const [showFormPassword, setShowFormPassword] = useState(false)
  // True while an entry is being sent, so repeated clicks do not save it twice.
  // The ref changes at once; the state only redraws the button, which can lag behind fast clicks.
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)

  const [form, setform] = useState({
    site: "",
    username: "",
    password: ""
  })

  const [passwordArray, setpasswordArray] = useState([])
  // 'loading', 'ready' or 'failed', so an unloaded list is never shown as an empty one.
  const [listStatus, setListStatus] = useState('loading')

  // Load saved passwords
  const loadPasswords = () =>
    api.getPasswords()
      .then((saved) => {
        // An entry added while the list was on its way may be missing from it.
        setpasswordArray((current) => [
          ...saved,
          ...current.filter((item) => !saved.some(({ id }) => id === item.id)),
        ])
        setListStatus('ready')
      })
      .catch((error) => {
        toast.error(error.message)
        setListStatus('failed')
      })

  useEffect(() => {
    loadPasswords()
  }, [])

  const retry = () => {
    setListStatus('loading')
    loadPasswords()
  }

  // Copy one value
  const copyValue = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(`${label} copied!`, {
        position: "top-right",
        autoClose: 2000,
        theme: "light",
        transition: Bounce
      })
    } catch {
      toast.error('Could not copy to the clipboard')
    }
  }

  // Edit one field of a saved entry
  const editPassword = async (id, field, value) => {
    try {
      const updated = await api.updatePassword(id, { [field]: value })
      setpasswordArray((current) => current.map(item => item.id === id ? updated : item))
      toast.success('Change saved!', {
        position: "top-right",
        autoClose: 2000,
        theme: "light",
        transition: Bounce
      })
      return true
    } catch (error) {
      toast.error(error.message)
      return false
    }
  }

  // Save password
  const savePassword = async () => {
    if (savingRef.current) return

    const problem = checkEntry(form)
    if (problem) {
      toast.error(problem, {
        position: "top-right",
        autoClose: 2000,
        theme: "light",
        transition: Bounce
      })
      return
    }

    savingRef.current = true
    setSaving(true)
    try {
      const saved = await api.addPassword(form)
      setpasswordArray((current) => [...current, saved])
      setform({
        site: "",
        username: "",
        password: ""
      })
      toast.success('Password saved!', {
        position: "top-right",
        autoClose: 2000,
        theme: "light",
        transition: Bounce
      })
    } catch (error) {
      // The form keeps its values so nothing has to be typed again.
      toast.error(error.message)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  // Pressing Enter in any of the three boxes adds the entry.
  const handleKeyDown = (e) => {
    if (e.key === 'Enter') savePassword()
  }

  // Delete password
  const deletePassword = async (id, site) => {
    const confirmed = confirm(
      `Delete the saved login for ${site}? This cannot be undone.`
    )

    if (!confirmed) {
      return
    }

    try {
      await api.deletePassword(id)
      setpasswordArray((current) => current.filter(item => item.id !== id))
      toast.success('Password deleted!', {
        position: "top-right",
        autoClose: 2000,
        theme: "light",
        transition: Bounce
      })
    } catch (error) {
      toast.error(error.message)
    }
  }

  // Handle input changes
  const handleChange = (e) => {
    setform({
      ...form,
      [e.target.name]: e.target.value
    })
  }

  return (
    <>
      <ToastContainer
        position="top-right"
        autoClose={5000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick={false}
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="light"
        transition={Bounce}
      />

      <div className="relative min-h-screen">
        
        {/* Background */}
        <div className="absolute inset-0 -z-10 bg-white [background:radial-gradient(125%_125%_at_50%_10%,#fff_40%,#63e_100%)]"></div>

        {/* Main container */}
        <div className="mycontainer w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">

          {/* Heading */}
          <h1 className="text-slate-800 text-2xl text-center font-bold">
            <span className="text-indigo-600">&lt;</span>
            PassOP
            <span className="text-indigo-600">/&gt;</span>
          </h1>

          <p className="text-slate-600 text-lg text-center">
            Your own password manager
          </p>

          {/* Form */}
          <div className="flex flex-col p-4 gap-8">

            {/* Website */}
            <input
              value={form.site}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              aria-label="Website"
              placeholder="Enter website URL"
              className="bg-white border border-slate-300 rounded-full w-full text-slate-900 p-2 px-3 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              type="text"
              name="site"
            />

            {/* Username + Password */}
            <div className="flex flex-col md:flex-row gap-4 md:gap-8 w-full">

              {/* Username */}
              <input
                value={form.username}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                aria-label="Username"
                placeholder="Enter Username"
                className="bg-white border border-slate-300 rounded-full w-full text-slate-900 p-2 px-3 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                type="text"
                name="username"
              />

              {/* Password */}
              <div className="relative w-full">

                <input
                  value={form.password}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                  aria-label="Password"
                  autoComplete="off"
                  placeholder="Enter Password"
                  className="bg-white border border-slate-300 rounded-full w-full text-slate-900 p-2 px-3 pr-12 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  type={showFormPassword ? "text" : "password"}
                  name="password"
                />

                <button
                  type="button"
                  onClick={() => setShowFormPassword(!showFormPassword)}
                  aria-label={showFormPassword ? "Hide password" : "Show password"}
                  aria-pressed={showFormPassword}
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-1 hover:bg-indigo-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <img
                    width={25}
                    src={showFormPassword ? "/icons/eyecross.png" : "/icons/eye.png"}
                    alt=""
                  />
                </button>

              </div>
            </div>

            {/* Add Password button */}
            <button
              onClick={savePassword}
              disabled={saving}
              className="flex justify-center gap-1 items-center
                disabled:cursor-wait disabled:opacity-60
                text-white
                bg-indigo-600
                hover:bg-indigo-700
                border border-indigo-400
                w-full sm:w-45
                self-center
                rounded-full p-2
                cursor-pointer
                shadow-md
                transition-colors"
              onMouseEnter={() =>
                playerRef.current?.playFromBeginning()
              }
            >
              <Player
                ref={playerRef}
                icon={PLUS_ICON}
                size={25}
                colorize="white"
                state="hover-pinch"
              />

              {saving ? "Saving…" : "Add Password"}
            </button>

          </div>

          {/* Passwords */}
          <div className="passwords">

            <h2 className="font-bold text-2xl sm:text-3xl py-4">
              Your Passwords
            </h2>

            {listStatus === 'loading' && (
              <div className="text-slate-700">
                Loading your passwords…
              </div>
            )}

            {listStatus === 'failed' && (
              <div className="flex flex-wrap items-center gap-3 pb-4 text-slate-700">
                Your passwords could not be loaded.
                <button
                  type="button"
                  onClick={retry}
                  className="cursor-pointer rounded-full border border-indigo-300 bg-white px-4 py-1 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  Try again
                </button>
              </div>
            )}

            {listStatus === 'ready' && passwordArray.length === 0 && (
              <div className="text-slate-700">
                No passwords to show
              </div>
            )}

            {passwordArray.length !== 0 && (
              <div className="overflow-x-auto">

                <table className="table-auto w-full min-w-3xl rounded-md overflow-hidden">

                  <thead className="bg-slate-800 text-white">
                    <tr>
                      <th className="py-2 px-3 w-1/3">Website</th>
                      <th className="py-2 px-3 w-1/3">Username</th>
                      <th className="py-2 px-3 w-1/3">Password</th>
                    </tr>
                  </thead>

                  <tbody className="bg-slate-400">

                    {passwordArray.map((item) => (
                      <tr key={item.id}>

                        {/* Website */}
                        <EditableCell
                          field="website"
                          value={item.site}
                          onSave={(value) => editPassword(item.id, 'site', value)}
                          after={
                            <IconButton
                              label="Delete entry"
                              className="hover:bg-red-100"
                              onClick={() => deletePassword(item.id, item.site)}
                            >
                              <Player icon={BIN_ICON} size={22} colorize="#ef4444" />
                            </IconButton>
                          }
                        >
                          {siteHref(item.site) ? (
                            <a
                              href={siteHref(item.site)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-700 hover:underline"
                            >
                              {item.site}
                            </a>
                          ) : (
                            item.site
                          )}
                        </EditableCell>

                        {/* Username */}
                        <EditableCell
                          field="username"
                          value={item.username}
                          onSave={(value) => editPassword(item.id, 'username', value)}
                          before={
                            <IconButton
                              label="Copy username"
                              onClick={() => copyValue('Username', item.username)}
                            >
                              <Player icon={COPY_ICON} size={22} colorize="#4f46e5" />
                            </IconButton>
                          }
                        >
                          {item.username}
                        </EditableCell>

                        {/* Password */}
                        <PasswordCell
                          value={item.password}
                          onSave={(value) => editPassword(item.id, 'password', value)}
                          before={
                            <IconButton
                              label="Copy password"
                              disabled={item.password === null}
                              onClick={() => copyValue('Password', item.password)}
                            >
                              <Player icon={COPY_ICON} size={22} colorize="#4f46e5" />
                            </IconButton>
                          }
                        />

                      </tr>
                    ))}

                  </tbody>

                </table>

              </div>
            )}

          </div>

        </div>

      </div>
    </>
  )
}

export default Manager