import '@fontsource-variable/archivo/wdth.css'
import './style.css'
import { drawMap, drawTrace, MINE, outline, tyreIcon, type Dot } from './draw'
import { follow, ownCars, type Call, type Log, type Par, type Played, type Verdict } from './debrief'
import { drive, forecast, grid, illegal, MODES, order, planPit, rejoin, TRACKS, trackOf, writeScript, type Car, type Level, type Mode, type Note, type Race, type Script, type Setup, type Sky } from './race'
import { COMPOUND, DRY, isDry, lifeOf, needFor, plansFor, TYRES, type Tyre } from './tyres'

const app = document.getElementById('app')!, sayer = document.getElementById('say')!
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)
const say = (t: string) => { sayer.textContent = t }
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const low = (t: Tyre) => COMPOUND[t].name.toLowerCase()

/** Replaces what's inside an element, keeping the keyboard focus where it was. */
function paint(el: Element | null, html: string) {
  if (!el || (el as HTMLElement & { was?: string }).was === html) return
  const key = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined
  el.innerHTML = html; (el as HTMLElement & { was?: string }).was = html
  if (key) el.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true })
}

// ---------------------------------------------------------------- choosing a race

const newSeed = () => 1 + Math.floor(Math.random() * 999999)
let setup: Setup = { seed: newSeed(), track: 'silverstone', level: 'middle', sky: 'any' }
let start: Record<number, Tyre> = {}

function readLink() {
  const q = new URLSearchParams(location.hash.slice(1))
  const seed = Number(q.get('race')), track = q.get('at'), level = q.get('car'), sky = q.get('sky')
  if (Number.isInteger(seed) && seed > 0 && seed < 2 ** 31) setup.seed = seed
  if (TRACKS.some((t) => t.id === track)) setup.track = track!
  if (level === 'front' || level === 'middle' || level === 'back') setup.level = level
  if (sky === 'any' || sky === 'dry' || sky === 'rain') setup.sky = sky
}
const writeLink = () => history.replaceState(null, '', `#at=${setup.track}&car=${setup.level}&sky=${setup.sky}&race=${setup.seed}`)

const LEVELS: [Level, string, string][] = [['front', 'Front-runner', 'Second-fastest car'], ['middle', 'Midfield', 'Fifth-fastest car'], ['back', 'Underdog', 'Ninth-fastest car']]
const SKIES: [Sky, string, string][] = [['any', 'As it comes', 'It might rain'], ['dry', 'Dry', 'No rain at all'], ['rain', 'Rain on the way', 'You don’t know when']]

const radios = (name: string, items: [string, string, string][], now: string) =>
  `<div class="picks">${items.map(([v, a, b]) => `<label class="pick"><input type="radio" name="${name}" value="${v}" data-key="${name}-${v}" ${v === now ? 'checked' : ''}><span><b>${a}</b><small>${b}</small></span></label>`).join('')}</div>`

function startOptions(car: Car) {
  const t = trackOf(setup), all = plansFor(t.laps, car.wear, planPit(t), '', false)
  return DRY.map((tyre) => {
    const p = all.find((x) => x.stints[0].tyre === tyre)!
    let lap = 0
    const stops = p.stints.slice(1).map((s, i) => `${low(s.tyre)} on lap ${(lap += p.stints[i].laps)}`)
    return { tyre, text: `then ${stops.join(', ')}`, late: p.cost - all[0].cost }
  })
}

