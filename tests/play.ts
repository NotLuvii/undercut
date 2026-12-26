import { follow, ownCars, type Log, type Played } from '../src/debrief'
import { drive, grid, pitWall, trackOf, writeScript, type Setup } from '../src/race'
import type { Tyre } from '../src/tyres'

/** Plays a race for you: the autopilot's calls, except where `mine` says otherwise. */
export function play(setup: Setup, mine: Log = {}, start: Record<number, Tyre> = {}, auto = true): Played {
  const script = writeScript(setup), wall = pitWall(setup, script), own = ownCars(setup), log: Log = structuredClone(mine)
  const states = [grid(setup, start)]
  while (states.length <= trackOf(setup).laps) {
    const r = states[states.length - 1]
    if (auto) for (const id of own) { const o = wall(r, r.cars[id]); if (o && !log[r.lap]?.[id]) (log[r.lap] ??= {})[id] = o }
    states.push(drive(setup, script, r, follow(setup, script, log)))
  }
  return { setup, script, start, log, states }
}
export const S = (seed: number, more: Partial<Setup> = {}): Setup => ({ seed, track: 'silverstone', level: 'middle', sky: 'dry', ...more })
