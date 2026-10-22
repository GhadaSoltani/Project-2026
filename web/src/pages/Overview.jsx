import { Building2, Flame, PhoneCall, Target } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Chart from '../components/Chart'
import { ProspectMap } from '../components/Maps'
import ProspectDrawer from '../components/ProspectDrawer'
import { ErrorBox, Kpi, Loader, PageHead } from '../components/ui'
import { api } from '../lib/api'
import { BAND_COLORS, fmtInt, fmtPct, scoreColor, titleCase } from '../lib/format'
import { useApi } from '../lib/useApi'

const AXIS = { axisLine: { lineStyle: { color: '#d5d9df' } }, axisTick: { show: false },
  axisLabel: { color: '#737985' }, splitLine: { lineStyle: { color: '#f0f1f4' } } }

function histogramOption(summary) {
  const { edges, counts } = summary.histogram
  const labels = counts.map((_, i) => edges[i].toFixed(2))
  return {
    grid: { left: 50, right: 16, top: 30, bottom: 36 },
    tooltip: { trigger: 'axis', formatter: (p) =>
      `Score ${edges[p[0].dataIndex].toFixed(2)}–${edges[p[0].dataIndex + 1].toFixed(2)}<br/><b>${fmtInt(p[0].value)}</b> businesses` },
    xAxis: { type: 'category', data: labels, name: 'Model score', nameLocation: 'middle', nameGap: 26, ...AXIS },
    yAxis: { type: 'log', logBase: 10, min: 10, ...AXIS, axisLabel: { color: '#737985', formatter: (v) => fmtInt(v) } },
    series: [{
      type: 'bar', barCategoryGap: '12%',
      data: counts.map((c, i) => ({ value: c, itemStyle: { color: scoreColor(edges[i]), borderRadius: [4, 4, 0, 0] } })),
      markLine: {
        symbol: 'none', label: { formatter: 'Operating threshold 0.70', color: '#14161b', fontWeight: 600 },
        lineStyle: { color: '#14161b', type: 'dashed' }, data: [{ xAxis: '0.70' }],
      },
    }],
  }
}

