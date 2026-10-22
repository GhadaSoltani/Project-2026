import { BAND_COLORS, fmtScore, scoreColor } from '../lib/format'

export function Loader({ label = 'Loading…' }) {
  return (
    <div className="loader">
      <div className="spinner" />
      {label}
    </div>
  )
}

export function ErrorBox({ error }) {
  return <div className="error">Could not reach the API ({error.message}). Is the server running?</div>
}

export function PageHead({ eyebrow, title, lead, children }) {
  return (
    <div className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
      </div>
      {children}
    </div>
  )
}

export function Kpi({ icon: Icon, label, value, note, accent }) {
  return (
    <div className={`card kpi${accent ? ' accent' : ''}`}>
      <div className="kpi-label">
        <span className="kpi-icon">
          <Icon size={16} />
        </span>
        {label}
      </div>
      <div className="kpi-value num">{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  )
}

export function BandChip({ band, label }) {
  return (
    <span className="band-chip">
      <span className="band-dot" style={{ background: BAND_COLORS[band] }}>
        {band}
      </span>
      {label}
    </span>
  )
}

export function ScoreBar({ score }) {
  return (
    <div className="score-bar">
      <div className="score-track">
        <div className="score-fill" style={{ width: `${score * 100}%`, background: scoreColor(score) }} />
      </div>
      <span className="score-val num">{fmtScore(score)}</span>
    </div>
  )
}

// Circular gauge drawn in SVG; the arc length is proportional to the score.
export function ScoreRing({ score, size = 150, label = 'model score' }) {
  const stroke = 12
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eef0f3" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={scoreColor(score)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * score} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dasharray .5s ease' }}
        />
      </svg>
      <div className="ring-center">
        <div className="ring-value num">{fmtScore(score)}</div>
        <div className="ring-label">{label}</div>
      </div>
    </div>
  )
}
