import { Factory, Landmark, MapPin, TrendingUp, Users } from 'lucide-react'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import Chart from '../components/Chart'
import { ErrorBox, Kpi, Loader, PageHead } from '../components/ui'
import { api } from '../lib/api'
import { fmtInt } from '../lib/format'
import { useApi } from '../lib/useApi'

const AXIS = { axisLine: { lineStyle: { color: '#d5d9df' } }, axisTick: { show: false },
  axisLabel: { color: '#737985' }, splitLine: { lineStyle: { color: '#f0f1f4' } } }

// The RNE market is drawn in slate, the prospects of the model in Ooredoo red.
const MARKET = '#3b404a'
const MARKET_LIGHT = '#aab0ba'
const PROSPECTS = '#e30613'

const pct = (v) => `${v.toFixed(1)}%`
const pp = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} pp`

function sectorOption(sectors) {
  const rows = [...sectors].reverse()
  return {
    grid: { left: 150, right: 52, top: 6, bottom: 24 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (p) => `<b>${rows[p[0].dataIndex].sector}</b><br/>${pct(p[0].value)} of the new companies` },
    xAxis: { type: 'value', ...AXIS, axisLabel: { color: '#737985', formatter: '{value}%' } },
    yAxis: { type: 'category', data: rows.map((r) => r.sector), ...AXIS, axisLabel: { color: '#3b404a' } },
    series: [{
      type: 'bar', barWidth: 14,
      data: rows.map((r, i) => ({ value: r.share,
        itemStyle: { color: i >= rows.length - 2 ? MARKET : MARKET_LIGHT, borderRadius: [0, 4, 4, 0] } })),
      label: { show: true, position: 'right', color: '#3b404a', fontSize: 11.5, formatter: (p) => pct(p.value) },
    }],
  }
}

function momentumOption(sectors) {
  const rows = [...sectors].reverse()
  return {
    grid: { left: 150, right: 56, top: 6, bottom: 24 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (p) => `<b>${rows[p[0].dataIndex].sector}</b><br/>${pp(p[0].value)} between 2023 and 2025` },
    xAxis: { type: 'value', min: -3, max: 4, interval: 1, ...AXIS,
      axisLabel: { color: '#737985', formatter: (v) => `${v > 0 ? '+' : ''}${v}` } },
    yAxis: { type: 'category', data: rows.map((r) => r.sector), ...AXIS, axisLabel: { color: '#3b404a' } },
    series: [{
      type: 'bar', barWidth: 14,
      data: rows.map((r) => ({
        value: r.change_pp,
        itemStyle: { color: r.change_pp > 0 ? PROSPECTS : '#c9cdd3',
          borderRadius: r.change_pp > 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] },
        label: { position: r.change_pp > 0 ? 'right' : 'left' },
      })),
      label: { show: true, color: '#3b404a', fontSize: 11.5, formatter: (p) => pp(p.value) },
    }],
  }
}

function coverageOption(governorates) {
  const rows = [...governorates].reverse()
  return {
    grid: { left: 92, right: 46, top: 34, bottom: 20 },
    legend: { top: 0, icon: 'circle', itemWidth: 9, textStyle: { color: '#3b404a' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (p) => {
      const r = rows[p[0].dataIndex]
      return `<b>${r.governorate}</b><br/>New companies (RNE): ${pct(r.share)}`
        + `<br/>Prospects A–C: ${pct(r.prospect_share)} (${fmtInt(r.prospects)})<br/>Difference: ${pp(r.gap_pp)}`
    } },
    xAxis: { type: 'value', ...AXIS, axisLabel: { color: '#737985', formatter: '{value}%' } },
    yAxis: { type: 'category', data: rows.map((r) => r.governorate), ...AXIS, axisLabel: { color: '#3b404a' } },
    series: [
      { name: 'New companies (RNE, 2023–2025)', type: 'bar', barWidth: 6, barGap: '25%',
        itemStyle: { color: MARKET, borderRadius: [0, 3, 3, 0] }, data: rows.map((r) => r.share) },
      { name: 'Prospects in campaigns A–C (model)', type: 'bar', barWidth: 6,
        itemStyle: { color: PROSPECTS, borderRadius: [0, 3, 3, 0] }, data: rows.map((r) => r.prospect_share) },
    ],
  }
}

export default function Market() {
  const navigate = useNavigate()
  const { data, error } = useApi(api.market, [])

  const options = useMemo(() => data && {
    sectors: sectorOption(data.sectors),
    momentum: momentumOption(data.sectors),
    coverage: coverageOption(data.governorates),
  }, [data])

  if (error) return <ErrorBox error={error} />
  if (!data) return <Loader label="Loading the market study…" />

  const [first, second] = data.sectors
  const rising = data.sectors.reduce((best, s) => (s.change_pp > best.change_pp ? s : best))
  const greaterTunis = data.governorates.filter((g) => g.greater_tunis).reduce((s, g) => s + g.share, 0)
  const underCovered = data.governorates.filter((g) => g.gap_pp <= -0.5)
    .sort((a, b) => a.gap_pp - b.gap_pp).slice(0, 5)

  return (
    <div className="page">
      <PageHead
        eyebrow="Market analysis · RNE"
        title="Where new companies are created"
        lead="Results of the RNE market study: companies registered between 2023 and 2025, classified into eight sectors. Next to the prospects of the model, the market shows the team where to deploy, while the ranked list shows whom to contact first."
      />

      <div className="grid kpis">
        <Kpi icon={Factory} label="Two leading sectors" value={pct(first.share + second.share)}
          note={`${first.sector} and ${second.sector}`} accent />
        <Kpi icon={TrendingUp} label="Fastest-growing sector" value={pp(rising.change_pp)}
          note={`${rising.sector}, share 2023 → 2025`} />
        <Kpi icon={Landmark} label="Greater Tunis" value={pct(greaterTunis)}
          note="of new companies: Tunis, Ariana, Ben Arous, Manouba" />
        <Kpi icon={Users} label="Prospects compared" value={fmtInt(data.prospects_total)}
          note="businesses in campaigns A–C, by governorate" />
      </div>

      <div className="grid split-1-1">
        <div className="card card-pad">
          <h2>New companies by sector</h2>
          <div className="card-sub">Share of the companies registered between 2023 and 2025.</div>
          <Chart option={options.sectors} height={290} />
        </div>
        <div className="card card-pad">
          <h2>Sector momentum</h2>
          <div className="card-sub">Change of the share of new registrations, 2023 → 2025.</div>
          <Chart option={options.momentum} height={290} />
        </div>
      </div>

      <div className="grid split-2-1 mt">
        <div className="card card-pad">
          <h2>Market and prospects by governorate</h2>
          <div className="card-sub">Share of the new companies in the RNE next to the share of the prospects of the model.</div>
          <Chart option={options.coverage} height={560} />
        </div>
        <div className="card card-pad">
          <div className="card-head">
            <div>
              <h2>Under-covered governorates</h2>
              <div className="card-sub">Fewer prospects than their weight in the market: enrich the base or plan field visits.</div>
            </div>
          </div>
          <div className="band-list">
            {underCovered.map((g) => (
              <div key={g.governorate} className="band-row"
                onClick={() => navigate(`/prospects?governorate=${encodeURIComponent(g.governorate)}`)}>
                <div className="band-letter" style={{ background: MARKET }}><MapPin size={16} /></div>
                <div>
                  <div className="band-title">{g.governorate}</div>
                  <div className="band-channel">Market {pct(g.share)} · prospects {pct(g.prospect_share)}</div>
                </div>
                <div className="band-count num" style={{ color: PROSPECTS }}>
                  {pp(g.gap_pp)}
                  <div className="band-share">{fmtInt(g.prospects)} prospects</div>
                </div>
              </div>
            ))}
          </div>
          <p className="notes" style={{ listStyle: 'none', paddingLeft: 0 }}>
            Source: {data.source}
          </p>
        </div>
      </div>
    </div>
  )
}
