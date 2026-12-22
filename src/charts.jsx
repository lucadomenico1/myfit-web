// Grafici semplici in SVG

/** Linea con punti; opzionale una seconda linea di tendenza */
export function LineChart({ points, trend, height = 160, color = 'var(--accent)', trendColor = 'var(--green)', unit = '', labels }) {
  if (!points.length) return null
  const W = 340, H = height, P = { l: 34, r: 8, t: 10, b: 20 }
  const all = [...points.map(p => p.y), ...(trend || []).map(p => p.y)]
  let min = Math.min(...all), max = Math.max(...all)
  if (max - min < 1) { min -= 1; max += 1 }
  const pad = (max - min) * 0.12; min -= pad; max += pad
  const xs = points.map(p => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs)
  const X = x => P.l + (x1 === x0 ? (W - P.l - P.r) / 2 : (x - x0) / (x1 - x0) * (W - P.l - P.r))
  const Y = y => P.t + (1 - (y - min) / (max - min)) * (H - P.t - P.b)
  const path = arr => arr.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')
  const ticks = [min + pad, (min + max) / 2, max - pad]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style="width:100%;height:auto;display:block">
      {ticks.map(t => <g><line x1={P.l} x2={W - P.r} y1={Y(t)} y2={Y(t)} stroke="var(--line)" stroke-width="1" />
        <text x={P.l - 5} y={Y(t) + 4} text-anchor="end" font-size="10" fill="var(--sub)">{Math.round(t * 10) / 10}</text></g>)}
      <path d={path(points)} fill="none" stroke={color} stroke-width={trend ? 1.4 : 2.2} stroke-linejoin="round" opacity={trend ? 0.55 : 1} />
      {points.length <= 40 && points.map(p => <circle cx={X(p.x)} cy={Y(p.y)} r={trend ? 2.2 : 3} fill={color} opacity={trend ? 0.6 : 1} />)}
      {trend && <path d={path(trend)} fill="none" stroke={trendColor} stroke-width="2.6" stroke-linejoin="round" />}
      {labels && <>
        <text x={P.l} y={H - 4} font-size="10" fill="var(--sub)">{labels[0]}</text>
        <text x={W - P.r} y={H - 4} font-size="10" fill="var(--sub)" text-anchor="end">{labels[1]}</text>
      </>}
    </svg>
  )
}

/** Barre verticali; goal = linea orizzontale facoltativa */
export function BarChart({ values, labels, height = 140, color = 'var(--accent)', goal, colorFor }) {
  const W = 340, H = height, P = { l: 6, r: 6, t: 10, b: 18 }
  const max = Math.max(1, goal || 0, ...values) * 1.1
  const n = values.length, bw = (W - P.l - P.r) / n
  const Y = v => P.t + (1 - v / max) * (H - P.t - P.b)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style="width:100%;height:auto;display:block">
      {values.map((v, i) => v > 0 && <rect x={P.l + i * bw + bw * 0.18} width={bw * 0.64} y={Y(v)} height={H - P.b - Y(v)} rx={Math.min(4, bw * 0.25)} fill={colorFor ? colorFor(v, i) : color} />)}
      {goal > 0 && <line x1={P.l} x2={W - P.r} y1={Y(goal)} y2={Y(goal)} stroke="var(--sub)" stroke-dasharray="4 4" stroke-width="1" />}
      {labels && labels.map((l, i) => l && <text x={P.l + i * bw + bw / 2} y={H - 4} font-size="10" fill="var(--sub)" text-anchor="middle">{l}</text>)}
    </svg>
  )
}

/** Anello di avanzamento */
export function Ring({ value, max, size = 120, stroke = 12, color = 'var(--accent)', children }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(1, max ? value / max : 0))
  const over = max && value > max
  return (
    <div style={`position:relative;width:${size}px;height:${size}px;flex:none`}>
      <svg width={size} height={size} style="transform:rotate(-90deg)">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--soft)" stroke-width={stroke} />
        {pct > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={over ? 'var(--red)' : color} stroke-width={stroke} stroke-linecap="round"
          stroke-dasharray={`${c * pct} ${c}`} style="transition:stroke-dasharray .4s" />}
      </svg>
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">{children}</div>
    </div>
  )
}

/** Barra orizzontale con etichetta */
export function MacroBar({ label, value, goal, color, unit = 'g' }) {
  const pct = goal ? Math.min(100, value / goal * 100) : 0
  return (
    <div style="margin-top:10px">
      <div class="row" style="justify-content:space-between;font-size:13px"><span>{label}</span><span class="muted">{Math.round(value)}{goal ? ` / ${goal}` : ''} {unit}</span></div>
      <div class="progress" style="margin-top:5px"><div style={`width:${pct}%;background:${value > (goal || Infinity) * 1.05 ? 'var(--red)' : color}`} /></div>
    </div>
  )
}
