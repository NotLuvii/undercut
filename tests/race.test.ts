import { describe, expect, it } from 'vitest'
import { anotherFuture, drive, forecast, grid, illegal, LEVEL_TEAM, order, pitWall, placeOf, rejoin, runOn, TRACKS, trackOf, writeScript, type Setup, type Strategist } from '../src/race'
import { needFor, plansFor, tyreCost } from '../src/tyres'

const setup = (seed: number, more: Partial<Setup> = {}): Setup => ({ seed, track: 'silverstone', level: 'middle', sky: 'dry', ...more })
const full = (s: Setup) => { const sc = writeScript(s); return runOn(s, sc, grid(s), pitWall(s, sc)) }

describe('tyres', () => {
  it('a softer tyre is quicker new and slower old', () => {
    expect(tyreCost('S', 0, 1)).toBeLessThan(tyreCost('H', 0, 1))
    expect(tyreCost('S', 25, 1)).toBeGreaterThan(tyreCost('H', 25, 1))
  })
  it('wants wets when soaked, intermediates when damp', () => {
    expect([0, 0.4, 0.95].map(needFor)).toEqual(['dry', 'I', 'W'])
  })
  it('plans add up to the race and use two compounds', () => {
    for (const p of plansFor(52, 1, 25, '', false)) {
      expect(p.stints.reduce((n, s) => n + s.laps, 0)).toBe(52)
      expect(new Set(p.stints.map((s) => s.tyre)).size).toBeGreaterThan(1)
    }
  })
})

describe('the race', () => {
  it('is the same every time for the same seed', () => {
    expect(full(setup(5))).toEqual(full(setup(5)))
  })
  it('leaves the race it was given alone', () => {
    const s = setup(3), sc = writeScript(s), g = grid(s), copy = structuredClone(g)
    drive(s, sc, g, pitWall(s, sc))
    expect(g).toEqual(copy)
  })
  it('time only goes forwards, and never breaks', () => {
    const s = setup(9), sc = writeScript(s)
    let r = grid(s)
    while (r.lap < 52) {
      const was = r
      r = drive(s, sc, r, pitWall(s, sc))
      for (const c of r.cars) if (!was.cars[c.id].out) expect(c.total - was.cars[c.id].total).toBeGreaterThan(80)
    }
  })
  it('gives rivals legal races at every circuit, wet or dry', () => {
    for (const t of TRACKS) for (const sky of ['dry', 'rain'] as const) for (let seed = 1; seed <= 4; seed++) {
      const r = full(setup(seed, { track: t.id, sky }))
      for (const c of r.cars) if (!c.out) expect(illegal(c), `${t.id} ${sky} ${seed} ${c.name}`).toBe(false)
    }
  })
  it('changing one car’s call leaves the weather, flags and retirements as they were', () => {
    const s = setup(12, { sky: 'any', track: 'interlagos' }), sc = writeScript(s), ai = pitWall(s, sc), me = LEVEL_TEAM.middle * 2
    const early: Strategist = (r, c) => (c.id === me && r.lap === 8 ? { box: 'H' } : c.id === me && r.lap < 30 ? undefined : ai(r, c))
    const a = runOn(s, sc, grid(s), ai), b = runOn(s, sc, grid(s), early)
    expect(a.cars.map((c) => c.outLap)).toEqual(b.cars.map((c) => c.outLap))
    expect(a.cars[me].stops).not.toEqual(b.cars[me].stops)
  })
  it('a car that never changes tyre is thrown out', () => {
    const s = setup(4), sc = writeScript(s), ai = pitWall(s, sc), me = LEVEL_TEAM.middle * 2
    const r = runOn(s, sc, grid(s), (x, c) => (c.id === me ? undefined : ai(x, c)))
    const legal = r.cars.filter((c) => !c.out).length
    expect(placeOf(r, me, true)).toBe(legal)
  })
  it('a stop costs the pit-lane time, and half of it behind a safety car', () => {
    const s = setup(2), sc = writeScript(s), me = LEVEL_TEAM.middle * 2
    sc.flags.fill(null); sc.retire.fill(null)
    const at = runOn(s, sc, grid(s), () => undefined, s.seed, 10)
    const stop: Strategist = (_, c) => (c.id === me ? { box: 'H' } : undefined)
    const green = drive(s, sc, at, stop).cars[me].pitTime
    sc.flags[11] = 'SC'
    const sc1 = drive(s, sc, at, stop).cars[me].pitTime
    expect(green).toBeGreaterThan(25); expect(green).toBeLessThan(34)
    expect(green - sc1).toBeCloseTo(trackOf(s).pitLoss / 2, 1)
  })
  it('tells you where you would rejoin', () => {
    const s = setup(2), sc = writeScript(s), me = LEVEL_TEAM.middle * 2
    const at = runOn(s, sc, grid(s), () => undefined, s.seed, 15)
    const j = rejoin(s, sc, at, me)
    expect(j.place).toBeGreaterThanOrEqual(placeOf(at, me))
  })
})

describe('other futures', () => {
  it('keep everything up to the present', () => {
    const s = setup(21, { sky: 'rain', track: 'spa' }), sc = writeScript(s)
    for (let i = 0; i < 50; i++) {
      const f = anotherFuture(s, sc, 20, 1000 + i)
      expect(f.wet.slice(0, 21)).toEqual(sc.wet.slice(0, 21))
      expect(f.flags.slice(0, 21)).toEqual(sc.flags.slice(0, 21))
      f.retire.forEach((lap, c) => { if ((sc.retire[c] ?? 99) <= 20) expect(lap).toBe(sc.retire[c]); else if (lap !== null) expect(lap).toBeGreaterThan(20) })
    }
  })
  it('the forecast knows more as the rain gets closer', () => {
    let near = 0, far = 0
    for (let seed = 1; seed <= 60; seed++) {
      const s = setup(seed, { sky: 'rain' }), sc = writeScript(s), r = sc.rains[0].start
      near += forecast(s, sc, r - 1)[0]; far += forecast(s, sc, r - 9)[8] ?? 0
    }
    expect(near / 60).toBeGreaterThan(0.6)
    expect(near).toBeGreaterThan(far)
  })
})

describe('is it a fair game?', () => {
  it('finishes roughly in order of pace, with room for strategy', () => {
    const sum = { front: 0, middle: 0, back: 0 }, N = 30
    for (const level of ['front', 'middle', 'back'] as const)
      for (let seed = 1; seed <= N; seed++) sum[level] += placeOf(full(setup(seed, { level })), LEVEL_TEAM[level] * 2, true) / N
    expect(sum.front).toBeLessThan(6); expect(sum.back).toBeGreaterThan(13)
    expect(sum.middle).toBeGreaterThan(sum.front); expect(sum.middle).toBeLessThan(sum.back)
  })
  it('orders cars out of the race last', () => {
    for (let seed = 1; seed < 10; seed++) {
      const o = order(full(setup(seed)), true).map((c) => c.out)
      expect(o.lastIndexOf(false)).toBeLessThan(o.includes(true) ? o.indexOf(true) : 20)
    }
  })
})
