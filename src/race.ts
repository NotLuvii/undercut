import tracksJson from './tracks.json'
import { bell, between, intBetween, luck, Luck } from './luck'
import { COMPOUND, isDry, lifeOf, needFor, plansFor, tyreCost, wetCost, type Dry, type Tyre } from './tyres'

export interface Track {
  id: string; name: string; country: string; laps: number; baseLap: number; pitLoss: number
  passing: number; wear: number; incidents: number; rain: number; street: boolean
  w: number; h: number; points: number[][]
}
export const TRACKS = tracksJson as Track[]

export type Mode = 'save' | 'steady' | 'push'
/** Seconds a lap (on a 90-second lap) and how fast the tyres go. */
export const MODES: Record<Mode, { name: string; pace: number; wear: number }> = {
  save: { name: 'Save', pace: 0.45, wear: 0.6 },
  steady: { name: 'Steady', pace: 0, wear: 1 },
  push: { name: 'Push', pace: -0.35, wear: 1.6 },
}

export type Level = 'front' | 'middle' | 'back'
export type Sky = 'any' | 'dry' | 'rain'
export interface Setup { seed: number; track: string; level: Level; sky: Sky }

/** Team, share of a lap slower than the best car, drivers. Everyone here is made up. */
const TEAMS: [string, number, string, string][] = [
  ['Corvane', 0, 'Lindqvist', 'Adeyemi'], ['Marlowe', 0.0015, 'Castellan', 'Novak'],
  ['Tessaro', 0.0035, 'Rinaldi', 'Whitlock'], ['Northgate', 0.006, 'Hargreave', 'Okonjo'],
  ['Sable', 0.0085, 'Duarte', 'Falk'], ['Aurelio', 0.0105, 'Bianco', 'Tanaka'],
  ['Kestrel', 0.0125, 'Moreau', 'Singh'], ['Vantage Nine', 0.015, 'Petrov', 'Alves'],
  ['Hollis', 0.018, 'Brandt', 'Osei'], ['Redwick', 0.021, 'Larsen', 'Quill'],
]
export const LEVEL_TEAM: Record<Level, number> = { front: 1, middle: 4, back: 8 }

export type Flag = null | 'SC' | 'VSC'
export interface Rain { start: number; laps: number; level: number }
/** What will happen to the race whatever anyone does. Lap 0 is the grid. */
export interface Script {
  rains: Rain[]; dryRate: number
  wet: number[]; raining: boolean[]; flags: Flag[]
  retire: (number | null)[]
}

export interface Car {
  id: number; team: number; name: string; code: string; mine: boolean
  pace: number; wear: number
  total: number; lastLap: number; lapStart: number; pitTime: number
  tyre: Tyre; age: number; stint: number; used: string; free: boolean
  mode: Mode; out: boolean; outLap: number; puncture: boolean
  stops: { lap: number; tyre: Tyre }[]; nextStop: number; heldBy: number
}
export interface Note { lap: number; kind: 'flag' | 'rain' | 'out' | 'stop' | 'tyre'; text: string; car?: number; mine?: boolean }
export interface Race { lap: number; cars: Car[]; notes: Note[] }
export interface Order { box?: Tyre; mode?: Mode }
/** Decides what one car does on the lap that is about to start. */
export type Strategist = (race: Race, car: Car) => Order | undefined

const FLAG_PIT = { SC: 0.5, VSC: 0.65 }
const FLAG_LAP = { SC: 1.4, VSC: 1.3 }
const GRID_GAP = 0.22

export const trackOf = (s: Setup) => TRACKS.find((t) => t.id === s.track) ?? TRACKS[0]
export const scaleOf = (t: Track) => t.baseLap / 90
/** How much quicker you need to be to get past, in seconds a lap. */
export function passMargin(t: Track): number {
  return 0.3 * Math.exp(6 * (t.passing - 0.6)) * (t.street ? 1.25 : 1) * scaleOf(t)
}

// ---------------------------------------------------------------- what the day holds

