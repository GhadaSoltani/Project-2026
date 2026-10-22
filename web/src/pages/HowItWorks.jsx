import { Database, GitMerge, Layers, MapPinned, Tags, Target, TreeDeciduous } from 'lucide-react'
import { useMemo } from 'react'
import Chart from '../components/Chart'
import PuBaggingDemo from '../components/PuBaggingDemo'
import { ErrorBox, Loader, PageHead } from '../components/ui'
import { api } from '../lib/api'
import { fmtInt } from '../lib/format'
import { useApi } from '../lib/useApi'

const AXIS = { axisLine: { lineStyle: { color: '#d5d9df' } }, axisTick: { show: false },
  axisLabel: { color: '#737985' }, splitLine: { lineStyle: { color: '#f0f1f4' } } }
const METHOD_COLORS = ['#e30613', '#14161b', '#9aa0aa', '#f26b6f', '#3b6fd8']

function methodsOption(rows) {
  const ks = [...new Set(rows.map((r) => r.k))].sort((a, b) => a - b)
  const methods = [...new Set(rows.map((r) => r.method))]
  return {
    color: METHOD_COLORS,
    grid: { left: 50, right: 20, top: 62, bottom: 40 },
    legend: { top: 0, icon: 'circle', itemWidth: 9 },
    tooltip: { trigger: 'axis', valueFormatter: (v) => v.toFixed(3) },
    xAxis: { type: 'category', data: ks.map(fmtInt), name: 'Top-k businesses', nameLocation: 'middle', nameGap: 28, ...AXIS },
    yAxis: { type: 'value', ...AXIS },
    series: methods.map((m, i) => ({
      name: m, type: 'line', smooth: true, symbolSize: 7, lineStyle: { width: i === 0 ? 3.5 : 2 },
      data: ks.map((k) => rows.find((r) => r.method === m && r.k === k)?.recall ?? null),
    })),
  }
}

function stabilityOption(rows) {
  return {
    grid: { left: 50, right: 20, top: 20, bottom: 40 },
    tooltip: { trigger: 'axis', formatter: (p) => {
      const r = rows[p[0].dataIndex]
      return `Top ${fmtInt(r.k)}<br/>Recall ${r.recall_mean.toFixed(3)} ± ${r.recall_std.toFixed(3)}`
    } },
    xAxis: { type: 'category', data: rows.map((r) => fmtInt(r.k)), name: 'Top-k businesses', nameLocation: 'middle', nameGap: 28, ...AXIS },
    yAxis: { type: 'value', ...AXIS },
    series: [
      { type: 'line', stack: 'band', symbol: 'none', lineStyle: { opacity: 0 }, data: rows.map((r) => r.recall_mean - r.recall_std) },
      { type: 'line', stack: 'band', symbol: 'none', lineStyle: { opacity: 0 }, areaStyle: { color: 'rgba(227,6,19,0.15)' },
        data: rows.map((r) => 2 * r.recall_std) },
      { type: 'line', symbolSize: 8, lineStyle: { width: 3, color: '#e30613' }, itemStyle: { color: '#e30613' },
        data: rows.map((r) => r.recall_mean) },
    ],
  }
}

function importanceOption(rows) {
  const data = [...rows].reverse()
  return {
    grid: { left: 150, right: 50, top: 10, bottom: 20 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => `${(v * 100).toFixed(1)}%` },
    xAxis: { type: 'value', ...AXIS, axisLabel: { color: '#737985', formatter: (v) => `${Math.round(v * 100)}%` } },
    yAxis: { type: 'category', data: data.map((r) => r.label), ...AXIS, axisLabel: { color: '#3b404a' } },
    series: [{
      type: 'bar', barWidth: 14,
      data: data.map((r, i) => ({ value: r.share, itemStyle: { color: i >= data.length - 2 ? '#e30613' : '#14161b', borderRadius: [0, 4, 4, 0] } })),
      label: { show: true, position: 'right', color: '#737985', formatter: (p) => `${(p.value * 100).toFixed(1)}%` },
    }],
  }
}

