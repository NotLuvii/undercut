// The tyre model from F1-Driver-Performance-Indicator (f1dpi/tyres.py): each compound starts at its own
// pace, loses a little every lap, and falls off a cliff once past its life.

export type Tyre = 'S' | 'M' | 'H' | 'I' | 'W'
export type Dry = 'S' | 'M' | 'H'
export const DRY: Dry[] = ['S', 'M', 'H']
export const TYRES: Tyre[] = ['S', 'M', 'H', 'I', 'W']

interface Compound { name: string; offset: number; wear: number; life: number; cold: number }

export const COMPOUND: Record<Tyre, Compound> = {
  S: { name: 'Soft', offset: 0, wear: 0.1, life: 15, cold: 0.1 },
  M: { name: 'Medium', offset: 0.4, wear: 0.055, life: 27, cold: 0.5 },
  H: { name: 'Hard', offset: 0.75, wear: 0.035, life: 40, cold: 1.1 },
  I: { name: 'Intermediate', offset: 0, wear: 0.04, life: 35, cold: 0.3 },
  W: { name: 'Full wet', offset: 0, wear: 0.03, life: 45, cold: 0.3 },
}
const CLIFF = 0.12

export const isDry = (t: Tyre): t is Dry => t === 'S' || t === 'M' || t === 'H'
export const lifeOf = (t: Tyre, wear: number) => COMPOUND[t].life / wear

/** Seconds lost this lap to the tyre, against a new soft, on a 90-second lap. `age` is in laps of normal driving. */
export function tyreCost(t: Tyre, age: number, wear: number): number {
  const c = COMPOUND[t]
  const over = Math.max(0, age - c.life / wear)
  return c.offset + c.wear * wear * age + CLIFF * over * over
}

/** Share of the lap time lost by running this tyre when the track is this wet (0 dry, 1 soaked). */
export function wetCost(t: Tyre, wet: number): number {
  if (isDry(t)) return Math.max(0, wet - 0.12) * 0.4
  if (t === 'I') return (0.06 * Math.max(0, 0.45 - wet)) / 0.45 + (0.1 * Math.max(0, wet - 0.7)) / 0.3
  return 0.02 + (0.1 * Math.max(0, 0.75 - wet)) / 0.75
}

export type Need = 'dry' | 'I' | 'W'
export function needFor(wet: number): Need {
  const d = wetCost('S', wet), i = wetCost('I', wet), w = wetCost('W', wet)
  return d <= i && d <= w ? 'dry' : i <= w ? 'I' : 'W'
}

export interface Stint { tyre: Dry; laps: number }
export interface Plan { stints: Stint[]; cost: number }

const sums = new Map<string, Float64Array>()
function sumsFor(t: Dry, wear: number): Float64Array {
  const key = t + wear
  let s = sums.get(key)
  if (!s) {
    s = new Float64Array(90)
    s[0] = 0
    for (let n = 1; n < 90; n++) s[n] = s[n - 1] + tyreCost(t, n - 1, wear) + (n === 1 ? COMPOUND[t].cold : 0)
    sums.set(key, s)
  }
  return s
}

const plans = new Map<string, Plan[]>()
/**
 * Every sensible way to run the remaining laps, quickest first, on an empty track. `used` is the dry
 * compounds already raced; `free` lifts the rule that two must be used (it goes once anyone runs wets).
 */
export function plansFor(laps: number, wearIn: number, pitLoss: number, used: string, free: boolean): Plan[] {
  const wear = Math.round(wearIn * 20) / 20
  const pit = Math.round(pitLoss * 2) / 2
  const key = `${laps}|${wear}|${pit}|${[...used].sort().join('')}|${free}`
  const hit = plans.get(key)
  if (hit) return hit
  const out: Plan[] = []
  const legal = (...t: Dry[]) => free || new Set([...used, ...t]).size >= 2
  const MIN = Math.min(5, laps)
  const cost = { S: sumsFor('S', wear), M: sumsFor('M', wear), H: sumsFor('H', wear) }
  for (const a of DRY) {
    if (legal(a)) out.push({ stints: [{ tyre: a, laps }], cost: cost[a][laps] })
    for (const b of DRY) {
      if (legal(a, b) && laps >= 2 * MIN) {
        let best = Infinity, at = 0
        for (let n = MIN; n <= laps - MIN; n++) {
          const c = cost[a][n] + cost[b][laps - n]
          if (c < best) { best = c; at = n }
        }
        out.push({ stints: [{ tyre: a, laps: at }, { tyre: b, laps: laps - at }], cost: best + pit })
      }
      for (const d of DRY) {
        if (!legal(a, b, d) || laps < 3 * MIN) continue
        let best = Infinity, p = 0, q = 0
        for (let n = MIN; n <= laps - 2 * MIN; n++)
          for (let m = MIN; m <= laps - n - MIN; m++) {
            const c = cost[a][n] + cost[b][m] + cost[d][laps - n - m]
            if (c < best) { best = c; p = n; q = m }
          }
        out.push({ stints: [{ tyre: a, laps: p }, { tyre: b, laps: q }, { tyre: d, laps: laps - p - q }], cost: best + 2 * pit })
      }
    }
  }
  out.sort((x, y) => x.cost - y.cost)
  plans.set(key, out)
  return out
}
