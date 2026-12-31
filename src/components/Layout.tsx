import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useSettings } from '../lib/settings'
import { LoadingSettings } from '../pages/Welcome'
import { CardsIcon, ChartIcon, GridIcon, HomeIcon, TalkIcon } from './Icons'

const tabs = [
  { to: '/', label: 'Home', Icon: HomeIcon },
  { to: '/practice', label: 'Practice', Icon: GridIcon },
  { to: '/talk', label: 'Talk', Icon: TalkIcon },
  { to: '/vocabulary', label: 'Vocabulary', Icon: CardsIcon },
  { to: '/progress', label: 'Progress', Icon: ChartIcon },
]

/** Phone: content + bottom tab bar. Laptop (lg and up): left sidebar + wider content. */
export default function Layout() {
  const { ready, setupDone } = useSettings()
  const { pathname } = useLocation()

  // Only a device that hasn't finished setup waits for the account: it may already be set up elsewhere.
  if (!setupDone && pathname !== '/sign-in') {
    return ready ? <Navigate to="/welcome" replace /> : <LoadingSettings />
  }

  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      <nav
        aria-label="Main"
        className="order-last sticky bottom-0 grid grid-cols-5 border-t border-line bg-white px-2 pt-2 pb-[max(20px,env(safe-area-inset-bottom))] lg:order-first lg:top-0 lg:h-screen lg:w-56 lg:grid-cols-1 lg:content-start lg:gap-1 lg:border-t-0 lg:border-r lg:p-4"
      >
        <p className="mb-4 hidden px-3 text-lg font-bold text-brand lg:block">IELTS Coach</p>
        {tabs.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex min-h-12 flex-col items-center justify-center gap-1 text-xs lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:px-3 lg:text-sm ${
                isActive ? 'font-semibold text-brand lg:bg-mint' : 'font-medium text-muted hover:text-ink'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`flex rounded-full px-4 py-1 lg:px-0 ${isActive ? 'bg-mint lg:bg-transparent' : ''}`}>
                  <Icon />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <main className={`mx-auto w-full flex-1 px-5 pt-7 pb-6 lg:px-10 lg:pt-10 ${pathname.startsWith('/practice/reading/set/') || pathname.startsWith('/practice/mock/') ? 'max-w-6xl' : 'max-w-2xl'}`}>
        <Outlet />
      </main>
    </div>
  )
}