function showSetup() {
  stopRace(); screen = 'setup'
  app.className = 'setup'
  app.innerHTML = `
    <header class="intro"><h1>Undercut</h1>
      <p>You run the pit wall for two Formula 1 cars. Call the stops, the tyres and the pace, then see which of your calls won or lost the race.</p></header>
    <form id="form"></form>`
  paintSetup()
}
function paintSetup() {
  const g = grid(setup), own = ownCars(setup).map((id) => g.cars[id]), t = trackOf(setup)
  for (const c of own) start[c.id] ??= c.tyre
  const places = order(g)
  paint($('#form'), `
    <fieldset class="tracks"><legend>Circuit</legend><div class="maps">${TRACKS.map((x) => `
      <label class="map"><input type="radio" name="track" value="${x.id}" data-key="track-${x.id}" ${x.id === t.id ? 'checked' : ''}>
      <span><svg viewBox="-40 -40 ${x.w + 80} ${x.h + 80}" aria-hidden="true"><path d="${outline(x)}"/></svg>${x.name}</span></label>`).join('')}</div>
      <p class="facts">${t.name}: ${t.laps} laps. A stop costs ${t.pitLoss.toFixed(0)} seconds. Passing is ${t.passing > 0.83 ? 'very hard' : t.passing > 0.79 ? 'hard' : t.passing > 0.76 ? 'possible' : 'easier than most'}, and the tyres wear ${t.wear > 1.15 ? 'quickly' : t.wear < 0.88 ? 'slowly' : 'at an ordinary rate'}.</p></fieldset>
    <div class="side">
      <fieldset><legend>Your cars</legend>${radios('level', LEVELS, setup.level)}</fieldset>
      <fieldset><legend>Weather</legend>${radios('sky', SKIES, setup.sky)}</fieldset>
      ${own.map((c, k) => `<fieldset class="own" style="--me:${MINE[k]}"><legend>${c.name}, starting ${ordinal(places.indexOf(c) + 1)}, on</legend>
        <div class="starts">${startOptions(c).map((o) => `<label class="pick"><input type="radio" name="start-${c.id}" value="${o.tyre}" data-key="start-${c.id}-${o.tyre}" ${start[c.id] === o.tyre ? 'checked' : ''}><span>${tyreIcon(o.tyre, 26)}<span><b>${COMPOUND[o.tyre].name}</b><small>${o.text}</small></span><em>${o.late < 0.5 ? 'Quickest on paper' : `+${o.late.toFixed(0)} s on paper`}</em></span></label>`).join('')}</div></fieldset>`).join('')}
      <button class="go" type="submit">Start the race</button>
    </div>`)
}

app.addEventListener('change', (e) => {
  const i = e.target as HTMLInputElement
  if (i.id === 'auto') { autoPause = i.checked; return }
  if (screen !== 'setup') return
  if (i.name === 'track') { setup.track = i.value; start = {} }
  else if (i.name === 'level') { setup.level = i.value as Level; start = {} }
  else if (i.name === 'sky') setup.sky = i.value as Sky
  else if (i.name.startsWith('start-')) start[Number(i.name.slice(6))] = i.value as Tyre
  writeLink(); paintSetup()
})
app.addEventListener('submit', (e) => { e.preventDefault(); startRace() })

const ordinal = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')

// ---------------------------------------------------------------- the race

let screen: 'setup' | 'race' | 'debrief' = 'setup'
let script: Script, states: Race[] = [], log: Log = {}
let pending: Record<number, { box?: Tyre; mode?: Mode }> = {}
let playing = false, speed = 2, autoPause = true, progress = 0, told = false, frame = 0, last = 0
let feed: Note[] = [], warned = new Set<string>(), reason = ''
const LAP_SECONDS = 6
/** Share of the lap gone by when news from it reaches the pit wall. */
const NEWS_AT = 0.45

const now = () => states[states.length - 2] // the last lap everyone can see
const coming = () => states[states.length - 1] // the lap being driven on screen

function stopRace() { cancelAnimationFrame(frame); playing = false }

function startRace() {
  writeLink()
  script = writeScript(setup); log = {}; pending = {}; feed = []; warned = new Set(); reason = ''
  states = [grid(setup, start)]
  progress = 0; told = false; screen = 'race'
  app.className = 'race'
  const t = trackOf(setup)
  app.innerHTML = `
    <header class="bar"><h1>Undercut</h1><div id="lap"></div><div id="sky"></div>
      <div class="controls"><button id="play" data-key="play"></button><div class="speeds" role="group" aria-label="Speed">${[1, 2, 4].map((s) => `<button data-speed="${s}" data-key="speed-${s}">${s}×</button>`).join('')}</div>
      <label class="auto"><input type="checkbox" id="auto" ${autoPause ? 'checked' : ''}>Pause for big news</label></div></header>
    <section class="tower" aria-label="Running order"><ol id="tower"></ol></section>
    <section class="view"><canvas id="mapcv" role="img" aria-label="Map of ${t.name} with every car on it"></canvas><div id="news" class="news"></div></section>
    <section class="trace"><h2>Seconds behind the leader, by lap</h2><canvas id="tracecv" role="img" aria-label="Chart of every car's gap to the leader"></canvas></section>
    <section class="cars" id="cars"></section>
    <section class="radio" aria-label="Race news"><ul id="feed"></ul></section>`
  scrollTo(0, 0)
  states.push(advance())
  playing = true; last = performance.now()
  paintRace(); paintButtons()
  frame = requestAnimationFrame(tick)
}

