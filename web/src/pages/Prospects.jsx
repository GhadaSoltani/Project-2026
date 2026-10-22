import { ChevronLeft, ChevronRight, Download, Globe, Mail, Phone, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ProspectDrawer from '../components/ProspectDrawer'
import { BandChip, ErrorBox, Loader, PageHead, ScoreBar } from '../components/ui'
import { api } from '../lib/api'
import { fmtInt } from '../lib/format'
import { useApi } from '../lib/useApi'

const PAGE_SIZE = 25
const BAND_KEYS = ['A', 'B', 'C', 'D']

// Filters live in the URL, so a filtered list can be bookmarked or shared.
function useFilters() {
  const [params, setParams] = useSearchParams()
  const filters = {
    q: params.get('q') || '',
    governorate: params.get('governorate') || '',
    bands: (params.get('bands') || '').split(',').filter(Boolean),
    min_score: Number(params.get('min_score') || 0),
    has_phone: params.get('has_phone') === 'true',
    has_email: params.get('has_email') === 'true',
    has_website: params.get('has_website') === 'true',
    page: Number(params.get('page') || 1),
  }
  const update = (changes) => {
    const next = { ...filters, page: 1, ...changes }
    const out = {}
    Object.entries(next).forEach(([k, v]) => {
      if (Array.isArray(v) ? v.length : v && !(k === 'page' && v === 1)) out[k] = Array.isArray(v) ? v.join(',') : String(v)
    })
    setParams(out, { replace: true })
  }
  return [filters, update]
}

export default function Prospects() {
  const [filters, update] = useFilters()
  const [query, setQuery] = useState(filters.q)
  // A business can be opened directly with /prospects?id=123 (shareable link).
  const [selected, setSelected] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('id')
    return id === null ? null : Number(id)
  })
  const { data: options } = useApi(api.options, [])
  const request = { ...filters, page_size: PAGE_SIZE }
  const key = JSON.stringify(request)
  const { data, error, loading } = useApi(() => api.prospects(request), [key])

  useEffect(() => {
    const timer = setTimeout(() => query !== filters.q && update({ q: query }), 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const exportParams = useMemo(() => {
    const { page: _page, ...rest } = filters
    return rest
  }, [filters])

  const toggleBand = (band) =>
    update({ bands: filters.bands.includes(band) ? filters.bands.filter((b) => b !== band) : [...filters.bands, band] })

  return (
    <div className="page">
      <PageHead
        eyebrow="Prospect explorer"
        title="Who should the sales team call first?"
        lead="Businesses are ranked by model score. Filter by region, campaign band or available contact, open a business to see why it was scored this way, and export the list."
      >
        <button className="btn primary" onClick={() => api.exportCsv(exportParams)}>
          <Download size={16} /> Export CSV
        </button>
      </PageHead>

      <div className="card">
        <div className="toolbar">
          <div className="search">
            <Search size={16} />
            <input className="input" placeholder="Search a name, an activity or an address…" value={query}
              onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select className="select" value={filters.governorate} onChange={(e) => update({ governorate: e.target.value })}>
            <option value="">All governorates</option>
            {options?.governorates.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <div className="toggle-group" aria-label="Campaign bands">
            {BAND_KEYS.map((b) => (
              <button key={b} className={filters.bands.includes(b) ? 'on' : ''} onClick={() => toggleBand(b)}>
                Band {b}
              </button>
            ))}
          </div>
          <label className="range">
            Score ≥ <b className="num">{filters.min_score.toFixed(2)}</b>
            <input type="range" min="0" max="0.95" step="0.05" value={filters.min_score}
              onChange={(e) => update({ min_score: Number(e.target.value) })} />
          </label>
          <button className={`pill${filters.has_phone ? ' on' : ''}`} onClick={() => update({ has_phone: !filters.has_phone })}>
            <Phone size={14} /> Phone
          </button>
          <button className={`pill${filters.has_email ? ' on' : ''}`} onClick={() => update({ has_email: !filters.has_email })}>
            <Mail size={14} /> Email
          </button>
          <button className={`pill${filters.has_website ? ' on' : ''}`} onClick={() => update({ has_website: !filters.has_website })}>
            <Globe size={14} /> Website
          </button>
        </div>

        {error && <div className="card-pad"><ErrorBox error={error} /></div>}
        {!data && loading && <Loader />}
        {data && (
          <>
            <div className="table-wrap" style={{ opacity: loading ? 0.55 : 1, transition: 'opacity .15s' }}>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 70 }}>Rank</th>
                    <th>Business</th>
                    <th>Governorate</th>
                    <th style={{ width: 200 }}>Model score</th>
                    <th>Band</th>
                    <th>Contacts</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((p) => (
                    <tr key={p.id} className={selected === p.id ? 'selected' : ''} onClick={() => setSelected(p.id)}>
                      <td className="rank num">#{fmtInt(p.rank)}</td>
                      <td>
                        <div className="biz-name">{p.name}</div>
                        <div className="biz-cat">{p.category || p.search_category}</div>
                      </td>
                      <td>{p.governorate}</td>
                      <td><ScoreBar score={p.score} /></td>
                      <td><BandChip band={p.band} /></td>
                      <td>
                        <div className="contact-icons">
                          <Phone size={16} className={p.phone ? 'on' : ''} />
                          <Mail size={16} className={p.email ? 'on' : ''} />
                          <Globe size={16} className={p.website ? 'on' : ''} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.items.length === 0 && <div className="empty">No business matches these filters.</div>}
            </div>
            <div className="pager">
              <span className="num">
                {fmtInt(data.total)} businesses · page {filters.page} of {fmtInt(pages)}
              </span>
              <div className="pager-btns">
                <button className="btn" disabled={filters.page <= 1} onClick={() => update({ page: filters.page - 1 })}>
                  <ChevronLeft size={16} /> Previous
                </button>
                <button className="btn" disabled={filters.page >= pages} onClick={() => update({ page: filters.page + 1 })}>
                  Next <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {selected !== null && <ProspectDrawer id={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
