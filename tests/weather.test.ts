import { expect, it } from 'vitest'
import { findCalls, judge, ownCars } from '../src/debrief'
import { writeScript } from '../src/race'
import { play, S } from './play'

const [me, mate] = ownCars(S(1))
const soaked = (seed: number) => { const s = S(seed, { sky: 'rain' }), w = writeScript(s).wet; return w.filter((x) => x > 0.4).length > 9 ? s : null }

it('names staying on dry tyres in the rain as the mistake it was', () => {
  let n = 0
  for (let seed = 1; seed <= 60 && n < 5; seed++) {
    const s = soaked(seed); if (!s) continue
    const p = play(s, {}, { [me]: 'M', [mate]: 'M' }, false), calls = findCalls(p).filter((c) => c.car === me)
    const c = calls.find((x) => x.stayedOn === 'M')
    expect(c, `seed ${seed}`).toBeDefined()
    const j = judge(p, c!, 30); n++
    expect(['I', 'W']).toContain(j.best.tyre); expect(j.judgement, `seed ${seed}`).toBeLessThan(-1)
  }
  expect(n).toBe(5)
})
it('does not blame a sensible pit wall for the weather', () => {
  let blamed = 0, n = 0
  for (let seed = 1; seed <= 60; seed++) { const s = soaked(seed); if (!s) continue; n++; if (findCalls(play(s)).some((c) => c.stayedOn)) blamed++ }
  expect(n).toBeGreaterThan(10); expect(blamed).toBeLessThanOrEqual(n * 0.1)
})
it('has nothing to say about the weather in a dry race', () => {
  for (let seed = 1; seed <= 10; seed++) expect(findCalls(play(S(seed), {}, {}, false)).some((c) => c.stayedOn)).toBe(false)
})
