import { Building2, FileSpreadsheet, Globe, Info, Mail, Phone, Target } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import BatchScoring from './BatchScoring'
import Explanation from '../components/Explanation'
import { LocationPicker } from '../components/Maps'
import { ErrorBox, Loader, PageHead, ScoreRing } from '../components/ui'
import { api } from '../lib/api'
import { BAND_COLORS, fmtPct, fmtScore, titleCase } from '../lib/format'
import { useApi } from '../lib/useApi'

const PRESETS = [
  { title: 'Factory in Sfax', text: 'Manufacturer with website and email',
    values: { search_category: 'manufacturer', category: 'Manufacturer', governorate: 'Sfax', rating: 4.4, reviews: 9, has_website: true, has_email: true, has_phone: true } },
  { title: 'Wholesaler in Sousse', text: 'Distributor, phone only',
    values: { search_category: 'wholesaler', category: 'Wholesaler', governorate: 'Sousse', rating: 4.1, reviews: 23, has_website: false, has_email: false, has_phone: true } },
  { title: 'Software company in Ariana', text: 'Digital-first business',
    values: { search_category: 'software company', category: 'Software company', governorate: 'Ariana', rating: 4.8, reviews: 15, has_website: true, has_email: true, has_phone: true } },
  { title: 'Bakery in Tunis', text: 'Consumer-facing shop',
    values: { search_category: 'bakery', category: 'Bakery', governorate: 'Tunis', rating: 4.3, reviews: 180, has_website: false, has_email: false, has_phone: true } },
]

const CHANNELS = [
  { key: 'has_phone', label: 'Phone', icon: Phone },
  { key: 'has_email', label: 'Email', icon: Mail },
  { key: 'has_website', label: 'Website', icon: Globe },
]

