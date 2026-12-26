import type { Track } from './race'
import type { Tyre } from './tyres'
import { COMPOUND } from './tyres'

export const TYRE_COLOUR: Record<Tyre, string> = { S: '#ff4b41', M: '#ffd12e', H: '#ffffff', I: '#43d15c', W: '#4aa8ff' }
export const MINE = ['#ff8fb8', '#ffd3e2']
const RIVAL = '#7fa698'

export const tyreIcon = (t: Tyre, size = 18) =>
  `<svg class="tyre" width="${size}" height="${size}" viewBox="0 0 20 20" role="img" aria-label="${COMPOUND[t].name}"><circle cx="10" cy="10" r="9.5" fill="#06120f"/><circle cx="10" cy="10" r="7" fill="none" stroke="${TYRE_COLOUR[t]}" stroke-width="2.4"/><text x="10" y="13.1" text-anchor="middle" font-size="8.6" font-weight="800" fill="${TYRE_COLOUR[t]}">${t}</text></svg>`

export const outline = (t: Track) => `M${t.points.map((p) => p.map((n) => Math.round(n)).join(' ')).join('L')}Z`

const lengths = new Map<string, number[]>()
/** The point a given share of the way round the lap, and the direction of travel there. */
export function along(t: Track, f: number): [number, number, number, number] {
  let cum = lengths.get(t.id)
  const P = t.points, n = P.length
  if (!cum) {
    cum = [0]
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])) }
    lengths.set(t.id, cum)
  }
  const d = (((f % 1) + 1) % 1) * cum[n]
  let lo = 0, hi = n
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m }
  const a = P[lo], b = P[(lo + 1) % n], seg = cum[lo + 1] - cum[lo] || 1, k = (d - cum[lo]) / seg
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, (b[0] - a[0]) / seg, (b[1] - a[1]) / seg]
}

export function fit(cv: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] {
  const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
  const g = cv.getContext('2d')!
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  return [g, w, h]
}

export interface Dot { f: number; mine: number; code: string; pit: boolean }
export function drawMap(cv: HTMLCanvasElement, t: Track, dots: Dot[], wet: number, flag: string | null) {
  const [g, w, h] = fit(cv), pad = 34
  const turn = w / h > 1.25 && t.h > t.w * 1.15 // lay tall circuits on their side when there's room
  const tw = turn ? t.h : t.w, th = turn ? t.w : t.h
  const k = Math.min((w - pad * 2) / tw, (h - pad * 2) / th)
  const ox = (w - tw * k) / 2, oy = (h - th * k) / 2
  const at = (x: number, y: number): [number, number] => (turn ? [ox + y * k, oy + (t.w - x) * k] : [ox + x * k, oy + y * k])
  g.lineJoin = g.lineCap = 'round'
  g.beginPath()
  t.points.forEach((p, i) => { const [x, y] = at(p[0], p[1]); i ? g.lineTo(x, y) : g.moveTo(x, y) })
  g.closePath()
  g.strokeStyle = flag ? '#ffd12e' : '#06120f'; g.lineWidth = 15; g.stroke()
  g.strokeStyle = wet > 0.1 ? `rgb(${40 + 20 * wet},${70 + 60 * wet},${90 + 110 * wet})` : '#2a3431'; g.lineWidth = 11; g.stroke()
  const [sx, sy, dx, dy] = along(t, 0), [x0, y0] = at(sx, sy), [x1, y1] = at(sx - dy * 10, sy + dx * 10), m = Math.hypot(x1 - x0, y1 - y0)
  const nx = (x1 - x0) / m, ny = (y1 - y0) / m
  g.strokeStyle = '#eaf4ef'; g.lineWidth = 3
  g.beginPath(); g.moveTo(x0 - nx * 10, y0 - ny * 10); g.lineTo(x0 + nx * 10, y0 + ny * 10); g.stroke()
  for (const d of [...dots].sort((a, b) => (a.mine < 0 ? 0 : 1) - (b.mine < 0 ? 0 : 1))) {
    const [px, py] = along(t, d.f)
    let [x, y] = at(px, py)
    if (d.pit) { x += nx * 16; y += ny * 16 }
    g.beginPath(); g.arc(x, y, d.mine < 0 ? 4.5 : 8, 0, 7)
    g.fillStyle = d.mine < 0 ? RIVAL : MINE[d.mine]; g.fill()
    g.strokeStyle = '#06120f'; g.lineWidth = 2; g.stroke()
    if (d.mine >= 0) {
      g.font = '700 13px "Archivo Variable"'; g.textBaseline = 'middle'
      const right = x < w - 90
      g.textAlign = right ? 'left' : 'right'
      g.lineWidth = 4; g.strokeStyle = '#0d3a2f'
      const lx = x + (right ? 13 : -13), ly = y + (d.mine ? 14 : -12) // one label above, one below, so they never collide
      g.strokeText(d.code, lx, ly); g.fillStyle = MINE[d.mine]; g.fillText(d.code, lx, ly)
    }
  }
}

export interface Line { mine: number; code: string; gaps: number[]; stops: { lap: number; tyre: Tyre }[] }
/** The race so far: every car's gap to the leader, lap by lap. */
export function drawTrace(cv: HTMLCanvasElement, lines: Line[], laps: number, flags: (string | null)[], upTo: number) {
  const [g, w, h] = fit(cv), L = 34, R = 12, T = 8, B = 22
  const own = lines.filter((l) => l.mine >= 0).flatMap((l) => l.gaps)
  const max = Math.max(20, Math.min(110, Math.max(...own, 0) * 1.25))
  const X = (lap: number) => L + ((w - L - R) * lap) / laps, Y = (gap: number) => T + ((h - T - B) * gap) / max
  g.font = '500 11px "Archivo Variable"'; g.textBaseline = 'middle'
  for (let lap = 1; lap <= upTo; lap++) if (flags[lap]) { g.fillStyle = 'rgba(255,209,46,.2)'; g.fillRect(X(lap - 1), T, X(1) - X(0) + 0.5, h - T - B) }
  const step = max > 60 ? 20 : max > 30 ? 10 : 5
  g.textAlign = 'right'
  for (let s = 0; s <= max; s += step) { g.fillStyle = '#a9c8bc'; g.fillText(String(s), L - 7, Y(s)); g.fillStyle = 'rgba(234,244,239,.09)'; g.fillRect(L, Y(s), w - L - R, 1) }
  g.textAlign = 'center'; g.fillStyle = '#a9c8bc'
  for (let lap = 10; lap <= laps; lap += 10) g.fillText(String(lap), X(lap), h - B / 2 + 2)
  g.save(); g.beginPath(); g.rect(L, 0, w - L, h - B); g.clip(); g.lineJoin = 'round'
  for (const l of [...lines].sort((a, b) => a.mine - b.mine)) {
    g.beginPath(); l.gaps.forEach((s, i) => (i ? g.lineTo(X(i), Y(s)) : g.moveTo(X(i), Y(s))))
    g.strokeStyle = l.mine < 0 ? 'rgba(127,166,152,.4)' : MINE[l.mine]; g.lineWidth = l.mine < 0 ? 1 : 2.5; g.stroke()
    if (l.mine >= 0) for (const s of l.stops) if (s.lap < l.gaps.length) {
      g.beginPath(); g.arc(X(s.lap), Y(l.gaps[s.lap]), 5, 0, 7); g.fillStyle = '#06120f'; g.fill(); g.strokeStyle = TYRE_COLOUR[s.tyre]; g.lineWidth = 2.5; g.stroke()
    }
  }
  g.restore()
}
