# Undercut

A Formula 1 strategy game. You run the pit wall for two cars: call the stops, the tyres and the pace while rain,
safety cars and eighteen rivals upset the plan. After the flag, every call you made is played again to show which
ones won or lost the race.

**Play it: https://notluvii.github.io/undercut/**

```
npm install
npm run dev      # the game
npm test         # the race, the tyres and the debrief
npm run build    # a static site in dist/
```

TypeScript and Vite, with no framework and no server.

## Good call, or good luck?

A stop can be right and still cost you, if a safety car comes out a lap later. So each call is checked twice:

- **In this race.** The same weather, safety cars, retirements and lap-by-lap luck, with only that call changed.
  This is what it cost or won you. A small chart shows where you'd have finished by stopping on each other lap.
- **On average.** From the same moment, sixty races with different luck from there on, for each choice you had:
  another tyre, waiting, or having stopped a few laps sooner. This is whether it was a good call on what you knew.

That gives the verdicts: right and it paid, right but unlucky, wrong but got away with it, wrong and it cost you, or
nothing in it. Your result is set beside what an ordinary pit wall averages with the same two cars.

It works because luck isn't drawn in turn, as it usually is. Every random number is looked up by what it's for: which
car, which lap, which kind of luck (`src/luck.ts`). Changing one call can't shift anyone else's dice.

## How the race works

- `src/tyres.ts`: each compound has its own pace, wear and life, and falls off a cliff once past it. It also finds the
  best plan for any number of laps. The model comes from
  [F1-Driver-Performance-Indicator](https://github.com/NotLuvii/F1-Driver-Performance-Indicator).
- `src/race.ts`: one lap at a time. Stops, pace, then traffic, where getting past takes a clear speed advantage that
  depends on the circuit. It also holds the weather, the forecast and the rival strategists, who cover a car that
  stops behind them, take cheap stops behind a safety car, and read the rain slightly differently from each other.
- `src/debrief.ts`: the replays, run in a worker.
- `src/main.ts`, `src/draw.ts`: the pages, the map and the chart.

Lap counts, pit-lane loss, how hard passing is, tyre wear, incidents and rain odds are each circuit's real figures.
`npx vitest run --config tools/calibrate.config.ts` prints how the races behave at each one.

## Known limitations

- Teams and drivers are made up, and so are their speeds.
- It rains about three times as often as it really does, because wet races are more fun.
- Your own cars never break down. They can get a puncture if you run tyres well past their life.
- A race is worked out a lap at a time, so a stop counts from the start of the next lap.
- The averages assume an ordinary pit wall makes the calls after the one being judged, not you. Sixty races leave
  about a third of a place of doubt, and anything closer than that is called "nothing in it".

## Credits

Circuit outlines: [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), MIT licence, © 2019-2025 Tomislav
Bacinger. Typeface: Archivo, SIL Open Font License 1.1. Not connected with Formula 1 or any team.
