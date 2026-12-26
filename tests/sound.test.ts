import { expect, it } from 'vitest'
import { findCalls, judge } from '../src/debrief'
import { play, S } from './play'

it('marks an ordinary stop as sound more often than not', () => {
  let bad = 0, n = 0
  for (let seed = 1; seed <= 4; seed++) {
    const p = play(S(seed))
    for (const c of findCalls(p).filter((x) => x.kind === 'stop')) { n++; if (judge(p, c, 30).judgement < -1) bad++ }
  }
  expect(bad / n).toBeLessThan(0.34)
})
