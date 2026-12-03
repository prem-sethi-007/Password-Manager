import { useState } from 'react'
import IconButton from './IconButton'

const Icon = ({ path }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
)

const PENCIL = 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'
const CHECK = 'M20 6 9 17l-5-5'
const CROSS = 'M18 6 6 18M6 6l12 12'

// A table cell showing one value, which can be edited in place.
// onSave resolves to true when the change was stored.
const EditableCell = ({ field, value, onSave, before, after, inputType = 'text', children }) => {
  const [draft, setDraft] = useState(null) // null means "not editing"
  const [saving, setSaving] = useState(false)

  const cancel = () => setDraft(null)

  const submit = async (event) => {
    event.preventDefault()
    if (draft === value) return cancel()

    setSaving(true)
    const saved = await onSave(draft)
    setSaving(false)
    // On failure the box stays open so the text is not lost.
    if (saved) cancel()
  }

  return (
    <td className="py-2 px-3 border border-white">
      {draft === null ? (
        <div className="flex justify-center items-center gap-2">
          <span className="break-all mr-1">{children}</span>
          {before}
          <IconButton label={`Edit ${field}`} onClick={() => setDraft(value ?? '')}>
            <span className="text-indigo-600"><Icon path={PENCIL} /></span>
          </IconButton>
          {after}
        </div>
      ) : (
        <form onSubmit={submit} className="flex justify-center items-center gap-2">
          <input
            autoFocus
            type={inputType}
            autoComplete="off"
            aria-label={`New ${field}`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && cancel()}
            disabled={saving}
            className="min-w-0 w-full bg-white border border-slate-300 rounded-full text-slate-900 py-1 px-3 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
          <IconButton label="Save" type="submit" disabled={saving} className="hover:bg-green-100">
            <span className="text-green-700"><Icon path={CHECK} /></span>
          </IconButton>
          <IconButton label="Cancel" onClick={cancel} disabled={saving} className="hover:bg-slate-200">
            <span className="text-slate-800"><Icon path={CROSS} /></span>
          </IconButton>
        </form>
      )}
    </td>
  )
}

export default EditableCell
