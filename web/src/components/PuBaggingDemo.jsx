import { Play, RotateCcw, SkipForward } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

// Illustration of PU Bagging on synthetic 2-D points (not the real data):
// red = known clients (P); the unlabeled set (U) secretly mixes hidden clients and
// true non-clients. Each round samples part of U as temporary negatives, fits a tiny
// classifier, and scores the businesses left out of the sample (out-of-bag).

function rng(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

function gaussian(rand, mx, my, spread) {
  const u = Math.max(rand(), 1e-9)
  const r = Math.sqrt(-2 * Math.log(u)) * spread
  const t = 2 * Math.PI * rand()
  return [Math.min(0.97, Math.max(0.03, mx + r * Math.cos(t))), Math.min(0.95, Math.max(0.05, my + r * Math.sin(t)))]
}

function makePoints() {
  const rand = rng(7)
  const pts = []
  for (let i = 0; i < 16; i++) pts.push({ xy: gaussian(rand, 0.74, 0.34, 0.07), known: true, client: true })
  for (let i = 0; i < 22; i++) pts.push({ xy: gaussian(rand, 0.7, 0.38, 0.1), known: false, client: true })
  for (let i = 0; i < 130; i++) {
    const c = rand() < 0.5 ? [0.28, 0.6] : [0.45, 0.72]
    pts.push({ xy: gaussian(rand, c[0], c[1], 0.16), known: false, client: false })
  }
  return pts
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const centroid = (list) => [list.reduce((s, p) => s + p.xy[0], 0) / list.length, list.reduce((s, p) => s + p.xy[1], 0) / list.length]

export default function PuBaggingDemo() {
  const points = useMemo(makePoints, [])
  const unlabeled = useMemo(() => points.map((p, i) => i).filter((i) => !points[i].known), [points])
  const sampler = useRef(rng(42))
  const canvas = useRef(null)
  const [state, setState] = useState({ rounds: 0, sums: {}, counts: {}, sample: new Set() })
  const [playing, setPlaying] = useState(false)

  const round = useCallback(() => {
    setState((prev) => {
      const rand = sampler.current
      const sample = new Set([...unlabeled].sort(() => rand() - 0.5).slice(0, 32))
      const posC = centroid(points.filter((p) => p.known))
      const negC = centroid([...sample].map((i) => points[i]))
      const sums = { ...prev.sums }
      const counts = { ...prev.counts }
      unlabeled.forEach((i) => {
        if (sample.has(i)) return
        const s = 1 / (1 + Math.exp(-14 * (dist(points[i].xy, negC) - dist(points[i].xy, posC))))
        sums[i] = (sums[i] || 0) + s
        counts[i] = (counts[i] || 0) + 1
      })
      return { rounds: prev.rounds + 1, sums, counts, sample }
    })
  }, [points, unlabeled])

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(round, 450)
    return () => clearInterval(timer)
  }, [playing, round])

  useEffect(() => {
    if (state.rounds >= 50) setPlaying(false)
  }, [state.rounds])

  const scoreOf = (i) => (state.counts[i] ? state.sums[i] / state.counts[i] : null)

  useEffect(() => {
    const el = canvas.current
    const dpr = window.devicePixelRatio || 1
    const w = el.clientWidth
    const h = el.clientHeight
    el.width = w * dpr
    el.height = h * dpr
    const ctx = el.getContext('2d')
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, w, h)
    points.forEach((p, i) => {
      const [x, y] = [p.xy[0] * w, p.xy[1] * h]
      const s = scoreOf(i)
      ctx.beginPath()
      ctx.arc(x, y, p.known ? 6.5 : 5.5, 0, 2 * Math.PI)
      if (p.known) ctx.fillStyle = '#e30613'
      else if (s === null) ctx.fillStyle = '#c9cdd3'
      else {
        const t = Math.max(0, Math.min(1, (s - 0.2) / 0.7))
        ctx.fillStyle = `rgb(${Math.round(201 + (227 - 201) * t)}, ${Math.round(205 - 199 * t)}, ${Math.round(211 - 192 * t)})`
      }
      ctx.fill()
      if (state.sample.has(i)) {
        ctx.lineWidth = 2
        ctx.strokeStyle = '#3b6fd8'
        ctx.stroke()
      }
      if (p.known) {
        ctx.lineWidth = 2
        ctx.strokeStyle = '#fff'
        ctx.stroke()
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, points])

  const scored = unlabeled.filter((i) => scoreOf(i) !== null)
  const top = [...scored].sort((a, b) => scoreOf(b) - scoreOf(a)).slice(0, 22)
  const found = top.filter((i) => points[i].client).length
  const avg = (ids) => (ids.length ? ids.reduce((s, i) => s + scoreOf(i), 0) / ids.length : 0)
  const hidden = scored.filter((i) => points[i].client)
  const others = scored.filter((i) => !points[i].client)

  return (
    <div className="pu-demo">
      <canvas ref={canvas} className="pu-canvas" />
      <div className="pu-side">
        <div className="legend-dots">
          <span><i style={{ background: '#e30613', boxShadow: '0 0 0 2px #fff, 0 0 0 3px #e30613' }} />Known client (P)</span>
          <span><i style={{ background: '#c9cdd3' }} />Unlabeled business (U), not scored yet</span>
          <span><i style={{ background: '#fff', border: '2px solid #3b6fd8' }} />Temporary negative in this round</span>
          <span><i style={{ background: 'linear-gradient(90deg, #c9cdd3, #e30613)' }} />Average out-of-bag score</span>
        </div>
        <div>
          <div className="pu-stat"><span>Rounds run</span><b className="num">{state.rounds} / 50</b></div>
          <div className="pu-stat"><span>Hidden clients in the top 22 of U</span><b className="num">{state.rounds ? `${found} / 22` : '–'}</b></div>
          <div className="pu-stat"><span>Mean score, hidden clients</span><b className="num">{state.rounds ? avg(hidden).toFixed(2) : '–'}</b></div>
          <div className="pu-stat"><span>Mean score, non-clients</span><b className="num">{state.rounds ? avg(others).toFixed(2) : '–'}</b></div>
        </div>
        <div className="switches">
          <button className="btn primary" onClick={() => setPlaying((p) => !p)} disabled={state.rounds >= 50}>
            <Play size={15} /> {playing ? 'Pause' : 'Play'}
          </button>
          <button className="btn" onClick={round} disabled={state.rounds >= 50}><SkipForward size={15} /> 1 round</button>
          <button className="btn ghost" onClick={() => { setPlaying(false); sampler.current = rng(42); setState({ rounds: 0, sums: {}, counts: {}, sample: new Set() }) }}>
            <RotateCcw size={15} /> Reset
          </button>
        </div>
        <div className="card-sub">Synthetic points for illustration. The real model runs the same procedure with 50 LightGBM classifiers.</div>
      </div>
    </div>
  )
}
