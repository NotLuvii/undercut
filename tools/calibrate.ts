// Prints how the races behave, to set beside real ones: npx vitest run --config tools/calibrate.config.ts
import { it } from 'vitest'
import { drive, grid, LEVEL_TEAM, order, pitWall, placeOf, runOn, TRACKS, writeScript, type Setup, type Strategist } from '../src/race'
it('calibrate', () => {
  const rows: Record<string, unknown>[] = []
  for (const t of TRACKS) {
    let stops = 0, passes = 0, sc = 0, rain = 0, moved = 0, spread = 0, out = 0; const N = 40, t0 = performance.now()
    for (let seed = 1; seed <= N; seed++) {
      const s: Setup = { seed, track: t.id, level: 'middle', sky: 'any' }, script = writeScript(s), ai = pitWall(s, script)
      let r = grid(s); const g = order(r).map((c) => c.id)
      while (r.lap < t.laps) {
        const n = drive(s, script, r, ai)
        const a = order(r), b = order(n)
        if (r.lap > 0) for (const c of b) { const now = n.cars[c.id]; if (now.out || now.pitTime || r.cars[c.id].out) continue
          passes += a.slice(0, a.findIndex((x) => x.id === c.id)).filter((x) => !n.cars[x.id].pitTime && !n.cars[x.id].out && n.cars[x.id].total > now.total).length }
        r = n
      }
      const f = order(r, true).filter((c) => !c.out)
      stops += f.reduce((k, c) => k + c.stops.length, 0) / f.length / N; out += (20 - f.length) / N
      sc += script.flags.some((x) => x === 'SC') ? 1 / N : 0; rain += script.rains.length ? 1 / N : 0
      moved += f.reduce((k, c, i) => k + Math.abs(g.indexOf(c.id) - i), 0) / f.length / N
      spread += (f[9].total - f[0].total) / N
    }
    rows.push({ track: t.name, stops: stops.toFixed(2), passes: (passes / N).toFixed(0), sc: sc.toFixed(2), rain: rain.toFixed(2), out: out.toFixed(1), moved: moved.toFixed(1), p10gap: spread.toFixed(0), msPerRace: ((performance.now() - t0) / N).toFixed(1) })
  }
  console.table(rows)
  // Undercut: same car stops N laps before the plan, 60 races.
  for (const shift of [-6, -3, 0, 3, 6]) { let sum = 0
    for (let seed = 1; seed <= 60; seed++) { const s: Setup = { seed, track: 'silverstone', level: 'middle', sky: 'dry' }, script = writeScript(s), ai = pitWall(s, script), me = LEVEL_TEAM.middle * 2
      const g = grid(s); const first = g.cars[me].nextStop
      const o: Strategist = (r, c) => c.id !== me || r.cars[me].stops.length ? ai(r, c) : r.lap === first + shift ? { box: ai({ ...r, lap: r.lap }, { ...c, nextStop: 1 })?.box ?? 'H' } : undefined
      sum += placeOf(runOn(s, script, g, o), me, true) / 60 }
    console.log('first stop', shift, 'laps from plan: average finish', sum.toFixed(2)) }
}, 60000)
