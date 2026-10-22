export const BAND_COLORS = { A: '#e30613', B: '#f26b6f', C: '#f6b3b5', D: '#c9cdd3' }

export const fmtInt = (n) => (n ?? 0).toLocaleString('en-US')
export const fmtPct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`
export const fmtScore = (x) => (x ?? 0).toFixed(2)

export function scoreColor(score) {
  if (score >= 0.8) return BAND_COLORS.A
  if (score >= 0.5) return BAND_COLORS.B
  if (score >= 0.15) return BAND_COLORS.C
  return BAND_COLORS.D
}

export const sigmoid = (x) => 1 / (1 + Math.exp(-x))

export function titleCase(text) {
  return (text || '').replace(/\b\w/g, (c) => c.toUpperCase())
}
