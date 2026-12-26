import { anotherFuture, grid, LEVEL_TEAM, pitWall, placeOf, runOn, trackOf, type Flag, type Order, type Race, type Script, type Setup, type Strategist } from './race'
import { DRY, isDry, type Tyre } from './tyres'

/** Everything the player did: orders by lap, then by car. */
export type Log = Record<number, Record<number, Order>>
export interface Played { setup: Setup; script: Script; start: Record<number, Tyre>; log: Log; states: Race[] }

export type Verdict = 'right-paid' | 'right-unlucky' | 'wrong-lucky' | 'wrong-cost' | 'even'
/** `wait` is laps after the call; below zero, it means stopping that much earlier. */
export interface Option { tyre: Tyre | null; wait: number; average: number; here: number }
export interface Call {
  car: number; lap: number; kind: 'stop' | 'stayed'; tyre: Tyre | null; flag: Flag; rain: boolean
  chosen: Option; best: Option
  /** Finishing place in this very race, had the stop come on each of these laps instead. */
  curve: { lap: number; place: number }[]
  /** Average places won (+) or lost (−) by the call, on what could be known then. */
  judgement: number
  /** Places won or lost by it in this race, as luck had it. */
  outcome: number
  verdict: Verdict
}
export interface Par { car: number; place: number; average: number; autopilot: number }

export const ownCars = (s: Setup) => [LEVEL_TEAM[s.level] * 2, LEVEL_TEAM[s.level] * 2 + 1]

/** Follows the log for your cars, and lets the other pit walls think for themselves. */
export function follow(setup: Setup, script: Script, log: Log): Strategist {
  const own = ownCars(setup), rivals = pitWall(setup, script)
  return (race, car) => (own.includes(car.id) ? log[race.lap]?.[car.id] : rivals(race, car))
}

export function replay(p: Played, log: Log, from = 0): Race {
  return runOn(p.setup, p.script, from ? p.states[from] : grid(p.setup, p.start), follow(p.setup, p.script, log))
}

function withStop(log: Log, car: number, from: number | null, to: number, tyre: Tyre): Log {
  const next: Log = structuredClone(log)
  if (from !== null && next[from]?.[car]) delete next[from][car].box
  next[to] = { ...next[to], [car]: { ...next[to]?.[car], box: tyre } }
  return next
}

/** How an ordinary pit wall would have done with your cars: in this race, and on average over many. */
export function par(p: Played, runs = 100): Par[] {
  const L = trackOf(p.setup).laps, end = p.states[L], own = ownCars(p.setup), g = grid(p.setup)
  const auto = runOn(p.setup, p.script, g, pitWall(p.setup, p.script))
  const sum = own.map(() => 0)
  for (let i = 0; i < runs; i++) {
    const seed = p.setup.seed * 31 + 7919 * (i + 1), f = anotherFuture(p.setup, p.script, 0, seed)
    const r = runOn(p.setup, f, g, pitWall(p.setup, f, seed), seed)
    own.forEach((c, k) => { sum[k] += placeOf(r, c, true) / runs })
  }
  return own.map((car, k) => ({ car, place: placeOf(end, car, true), average: sum[k], autopilot: placeOf(auto, car, true) }))
}

/** The decisions worth looking at again: every stop, and every safety car you stayed out for. */
export function findCalls(p: Played): Pick<Call, 'car' | 'lap' | 'kind' | 'tyre' | 'flag' | 'rain'>[] {
  const L = trackOf(p.setup).laps, out: Pick<Call, 'car' | 'lap' | 'kind' | 'tyre' | 'flag' | 'rain'>[] = []
  for (const car of ownCars(p.setup)) {
    for (const s of p.states[L].cars[car].stops)
      out.push({ car, lap: s.lap, kind: 'stop', tyre: s.tyre, flag: p.script.flags[s.lap + 1] ?? null, rain: p.script.raining[s.lap] })
    for (let lap = 6; lap < L - 6; lap++) {
      const flag = p.script.flags[lap + 1]
      if (!flag || p.script.flags[lap] === flag) continue
      let to = lap; while (p.script.flags[to + 1] === flag) to++
      const c = p.states[lap].cars[car]
      if (c.stint < 6 || !isDry(c.tyre) || p.states[L].cars[car].stops.some((s) => s.lap >= lap && s.lap < to)) continue
      out.push({ car, lap, kind: 'stayed', tyre: null, flag, rain: p.script.raining[lap] })
    }
  }
  return out.sort((a, b) => a.lap - b.lap || a.car - b.car)
}

const WAITS = [1, 2, 4, 6, 8]
const EARLIER = [2, 5, 9]