function governorateOption(summary) {
  const rows = summary.by_governorate.slice(0, 12).reverse()
  const series = ['a', 'b', 'c'].map((k) => ({
    name: `Campaign ${k.toUpperCase()}`, type: 'bar', stack: 'bands', barWidth: 14,
    itemStyle: { color: BAND_COLORS[k.toUpperCase()] }, data: rows.map((r) => r[k]),
  }))
  return {
    grid: { left: 96, right: 20, top: 34, bottom: 20 },
    legend: { top: 0, icon: 'circle', itemWidth: 9, textStyle: { color: '#3b404a' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: { type: 'value', ...AXIS },
    yAxis: { type: 'category', data: rows.map((r) => r.governorate), ...AXIS },
    series,
  }
}

function categoryOption(summary) {
  const rows = [...summary.by_search_category].reverse()
  return {
    grid: { left: 150, right: 60, top: 10, bottom: 20 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (p) => {
      const r = rows[p[0].dataIndex]
      return `<b>${titleCase(r.search_category)}</b><br/>Mean score ${r.mean_score.toFixed(2)}<br/>${fmtInt(r.priority)} of ${fmtInt(r.total)} on the priority list`
    } },
    xAxis: { type: 'value', max: 1, ...AXIS },
    yAxis: { type: 'category', data: rows.map((r) => titleCase(r.search_category)), ...AXIS,
      axisLabel: { color: '#3b404a', fontSize: 11.5 } },
    series: [{
      type: 'bar', barWidth: 10,
      data: rows.map((r) => ({ value: r.mean_score, itemStyle: { color: scoreColor(r.mean_score), borderRadius: [0, 4, 4, 0] } })),
      label: { show: true, position: 'right', color: '#737985', fontSize: 11, formatter: (p) => p.value.toFixed(2) },
    }],
  }
}

export default function Overview() {
  const navigate = useNavigate()
  const [showAll, setShowAll] = useState(false)
  const [selected, setSelected] = useState(null)
  const { data: summary, error } = useApi(api.summary, [])
  const { data: map } = useApi(() => api.map(showAll ? 0 : 0.15), [showAll])
  const onSelect = useCallback((id) => setSelected(id), [])

  const options = useMemo(() => summary && {
    histogram: histogramOption(summary),
    governorates: governorateOption(summary),
    categories: categoryOption(summary),
  }, [summary])

  if (error) return <ErrorBox error={error} />
  if (!summary) return <Loader label="Scoring the businesses…" />

  const addressed = summary.bands.filter((b) => b.key !== 'D')
  const addressedTotal = addressed.reduce((s, b) => s + b.count, 0)
  const addressedPhone = addressed.reduce((s, b) => s + b.with_phone, 0)
  const bandA = summary.bands[0]

  return (
    <div className="page">
      <PageHead
        eyebrow="Command center"
        title={`${fmtInt(summary.total)} Tunisian businesses, ranked`}
        lead="Every Google Maps business is scored by the LightGBM model trained on PU Bagging labels. The score tells the sales team where to look first, and the campaign bands tell it which channel to use."
      />

      <div className="grid kpis">
        <Kpi icon={Building2} label="Businesses scored" value={fmtInt(summary.total)}
          note={`${summary.governorates} governorates · ${summary.search_categories} search categories`} />
        <Kpi icon={Target} label="Priority list (score ≥ 0.70)" value={fmtInt(summary.above_threshold)}
          note={`${fmtPct(summary.above_threshold / summary.total)} of the base`} accent />
        <Kpi icon={Flame} label="Campaign A" value={fmtInt(bandA.count)} note={bandA.channel} />
        <Kpi icon={PhoneCall} label="Reachable by phone" value={fmtPct(addressedPhone / addressedTotal)}
          note={`of the ${fmtInt(addressedTotal)} businesses in campaigns A to C`} />
      </div>

      <div className="grid split-2-1">
        <div className="card">
          <div className="card-pad card-head" style={{ marginBottom: 0 }}>
            <div>
              <h2>Where the prospects are</h2>
              <div className="card-sub">Click a point to open the business. {map ? fmtInt(map.points.length) : '…'} points shown.</div>
            </div>
            <div className="toggle-group">
              <button className={!showAll ? 'on' : ''} onClick={() => setShowAll(false)}>Campaigns A–C</button>
              <button className={showAll ? 'on' : ''} onClick={() => setShowAll(true)}>All businesses</button>
            </div>
          </div>
          {map ? <ProspectMap points={map.points} onSelect={onSelect} /> : <Loader />}
        </div>

        <div className="card card-pad">
          <div className="card-head">
            <div>
              <h2>Campaign bands</h2>
              <div className="card-sub">The cost of the channel follows the expected yield.</div>
            </div>
          </div>
          <div className="band-list">
            {summary.bands.map((b) => (
              <div key={b.key} className="band-row" onClick={() => navigate(`/prospects?bands=${b.key}`)}>
                <div className="band-letter" style={{ background: b.color }}>{b.key}</div>
                <div>
                  <div className="band-title">
                    {b.label} <span className="band-share">· score {b.lower.toFixed(2)}{b.key === 'A' ? '+' : `–${b.upper.toFixed(2)}`}</span>
                  </div>
                  <div className="band-channel">{b.channel}</div>
                </div>
                <div className="band-count num">
                  {fmtInt(b.count)}
                  <div className="band-share">{fmtPct(b.share)}</div>
                </div>
                <div className="band-meter">
                  <span style={{ width: `${Math.max(b.share * 100, 1)}%`, background: b.color }} />
                </div>
              </div>
            ))}
          </div>
          <div className="map-legend mt">
            {summary.bands.map((b) => (
              <span key={b.key}><i style={{ background: b.color }} />{b.key}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="grid split-1-1 mt">
        <div className="card card-pad">
          <h2>Score distribution</h2>
          <div className="card-sub">Number of businesses per score interval (log scale).</div>
          <Chart option={options.histogram} height={300} />
        </div>
        <div className="card card-pad">
          <h2>Governorates with the most prospects</h2>
          <div className="card-sub">Businesses in campaigns A, B and C, top 12 governorates.</div>
          <Chart option={options.governorates} height={300} />
        </div>
      </div>

      <div className="card card-pad mt">
        <h2>Which activities look like clients</h2>
        <div className="card-sub">Mean model score of each Google Maps search category.</div>
        <Chart option={options.categories} height={760} />
      </div>

      {selected !== null && <ProspectDrawer id={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