function SingleScoring() {
  const { data: options, error } = useApi(api.options, [])
  const [form, setForm] = useState({ ...PRESETS[0].values, latitude: null, longitude: null })
  const [result, setResult] = useState(null)
  const [whatIf, setWhatIf] = useState([])

  const centroid = options?.centroids[form.governorate] || [34.1, 9.6]
  const lat = form.latitude ?? centroid[0]
  const lng = form.longitude ?? centroid[1]

  useEffect(() => {
    if (!options) return
    const payload = { ...form, latitude: lat, longitude: lng, category: form.category || null }
    const timer = setTimeout(async () => {
      const [main, ...flipped] = await Promise.all([
        api.score(payload),
        ...CHANNELS.map((c) => api.score({ ...payload, [c.key]: !payload[c.key] })),
      ])
      setResult(main)
      setWhatIf(CHANNELS.map((c, i) => ({ ...c, on: payload[c.key], delta: flipped[i].score - main.score })))
    }, 250)
    return () => clearTimeout(timer)
  }, [form, options, lat, lng])

  const set = (changes) => setForm((f) => ({ ...f, ...changes }))

  if (error) return <ErrorBox error={error} />
  if (!options) return <Loader />

  return (
    <div>
      <div className="presets">
        {PRESETS.map((p) => (
          <button key={p.title} className="preset" onClick={() => setForm({ ...p.values, latitude: null, longitude: null })}>
            <b>{p.title}</b>
            <span>{p.text}</span>
          </button>
        ))}
      </div>

      <div className="grid split-form">
        <div className="card card-pad">
          <h2>Business profile</h2>
          <div className="card-sub" style={{ marginBottom: 16 }}>The same ten inputs the model was trained on.</div>
          <div className="form-grid">
            <div className="field">
              <label>Search category</label>
              <select className="select" value={form.search_category} onChange={(e) => set({ search_category: e.target.value })}>
                {options.search_categories.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Google Maps category</label>
              <input className="input" list="categories" value={form.category || ''} placeholder="e.g. Manufacturer"
                onChange={(e) => set({ category: e.target.value })} />
              <datalist id="categories">
                {options.categories.map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
            <div className="field">
              <label>Governorate</label>
              <select className="select" value={form.governorate}
                onChange={(e) => set({ governorate: e.target.value, latitude: null, longitude: null })}>
                {options.governorates.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Number of reviews</label>
              <input className="input" type="number" min="0" placeholder="Not captured" value={form.reviews ?? ''}
                onChange={(e) => set({ reviews: e.target.value === '' ? null : Number(e.target.value) })} />
            </div>
            <div className="field full">
              <label>
                Rating: {form.rating == null ? 'no rating' : `${form.rating.toFixed(1)} / 5`}
              </label>
              <div className="switches" style={{ alignItems: 'center' }}>
                <input type="range" min="1" max="5" step="0.1" style={{ flex: 1, accentColor: 'var(--red)' }}
                  value={form.rating ?? 4} onChange={(e) => set({ rating: Number(e.target.value) })} />
                <button className={`pill${form.rating == null ? ' on' : ''}`} onClick={() => set({ rating: form.rating == null ? 4 : null })}>
                  No rating
                </button>
              </div>
            </div>
            <div className="field full">
              <label>Contacts published on the listing</label>
              <div className="switches">
                {CHANNELS.map(({ key, label, icon: Icon }) => (
                  <button key={key} className={`pill${form[key] ? ' on' : ''}`} onClick={() => set({ [key]: !form[key] })}>
                    <Icon size={14} /> {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="field full">
              <label>Location</label>
              <LocationPicker lat={lat} lng={lng} onPick={(la, ln) => set({ latitude: la, longitude: ln })} />
              <span className="hint">Click the map to move the business; by default it sits at the center of the governorate.</span>
            </div>
          </div>
        </div>

        <div className="stack">
          {!result ? <div className="card"><Loader label="Scoring…" /></div> : (
            <>
              <div className="card card-pad">
                <div className="score-hero" style={{ gridTemplateColumns: '170px 1fr' }}>
                  <ScoreRing score={result.score} size={170} />
                  <div className="stack" style={{ gap: 12 }}>
                    <div className="result-band" style={{ background: BAND_COLORS[result.band], color: result.band === 'D' ? '#14161b' : '#fff' }}>
                      <div className="big">{result.band}</div>
                      <div>
                        <div style={{ fontWeight: 700 }}>{result.band === 'D' ? 'Not addressed' : `Campaign ${result.band}`}</div>
                        <div style={{ fontSize: 13, opacity: 0.9 }}>{result.channel}</div>
                      </div>
                    </div>
                    <div className="fact-list">
                      <div className="fact">
                        <div className="fact-k">Calibrated probability</div>
                        <div className="fact-v num">{fmtPct(result.probability)}</div>
                      </div>
                      <div className="fact">
                        <div className="fact-k">Better than</div>
                        <div className="fact-v num">{result.percentile}% of businesses</div>
                      </div>
                    </div>
                    <div className="callout">
                      <Target size={16} style={{ flex: 'none', marginTop: 2 }} />
                      {result.above_threshold
                        ? 'Above the 0.70 operating threshold: this business enters the priority list.'
                        : `Below the 0.70 operating threshold (score ${fmtScore(result.score)}).`}
                    </div>
                  </div>
                </div>
              </div>

              <div className="card card-pad">
                <h2>What if the listing changed?</h2>
                <div className="card-sub" style={{ marginBottom: 12 }}>Effect of adding or removing each contact, all else equal.</div>
                <div className="switches">
                  {whatIf.map(({ key, label, icon: Icon, on, delta }) => (
                    <div key={key} className="fact" style={{ flex: '1 1 150px' }}>
                      <div className="fact-k"><Icon size={12} /> {on ? `Without ${label.toLowerCase()}` : `With ${label.toLowerCase()}`}</div>
                      <div className="fact-v num" style={{ color: delta > 0.005 ? 'var(--pos)' : delta < -0.005 ? 'var(--neg)' : 'var(--muted)' }}>
                        {delta >= 0 ? '+' : '−'}{Math.abs(delta).toFixed(3)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card card-pad">
                <h2>Why this score</h2>
                <div className="card-sub" style={{ marginBottom: 14 }}>How each characteristic moves the score away from the average business.</div>
                <Explanation explanation={result.explanation} score={result.score} />
              </div>

              <div className="callout">
                <Info size={16} style={{ flex: 'none', marginTop: 2 }} />
                The score measures how much a business resembles the clients identified by the PU learning stage. It is a
                priority signal for prospection, not a guarantee of conversion.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

const MODES = {
  single: {
    title: 'What would the model say about this company?',
    lead: 'Describe a business the way it appears on Google Maps. The trained LightGBM scores it instantly, places it in a campaign band, and explains which characteristics drive the score.',
  },
  batch: {
    title: 'Score a whole file of businesses',
    lead: 'Upload a CSV list of businesses. The model scores every row, ranks them from the most to the least promising, assigns each one a campaign, and explains every score.',
  },
}

export default function ScoreBusinesses() {
  const [params, setParams] = useSearchParams()
  const mode = params.get('mode') === 'batch' ? 'batch' : 'single'
  return (
    <div className="page">
      <PageHead eyebrow="Score businesses" title={MODES[mode].title} lead={MODES[mode].lead}>
        <div className="toggle-group big" role="tablist">
          <button role="tab" className={mode === 'single' ? 'on' : ''} onClick={() => setParams({})}>
            <Building2 size={16} /> One business
          </button>
          <button role="tab" className={mode === 'batch' ? 'on' : ''} onClick={() => setParams({ mode: 'batch' })}>
            <FileSpreadsheet size={16} /> Batch file (CSV)
          </button>
        </div>
      </PageHead>
      {mode === 'batch' ? <BatchScoring /> : <SingleScoring />}
    </div>
  )
}