export function judge(p: Played, call: ReturnType<typeof findCalls>[number], runs = 60): Call {
  const { setup, script, log } = p, L = trackOf(setup).laps, { car, lap } = call
  const state = p.states[lap], me = state.cars[car]
  const stops = p.states[L].cars[car].stops.map((s) => s.lap)
  const nextStop = stops.find((s) => s > lap), lastStop = [...stops].reverse().find((s) => s < lap) ?? 0

  // What was open to you at that moment: each tyre now, or staying out a while longer.
  const kinds: Tyre[] = call.tyre && !isDry(call.tyre) ? [...new Set<Tyre>([call.tyre, 'I', 'W'])] : DRY.filter((t) => me.free || me.used.includes(t) === false || t === call.tyre || new Set(me.used).size > 1 || L - lap > 12)
  const options: Omit<Option, 'average' | 'here'>[] = [
    ...kinds.map((tyre) => ({ tyre, wait: 0 })),
    ...(call.kind === 'stop' && !me.puncture ? WAITS.filter((w) => lap + w <= L - 2).map((wait) => ({ tyre: call.tyre, wait })) : []),
    ...(call.kind === 'stayed' ? [{ tyre: null, wait: 3 }] : []),
  ]

  // On average: the same moment, played out with many different kinds of luck, sensibly from then on.
  const sums = options.map(() => 0)
  for (let i = 0; i < runs; i++) {
    const seed = setup.seed * 17 + lap * 104729 + 7919 * (i + 1)
    const future = anotherFuture(setup, script, lap, seed), wall = pitWall(setup, future, seed)
    options.forEach((o, k) => {
      const orders: Strategist = (race, c) => {
        if (c.id !== car) return wall(race, c)
        if (race.lap === lap + o.wait && o.tyre) return { box: o.tyre, mode: 'steady' }
        if (race.lap < lap + o.wait) return c.puncture ? wall(race, c) : { mode: 'steady' }
        return wall(race, c)
      }
      sums[k] += placeOf(runOn(setup, future, state, orders, seed), car, true)
    })
  }

  // In this race: nothing changes but the call.
  const replaced = call.kind === 'stop' ? lap : (nextStop ?? null)
  const here = (o: Omit<Option, 'average' | 'here'>) =>
    o.tyre ? placeOf(replay(p, withStop(log, car, replaced, lap + o.wait, o.tyre), lap), car, true) : placeOf(p.states[L], car, true)
  const scored: Option[] = options.map((o, k) => ({ ...o, average: sums[k] / runs, here: here(o) }))
  const chosen = scored.find((o) => (call.kind === 'stop' ? o.tyre === call.tyre && o.wait === 0 : o.tyre === null))!
  const best = scored.filter((o) => o !== chosen).reduce((a, b) => (b.average < a.average ? b : a), scored.find((o) => o !== chosen) ?? chosen)

  // Was it too late? Go back a few laps and compare stopping then with stopping when you did.
  let pick = best
  if (call.kind === 'stop' && !me.puncture)
    for (const early of EARLIER) {
      const at = lap - early
      if (at < Math.max(1, lastStop + 3)) continue
      let gain = 0
      for (let i = 0; i < runs; i++) {
        const seed = setup.seed * 13 + at * 15485863 + 7919 * (i + 1)
        const future = anotherFuture(setup, script, at, seed), wall = pitWall(setup, future, seed)
        const stopAt = (when: number): Strategist => (race, c) =>
          c.id !== car ? wall(race, c) : race.lap === when ? { box: call.tyre!, mode: 'steady' } : race.lap < when ? (c.puncture ? wall(race, c) : { mode: 'steady' }) : wall(race, c)
        gain += (placeOf(runOn(setup, future, p.states[at], stopAt(lap), seed), car, true) - placeOf(runOn(setup, future, p.states[at], stopAt(at), seed), car, true)) / runs
      }
      if (gain > Math.max(CLOSE, chosen.average - pick.average)) {
        const o = { tyre: call.tyre, wait: -early }
        pick = { ...o, average: chosen.average - gain, here: placeOf(replay(p, withStop(log, car, lap, at, call.tyre!)), car, true) }
      }
    }

  const curve: Call['curve'] = []
  if (call.kind === 'stop' && !me.puncture)
    for (let at = Math.max(lastStop + 2, lap - 10, 1); at <= Math.min((nextStop ?? L) - 2, lap + 10, L - 2); at++)
      curve.push({ lap: at, place: at === lap ? placeOf(p.states[L], car, true) : placeOf(replay(p, withStop(log, car, lap, at, call.tyre!)), car, true) })

  const judgement = pick.average - chosen.average, outcome = pick.here - chosen.here
  return { ...call, chosen, best: pick, curve, judgement, outcome, verdict: verdictOf(judgement, outcome) }
}

export const CLOSE = 0.35
export function verdictOf(judgement: number, outcome: number): Verdict {
  if (Math.abs(judgement) < CLOSE) return 'even'
  if (judgement > 0) return outcome >= 0 ? 'right-paid' : 'right-unlucky'
  return outcome < 0 ? 'wrong-cost' : 'wrong-lucky'
}
