import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileUp, Globe, Mail, Phone, RotateCcw, Search, Target, Timer } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Chart from '../components/Chart'
import ProspectDrawer from '../components/ProspectDrawer'
import { BandChip, ErrorBox, Kpi, Loader, ScoreBar } from '../components/ui'
import { api, saveBlob } from '../lib/api'
import { fmtInt, fmtPct, scoreColor, titleCase } from '../lib/format'
import { useApi } from '../lib/useApi'

const PAGE_SIZE = 25

const COLUMNS = [
  { name: 'name', need: 'Required', text: 'Business name', example: 'Alpha Industrie' },
  { name: 'search_category', need: 'Required', text: 'Activity: one of the 42 search categories listed below', example: 'manufacturer' },
  { name: 'governorate', need: 'Required', text: 'One of the 24 governorates (accents and case do not matter)', example: 'Sfax' },
  { name: 'category', need: 'Recommended', text: 'Google Maps category of the business', example: 'Manufacturer' },
  { name: 'latitude, longitude', need: 'Optional', text: 'Decimal coordinates; by default, the center of the governorate', example: '34.7406, 10.7603' },
  { name: 'rating', need: 'Optional', text: 'Google rating between 1 and 5', example: '4.5' },
  { name: 'reviews', need: 'Optional', text: 'Number of Google reviews', example: '12' },
  { name: 'website, email, phone', need: 'Optional', text: 'Contacts: a filled cell counts as available (or has_website / has_email / has_phone with 1 or 0)', example: 'www.alpha.tn' },
]

const TEMPLATE = [
  'name,search_category,category,governorate,latitude,longitude,rating,reviews,website,email,phone,address',
  'Alpha Industrie,manufacturer,Manufacturer,Sfax,34.7406,10.7603,4.5,12,www.alpha.tn,contact@alpha.tn,+216 74 000 000,Route de Tunis km 8',
  'Beta Distribution,wholesaler,Wholesaler,Sousse,,,4.1,23,,,+216 73 000 000,',
  'Gamma Soft,software company,Software company,Ariana,,,4.8,15,www.gamma.tn,info@gamma.tn,+216 70 000 000,',
].join('\n')

function histogramOption(summary) {
  const { edges, counts } = summary.histogram
  return {
    grid: { left: 40, right: 10, top: 10, bottom: 26 },
    tooltip: { trigger: 'axis', formatter: (p) => `Score ${edges[p[0].dataIndex].toFixed(2)}–${edges[p[0].dataIndex + 1].toFixed(2)}<br/><b>${fmtInt(p[0].value)}</b> businesses` },
    xAxis: { type: 'category', data: counts.map((_, i) => edges[i].toFixed(2)), axisTick: { show: false },
      axisLine: { lineStyle: { color: '#d5d9df' } }, axisLabel: { color: '#737985', interval: 3 } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f1f4' } }, axisLabel: { color: '#737985' } },
    series: [{ type: 'bar', barCategoryGap: '12%',
      data: counts.map((c, i) => ({ value: c, itemStyle: { color: scoreColor(edges[i]), borderRadius: [3, 3, 0, 0] } })) }],
  }
}

function Instructions() {
  const { data: options } = useApi(api.options, [])
  const [open, setOpen] = useState(false)
  return (
    <div className="card card-pad">
      <div className="card-head">
        <div>
          <h2>1. Prepare the file</h2>
          <div className="card-sub">One row per business. The model uses the same inputs as for the platform.</div>
        </div>
        <button className="btn" onClick={() => saveBlob(new Blob(['﻿' + TEMPLATE], { type: 'text/csv' }), 'template_businesses.csv')}>
          <Download size={15} /> Template
        </button>
      </div>
      <table className="spec-table">
        <thead><tr><th>Column</th><th>Status</th><th>Content</th><th>Example</th></tr></thead>
        <tbody>
          {COLUMNS.map((c) => (
            <tr key={c.name}>
              <td><code>{c.name}</code></td>
              <td><span className={`need ${c.need.toLowerCase()}`}>{c.need}</span></td>
              <td>{c.text}</td>
              <td className="muted">{c.example}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="notes">
        <li>Comma or semicolon separator (Excel “CSV UTF-8” works); up to 200,000 rows and 30 MB.</li>
        <li>French headers are recognized: <i>Raison sociale, Activité, Gouvernorat, Site web, Téléphone, Note, Avis…</i></li>
        <li>Other columns (for example an internal ID) are ignored by the model and kept in the export.</li>
      </ul>
      <button className="disclosure" onClick={() => setOpen((o) => !o)}>
        <ChevronDown size={15} style={{ transform: open ? 'rotate(180deg)' : 'none' }} /> Accepted values for search_category and governorate
      </button>
      {open && options && (
        <div className="values">
          <div className="section-title">search_category ({options.search_categories.length})</div>
          {options.search_categories.map((c) => <span key={c} className="tag">{c}</span>)}
          <div className="section-title mt">governorate ({options.governorates.length})</div>
          {options.governorates.map((g) => <span key={g} className="tag">{g}</span>)}
        </div>
      )}
    </div>
  )
}

function Upload({ onDone }) {
  const input = useRef(null)
  const [file, setFile] = useState(null)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const pick = (f) => {
    setError(null)
    if (f && !/\.(csv|txt)$/i.test(f.name)) return setError(new Error('Please choose a .csv file.'))
    setFile(f || null)
  }

  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      onDone(await api.batchUpload(file))
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card card-pad">
      <h2>2. Upload and score</h2>
      <div className="card-sub" style={{ marginBottom: 14 }}>The model scores every row and ranks the businesses.</div>
      <div className={`dropzone${over ? ' over' : ''}`} onClick={() => input.current.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]) }}>
        <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => pick(e.target.files[0])} />
        <div className="drop-icon"><FileUp size={26} /></div>
        {file ? (
          <>
            <b>{file.name}</b>
            <span>{(file.size / 1024).toFixed(0)} KB · click to choose another file</span>
          </>
        ) : (
          <>
            <b>Drop a CSV file here</b>
            <span>or click to browse your computer</span>
          </>
        )}
      </div>
      {error && <div className="error mt">{error.message}</div>}
      <button className="btn primary mt" style={{ width: '100%', justifyContent: 'center', height: 44 }}
        disabled={!file || busy} onClick={send}>
        {busy ? 'Scoring…' : 'Score the file'}
      </button>
    </div>
  )
}

