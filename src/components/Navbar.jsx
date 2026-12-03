// Change this if the code moves to another repository.
const REPO_URL = 'https://github.com/prem-sethi-007/Password-Manager'

// Both buttons share one size and shape so they line up.
const BUTTON = 'inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600'

const Navbar = ({ user, onLogout }) => {
  return (
    <nav className="bg-purple-200 border-b border-purple-300">
      {/* Same width and side padding as the page content below. */}
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">

        <div className="text-2xl font-bold">
          <span className="text-blue-800">&lt;</span>
          PassOP
          <span className="text-blue-800">/&gt;</span>
        </div>

        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          {user && (
            <>
              <div className="flex min-w-0 items-center gap-2" title={`Signed in as ${user.username}`}>
                <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold uppercase text-white">
                  {user.username[0]}
                </span>
                {/* On small screens only the initial is shown. */}
                <span className="hidden min-w-0 leading-tight sm:block">
                  <span className="block text-xs text-slate-600">Signed in as</span>
                  <span className="block max-w-48 truncate text-sm font-semibold text-slate-900">{user.username}</span>
                </span>
              </div>

              <button
                type="button"
                onClick={onLogout}
                className={`${BUTTON} border border-slate-400 text-slate-800 hover:border-red-400 hover:bg-red-50 hover:text-red-700`}
              >
                Log out
              </button>

              <span aria-hidden="true" className="hidden h-8 w-px bg-purple-400 sm:block" />
            </>
          )}

          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="View the source code on GitHub"
            aria-label="View the source code on GitHub"
            className={`${BUTTON} bg-slate-800 text-white hover:bg-slate-700`}
          >
            <img className="h-5 w-5 invert" src="/icons/github.svg" alt="" />
            <span className="hidden sm:inline">GitHub</span>
          </a>
        </div>
      </div>
    </nav>
  )
}

export default Navbar
