import { ArrowLeft, Check, CircleAlert, Eye, EyeOff, Info, KeyRound, LockKeyhole, Mail, ShieldCheck, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'

function PasswordInput({ value, onChange, placeholder, autoComplete, autoFocus }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="auth-input">
      <LockKeyhole size={17} />
      <input type={visible ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder} autoComplete={autoComplete} autoFocus={autoFocus} required />
      <button type="button" className="auth-eye" onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}>
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  )
}

// Six single-digit boxes; typing moves forward, Backspace moves back, pasting fills all.
function CodeInput({ value, onChange }) {
  const boxes = useRef([])
  const digits = value.padEnd(6, ' ').slice(0, 6).split('')

  const setDigit = (i, d) => {
    const next = digits.map((c, j) => (j === i ? d : c)).join('').replace(/\s+$/, '')
    onChange(next)
  }

  return (
    <div className="otp" onPaste={(e) => {
      const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
      if (pasted) {
        e.preventDefault()
        onChange(pasted)
        boxes.current[Math.min(pasted.length, 5)]?.focus()
      }
    }}>
      {digits.map((d, i) => (
        <input key={i} ref={(el) => (boxes.current[i] = el)} inputMode="numeric" maxLength={1}
          value={d.trim()} aria-label={`Digit ${i + 1}`} autoFocus={i === 0}
          onChange={(e) => {
            const digit = e.target.value.replace(/\D/g, '').slice(-1)
            if (!digit) return
            setDigit(i, digit)
            boxes.current[i + 1]?.focus()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace') {
              e.preventDefault()
              if (d.trim()) setDigit(i, ' ')
              else if (i > 0) {
                setDigit(i - 1, ' ')
                boxes.current[i - 1]?.focus()
              }
            }
          }} />
      ))}
    </div>
  )
}

