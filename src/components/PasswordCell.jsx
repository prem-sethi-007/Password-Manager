import { useState } from 'react'
import EditableCell from './EditableCell'

// Always the same number of dots, so the real length is not given away.
const MASK = '••••••••'

// The password column: hidden until "Show" is pressed.
const PasswordCell = ({ value, ...cellProps }) => {
  const [visible, setVisible] = useState(false)

  return (
    <EditableCell
      field="password"
      value={value}
      inputType={visible ? 'text' : 'password'}
      {...cellProps}
    >
      {value === null ? (
        <em>Cannot decrypt</em>
      ) : (
        <span className="inline-flex items-center gap-2">
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-pressed={visible}
            aria-label={visible ? 'Hide password' : 'Show password'}
            className="w-14 shrink-0 cursor-pointer rounded-full border border-indigo-300 bg-white py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            {visible ? 'Hide' : 'Show'}
          </button>
          <span className="break-all">{visible ? value : MASK}</span>
        </span>
      )}
    </EditableCell>
  )
}

export default PasswordCell