function soak(rains: Rain[], dryRate: number, laps: number): Pick<Script, 'wet' | 'raining'> {
  const wet = [0], raining = [false]
  let w = 0
  for (let lap = 1; lap <= laps; lap++) {
    const now = rains.find((r) => lap >= r.start && lap < r.start + r.laps)
    w = now ? w + (now.level - w) * 0.35 : Math.max(0, w - dryRate)
    wet.push(w); raining.push(!!now)
  }
  return { wet, raining }
}

function incidentsFrom(seed: number, track: Track, from: number, old?: Script): Pick<Script, 'flags' | 'retire'> {
  const L = track.laps
  const flags: Flag[] = old ? old.flags.map((f, i) => (i <= from ? f : null)) : Array(L + 1).fill(null)
  // A safety car already out stays out as long as it was going to.
  if (old) for (let i = from + 1; i <= L && old.flags[from] && old.flags[i] === old.flags[from]; i++) flags[i] = old.flags[i]
  const retire = Array.from({ length: 20 }, (_, car) => {
    if (old && old.retire[car] !== null && old.retire[car]! <= from) return old.retire[car]
    const chance = (0.05 + 0.045 * track.incidents) * ((L - from) / L)
    return luck(seed, Luck.Retire, car) < chance ? intBetween(luck(seed, Luck.RetireAt, car), Math.max(from + 1, 1), L - 2) : null
  })
  const cover = (lap: number, kind: 'SC' | 'VSC', n: number) => {
    for (let i = lap + 1; i <= Math.min(L, lap + n); i++) if (!flags[i]) flags[i] = kind
  }
  retire.forEach((lap, car) => {
    if (lap === null || lap <= from || lap >= L - 2) return
    const x = luck(seed, Luck.Safety, car)
    if (x < (track.street ? 0.5 : 0.32)) cover(lap, 'SC', intBetween(luck(seed, Luck.SafetyFor, car), 3, 5))
    else if (x < 0.6) cover(lap, 'VSC', intBetween(luck(seed, Luck.SafetyFor, car), 1, 3))
  })
  return { flags, retire }
}

export function writeScript(setup: Setup): Script {
  const { seed } = setup, track = trackOf(setup), L = track.laps
  const rains: Rain[] = []
  // Three times the real odds: rain makes the best races.
  const chance = setup.sky === 'dry' ? 0 : setup.sky === 'rain' ? 1 : Math.min(0.5, track.rain * 3)
  if (luck(seed, Luck.RainHappens) < chance) {
    rains.push({
      start: Math.round(between(luck(seed, Luck.RainAt), 0.18, 0.72) * L),
      laps: intBetween(luck(seed, Luck.RainFor), 5, 18),
      level: between(luck(seed, Luck.RainLevel), 0.3, 0.92),
    })
  }
  const dryRate = between(luck(seed, Luck.DryRate), 0.035, 0.075)
  const s = { rains, dryRate, ...soak(rains, dryRate, L), ...incidentsFrom(seed, track, 0) }
  // Your own cars don't break down: a game where the engine ends your race teaches you nothing.
  // (The safety car their failure would have caused still comes.)
  const own = LEVEL_TEAM[setup.level] * 2
  s.retire[own] = s.retire[own + 1] = null
  return s
}

/** The same race up to `lap`, then a different roll of the dice for everything still to come. */
export function anotherFuture(setup: Setup, script: Script, lap: number, seed: number): Script {
  const track = trackOf(setup), L = track.laps
  const rains = script.rains.flatMap((r) => {
    if (r.start <= lap) {
      const left = r.start + r.laps - lap
      return [left > 1 ? { ...r, laps: r.laps - left + Math.max(1, Math.round(left * between(luck(seed, Luck.FutureShift, 1), 0.6, 1.4))) } : r]
    }
    const ahead = r.start - lap
    if (luck(seed, Luck.FutureRain) > sureness(ahead)) return []
    const start = Math.max(lap + 1, Math.round(r.start + bell(seed, Luck.FutureShift, 2) * ahead * 0.25))
    return [{ start, laps: intBetween(luck(seed, Luck.RainFor), 5, 18), level: between(luck(seed, Luck.RainLevel), 0.3, 0.92) }]
  })
  if (!rains.some((r) => r.start > lap) && setup.sky !== 'dry' && luck(seed, Luck.RainStart) < track.rain * ((L - lap) / L))
    rains.push({ start: intBetween(luck(seed, Luck.RainAt), lap + 4, L + 4), laps: intBetween(luck(seed, Luck.RainFor), 5, 18), level: between(luck(seed, Luck.RainLevel), 0.3, 0.92) })
  const own = LEVEL_TEAM[setup.level] * 2
  const inc = incidentsFrom(seed, track, lap, script)
  for (const c of [own, own + 1]) inc.retire[c] = script.retire[c]
  return { rains, dryRate: script.dryRate, ...soak(rains, script.dryRate, L), ...inc }
}

