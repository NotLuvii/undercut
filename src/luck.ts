// Every random number is looked up by what it is for (which car, which lap, which kind of luck),
// not drawn in turn. Changing one call therefore changes nothing else about the race.

export const enum Luck {
  Form, DayWear, CarWear, Quali, Lap, Start, Pass, PassGap, Stop, SlowStop, SlowBy, Puncture,
  PlanPick, WetBias, Cover, RainHappens, RainAt, RainFor, RainLevel, RainStart, DryRate, Retire, RetireAt,
  Safety, SafetyKind, SafetyFor, Forecast, FutureRain, FutureShift, Mistake,
}

export function luck(seed: number, kind: Luck, a = 0, b = 0, c = 0): number {
  let h = seed | 0
  for (const k of [kind + 1, a + 101, b + 1009, c + 10007]) {
    h = Math.imul(h ^ k, 0x9e3779b1)
    h ^= h >>> 15
    h = Math.imul(h, 0x85ebca6b)
    h ^= h >>> 13
  }
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** Normally distributed, mean 0 and spread 1. */
export function bell(seed: number, kind: Luck, a = 0, b = 0, c = 0): number {
  const u = Math.max(1e-12, luck(seed, kind, a, b, c * 2 + 500))
  const v = luck(seed, kind, a, b, c * 2 + 501)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

export const between = (x: number, lo: number, hi: number) => lo + x * (hi - lo)
export const intBetween = (x: number, lo: number, hi: number) => Math.floor(lo + x * (hi - lo + 1))
