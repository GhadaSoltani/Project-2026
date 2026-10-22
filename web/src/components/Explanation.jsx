import { ArrowRight } from 'lucide-react'
import { fmtPct, sigmoid } from '../lib/format'

// Diverging bar chart of SHAP contributions (log-odds). Positive factors push the
// score up (red, right), negative ones pull it down (blue, left).
export default function Explanation({ explanation, score }) {
  const { factors, base_value: base } = explanation
  const scale = Math.max(1, ...factors.map((f) => Math.abs(f.impact)))

  return (
    <div>
      <div className="explain-path">
        Average business <b>{fmtPct(sigmoid(base))}</b>
        <ArrowRight size={14} />
        {factors.length} factors
        <ArrowRight size={14} />
        This business <b>{fmtPct(score)}</b>
      </div>
      <div className="explain-head">
        <span>Factor and value</span>
        <span>Pushes the score down · up</span>
      </div>
      {factors.map((f) => {
        const width = (Math.abs(f.impact) / scale) * 50
        const positive = f.impact >= 0
        return (
          <div className="explain-row" key={f.factor}>
            <div>
              <div className="explain-label">{f.label}</div>
              <div className="explain-value" title={f.value}>
                {f.value}
              </div>
            </div>
            <div className="explain-axis">
              <div
                className="explain-bar"
                style={{
                  width: `${width}%`,
                  left: positive ? '50%' : `${50 - width}%`,
                  background: positive ? 'var(--pos)' : 'var(--neg)',
                  opacity: 0.35 + 0.65 * (Math.abs(f.impact) / scale),
                }}
              />
            </div>
            <div className="explain-num num" style={{ color: positive ? 'var(--pos)' : 'var(--neg)' }}>
              {positive ? '+' : '−'}
              {Math.abs(f.impact).toFixed(2)}
            </div>
          </div>
        )
      })}
      <div className="explain-legend">
        <span>
          <i style={{ background: 'var(--pos)' }} />
          raises the score
        </span>
        <span>
          <i style={{ background: 'var(--neg)' }} />
          lowers the score
        </span>
        <span>Values are SHAP contributions in log-odds, computed by LightGBM.</span>
      </div>
    </div>
  )
}
