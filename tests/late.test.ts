import { expect, it } from 'vitest'
import { findCalls, judge, ownCars } from '../src/debrief'
import { writeScript } from '../src/race'
import { play, S } from './play'

const [me] = ownCars(S(1))
it('says so when a stop came too late', () => {
  // Stays on dry tyres for nine laps after the track has turned properly wet.
  let late = 0, n = 0
  for (let seed = 1; seed <= 40 && n < 5; seed++) {
    const s = S(seed, { sky: 'rain' }), sc = writeScript(s), from = sc.wet.findIndex((w) => w > 0.4)
    if (from < 0 || from > 38 || sc.wet[from + 9] < 0.4) continue
    const p = play(s, { 8: { [me]: { box: 'H' } }, [from + 9]: { [me]: { box: 'I' } } }, { [me]: 'M' }, false)
    const call = findCalls(p).find((c) => c.car === me && c.tyre === 'I')
    if (!call) continue
    const c = judge(p, call, 30); n++;
    if (c.best.wait < 0 && c.judgement < 0) late++
  }
  expect(n).toBeGreaterThan(2); expect(late).toBeGreaterThanOrEqual(n - 1)
})