const RULES = [
  { label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { label: 'At least one letter', test: (p) => /[A-Za-z]/.test(p) },
  { label: 'At least one digit', test: (p) => /\d/.test(p) },
]

function Alert({ kind = 'error', children }) {
  const Icon = { error: CircleAlert, success: Check, info: Info }[kind]
  return (
    <div className={`auth-alert ${kind}`}>
      <Icon size={16} />
      <span>{children}</span>
    </div>
  )
}

function useCountdown() {
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (left <= 0) return
    const timer = setTimeout(() => setLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [left])
  return [left, setLeft]
}

export default function Login() {
  const { login, notice } = useAuth()
  const [mode, setMode] = useState('login') // login | forgot | reset
  const [form, setForm] = useState({ username: '', password: '', identifier: '', code: '', newPassword: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [delivery, setDelivery] = useState('smtp')
  const [cooldown, setCooldown] = useCountdown()

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }))
  const go = (next) => {
    setMode(next)
    setError('')
  }

  const run = async (action) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const sendCode = () =>
    run(async () => {
      const response = await api.forgot(form.identifier)
      setDelivery(response.delivery)
      setCooldown(60)
      setForm((f) => ({ ...f, code: '' }))
      go('reset')
    })

  const passwordOk = RULES.every((r) => r.test(form.newPassword)) && form.newPassword === form.confirm

  return (
    <div className="auth">
      <section className="auth-art">
        <div className="auth-brand">
          <svg viewBox="0 0 32 32" width="40" height="40" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="#e30613" />
            <circle cx="16" cy="16" r="10" fill="none" stroke="#fff" strokeWidth="1.6" opacity=".45" />
            <circle cx="16" cy="16" r="5.5" fill="none" stroke="#fff" strokeWidth="1.6" opacity=".8" />
            <circle cx="21.5" cy="12" r="2.2" fill="#fff" />
          </svg>
          <div>
            <div className="brand-name">Prospect Radar</div>
            <div className="brand-sub">B2B prospect scoring · Tunisia</div>
          </div>
        </div>

        <div className="radar" aria-hidden="true">
          <div className="radar-ring r1" />
          <div className="radar-ring r2" />
          <div className="radar-ring r3" />
          <div className="radar-sweep" />
          {[[22, 30], [68, 24], [74, 62], [35, 72], [56, 44], [28, 52], [62, 80]].map(([x, y], i) => (
            <span key={i} className="radar-blip" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.45}s` }} />
          ))}
        </div>

        <div className="auth-pitch">
          <h2>Know which business to call first.</h2>
          <p>27,854 Tunisian businesses ranked by a LightGBM model trained with PU Bagging, with an explanation for every score.</p>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          {mode === 'login' && (
            <form onSubmit={(e) => { e.preventDefault(); run(() => login(form.username, form.password)) }}>
              <div className="auth-icon"><ShieldCheck size={22} /></div>
              <h1>Sign in</h1>
              <p className="auth-lead">Use your Prospect Radar account to access the prospects.</p>
              {notice && !error && <Alert kind="info">{notice}</Alert>}
              {success && <Alert kind="success">{success}</Alert>}
              {error && <Alert>{error}</Alert>}
              <label className="auth-label">Username or email</label>
              <div className="auth-input">
                <User size={17} />
                <input value={form.username} onChange={(e) => set('username')(e.target.value)}
                  placeholder="Your username" autoComplete="username" autoFocus required />
              </div>
              <div className="auth-row">
                <label className="auth-label">Password</label>
                <button type="button" className="auth-link" onClick={() => { setSuccess(''); set('identifier')(form.username); go('forgot') }}>
                  Forgot password?
                </button>
              </div>
              <PasswordInput value={form.password} onChange={set('password')} placeholder="Your password" autoComplete="current-password" />
              <button className="btn primary auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={(e) => { e.preventDefault(); sendCode() }}>
              <button type="button" className="auth-back" onClick={() => go('login')}><ArrowLeft size={16} /> Back to sign in</button>
              <div className="auth-icon"><Mail size={22} /></div>
              <h1>Reset your password</h1>
              <p className="auth-lead">Enter your username or email. We will send a 6-digit code to the email address of the account.</p>
              {error && <Alert>{error}</Alert>}
              <label className="auth-label">Username or email</label>
              <div className="auth-input">
                <User size={17} />
                <input value={form.identifier} onChange={(e) => set('identifier')(e.target.value)} autoFocus required />
              </div>
              <button className="btn primary auth-submit" disabled={busy}>{busy ? 'Sending…' : 'Send the code'}</button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={(e) => {
              e.preventDefault()
              run(async () => {
                const response = await api.reset(form.identifier, form.code, form.newPassword)
                setSuccess(response.message)
                setForm((f) => ({ ...f, password: '', code: '', newPassword: '', confirm: '' }))
                go('login')
              })
            }}>
              <button type="button" className="auth-back" onClick={() => go('forgot')}><ArrowLeft size={16} /> Change account</button>
              <div className="auth-icon"><KeyRound size={22} /></div>
              <h1>Enter the code</h1>
              <p className="auth-lead">If <b>{form.identifier}</b> matches an account, a code was sent to its email address. It expires in 10 minutes.</p>
              {delivery === 'outbox' && (
                <Alert kind="info">Email delivery is not configured on this server: the code is printed in the server console.</Alert>
              )}
              {error && <Alert>{error}</Alert>}
              <CodeInput value={form.code} onChange={set('code')} />
              <div className="auth-resend">
                {cooldown > 0 ? `You can request a new code in ${cooldown} s` : (
                  <button type="button" className="auth-link" onClick={sendCode} disabled={busy}>Send a new code</button>
                )}
              </div>
              <label className="auth-label">New password</label>
              <PasswordInput value={form.newPassword} onChange={set('newPassword')} placeholder="New password" autoComplete="new-password" />
              <label className="auth-label">Confirm the new password</label>
              <PasswordInput value={form.confirm} onChange={set('confirm')} placeholder="Repeat the password" autoComplete="new-password" />
              <ul className="auth-rules">
                {[...RULES, { label: 'Both passwords match', test: () => form.newPassword && form.newPassword === form.confirm }].map((r) => (
                  <li key={r.label} className={r.test(form.newPassword) ? 'ok' : ''}><Check size={13} /> {r.label}</li>
                ))}
              </ul>
              <button className="btn primary auth-submit" disabled={busy || !/^\d{6}$/.test(form.code) || !passwordOk}>
                {busy ? 'Saving…' : 'Reset the password'}
              </button>
            </form>
          )}
        </div>
        <div className="auth-foot">Access restricted to the sales team. Sessions expire after 12 hours.</div>
      </section>
    </div>
  )
}