/** How sure a forecast is about rain this many laps off. */
const sureness = (ahead: number) => Math.max(0.15, 0.97 - 0.07 * ahead)

/** Chance of rain on each of the next ten laps, as the team's radar would call it. */
export function forecast(setup: Setup, script: Script, lap: number, ahead = 10): number[] {
  const L = trackOf(setup).laps
  return Array.from({ length: Math.min(ahead, L - lap) }, (_, i) => {
    const at = lap + 1 + i
    const blur = 0.4 + i * 0.35
    let p = 0
    for (const r of script.rains) {
      const drift = bell(setup.seed, Luck.Forecast, r.start) * Math.max(0, r.start - lap) * 0.2
      const start = lap >= r.start ? r.start : r.start + drift
      const on = 1 / (1 + Math.exp(-(at - start + 0.5) / blur))
      const off = 1 / (1 + Math.exp((at - (r.start + r.laps) + 0.5) / blur))
      p = Math.max(p, on * off * (lap >= r.start ? 1 : sureness(r.start - lap)))
    }
    const haze = 0.1 * luck(setup.seed, Luck.Forecast, 7, at, Math.floor(lap / 3)) * (setup.sky === 'dry' ? 0 : 1)
    return Math.min(0.98, Math.max(p, haze))
  })
}

// ---------------------------------------------------------------- the grid

export function grid(setup: Setup, startOn?: Partial<Record<number, Tyre>>): Race {
  const { seed } = setup, track = trackOf(setup), own = LEVEL_TEAM[setup.level]
  const dayWear = track.wear * Math.exp(bell(seed, Luck.DayWear) * 0.08)
  const cars: Car[] = TEAMS.flatMap(([, slow, a, b], team) => [a, b].map((name, k) => {
    const id = team * 2 + k
    return {
      id, team, name, code: name.slice(0, 3).toUpperCase(), mine: team === own,
      pace: slow + k * 0.001 + bell(seed, Luck.Form, id) * 0.0013,
      wear: dayWear * Math.exp(bell(seed, Luck.CarWear, id) * 0.09),
      total: 0, lastLap: 0, lapStart: 0, pitTime: 0, tyre: 'M' as Tyre, age: 0, stint: 0, used: '', free: false,
      mode: 'steady' as Mode, out: false, outLap: 0, puncture: false, stops: [], nextStop: 0, heldBy: -1,
    }
  }))
  const quali = (c: Car) => c.pace + bell(seed, Luck.Quali, c.id) * 0.0022
  const order = [...cars].sort((x, y) => quali(x) - quali(y))
  order.forEach((c, i) => { c.total = i * GRID_GAP })
  for (const c of cars) {
    const best = plansFor(track.laps, c.wear, planPit(track), '', false)
    const near = best.filter((p) => p.cost < best[0].cost + 4).slice(0, 4)
    const pick = near[Math.floor(luck(seed, Luck.PlanPick, c.id) * near.length)]
    c.tyre = startOn?.[c.id] ?? pick.stints[0].tyre
    c.used = c.tyre
    c.nextStop = pick.stints.length > 1 ? pick.stints[0].laps : 0
    if (startOn?.[c.id] && startOn[c.id] !== pick.stints[0].tyre) c.nextStop = firstStop(track, c)
  }
  return { lap: 0, cars, notes: [] }
}

