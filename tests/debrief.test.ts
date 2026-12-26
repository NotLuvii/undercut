import { describe, expect, it } from 'vitest'
import { findCalls, judge, ownCars, replay, verdictOf } from '../src/debrief'
import { placeOf } from '../src/race'
import { play, S } from './play'

describe('replaying your race', () => {
  it('with your own calls gives exactly your result', () => {
    const p = play(S(8, { sky: 'rain' }))
    expect(replay(p, p.log)).toEqual(p.states.at(-1))
    expect(replay(p, p.log, 20)).toEqual(p.states.at(-1))
  })
})

describe('judging a call', () => {
  const [me] = ownCars(S(1))
  it('knows an absurd stop is wrong', () => {
    // Stops twice more than needed, four laps apart.
    const p = play(S(6), { 10: { [me]: { box: 'H' } }, 14: { [me]: { box: 'S' } }, 18: { [me]: { box: 'H' } }, 22: { [me]: { box: 'S' } }, 34: { [me]: { box: 'M' } } }, { [me]: 'M' }, false)
    const c = judge(p, findCalls(p).find((x) => x.car === me && x.lap === 14)!)
    expect(c.judgement).toBeLessThan(-0.35)
    expect(c.verdict.startsWith('wrong')).toBe(true)
  })
  it('the curve shows your real finish on the lap you stopped', () => {
    const p = play(S(3)), call = findCalls(p).find((c) => c.kind === 'stop')!, c = judge(p, call, 5)
    expect(c.curve.find((x) => x.lap === call.lap)!.place).toBe(placeOf(p.states.at(-1)!, call.car, true))
    expect(c.curve.length).toBeGreaterThan(5)
  })
  it('names the four ways a call can go', () => {
    expect([verdictOf(1, 2), verdictOf(1, -2), verdictOf(-1, 2), verdictOf(-1, -2), verdictOf(0.1, 5)])
      .toEqual(['right-paid', 'right-unlucky', 'wrong-lucky', 'wrong-cost', 'even'])
  })
})