export default function HowItWorks() {
  const { data: card, error } = useApi(api.model, [])
  const { data: summary } = useApi(api.summary, [])
  const options = useMemo(() => card && {
    methods: methodsOption(card.pu_methods),
    stability: stabilityOption(card.stability),
    importance: importanceOption(card.importance),
  }, [card])

  if (error) return <ErrorBox error={error} />
  if (!card) return <Loader />

  const steps = [
    { icon: MapPinned, title: 'Google Maps listings', text: `${summary ? fmtInt(summary.total) : '27,854'} businesses with category, location and contacts.` },
    { icon: GitMerge, title: 'Client cross-check', text: 'Entity linkage marks the known clients (P); all other businesses stay unlabeled (U).' },
    { icon: Layers, title: 'PU Bagging', text: '50 rounds: random subsets of U act as temporary negatives; out-of-bag scores are averaged.', hot: true },
    { icon: Tags, title: 'Working labels', text: 'Known clients plus businesses with a high PU score become the positive class.' },
    { icon: TreeDeciduous, title: 'LightGBM + calibration', text: `${card.n_trees} trees on ${card.features.length} Maps features, ${card.calibration} calibration.`, hot: true },
    { icon: Target, title: 'Scores and campaigns', text: 'Each business gets a score, a campaign band and an explanation.' },
  ]

  return (
    <div className="page">
      <PageHead
        eyebrow="How it works"
        title="From unlabeled listings to a ranked prospect list"
        lead="Only part of the clients can be identified among the businesses, and no business is a confirmed non-client. The model therefore learns from positive and unlabeled data (PU learning) before a single LightGBM classifier scores every business."
      />

      <div className="card card-pad">
        <div className="pipeline">
          {steps.map((s, i) => (
            <div key={s.title} className={`step${s.hot ? ' hot' : ''}`}>
              <div className="step-icon"><s.icon size={24} /></div>
              <div className="step-num">STEP {i + 1}</div>
              <div className="step-title">{s.title}</div>
              <div className="step-text">{s.text}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card card-pad mt">
        <div className="card-head">
          <div>
            <h2>PU Bagging, step by step</h2>
            <div className="card-sub">Press play: each round picks temporary negatives at random, and the hidden clients slowly turn red.</div>
          </div>
        </div>
        <PuBaggingDemo />
      </div>

      <div className="grid split-1-1 mt">
        <div className="card card-pad">
          <h2>Comparison of the PU methods</h2>
          <div className="card-sub">Recall of held-out clients hidden in the unlabeled set, among the top-k ranked businesses.</div>
          <Chart option={options.methods} height={320} />
        </div>
        <div className="card card-pad">
          <h2>Stability across random seeds</h2>
          <div className="card-sub">PU Bagging recall over five seeds: mean (line) and ± one standard deviation (band).</div>
          <Chart option={options.stability} height={320} />
        </div>
      </div>

      <div className="grid split-1-1 mt">
        <div className="card card-pad">
          <h2>What drives the score</h2>
          <div className="card-sub">Share of the mean absolute SHAP contribution of each factor over all businesses.</div>
          <Chart option={options.importance} height={320} />
        </div>
        <div className="card card-pad">
          <div className="card-head">
            <div>
              <h2>Model card</h2>
              <div className="card-sub">The trained bundle loaded by the API.</div>
            </div>
            <Database size={18} color="#737985" />
          </div>
          <dl className="spec">
            <dt>Classifier</dt><dd>{card.name} ({card.n_trees} trees)</dd>
            <dt>Learning rate</dt><dd>{card.params.learning_rate}</dd>
            <dt>Leaves per tree</dt><dd>{card.params.num_leaves}</dd>
            <dt>Class weight</dt><dd>scale_pos_weight = {card.params.scale_pos_weight?.toFixed(2)}</dd>
            <dt>Calibration</dt><dd>{card.calibration} regression</dd>
            <dt>Operating threshold</dt><dd>{card.operating_threshold}</dd>
            <dt>Label frequency c</dt>
            <dd>{card.priors.map((p) => `${p.estimator}: ${p.c_hat}`).join(' · ')}</dd>
          </dl>
          <div className="section-title mt">Model inputs</div>
          {card.features.map((f) => <span key={f} className="tag">{f}</span>)}
        </div>
      </div>
    </div>
  )
}