/** Track position is worth more where passing is hard, so stops are planned as if they cost a little extra. */
export const planPit = (t: Track) => (t.pitLoss + 6 * Math.max(0, passMargin(t) / 0.9 - 1)) / scaleOf(t)

function firstStop(track: Track, c: Car): number {
  const p = plansFor(track.laps, c.wear, planPit(track), '', false).find((x) => x.stints[0].tyre === c.tyre)
  return p && p.stints.length > 1 ? p.stints[0].laps : 0
}

/** The best plan from here for a car that stops now: what to put on, and when to stop after that. */
export function planFromStop(track: Track, c: Car, lap: number, tyre?: Dry): { tyre: Dry; next: number } {
  const left = track.laps - lap
  const all = plansFor(left, c.wear, planPit(track), c.used, c.free)
  const p = (tyre && all.find((x) => x.stints[0].tyre === tyre)) || all[0]
  if (!p) return { tyre: tyre ?? 'H', next: 0 }
  return { tyre: p.stints[0].tyre, next: p.stints.length > 1 ? lap + p.stints[0].laps : 0 }
}

// ---------------------------------------------------------------- the other pit walls

/** An ordinary, sensible strategist: it runs the 18 rivals, and stands in for you in the replays. */
export function pitWall(setup: Setup, script: Script, seed = setup.seed): Strategist {
  const track = trackOf(setup), L = track.laps
  return (race, c) => {
    const done = race.lap, left = L - done
    if (left <= 1 || done === 0) return
    const wet = script.wet[done], raining = script.raining[done], flag = script.flags[done + 1]
    if (c.puncture) return { box: needFor(wet) === 'dry' ? planFromStop(track, c, done).tyre : (needFor(wet) as Tyre) }

    // Which kind of tyre does the track want? Each team reads it slightly differently.
    const heading = Math.max(0, Math.min(1, wet + (raining ? 0.08 : -0.04) + bell(seed, Luck.WetBias, c.id) * 0.04))
    const need = needFor(heading)
    const have = isDry(c.tyre) ? 'dry' : c.tyre
    if (need !== have) {
      const next: Tyre = need === 'dry' ? 'M' : (need as Tyre)
      const gain = (wetCost(c.tyre, heading) - wetCost(next, heading)) * track.baseLap
      if (gain > 0 && gain * Math.min(left, 8) > track.pitLoss * 0.6)
        return { box: need === 'dry' ? planFromStop(track, { ...c, free: true }, done).tyre : next }
    }
    if (have !== 'dry') return
    // No point fitting slicks with rain about to arrive.
    if (forecast(setup, script, done, 3).some((p) => p > 0.6) && !c.puncture && c.age < lifeOf(c.tyre, c.wear)) return

    const mustStop = !c.free && new Set(c.used).size < 2
    const planned = c.nextStop > 0 && done >= c.nextStop
    const cheap = flag !== null && done > 5 && left > 5 && (c.nextStop > 0 ? c.nextStop - done <= 14 : mustStop) && c.stint > 5
    const spent = c.age > lifeOf(c.tyre, c.wear) + 3 && left > 5
    const lastChance = mustStop && left <= 6
    // Cover: someone just behind has stopped for new tyres, and our own stop is close.
    const threat = c.nextStop > 0 && c.nextStop - done <= 5 && c.stint > 6 && race.cars.some((r) =>
      !r.out && r.team !== c.team && r.stint === 1 && r.stops.length > 0 && r.total - c.total < track.pitLoss + 2.5 && r.total > c.total)
    const cover = threat && luck(seed, Luck.Cover, c.id, done) < 0.6
    if (planned || cheap || spent || lastChance || cover) return { box: planFromStop(track, c, done).tyre }
    return
  }
}

// ---------------------------------------------------------------- one lap