/** Works out the next lap, with whatever you've asked for. */
function advance(): Race {
  const at = states[states.length - 1]
  if (Object.keys(pending).length) { log[at.lap] = pending; pending = {} }
  const next = drive(setup, script, at, follow(setup, script, log))
  for (const n of next.notes) if (n.kind === 'stop') post(n)
  return next
}

function post(n: Note) {
  if (n.kind === 'stop' && !n.mine && !isRival(n.car!)) return
  feed.unshift(n); feed.length = Math.min(feed.length, 40)
}
/** A rival worth hearing about: within three places of one of your cars. */
function isRival(id: number) {
  const o = order(states[states.length - 1]).map((c) => c.id), at = o.indexOf(id)
  return ownCars(setup).some((c) => Math.abs(o.indexOf(c) - at) <= 3)
}

function tick(t: number) {
  const dt = Math.min(0.1, (t - last) / 1000); last = t
  if (playing) {
    progress += (dt * speed) / LAP_SECONDS
    if (!told && progress >= NEWS_AT) { told = true; news() }
    if (progress >= 1) {
      if (coming().lap >= trackOf(setup).laps) { finish(); return }
      progress = 0; told = false
      states.push(advance())
      paintRace()
    }
  }
  paintMap()
  frame = requestAnimationFrame(tick)
}

/** News from the lap being driven, with time to act on it before the cars come round. */
function news() {
  const r = coming(), L = trackOf(setup).laps, stop: string[] = []
  const once = (key: string, text: string) => { if (!warned.has(key)) { warned.add(key); stop.push(text) } }
  for (const n of r.notes) {
    if (n.kind === 'stop') continue
    post(n)
    if (n.kind === 'flag' && script.flags[r.lap + 1]) stop.push(n.text)
    if (n.kind === 'rain') stop.push(n.text)
    if (n.kind === 'tyre' && n.mine) stop.push(n.text)
  }
  const f = forecast(setup, script, r.lap, 5), wet = f.findIndex((p) => p > 0.55)
  if (wet >= 0 && !script.raining[r.lap]) once(`rain${Math.floor(r.lap / 8)}`, `Rain looks likely in about ${wet + 1} ${wet ? 'laps' : 'lap'}`)
  for (const id of ownCars(setup)) {
    const c = r.cars[id]
    if (c.out) continue
    if (c.age > lifeOf(c.tyre, isDry(c.tyre) ? c.wear : 1) - 1) once(`life${id}-${c.stops.length}`, `${c.name}’s ${low(c.tyre)}s are at the end of their life. They get slower every lap from here`)
    if (illegal(c) && L - r.lap === 10) once(`rule${id}`, `${c.name} must still race a second kind of dry tyre, or be thrown out. Ten laps left`)
  }
  paintFeed(); paintCars()
  if (stop.length) { reason = stop.join('. ') + '.'; say(reason); paintNews(); if (autoPause) setPlaying(false) }
}

