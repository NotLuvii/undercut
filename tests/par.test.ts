import { expect, it } from 'vitest'
import { par } from '../src/debrief'
import { play, S } from './play'

it('an autopilot race scores close to par', () => {
  let diff = 0
  for (let seed = 1; seed <= 12; seed++) for (const x of par(play(S(seed)), 40)) { diff += (x.place - x.average) / 24; expect(x.autopilot).toBe(x.place) }
  expect(Math.abs(diff)).toBeLessThan(1.2)
})
