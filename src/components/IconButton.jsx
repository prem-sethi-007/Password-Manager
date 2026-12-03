// An icon button with a small label that appears above it on hover or keyboard focus.
const IconButton = ({ label, className = 'hover:bg-indigo-100', children, ...props }) => (
  <span className="relative inline-flex shrink-0">
    <button
      type="button"
      aria-label={label}
      className={`peer cursor-pointer p-1 rounded disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
      {...props}
    >
      {children}
    </button>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 z-10 whitespace-nowrap rounded-md border border-slate-500 bg-slate-700 px-2 py-1 text-xs font-medium text-white shadow-lg opacity-0 transition-opacity peer-hover:opacity-100 peer-focus-visible:opacity-100"
    >
      {label}
    </span>
  </span>
)

export default IconButton