function setPlaying(on: boolean) { playing = on; if (on) { reason = ''; paintNews() } paintButtons() }
function paintButtons() {
  paint($('#play'), playing ? 'Pause' : 'Resume')
  document.querySelectorAll<HTMLElement>('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed)))
}
function paintNews() { paint($('#news'), reason ? `<p>${reason}</p>${playing ? '' : '<button data-act="resume" data-key="resume">Resume</button>'}` : '') }

function paintRace() { paintTop(); paintTower(); paintCars(); paintFeed(); paintTrace(); paintNews() }

function paintTop() {
  const L = trackOf(setup).laps, lap = coming().lap, wet = script.wet[now().lap], flag = script.flags[lap]
  paint($('#lap'), `<b>Lap ${lap}</b> of ${L}${flag ? `<mark>${flag === 'SC' ? 'Safety car' : 'Virtual safety car'}</mark>` : ''}`)
  const f = forecast(setup, script, now().lap), word = wet < 0.05 ? 'Dry track' : wet < 0.3 ? 'Damp track' : wet < 0.7 ? 'Wet track' : 'Soaked track'
  paint($('#sky'), `<span>${word}</span><div class="rain" role="img" aria-label="Chance of rain on the next ${f.length} laps: ${f.map((p) => Math.round(p * 100) + '%').join(', ')}">${f.map((p) => `<i style="--p:${p.toFixed(2)}"></i>`).join('')}</div><small>Chance of rain,<br>next ${f.length} laps</small>`)
}

function paintTower() {
  const o = order(now()), own = ownCars(setup)
  paint($('#tower'), o.map((c, i) => {
    const gap = c.out ? 'Out' : i === 0 ? 'Leader' : `+${(c.total - o[0].total).toFixed(1)}`
    return `<li class="${c.out ? 'gone' : ''}" ${c.mine ? `style="--me:${MINE[own.indexOf(c.id)]}" data-mine` : ''}><span>${i + 1}</span><b>${c.name}</b>${c.out ? '<i></i><i></i>' : `${tyreIcon(c.tyre, 17)}<small title="Laps on these tyres">${c.stint}</small>`}<em>${gap}</em></li>`
  }).join(''))
}

function paintCars() {
  const r = now(), o = order(r), L = trackOf(setup).laps, left = L - coming().lap
  paint($('#cars'), ownCars(setup).map((id, k) => {
    const c = r.cars[id], i = o.indexOf(c), up = o[i - 1], down = o[i + 1]
    const life = lifeOf(c.tyre, isDry(c.tyre) ? c.wear : 1), spent = Math.min(1, c.age / life), lapsLeft = Math.round(life - c.age)
    const mode = pending[id]?.mode ?? c.mode, box = pending[id]?.box
    const j = rejoin(setup, script, { ...r, lap: coming().lap }, id)
    const need = needFor(script.wet[r.lap]), suits = need === 'dry' ? isDry(c.tyre) : c.tyre === need
    const hint = c.puncture ? 'Puncture: stop this lap'
      : !suits ? `The track is right for ${need === 'dry' ? 'dry tyres' : low(need) + 's'} now`
      : illegal(c) ? `Must still race a second kind of dry tyre${c.nextStop > coming().lap ? `. The plan says lap ${c.nextStop}` : ''}`
      : c.nextStop > coming().lap ? `The plan says stop on lap ${c.nextStop}` : lapsLeft < left ? 'These tyres won’t last to the finish' : 'Can run to the finish'
    return `<article style="--me:${MINE[k]}"><header><h2>${c.name}</h2><strong>${ordinal(i + 1)}</strong></header>
      <p class="gaps">${up ? `${(c.total - up.total).toFixed(1)} s behind ${up.name}` : 'Leading'}${down && !down.out ? `, ${(down.total - c.total).toFixed(1)} s ahead of ${down.name}` : ''}</p>
      <div class="wear">${tyreIcon(c.tyre, 30)}<div><div class="life" style="--spent:${spent.toFixed(3)}"><i></i></div><span>${lapsLeft > 0 ? `About ${lapsLeft} good ${lapsLeft === 1 ? 'lap' : 'laps'} left in them` : 'Past their life, and losing time'}</span></div></div>
      <div class="modes" role="group" aria-label="Pace for ${c.name}">${(Object.keys(MODES) as Mode[]).map((m) => `<button data-mode="${m}" data-car="${id}" data-key="mode-${id}-${m}" aria-pressed="${m === mode}">${MODES[m].name}</button>`).join('')}</div>
      <div class="box ${box ? 'on' : ''}"><h3>${box ? `Stopping this lap for ${low(box)}s` : 'Stop this lap for'}</h3>
        <div role="group" aria-label="Stop ${c.name} this lap">${TYRES.map((t) => `<button data-box="${t}" data-car="${id}" data-key="box-${id}-${t}" aria-pressed="${t === box}" aria-label="${COMPOUND[t].name}" title="${COMPOUND[t].name}" ${left < 1 ? 'disabled' : ''}>${tyreIcon(t, 30)}</button>`).join('')}</div>
        <p>${left < 1 ? 'Last lap: too late to stop' : `Comes out ${ordinal(j.place)}${j.front ? `, ${j.gapFront!.toFixed(1)}\u00a0s behind ${j.front.name}` : ''}${j.back ? `${j.front ? ' and' : ','} ${j.gapBack!.toFixed(1)}\u00a0s ahead of ${j.back.name}` : ''}`}</p></div>
      <p class="hint">${hint}</p></article>`
  }).join(''))
}

function paintFeed() {
  const own = ownCars(setup)
  paint($('#feed'), feed.slice(0, 12).map((n) => `<li class="${n.kind}" ${n.mine ? `style="--me:${MINE[own.indexOf(n.car!)]}" data-mine` : ''}><span>Lap ${n.lap}</span>${n.text}</li>`).join('') || '<li><span>Lap 1</span>Lights out. News from the race appears here</li>')
}

function lines() {
  const own = ownCars(setup), upTo = states.length - 1
  return states[0].cars.map((c) => {
    const gaps: number[] = []
    for (let l = 0; l < upTo; l++) { const s = states[l]; if (s.cars[c.id].out) break; gaps.push(s.cars[c.id].total - Math.min(...s.cars.filter((x) => !x.out).map((x) => x.total))) }
    return { mine: own.indexOf(c.id), code: c.name, gaps, stops: now().cars[c.id].stops }
  })
}
function paintTrace() { const cv = $<HTMLCanvasElement>('#tracecv'); if (cv) drawTrace(cv, lines(), trackOf(setup).laps, script.flags, coming().lap) }

function paintMap() {
  const cv = $<HTMLCanvasElement>('#mapcv')
  if (!cv) return
  const own = ownCars(setup), a = now(), b = coming()
  const lead = (r: Race) => Math.min(...r.cars.filter((c) => !c.out).map((c) => c.total))
  const t0 = lead(a), t1 = lead(b), t = t0 + (t1 - t0) * (calm.matches && playing ? Math.floor(progress * 8) / 8 : progress)
  const dots: Dot[] = []
  for (const c of a.cars) {
    if (c.out || (b.cars[c.id].out && told)) continue
    // Find the lap this car is on at time t: the leader is on the newest one, the rest may be behind.
    let l = states.length - 1
    while (l > 1 && states[l - 1].cars[c.id].total > t) l--
    const from = states[l - 1].cars[c.id].total, to = states[l].cars[c.id].total, pit = states[l].cars[c.id].pitTime
    const f = (t - from - pit) / Math.max(1, to - from - pit)
    dots.push({ f: l === 1 && f < 0 ? f * 0.3 : Math.max(0, Math.min(0.9999, f)), mine: own.indexOf(c.id), code: c.name, pit: pit > 0 && t - from < pit && t > from })
  }
  drawMap(cv, trackOf(setup), dots, script.wet[a.lap], script.flags[b.lap])
}

app.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button')
  if (!b) return
  const d = b.dataset
  if (b.id === 'play' || d.act === 'resume') setPlaying(!playing)
  else if (d.speed) { speed = Number(d.speed); paintButtons() }
  else if (d.mode) { const id = Number(d.car); (pending[id] ??= {}).mode = d.mode as Mode; paintCars() }
  else if (d.box) {
    const id = Number(d.car), p = (pending[id] ??= {})
    if (p.box === d.box) delete p.box; else p.box = d.box as Tyre
    if (!p.box && !p.mode) delete pending[id]
    paintCars()
  }
  else if (d.act === 'again') startRace()
  else if (d.act === 'new') { setup.seed = newSeed(); start = {}; writeLink(); showSetup(); scrollTo(0, 0) }
  else if (d.act === 'link') navigator.clipboard.writeText(location.href).then(() => { b.textContent = 'Link copied'; say('Link copied') }, () => { b.textContent = 'Copy it from the address bar' })
})
document.addEventListener('keydown', (e) => {
  if (screen !== 'race' || (e.target as Element).closest?.('button,input')) return
  if (e.key === ' ') { e.preventDefault(); setPlaying(!playing) }
  if (['1', '2', '4'].includes(e.key)) { speed = Number(e.key); paintButtons() }
})
addEventListener('resize', () => { if (screen === 'race') paintTrace() })
addEventListener('hashchange', () => { readLink(); start = {}; worker?.terminate(); showSetup() })
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'race' && playing) setPlaying(false) })