/** Drives every car through one lap. The race passed in is left alone. */
export function drive(setup: Setup, script: Script, from: Race, orders: Strategist, seed = setup.seed): Race {
  const track = trackOf(setup), scale = scaleOf(track), L = track.laps
  const lap = from.lap + 1
  const notes: Note[] = []
  const cars = from.cars.map((c) => ({ ...c }))
  const flag = script.flags[lap], wet = script.wet[lap]
  const running = cars.filter((c) => !c.out)

  // Stops
  for (const c of running) {
    const before = from.cars[c.id]
    const o = orders(from, before)
    c.pitTime = 0
    c.heldBy = -1
    if (o?.mode) c.mode = o.mode
    if (!o?.box || lap > L) continue
    let t = track.pitLoss * (flag ? FLAG_PIT[flag] : 1) + Math.abs(bell(seed, Luck.Stop, c.id, lap)) * 0.45
    if (luck(seed, Luck.SlowStop, c.id, lap) < 0.035) {
      const extra = between(luck(seed, Luck.SlowBy, c.id, lap), 2.5, 7)
      t += extra
      if (c.mine) notes.push({ lap, kind: 'stop', car: c.id, mine: true, text: `Slow stop for ${c.name}: ${extra.toFixed(1)} s lost on a wheel` })
    }
    c.pitTime = t
    const plan = isDry(o.box) ? planFromStop(track, { ...c, free: c.free || !isDry(c.tyre) }, from.lap, o.box) : { next: 0 }
    c.tyre = o.box; c.age = 0; c.stint = 0; c.puncture = false
    if (isDry(o.box)) { if (!c.used.includes(o.box)) c.used += o.box } else c.free = true
    c.nextStop = plan.next
    c.stops = [...c.stops, { lap: from.lap, tyre: o.box }]
  }
  // Two cars, one pit box: the second waits for the first.
  for (const c of running) {
    if (!c.pitTime) continue
    const mate = running.find((m) => m.team === c.team && m !== c && m.pitTime && m.total < c.total)
    if (mate) c.pitTime += Math.max(0, 4 - (c.total - mate.total))
  }

  // Pace on a clear track
  const paces = new Map<Car, number>()
  for (const c of running) {
    const m = MODES[c.mode], b = track.baseLap
    let t = b * (1 + c.pace * (1 - 0.25 * wet))
    t += scale * (tyreCost(c.tyre, c.age, isDry(c.tyre) ? c.wear : 1) + (c.stint === 0 ? COMPOUND[c.tyre].cold : 0) + m.pace)
    t += b * (wetCost(c.tyre, wet) + 0.1 * wet)
    t += 0.055 * scale * (L - lap)
    t += b * 0.0018 * (1 + 1.5 * wet) * bell(seed, Luck.Lap, c.id, lap)
    if (lap === 1) t += 5 + Math.abs(bell(seed, Luck.Start, c.id)) * 0.4
    paces.set(c, t)
  }

  // Traffic: work back from the front, each car against the ones it finds ahead.
  const queue = [...running].sort((x, y) => x.total + x.pitTime - (y.total + y.pitTime))
  const done: { c: Car; at: number }[] = []
  const margin = passMargin(track) * (1 - 0.35 * wet) * (lap === 1 ? 0.5 : 1)
  for (const c of queue) {
    c.lapStart = c.total
    const start = c.total + c.pitTime, pace = paces.get(c)!
    let at: number
    if (flag === 'SC') {
      const ahead = done[done.length - 1]
      at = ahead ? ahead.at + Math.max(0.6, (start - (ahead.c.lapStart + ahead.c.pitTime)) * 0.3) : start + track.baseLap * FLAG_LAP.SC
      done.push({ c, at })
      continue
    }
    if (flag === 'VSC') {
      at = start + track.baseLap * FLAG_LAP.VSC + 0.1 * bell(seed, Luck.Lap, c.id, lap)
    } else {
      at = start + pace
      done.sort((x, y) => x.at - y.at)
      for (let i = done.length - 1; i >= 0; i--) {
        const a = done[i]
        if (at > a.at + 0.3) break
        const faster = paces.get(a.c)! - pace
        const p = 1 / (1 + Math.exp((margin - faster) / (0.22 * scale)))
        if (luck(seed, Luck.Pass, c.id, a.c.id, lap) < Math.max(p, lap === 1 ? 0.2 : 0)) {
          at = Math.min(at, a.at - 0.15)
          continue
        }
        at = a.at + between(luck(seed, Luck.PassGap, c.id, lap), 0.35, 0.85)
        c.heldBy = a.c.id
        break
      }
    }
    done.push({ c, at })
  }

  for (const { c, at } of done) {
    c.lastLap = at - c.lapStart
    c.total = at
    c.stint++
    const m = flag ? 0.35 : MODES[c.mode].wear * (c.heldBy >= 0 ? 1.12 : 1)
    // Wet tyres cook on a dry track.
    c.age += m * (!isDry(c.tyre) && wet < 0.15 ? 2.5 : 1)
    const over = c.age - lifeOf(c.tyre, isDry(c.tyre) ? c.wear : 1)
    if (over > 5 && lap < L && !c.puncture && luck(seed, Luck.Puncture, c.id, lap) < 0.04 * (over - 5)) {
      c.puncture = true
      c.total += 18
      notes.push({ lap, kind: 'tyre', car: c.id, mine: c.mine, text: `${c.name} has a puncture: those tyres were past their life` })
    }
    if (script.retire[c.id] === lap) {
      c.out = true; c.outLap = lap
      notes.push({ lap, kind: 'out', car: c.id, text: `${c.name} is out of the race` })
    }
    if (c.pitTime) notes.push({ lap: from.lap, kind: 'stop', car: c.id, mine: c.mine, text: `${c.name} stops for ${COMPOUND[c.tyre].name.toLowerCase()}s` })
  }

  const next = script.flags[lap + 1] ?? null
  if (lap < L) {
    if (next && next !== flag) notes.push({ lap, kind: 'flag', text: next === 'SC' ? 'Safety car: a stop costs about half as much' : 'Virtual safety car: a stop costs about a third less' })
    if (!next && flag) notes.push({ lap, kind: 'flag', text: flag === 'SC' ? 'Safety car in: racing again' : 'Virtual safety car over: racing again' })
    if (script.raining[lap] && !script.raining[lap - 1]) notes.push({ lap, kind: 'rain', text: 'Rain is falling' })
    if (!script.raining[lap] && script.raining[lap - 1]) notes.push({ lap, kind: 'rain', text: 'The rain has stopped. The track will start to dry' })
  }
  return { lap, cars, notes }
}

