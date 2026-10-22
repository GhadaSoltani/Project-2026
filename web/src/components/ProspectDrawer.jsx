import { Globe, Mail, MapPin, Phone, X } from 'lucide-react'
import { useEffect } from 'react'
import { api } from '../lib/api'
import { BAND_COLORS, fmtInt, fmtPct, fmtScore } from '../lib/format'
import { useApi } from '../lib/useApi'
import Explanation from './Explanation'
import { PinMap } from './Maps'
import { BandChip, ErrorBox, Loader, ScoreRing } from './ui'

function ContactLink({ icon: Icon, href, value, missing }) {
  if (!value) {
    return (
      <div className="contact off">
        <Icon size={16} />
        {missing}
      </div>
    )
  }
  if (!href) {
    return (
      <div className="contact">
        <Icon size={16} />
        {value}
      </div>
    )
  }
  return (
    <a className="contact" href={href} target="_blank" rel="noreferrer">
      <Icon size={16} />
      {value}
    </a>
  )
}

// `load` fetches the business: a scored platform business by default, or a row of an
// uploaded file (batch scoring), in which case `context` describes the ranking.
export default function ProspectDrawer({ id, onClose, load = api.prospect, context = 'all businesses' }) {
  const { data: p, error, loading } = useApi(() => load(id), [id])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Prospect details">
        {loading && <Loader />}
        {error && <div className="drawer-body"><ErrorBox error={error} /></div>}
        {p && (
          <>
            <div className="drawer-head">
              <button className="btn ghost drawer-close" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
              <BandChip band={p.band} label={`${p.band === 'D' ? 'Not addressed' : `Campaign ${p.band}`} · ${p.channel}`} />
              <div className="drawer-title">{p.name}</div>
              <div className="card-sub">
                {[p.category || p.search_category, p.governorate].filter(Boolean).join(' · ')} · rank #{fmtInt(p.rank)} of {context}
              </div>
            </div>

            <div className="drawer-body">
              <div className="score-hero">
                <ScoreRing score={p.score} />
                <div className="fact-list">
                  <div className="fact">
                    <div className="fact-k">Calibrated probability</div>
                    <div className="fact-v num">{fmtPct(p.probability)}</div>
                  </div>
                  <div className="fact">
                    <div className="fact-k">Better than</div>
                    <div className="fact-v num">{p.percentile}% of the base</div>
                  </div>
                  <div className="fact">
                    <div className="fact-k">Rating</div>
                    <div className="fact-v">{p.rating ? `${p.rating} / 5` : 'No rating'}</div>
                  </div>
                  <div className="fact">
                    <div className="fact-k">Reviews</div>
                    <div className="fact-v num">{p.reviews ? fmtInt(p.reviews) : 'Not captured'}</div>
                  </div>
                </div>
              </div>

              <div>
                <div className="section-title">Why this score</div>
                <Explanation explanation={p.explanation} score={p.score} />
              </div>

              <div>
                <div className="section-title">Contact</div>
                <div className="contact-list">
                  <ContactLink icon={Phone} href={`tel:${p.phone}`} value={p.phone} missing="No phone number" />
                  <ContactLink icon={Mail} href={`mailto:${p.email}`} value={p.email} missing="No email address" />
                  <ContactLink icon={Globe} href={p.website && (/^https?:\/\//.test(p.website) ? p.website : `https://${p.website}`)}
                    value={p.website?.replace(/^https?:\/\//, '')} missing="No website" />
                  <ContactLink icon={MapPin} href={p.place_url} value={p.address} missing="No address" />
                </div>
              </div>

              {p.latitude && (
                <div>
                  <div className="section-title">Location</div>
                  <PinMap lat={p.latitude} lng={p.longitude} color={BAND_COLORS[p.band]} />
                </div>
              )}

              <div className="card-sub">
                Model score {fmtScore(p.score)} from the PU-trained LightGBM; the calibrated probability is
                the isotonic estimate of the same score.
              </div>
            </div>
          </>
        )}
      </aside>
    </>
  )
}
