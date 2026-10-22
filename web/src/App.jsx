import { Calculator, LayoutDashboard, ListOrdered, LogOut, TrendingUp, Workflow } from 'lucide-react'
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import { Loader } from './components/ui'
import { api } from './lib/api'
import { AuthProvider, useAuth } from './lib/auth'
import { fmtInt } from './lib/format'
import { useApi } from './lib/useApi'
import HowItWorks from './pages/HowItWorks'
import Login from './pages/Login'
import Market from './pages/Market'
import Overview from './pages/Overview'
import Prospects from './pages/Prospects'
import Simulator from './pages/Simulator'

const NAV = [
  { to: '/', label: 'Overview', hint: 'Map, bands and key figures', icon: LayoutDashboard },
  { to: '/prospects', label: 'Prospects', hint: 'Ranked list with explanations', icon: ListOrdered },
  { to: '/simulator', label: 'Score businesses', hint: 'One business or a CSV file', icon: Calculator },
  { to: '/market', label: 'Market', hint: 'RNE sectors and governorates', icon: TrendingUp },
  { to: '/how-it-works', label: 'How it works', hint: 'PU Bagging and the model', icon: Workflow },
]

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#e30613" />
      <circle cx="16" cy="16" r="10" fill="none" stroke="#fff" strokeWidth="1.6" opacity=".45" />
      <circle cx="16" cy="16" r="5.5" fill="none" stroke="#fff" strokeWidth="1.6" opacity=".8" />
      <path d="M16 16 L24.5 10" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="21.5" cy="12" r="2.2" fill="#fff" />
    </svg>
  )
}

function UserBox() {
  const { user, logout } = useAuth()
  const initials = user.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <div className="user-box">
      <div className="avatar">{initials}</div>
      <div className="user-meta">
        <div className="user-name">{user.name}</div>
        <div className="user-mail" title={user.email}>{user.username}</div>
      </div>
      <button className="logout" onClick={logout} title="Sign out" aria-label="Sign out">
        <LogOut size={17} />
      </button>
    </div>
  )
}

function Sidebar() {
  const { data: summary } = useApi(api.summary, [])
  return (
    <aside className="sidebar">
      <div className="brand">
        <BrandMark />
        <div>
          <div className="brand-name">Prospect Radar</div>
          <div className="brand-sub">B2B prospect scoring · Tunisia</div>
        </div>
      </div>
      <nav className="nav">
        {NAV.map(({ to, label, hint, icon: Icon }) => (
          <div key={to}>
            <NavLink to={to} end={to === '/'}>
              <Icon size={18} />
              {label}
            </NavLink>
            <div className="nav-hint">{hint}</div>
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        <div><span className="pulse" /><strong>Model loaded</strong></div>
        PU Bagging labels · LightGBM · isotonic calibration
        {summary && <div className="num" style={{ marginTop: 6 }}>{fmtInt(summary.total)} businesses scored</div>}
      </div>
      <UserBox />
    </aside>
  )
}

function Shell() {
  const { user, checking } = useAuth()
  if (checking) return <div className="boot"><Loader label="Checking your session…" /></div>
  if (!user) return <Login />
  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/prospects" element={<Prospects />} />
          <Route path="/simulator" element={<Simulator />} />
          <Route path="/market" element={<Market />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </BrowserRouter>
  )
}