/** Runs from `race` to the flag (or to `until`). */
export function runOn(setup: Setup, script: Script, race: Race, orders: Strategist, seed = setup.seed, until?: number): Race {
  const end = until ?? trackOf(setup).laps
  while (race.lap < end) race = drive(setup, script, race, orders, seed)
  return race
}

/** Broke the two-compound rule? Then the car is thrown out of the results. */
export const illegal = (c: Car) => !c.free && new Set(c.used).size < 2

/** Running order: on the road during the race; at the flag, rule-breakers go last. */
export function order(race: Race, final = false): Car[] {
  const rank = (c: Car) => (c.out ? 1e7 - c.outLap * 1e3 : 0) + (final && !c.out && illegal(c) ? 1e6 : 0)
  return [...race.cars].sort((a, b) => rank(a) - rank(b) || a.total - b.total)
}
export const placeOf = (race: Race, id: number, final = false) => order(race, final).findIndex((c) => c.id === id) + 1

/** Where a car would come out if it stopped at the end of this lap. */
export function rejoin(setup: Setup, script: Script, race: Race, id: number) {
  const track = trackOf(setup), me = race.cars[id]
  const flag = script.flags[race.lap + 1]
  const at = me.total + track.pitLoss * (flag ? FLAG_PIT[flag] : 1)
  const rest = race.cars.filter((c) => !c.out && c.id !== id).sort((a, b) => a.total - b.total)
  const ahead = rest.filter((c) => c.total <= at)
  const front = ahead[ahead.length - 1], back = rest[ahead.length]
  return { place: ahead.length + 1, front, back, gapFront: front ? at - front.total : null, gapBack: back ? back.total - at : null }
}