// ---------------------------------------------------------------- the debrief

let worker: Worker | null = null
const VERDICT: Record<Verdict, string> = { 'right-paid': 'Right call, and it paid', 'right-unlucky': 'Right call, bad luck', 'wrong-lucky': 'Wrong call, got away with it', 'wrong-cost': 'Wrong call, and it cost you', even: 'Nothing in it' }

function finish() {
  stopRace(); screen = 'debrief'
  const played: Played = { setup: { ...setup }, script, start: { ...start }, log, states }
  const end = states[states.length - 1], final = order(end, true), own = ownCars(setup)
  const place = own.map((id) => final.findIndex((c) => c.id === id) + 1)
  const dq = own.map((id) => illegal(end.cars[id]))
  app.className = 'debrief'
  app.innerHTML = `
    <header class="result"><p>${trackOf(setup).name}, ${trackOf(setup).laps} laps</p>
      <h1>${own.map((id, k) => `<span style="--me:${MINE[k]}">${end.cars[id].name} ${dq[k] ? 'thrown out' : ordinal(place[k])}</span>`).join('')}</h1>
      ${dq.some(Boolean) ? '<p>Every car must race two kinds of dry tyre unless it has used wets. Yours didn’t.</p>' : ''}
      <div id="par"><p>Running the race again with an ordinary pit wall, and different luck…</p></div>
      <div class="next"><button class="go" data-act="again">Race it again</button><button data-act="new">New race</button><button data-act="link">Copy a link to this race</button></div></header>
    <section class="calls"><h2>Your calls</h2>
      <p>Each call is checked twice. First in this race, with the same weather, safety cars and luck, and only that call changed. Then on average, with 60 different kinds of luck from there on, which shows whether it was a good call on what you knew.</p>
      <ol id="calls"></ol></section>
    <section class="order"><h2>Result</h2><ol>${final.map((c, i) => `<li ${c.mine ? `data-mine style="--me:${MINE[own.indexOf(c.id)]}"` : ''}><span>${i + 1}</span><b>${c.name}</b><i>${c.stops.map((s) => tyreIcon(s.tyre, 16)).join('')}</i><em>${c.out ? 'Out' : illegal(c) ? 'Thrown out' : i === 0 ? 'Winner' : `+${(c.total - final[0].total).toFixed(1)}`}</em></li>`).join('')}</ol></section>`
  scrollTo(0, 0); say(own.map((id, k) => `${end.cars[id].name} finished ${ordinal(place[k])}`).join(', '))
  worker?.terminate()
  worker = new Worker(new URL('./debrief.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }) => {
    if (data.kind === 'par') { paint($('#par'), parText(data.par)); $('#calls')!.innerHTML = Array.from({ length: data.count }, () => '<li class="wait">Checking this call…</li>').join('') || '<li class="wait">You made no stops, so there are no calls to check.</li>' }
    if (data.kind === 'call') $('#calls')!.children[data.index].outerHTML = callHtml(data.call, end)
  }
  worker.onerror = () => paint($('#par'), '<p>The debrief couldn’t run in this browser. The result above still stands.</p>')
  worker.postMessage(played)
}

function parText(par: Par[]) {
  const end = states[states.length - 1], gain = par.reduce((s, p) => s + p.average - p.place, 0)
  const head = Math.abs(gain) < 0.75 ? 'You did what an ordinary pit wall would do.' : gain > 0 ? `You gained ${gain.toFixed(1)} places on an ordinary pit wall.` : `You lost ${(-gain).toFixed(1)} places to an ordinary pit wall.`
  return `<p class="par"><b>${head}</b> With these two cars it averages ${par.map((p) => `${p.average.toFixed(1)} for ${end.cars[p.car].name}`).join(' and ')} over 100 races. In this very race, with the same luck, it gets ${par.map((p) => ordinal(p.autopilot)).join(' and ')}.</p>`
}

function optionText(o: Call['best'], lap: number, stayed: boolean) {
  if (!o.tyre) return 'staying out'
  if (o.wait < 0) return `stopping on lap ${lap + o.wait}`
  return o.wait ? `waiting until lap ${lap + o.wait}` : `${stayed ? 'stopping for' : 'fitting'} ${low(o.tyre)}s`
}
const places = (n: number) => { const r = Math.abs(n).toFixed(1).replace('.0', ''); return `${r} ${r === '1' ? 'place' : 'places'}` }

function callHtml(c: Call, end: Race) {
  const k = ownCars(setup).indexOf(c.car), name = end.cars[c.car].name, flag = c.flag === 'SC' ? ' behind the safety car' : c.flag === 'VSC' ? ' under the virtual safety car' : ''
  const title = c.kind === 'stop' ? `${name} stops for ${low(c.tyre!)}s${flag}` : c.stayedOn ? `${name} stays on ${low(c.stayedOn)}s for ${c.stayedFor! + 1} laps ${isDry(c.stayedOn) || needFor(script.wet[c.lap]) !== 'dry' ? 'on a wet track' : 'on a dry track'}` : `${name} stays out${flag}`
  const alt = optionText(c.best, c.lap, c.kind === 'stayed')
  const avg = Math.abs(c.judgement) < 0.05 ? `On average ${alt} does just as well.` : c.judgement > 0 ? `On average this beats the best alternative, ${alt}, by ${places(c.judgement)}.` : `On average ${alt} does better, by ${places(c.judgement)}.`
  const here = c.outcome === 0 ? `In this race, ${alt} would have meant the same finish.` : `In this race, ${alt} would have meant ${ordinal(c.best.here)}, ${places(c.outcome)} ${c.outcome > 0 ? 'worse' : 'better'}.`
  return `<li class="call ${c.verdict}" style="--me:${MINE[k]}"><div><p class="when">Lap ${c.lap}</p><h3>${title}</h3><p class="verdict">${VERDICT[c.verdict]}</p><p>${avg} ${here}</p></div>${c.curve.length > 2 ? curveSvg(c) : ''}</li>`
}

/** Finishing place against the lap of the stop. Up is better. */
function curveSvg(c: Call) {
  const W = 340, H = 132, L = 34, B = 22, ps = c.curve.map((x) => x.place), lo = Math.min(...ps) - 0.6, hi = Math.max(...ps) + 0.6
  const bw = (W - L) / c.curve.length, Y = (p: number) => 6 + ((H - B - 10) * (p - lo)) / (hi - lo)
  const ticks = [...new Set([Math.min(...ps), Math.max(...ps)])]
  return `<figure><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${c.curve.map((x) => `Stop on lap ${x.lap}: ${ordinal(x.place)}`).join('. ')}">
    ${ticks.map((p) => `<text x="${L - 7}" y="${Y(p) + 4}" text-anchor="end">${ordinal(p)}</text>`).join('')}
    ${c.curve.map((x, i) => { const me = x.lap === c.lap, cx = L + bw * i; return `<rect x="${cx + 1}" width="${bw - 2}" y="${Y(x.place) - 3}" height="6" rx="2" class="${me ? 'me' : ''}"><title>Stop on lap ${x.lap}: ${ordinal(x.place)}</title></rect>${me || i === 0 || i === c.curve.length - 1 ? `<text x="${cx + bw / 2}" y="${H - 5}" text-anchor="middle" class="${me ? 'me' : ''}">${x.lap}</text>` : ''}` }).join('')}
  </svg><figcaption>Where ${states[0].cars[c.car].name} would have finished by stopping on each lap instead</figcaption></figure>`
}

readLink(); showSetup()
// For checking the page by hand: undercut.to(20) jumps to lap 20, undercut.skip() to the flag.
const to = (lap: number) => { while (coming().lap < lap) { news(); states.push(advance()) } told = false; progress = 0; paintRace(); paintButtons() }
Object.assign(window, { undercut: { to, skip: () => { to(trackOf(setup).laps); finish() } } })