function Results({ report, onReset }) {
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [bands, setBands] = useState([])
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const id = report.batch_id
  const params = { q: query, bands, page, page_size: PAGE_SIZE }
  const { data, error, loading } = useApi(() => api.batchRows(id, params), [id, query, bands, page])
  const chart = useMemo(() => histogramOption(report.summary), [report])

  useEffect(() => {
    const timer = setTimeout(() => { setQuery(q); setPage(1) }, 300)
    return () => clearTimeout(timer)
  }, [q])

  const toggle = (band) => {
    setBands((b) => (b.includes(band) ? b.filter((x) => x !== band) : [...b, band]))
    setPage(1)
  }
  const s = report.summary
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const exportName = report.filename.replace(/\.(csv|txt)$/i, '') + '_scored.csv'

  return (
    <>
      <div className="batch-bar card">
        <div className="batch-file">
          <FileSpreadsheet size={20} />
          <div>
            <b>{report.filename}</b>
            <div className="card-sub">{fmtInt(report.rows_scored)} of {fmtInt(report.rows_read)} rows scored in {report.seconds} s</div>
          </div>
        </div>
        <div className="switches">
          <button className="btn" onClick={onReset}><RotateCcw size={15} /> New file</button>
          <button className="btn primary" onClick={() => api.batchExport(id, exportName)}><Download size={15} /> Export the results</button>
        </div>
      </div>

      {(report.warnings.length > 0 || report.ignored_columns.length > 0) && (
        <div className="card card-pad mt">
          <div className="checks">
            <div>
              <div className="section-title">Columns used</div>
              {report.mapping.map((m) => (
                <span key={m.column} className="tag">{m.column === m.used_as ? m.column : `${m.column} → ${m.used_as}`}</span>
              ))}
              {report.ignored_columns.length > 0 && (
                <div className="card-sub" style={{ marginTop: 4 }}>Kept in the export only: {report.ignored_columns.join(', ')}</div>
              )}
            </div>
            {report.warnings.length > 0 && (
              <div>
                <div className="section-title">Points to check</div>
                {report.warnings.map((w) => (
                  <div key={w} className="warn"><AlertTriangle size={15} /> {w}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid kpis mt">
        <Kpi icon={FileSpreadsheet} label="Businesses scored" value={fmtInt(s.total)} note={`mean score ${s.mean_score.toFixed(2)}`} />
        <Kpi icon={Target} label="Priority list (score ≥ 0.70)" value={fmtInt(s.above_threshold)} note={`${fmtPct(s.above_threshold / s.total)} of the file`} accent />
        <Kpi icon={Phone} label="Campaign A" value={fmtInt(s.bands[0].count)} note={s.bands[0].channel} />
        <Kpi icon={Timer} label="Scoring time" value={`${report.seconds} s`} note="model applied to every row" />
      </div>

      <div className="grid split-2-1 mt">
        <div className="card card-pad">
          <h2>Score distribution of the file</h2>
          <Chart option={chart} height={190} />
        </div>
        <div className="card card-pad">
          <h2>Campaigns</h2>
          <div className="card-sub" style={{ marginBottom: 10 }}>Click to filter the list.</div>
          <div className="band-mini">
            {s.bands.map((b) => (
              <button key={b.key} className={`band-mini-item${bands.includes(b.key) ? ' on' : ''}`} onClick={() => toggle(b.key)}>
                <span className="band-letter" style={{ background: b.color, width: 28, height: 28 }}>{b.key}</span>
                <span className="band-mini-text"><b className="num">{fmtInt(b.count)}</b><span>{b.channel}</span></span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card mt">
        <div className="toolbar">
          <div className="search">
            <Search size={16} />
            <input className="input" placeholder="Search a business of the file…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="toggle-group">
            {['A', 'B', 'C', 'D'].map((b) => (
              <button key={b} className={bands.includes(b) ? 'on' : ''} onClick={() => toggle(b)}>Band {b}</button>
            ))}
          </div>
        </div>
        {error && <div className="card-pad"><ErrorBox error={error} /></div>}
        {!data && loading && <Loader />}
        {data && (
          <>
            <div className="table-wrap" style={{ opacity: loading ? 0.55 : 1 }}>
              <table>
                <thead>
                  <tr><th style={{ width: 70 }}>Rank</th><th>Business</th><th>Governorate</th><th style={{ width: 190 }}>Model score</th><th>Campaign</th><th>Contacts</th></tr>
                </thead>
                <tbody>
                  {data.items.map((r) => (
                    <tr key={r.id} className={selected === r.id ? 'selected' : ''} onClick={() => setSelected(r.id)}>
                      <td className="rank num">#{fmtInt(r.rank)}</td>
                      <td>
                        <div className="biz-name">{r.name}</div>
                        <div className="biz-cat">{r.category || titleCase(r.search_category || 'unknown activity')}</div>
                      </td>
                      <td>{r.governorate || '—'}</td>
                      <td><ScoreBar score={r.score} /></td>
                      <td>
                        <BandChip band={r.band} />
                        <div className="biz-cat">{s.bands.find((b) => b.key === r.band).channel}</div>
                      </td>
                      <td>
                        <div className="contact-icons">
                          <Phone size={16} className={r.phone ? 'on' : ''} />
                          <Mail size={16} className={r.email ? 'on' : ''} />
                          <Globe size={16} className={r.website ? 'on' : ''} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.items.length === 0 && <div className="empty">No business matches these filters.</div>}
            </div>
            <div className="pager">
              <span className="num">{fmtInt(data.total)} businesses · page {page} of {fmtInt(pages)}</span>
              <div className="pager-btns">
                <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /> Previous</button>
                <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={16} /></button>
              </div>
            </div>
          </>
        )}
      </div>

      {selected !== null && (
        <ProspectDrawer id={selected} onClose={() => setSelected(null)}
          load={(rowId) => api.batchRow(id, rowId)} context={`${fmtInt(report.rows_scored)} in the file`} />
      )}
    </>
  )
}

// The batch id is kept in the URL so a refresh shows the same results.
export default function BatchScoring() {
  const [params, setParams] = useSearchParams()
  const batchId = params.get('batch')
  const [report, setReport] = useState(null)
  const { data: restored, error } = useApi(() => (batchId && !report ? api.batchReport(batchId) : Promise.resolve(null)), [batchId])
  const current = report || restored

  const done = (r) => {
    setReport(r)
    setParams({ mode: 'batch', batch: r.batch_id }, { replace: true })
  }
  const reset = () => {
    setReport(null)
    setParams({ mode: 'batch' }, { replace: true })
  }

  if (current) return <Results key={current.batch_id} report={current} onReset={reset} />
  return (
    <>
      {batchId && error && <div className="error" style={{ marginBottom: 16 }}>{error.message}</div>}
      <div className="grid split-2-1">
        <Instructions />
        <Upload onDone={done} />
      </div>
    </>
  )
}
